"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { asDerived, noteHistoryCommit, resetHistory, withoutHistory } from "@/lib/editHistory";
import type {
  CookbookFrontMatter,
  CookbookPresetId,
  CoverConfig,
  ImportTab,
  QueueItem,
  RailSortMode,
  RecipePagePlacement,
  Section,
  SectionMeta,
  SlotPhotoMode,
  StashedCookbook,
} from "@/types/recipe";
import { uid } from "@/lib/ids";
import { placementWithPhotoMode, sectionWithSlotPhoto } from "@/lib/photoChoices";
import { normalizePageLooks, withElementStyle, type ElementStyle, type PageLooks } from "@/lib/pageLooks";
import {
  normalizeFieldSwitches,
  withFieldShown,
  withPageFootShown,
  type FieldSwitchId,
  type FieldSwitches,
} from "@/lib/recipeFields";
import { normalizeBookHeadings, normalizeBookWords, withBookHeading, withBookHeadingShown, withBookWord, withBookWordShown, type BookHeadings, type BookWords, type PrintedWordKind, type RecipeHeadingKind } from "@/lib/bookWords";
import { sessionStore } from "@/lib/storage";
import { DEFAULT_CARD_SIZE, withoutBookLayout } from "@/lib/book/layoutReset";
import { META_SESSION_KEY, recoverWorkingDraft, saveWorkingDraft } from "@/lib/workingDraft";
import { noteWorkingCopyStored } from "@/lib/workingBase";
import { blobUrlsIn, reviveLocalPhotoUrls, withRevivedUrls } from "@/lib/localPhotos";

// The section/cover layer is purely organizational — which section each
// queued recipe belongs to, plus section/cover metadata — kept separate from
// the recipe content itself (still owned by lib/queue.ts and the /print
// page's own item state). Joining `ProjectMeta` against the live item list at
// render time means a recipe's content never has to be duplicated into a
// second store, and edits made through the existing inline editor (which
// already knows how to update the queue) just keep working.
//
// No project-title concept here on purpose: there's no UI surface for it yet
// (see the /print page), so a saved project just gets an assembled-at-save
// default name instead of a field this store would have to own and no one
// could ever change.

export const PROJECT_META_STORAGE_KEY = META_SESSION_KEY;
// The session copy is wiped on tab close, so every write is also backed up to
// the device together with the recipes, as one snapshot (lib/workingDraft).

/** Book-wide default treatment for recipe photos (cookbook mode):
    - `none` — no recipe photos anywhere;
    - `card` — a header photo inside each recipe card;
    - `full` — a full-page photo facing each recipe (image spread).
    The per-page layout picker overrides individual recipes on top of this. */
export type PhotoStyle = "none" | "card" | "full";

const SLOT_PHOTO_MODES: readonly SlotPhotoMode[] = ["none", "photo", "grid"];

/** The effective photo mode for the opener CARD slot — independent of the
    facing/art page (`resolveArtPhotoMode` below). Explicit `cardPhotoMode`
    wins; otherwise the card FOLLOWS THE BOOK's Photos default, but only its
    "in the recipe card" setting — the book's full-page setting says nothing
    about the card, which is what `resolveArtPhotoMode` follows instead. Pass
    `bookPhotoStyle` wherever the book is known; omit it and the card stays
    off. Shared by the sheet builder and the picker so the printed page and
    the dialog can never disagree. */
export function resolveCardPhotoMode(
  section: { cardPhotoMode?: SlotPhotoMode },
  bookPhotoStyle?: PhotoStyle,
): SlotPhotoMode {
  if (section.cardPhotoMode) return section.cardPhotoMode;
  return bookPhotoStyle === "card" ? "photo" : "none";
}

/** The effective photo mode for the facing/art page slot — independent of the
    opener card (`resolveCardPhotoMode` above). Explicit `artPhotoMode` wins;
    otherwise the page FOLLOWS THE BOOK's Photos default, but only its
    full-page setting, as a collage (a chapter is a group of recipes, and a
    group reads as a collage — a single hero would just re-run the recipe
    pages' one-big-photo idea). Pass `bookPhotoStyle` wherever the book is
    known; omit it and the page stays off. */
export function resolveArtPhotoMode(
  section: { artPhotoMode?: SlotPhotoMode },
  bookPhotoStyle?: PhotoStyle,
): SlotPhotoMode {
  if (section.artPhotoMode) return section.artPhotoMode;
  return bookPhotoStyle === "full" ? "grid" : "none";
}

/** How many of a chapter's own photos a collage starts with. A defaulted grid
    is a real selection, not a placeholder: the picker opens with exactly these
    tiles ticked, so "Select multiple" reads as something the cook could have
    done by hand — and could now undo one tile at a time. */
export const SECTION_GRID_DEFAULT_COUNT = 6;

/** The collage a chapter shows when nobody has curated one: its own recipes'
    photos, in book order, capped. The single source both the printed page and
    the picker read, so the page can never show a collage the dialog doesn't. */
export function defaultSectionGridImages(ownImages: readonly string[]): string[] {
  return ownImages.slice(0, SECTION_GRID_DEFAULT_COUNT);
}

/** Whether a chapter's facing art page has anything to print. Keep this shared
    between the sheet builder and page toolbar: both explicit art and the
    recipe-image fallback used by older/full-page books count as an existing
    page.

    A chapter the cook explicitly turned this on for (`section.artPhotoMode`
    itself set, rather than inherited from the book's default) keeps its page
    even before any photo exists — a cook adding a chapter ahead of its
    recipes can still upload one of their own straight onto a still-empty
    chapter, rather than the page winking out from under them for having
    nothing in it yet. A page that only exists because the BOOK default says
    "every chapter gets one" still waits for a real photo first, or an empty
    book would print a blank spread per chapter before a single recipe photo
    exists. */
export function sectionHasArtPage(
  section: Pick<Section, "artPhotoMode" | "artPhotoUrl" | "artGridImages" | "artCaption">,
  ownImages: readonly string[],
  bookPhotoStyle?: PhotoStyle,
): boolean {
  const mode = resolveArtPhotoMode(section, bookPhotoStyle);
  const explicit = Boolean(section.artPhotoMode);
  const photo = section.artPhotoUrl ?? ownImages[0];
  const gridImages = section.artGridImages?.length
    ? section.artGridImages
    : defaultSectionGridImages(ownImages);
  return (
    (mode === "photo" && (Boolean(photo) || explicit)) ||
    (mode === "grid" && (gridImages.length > 0 || explicit)) ||
    Boolean(section.artCaption?.trim())
  );
}

export function recipePagePlacementHasValues(placement: RecipePagePlacement): boolean {
  return (
    placement.pageLayout !== undefined ||
    placement.heroImageUrl !== undefined ||
    placement.heroFocusX !== undefined ||
    placement.heroFocusY !== undefined ||
    placement.heroZoom !== undefined ||
    placement.heroCropFor !== undefined ||
    placement.showPhoto !== undefined ||
    placement.photoAbove !== undefined ||
    placement.showSourceUrl !== undefined ||
    placement.photoUrl !== undefined ||
    (placement.photoHistory?.length ?? 0) > 0
  );
}

export interface ProjectMeta {
  /** Stable identity for purchase scoping and saved-project hydration. */
  projectId?: string;
  /** See `PrintProject.sourceProjectId` (types/recipe.ts) — set once, at
      creation, by `lib/projectCopy.ts`. Identifies the project this one was
      copied from. Absent means it has never been copied. */
  sourceProjectId?: string;
  cover?: CoverConfig;
  /**
   * What this project is called in the app, as distinct from what is printed
   * on the cookbook's cover.
   *
   * Absent means "inherit" — see `projectDisplayTitle`. Most books want one
   * name in both places and get it for free; the two come apart when the cover
   * says "Recipes" in a decorative face and the shelf needs to say which of the
   * four books called Recipes this one is. Setting it here never touches the
   * cover, and a card job can have one even though it has no cover at all.
   */
  projectTitle?: string;
  backCover?: CoverConfig;
  /** Optional dedication / front-matter page shown after the cover, before the
      table of contents. A CoverConfig (like the back cover) whose `blurb` is the
      dedication text; absent = no dedication page. */
  dedication?: CoverConfig;
  frontMatter?: CookbookFrontMatter;
  cookbookWelcomeCompleted?: boolean;
  /** Book-wide recipe-photo default (cookbook). See PhotoStyle. Absent = the
      plain-card default ("card") — a header photo in each recipe card. */
  photoStyle?: PhotoStyle;
  /** With `photoStyle` "card": each recipe's photo goes across the top of its
      page, full width and under half its height, instead of beside the title.
      A recipe's own `RecipePagePlacement.photoAbove` overrides it. Absent =
      beside the title, every book made before this. */
  photoAbove?: boolean;
  /** See `PrintProjectSettings.ownPhotosOnly`. Set when a new book is
      scaffolded; absent on every book made before. */
  ownPhotosOnly?: boolean;
  /** See `PrintProjectSettings.websitePhotos`. */
  websitePhotos?: boolean;
  /** See `PrintProjectSettings.uploadedPhotos`. */
  uploadedPhotos?: string[];
  /** See `PrintProjectSettings.pageLooks` and lib/pageLooks.tsx. */
  pageLooks?: PageLooks;
  /** See `PrintProjectSettings.fieldSwitches` and lib/recipeFields.ts. */
  fieldSwitches?: FieldSwitches;
  /** See `PrintProjectSettings.recipeHeadings` and lib/recipeHeadings.ts. */
  recipeHeadings?: BookHeadings;
  /** See `PrintProjectSettings.printedWords` and lib/recipeHeadings.ts. */
  printedWords?: BookWords;
  /** Whether the cookbook renders a table-of-contents page. */
  tableOfContents?: boolean;
  /** Editable TOC heading text (the entries themselves are derived from the
      pages). Default to "Contents"/"What's inside" when unset. */
  tocKicker?: string;
  tocTitle?: string;
  /** Recipe order within each section — see `PrintProjectSettings.railSortMode`.
      Saved with the book, because "A-Z" keeps sorting as recipes arrive and it
      would be a different book tomorrow if the choice lived in the tab. */
  railSortMode?: RailSortMode;
  /** Which source the Add-recipe dialog opens on — see
      `PrintProjectSettings.lastImportSource`. Absent = Link. */
  lastImportSource?: ImportTab;
  sectionDividers?: boolean;
  /** Opted into the cookbook experience (cover/sections) via "Make it a
      cookbook" — false/undefined means the plain print-cards UI. */
  cookbookMode?: boolean;
  /** "New cookbook" was chosen from the library. Carries that choice into the
      workspace so it opens as a book instead of dropping the cook into recipe
      cards and asking them to find the switch. Consumed on arrival, whether or
      not there are any recipes yet — an empty book is a cover and a back cover,
      not a failure. It used to survive a trip through the importer at `/` for
      an empty-handed cook, which is exactly the trip that wiped it; the library
      goes straight to the workspace now. */
  cookbookIntent?: boolean;
  /** Set alongside `cookbookIntent`, but never consumed — this one survives
      into the scaffolded book itself. `cookbookIntent` only says "open as a
      book on arrival"; once `scaffoldCookbook` runs, this records that the
      project was born a cookbook, with no prior recipe-cards state. */
  cookbookBornFresh?: boolean;
  /** A card job made by "Print as recipe cards" from a cookbook. It is saved
      to Projects from the start, even with one recipe (see `keepsItself`):
      the cook made it on purpose, from a book they keep, so it is kept too. */
  cardsFromCookbook?: boolean;
  /** Made from recipe cards ("Make a cookbook"). Its own dialog explained the
      cookbook before it was made, so the book opens without the welcome. */
  bookFromCards?: boolean;
  /** The card project a book made from recipe cards came from, while some of
      its recipes are still waiting there: a free book holds the first ten,
      and the rest are added from it once this book is bought. Cleared once
      they are. */
  fillFromProjectId?: string;
  /** Whether those waiting recipes come in linked to the cards. False only
      for a book made while that was a checkbox, and unticked. */
  fillFromLinked?: boolean;
  /** Which of that project's items are waiting, so exactly those come in,
      however the book was made (linked or not) and whatever it holds by then. */
  fillFromItemIds?: string[];
  /** This book's unwritten optional lines (a cover's author and edition, a
      dedication's message and signature, a back cover's lines, a chapter's
      subtitle) are told apart from removed ones: `undefined` shows its "+"
      prompt on the page, `""` was taken off. Books from before that
      distinction have every unwritten line migrated to removed once, on load
      (`normalizeProjectMeta`), so prompts never appear on a book someone
      already finished, and set this. */
  optionalLinesExplicit?: boolean;
  /** This book was started with sample lines (lib/bookPageSamples.ts): an
      optional line it never wrote shows its sample text. Absent on every book
      made before, where such a line counts as taken off. */
  sampleLines?: boolean;
  /** This book keeps its theme quiet on recipe pages (only the theme's edge,
      softened) and shows it in full on chapter openers, and its cover photo
      defaults to a picture under the title (lib/bookTheme.tsx). Set on books
      made from 2026-11-23 on; absent on every book made before, which keep
      the art on every recipe page exactly as they always printed. */
  quietTheme?: boolean;
  /** The print-format preset this cookbook exports at (trim/bleed/margin/gutter
      — see lib/cookbookPresets.ts). Absent = the default preset. Cookbook-only;
      cleared when the project stops being a cookbook. */
  cookbookPreset?: CookbookPresetId;
  /** Section metadata only (id/title/order/chapter-opener fields) — item ids,
      not recipe content. `photoUrl`/`intro` drive the cookbook chapter opener. */
  sections: SectionMeta[];
  /** Per-recipe cookbook page layout (full/half/image-spread), keyed by
      `QueueItem.id`. Kept out of the section list so the import/parse/queue
      lifecycle stays untouched by a book-only concern (see the type's comment).
      Absent/`full` = one card per sheet, i.e. today's behavior. */
  itemPlacements?: Record<string, RecipePagePlacement>;
  /** A book set aside by the old in-place "back to recipe cards" switch, which
      no longer exists: the whole book (cover, chapters, layouts, settings)
      tucked away so `restoreCookbook` can bring it back exactly. Nothing writes
      one any more; documents saved before that still carry it. Absent = no book to restore.
      Never read by the renderer — recipe-cards mode sees a meta with no
      cookbook fields, identical to a project that never had a book. */
  stashedCookbook?: StashedCookbook;
}

const EMPTY_META: ProjectMeta = { sections: [] };

/** Every import source there is, for validating one read back from storage. */
const IMPORT_TABS: readonly ImportTab[] = ["url", "image", "text", "apps"];

function cleanText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

/** Normalizes legacy/session data without discarding unknown recipe content. */
/** A section as it might still exist in storage from before the opener card
    and the facing/art page became independent slots: one photo, one shared
    mode. Only read during migration, in `normalizeProjectMeta` below. */
interface LegacySectionPhotoFields {
  photoUrl?: unknown;
  photoMode?: unknown;
  gridImages?: unknown;
}
const LEGACY_SECTION_PHOTO_MODES = ["none", "band", "full", "grid"] as const;

/** The book's uploads as the pickers offer them: strings, once each, and the
    newest `MAX_UPLOADED_PHOTOS` so a document can't grow without end. */
const MAX_UPLOADED_PHOTOS = 200;
function cleanUploadedPhotos(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const urls = Array.from(new Set(value.filter((url): url is string => typeof url === "string" && url.length > 0)));
  return urls.length > 0 ? urls.slice(-MAX_UPLOADED_PHOTOS) : undefined;
}

export function normalizeProjectMeta(value: unknown): ProjectMeta {
  if (!value || typeof value !== "object") {
    // Nothing written yet, so nothing to migrate: whatever is added from here
    // on shows its prompts.
    return { sections: [], projectId: uid(), optionalLinesExplicit: true, sampleLines: true, quietTheme: true };
  }
  const raw = value as Partial<ProjectMeta>;
  const legacyOpeners = Boolean(raw.sectionDividers);
  const sections = Array.isArray(raw.sections)
    ? raw.sections
        .filter((section) => section && typeof section === "object" && typeof section.id === "string")
        .map((section) => {
          const legacy = section as LegacySectionPhotoFields;
          const legacyPhotoUrl = cleanText(legacy.photoUrl as string | undefined);
          const legacyMode = LEGACY_SECTION_PHOTO_MODES.includes(
            legacy.photoMode as (typeof LEGACY_SECTION_PHOTO_MODES)[number],
          )
            ? (legacy.photoMode as (typeof LEGACY_SECTION_PHOTO_MODES)[number])
            : undefined;
          const legacyGridImages = Array.isArray(legacy.gridImages)
            ? legacy.gridImages.filter((url): url is string => typeof url === "string" && Boolean(url))
            : undefined;
          // Migrate a still-legacy section (no new-shape fields of its own yet)
          // into the two independent slots, preserving exactly what used to
          // print: an explicit mode becomes an explicit choice on BOTH slots
          // (the old model was one-or-the-other, so the slot that lost is
          // explicitly turned off rather than left to newly follow the book).
          // A bare stored photo with no explicit mode was already dormant
          // whenever a book style was in play (the book outranked it) — kept
          // as a card photo so it isn't lost, but left to follow the book
          // like it always effectively did.
          const migrated =
            section.cardPhotoMode === undefined &&
            section.cardPhotoUrl === undefined &&
            section.artPhotoMode === undefined &&
            section.artPhotoUrl === undefined &&
            (legacyMode || legacyPhotoUrl)
              ? legacyMode === "band"
                ? { cardPhotoMode: "photo" as const, cardPhotoUrl: legacyPhotoUrl, artPhotoMode: "none" as const }
                : legacyMode === "full"
                  ? { artPhotoMode: "photo" as const, artPhotoUrl: legacyPhotoUrl, cardPhotoMode: "none" as const }
                  : legacyMode === "grid"
                    ? {
                        artPhotoMode: "grid" as const,
                        artGridImages: legacyGridImages,
                        cardPhotoMode: "none" as const,
                      }
                    : legacyMode === "none"
                      ? { cardPhotoMode: "none" as const, artPhotoMode: "none" as const }
                      : { cardPhotoUrl: legacyPhotoUrl }
              : {};
          return {
            id: section.id,
            title: cleanText(section.title),
            // Same undefined/"" convention as `intro` below: `undefined` follows
            // `title`, `""` is the cook having hidden it on the page, and blank
            // text is kept as `""` rather than dropped, or a hidden title would
            // come back on reload.
            titleOverride:
              typeof section.titleOverride === "string"
                ? section.titleOverride.trim()
                  ? section.titleOverride
                  : ""
                : undefined,
            // `""` is a subtitle taken off the page and has to survive a
            // reload; `undefined` is one nobody has written, whose prompt shows.
            subtitle:
              typeof section.subtitle === "string"
                ? section.subtitle.trim()
                  ? section.subtitle
                  : ""
                : undefined,
            cardPhotoMode:
              SLOT_PHOTO_MODES.includes(section.cardPhotoMode as SlotPhotoMode)
                ? (section.cardPhotoMode as SlotPhotoMode)
                : migrated.cardPhotoMode,
            cardPhotoUrl: cleanText(section.cardPhotoUrl) ?? migrated.cardPhotoUrl,
            cardGridImages: Array.isArray(section.cardGridImages)
              ? section.cardGridImages.filter((url): url is string => typeof url === "string" && Boolean(url))
              : undefined,
            cardPhotoPlacement:
              section.cardPhotoPlacement === "card" || section.cardPhotoPlacement === "background"
                ? section.cardPhotoPlacement
                : undefined,
            artPhotoMode:
              SLOT_PHOTO_MODES.includes(section.artPhotoMode as SlotPhotoMode)
                ? (section.artPhotoMode as SlotPhotoMode)
                : migrated.artPhotoMode,
            artPhotoUrl: cleanText(section.artPhotoUrl) ?? migrated.artPhotoUrl,
            artGridImages: Array.isArray(section.artGridImages)
              ? section.artGridImages.filter((url): url is string => typeof url === "string" && Boolean(url))
              : migrated.artGridImages,
            artCaption:
              typeof section.artCaption === "string"
                ? section.artCaption.trim()
                  ? section.artCaption
                  : ""
                : undefined,
            // `undefined` prints the recipes' names; `""` is a line the cook took
            // away and prints nothing. Blank-but-present text is kept as `""`
            // rather than dropped, or a removed intro would come back on reload.
            intro: typeof section.intro === "string" ? (section.intro.trim() ? section.intro : "") : undefined,
            // Named cookbook sections always receive an opener. Keep the field
            // in persisted data for backward compatibility, but never preserve
            // an old user-disabled value.
            showOpener: Boolean(cleanText(section.title)),
            numberAsChapter:
              typeof section.numberAsChapter === "boolean"
                ? section.numberAsChapter
                : legacyOpeners && Boolean(cleanText(section.title)),
            itemIds: Array.isArray(section.itemIds)
              ? section.itemIds.filter((id): id is string => typeof id === "string")
              : [],
          };
        })
    : [];
  const legacyDedication = raw.dedication?.blurb?.trim();
  // A book from before optional lines showed their prompts by default: every
  // line it never wrote counts as one the cook left off on purpose, so
  // opening it doesn't scatter "+ Author" chips over pages already done. The
  // toolbar's "Add" still brings any of them back. Once, then flagged.
  // A book with sample lines was made after this distinction, whatever its
  // flag says: migrating it would take every sample off its pages.
  const settled = raw.optionalLinesExplicit === true || raw.sampleLines === true;
  const removed = (value: string | undefined) => (settled || value !== undefined ? value : "");
  const migrateCover = (cover: CoverConfig | undefined, lines: ("subtitle" | "author" | "edition" | "blurb")[]) =>
    cover && !settled
      ? lines.reduce<CoverConfig>((next, line) => ({ ...next, [line]: removed(next[line]) }), cover)
      : cover;
  const frontMatterRaw =
    raw.frontMatter ??
    (legacyDedication
      ? { kind: "dedication" as const, heading: "Dedication", body: legacyDedication }
      : undefined);
  return {
    ...raw,
    // Straight out of storage, and handed to the import panel as the tab to
    // open on. A value that is not one of the four leaves the panel showing a
    // tab strip with nothing under it, so anything unrecognized reads as Link.
    lastImportSource: IMPORT_TABS.includes(raw.lastImportSource as ImportTab)
      ? raw.lastImportSource
      : undefined,
    projectId: cleanText(raw.projectId) ?? uid(),
    projectTitle: cleanText(raw.projectTitle),
    pageLooks: normalizePageLooks(raw.pageLooks),
    fieldSwitches: normalizeFieldSwitches(raw.fieldSwitches),
    recipeHeadings: normalizeBookHeadings(raw.recipeHeadings),
    printedWords: normalizeBookWords(raw.printedWords),
    uploadedPhotos: cleanUploadedPhotos(raw.uploadedPhotos),
    sections: settled
      ? sections
      : sections.map((section) => ({ ...section, subtitle: removed(section.subtitle) })),
    cover: raw.cover
      ? migrateCover(
          {
            ...raw.cover,
            layout:
              raw.cover.layout ??
              (raw.cover.gridImages?.length
                ? "collage"
                : raw.cover.imageUrl
                  ? "photo"
                  : "typographic"),
          },
          ["subtitle", "author", "edition"],
        )
      : undefined,
    backCover: migrateCover(raw.backCover, ["blurb", "author"]),
    frontMatter:
      frontMatterRaw && !settled
        ? {
            ...frontMatterRaw,
            body: removed(frontMatterRaw.body),
            signature: removed(frontMatterRaw.signature),
          }
        : frontMatterRaw,
    optionalLinesExplicit: true,
  };
}

/**
 * This tab's project metadata, straight from storage.
 *
 * Exported for the one caller that cannot use the hook: the print page's error
 * boundary, which runs after the page that owns the hook has already crashed
 * and still has to file the work somewhere findable.
 */
export function readMeta(): ProjectMeta {
  // A write still coalescing in memory (below) is newer than anything in
  // storage. A client navigation mounts the next page inside that window: the
  // homepage stamps `cookbookIntent` and pushes to /print in the same tick,
  // and /print's first render reads it here.
  if (pendingMetaJson !== null) {
    try {
      return normalizeProjectMeta(JSON.parse(pendingMetaJson) as ProjectMeta);
    } catch {
      // Fall through to storage.
    }
  }
  // Per-tab session copy wins. A fresh tab first fills it, the recipes beside
  // it and the saved version it was edited from, from the device's one snapshot.
  recoverWorkingDraft();
  const parsed = sessionStore.getJson<ProjectMeta>(PROJECT_META_STORAGE_KEY);
  return normalizeProjectMeta(parsed);
}

// How long a meta change may sit in memory before it reaches storage.
//
// Every text field in the cookbook — a chapter title, the cover title, the
// dedication, the TOC heading — writes through to this store on each keystroke,
// and each write used to mean TWO `JSON.stringify` of the entire project meta
// (once per storage area, via `setJson`) plus two SYNCHRONOUS storage writes, on
// the main thread, between one typed character and the next. Serializing once
// and coalescing the writes turns a per-character cost into a per-pause one.
//
// Deliberately a "schedule on first write, land on the timer" throttle rather
// than a resetting debounce: continuous typing must not be able to starve the
// write indefinitely, so nothing is ever more than this far from persisted. The
// window is short on purpose — the device snapshot is what protects an unsaved book
// from a tab close, and `flushMetaWrites` covers the orderly teardown paths
// exactly (see the hook's pagehide/visibilitychange effect).
const META_PERSIST_DEBOUNCE_MS = 250;

let pendingMetaJson: string | null = null;
let metaPersistTimer: ReturnType<typeof setTimeout> | null = null;

/** Writes any coalesced meta straight through. Safe to call when nothing is pending. */
function flushMetaWrites() {
  if (metaPersistTimer !== null) {
    clearTimeout(metaPersistTimer);
    metaPersistTimer = null;
  }
  const serialized = pendingMetaJson;
  pendingMetaJson = null;
  if (serialized === null) return;
  // Survivable if either fails: meta stays correct in memory for this page.
  noteWorkingCopyStored("meta", sessionStore.set(PROJECT_META_STORAGE_KEY, serialized));
  saveWorkingDraft();
}

/** The project id the working copy was last given, by any page in this tab. */
let workingProjectIdInMemory: { id: ProjectMeta["projectId"] } | null = null;

/**
 * Which project the working copy holds now, whichever page last changed it.
 * In memory first, so a storage write that failed (private mode, quota) can't
 * make it stale; from storage when nothing in this tab has written it yet.
 */
export function workingProjectId(): ProjectMeta["projectId"] {
  return workingProjectIdInMemory ? workingProjectIdInMemory.id : readMeta().projectId;
}

function writeMeta(meta: ProjectMeta) {
  workingProjectIdInMemory = { id: meta.projectId };
  let serialized: string;
  try {
    serialized = JSON.stringify(meta);
  } catch {
    // Nothing persistable (circular structure / BigInt). In-memory meta is
    // still correct, matching what `setJson` did on a serialization failure.
    return;
  }
  pendingMetaJson = serialized;
  if (metaPersistTimer !== null) return;
  metaPersistTimer = setTimeout(flushMetaWrites, META_PERSIST_DEBOUNCE_MS);
}

/**
 * Joins section metadata against the live item list into full `Section[]`.
 * Items not yet assigned to any known section (new arrivals from Add recipe,
 * or the very first load) land in the first section, creating an implicit
 * untitled one if none exists yet — every project always has at least one
 * section. Ids in the meta that no longer exist in `items` are dropped.
 */
export function buildSections(items: QueueItem[], meta: ProjectMeta): Section[] {
  const byId = new Map(items.map((item) => [item.id, item] as const));
  const assigned = new Set<string>();

  const laidOut = (section: ProjectMeta["sections"][number], sectionItems: QueueItem[]): Section => ({
    id: section.id,
    title: section.title,
    titleOverride: section.titleOverride,
    subtitle: section.subtitle,
    cardPhotoMode: section.cardPhotoMode,
    cardPhotoUrl: section.cardPhotoUrl,
    cardGridImages: section.cardGridImages,
    cardPhotoPlacement: section.cardPhotoPlacement,
    artPhotoMode: section.artPhotoMode,
    artPhotoUrl: section.artPhotoUrl,
    artGridImages: section.artGridImages,
    artCaption: section.artCaption,
    intro: section.intro,
    showOpener: section.showOpener,
    numberAsChapter: section.numberAsChapter,
    items: sectionItems,
  });
  const sections: Section[] = meta.sections
    .map((section) => {
      const sectionItems = section.itemIds
        .map((id) => byId.get(id))
        .filter((item): item is QueueItem => Boolean(item));
      sectionItems.forEach((item) => assigned.add(item.id));
      return laidOut(section, sectionItems);
    })
    .filter((section) => section.items.length > 0 || section.title);

  const unassigned = items.filter((item) => !assigned.has(item.id));
  if (unassigned.length === 0 && sections.length > 0) return sections;

  if (sections.length === 0) {
    // Reuse the existing implicit section's id if there was exactly one
    // (empty and untitled, which is why it got filtered out above) rather
    // than minting a fresh one every call. A brand-new id here every time —
    // even when nothing about the project actually changed (e.g. an empty
    // queue) — looks "changed" to `syncSections`, which persists it, which
    // produces the same still-empty section next render, which gets
    // filtered out above, which mints yet another new id: an infinite loop
    // that never settles.
    //
    // And reuse the whole section, not just its id: laid out as a bare
    // `{ id, items }` it lost the `showOpener: false` it was stored with, so
    // `syncSections` saw a change and the autosave saved a just-opened empty
    // cookbook again, unchanged, as a new revision. Every other tab holding
    // it was then told "Newer version found" (2026-12-14).
    if (meta.sections.length === 1 && !meta.sections[0].title) return [laidOut(meta.sections[0], unassigned)];
    return [{ id: uid(), items: unassigned }];
  }

  // New/unassigned items join the first section, in queue order, appended
  // after whatever's already there.
  const [first, ...rest] = sections;
  return [{ ...first, items: [...first.items, ...unassigned] }, ...rest];
}

export function namedSectionCount(sections: Section[]): number {
  return sections.filter((section) => section.title?.trim()).length;
}

/** What actually prints as a section's opener title — `title` unless the cook
    has hidden it there (`titleOverride`). The one place this is computed, so
    the sheet builder and the opener's own edit field can never disagree. */
export function sectionDisplayTitle(section: { title?: string; titleOverride?: string }): string {
  return section.titleOverride !== undefined ? section.titleOverride : section.title ?? "";
}

export function metaSectionsFromFull(sections: Section[]): ProjectMeta["sections"] {
  return sections.map((section) => ({
    id: section.id,
    title: section.title,
    titleOverride: section.titleOverride,
    subtitle: section.subtitle,
    cardPhotoMode: section.cardPhotoMode,
    cardPhotoUrl: section.cardPhotoUrl,
    cardGridImages: section.cardGridImages,
    cardPhotoPlacement: section.cardPhotoPlacement,
    artPhotoMode: section.artPhotoMode,
    artPhotoUrl: section.artPhotoUrl,
    artGridImages: section.artGridImages,
    artCaption: section.artCaption,
    intro: section.intro,
    showOpener: section.showOpener,
    numberAsChapter: section.numberAsChapter,
    itemIds: section.items.map((item) => item.id),
  }));
}

function stringArraysEqual(a: string[] | undefined, b: string[] | undefined): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((value, i) => value === y[i]);
}

/** Structural equality for two persisted section lists. The single home for
    "did the section metadata actually change?", so `syncSections`' write-back
    round-trip has one field list to keep in step with `metaSectionsFromFull`
    (right above) instead of a second, drift-prone inline diff. Order-insensitive
    per field (never a `JSON.stringify` compare, whose key-order sensitivity could
    reintroduce the `buildSections` implicit-section loop documented above). */
function sectionsMetaEqual(a: ProjectMeta["sections"], b: ProjectMeta["sections"]): boolean {
  return (
    a.length === b.length &&
    a.every((section, index) => {
      const other = b[index];
      return (
        section.id === other.id &&
        section.title === other.title &&
        section.titleOverride === other.titleOverride &&
        section.subtitle === other.subtitle &&
        section.cardPhotoMode === other.cardPhotoMode &&
        section.cardPhotoUrl === other.cardPhotoUrl &&
        section.cardPhotoPlacement === other.cardPhotoPlacement &&
        section.artPhotoMode === other.artPhotoMode &&
        section.artPhotoUrl === other.artPhotoUrl &&
        section.artCaption === other.artCaption &&
        section.intro === other.intro &&
        section.showOpener === other.showOpener &&
        section.numberAsChapter === other.numberAsChapter &&
        stringArraysEqual(section.cardGridImages, other.cardGridImages) &&
        stringArraysEqual(section.artGridImages, other.artGridImages) &&
        stringArraysEqual(section.itemIds, other.itemIds)
      );
    })
  );
}

/**
 * The sections `syncSections` writes back after the recipes were laid out into
 * `full`, or null when the stored ones already say the same and nothing is written.
 */
export function syncedSections(current: ProjectMeta["sections"], full: Section[]): ProjectMeta["sections"] | null {
  const next = metaSectionsFromFull(full);
  return sectionsMetaEqual(current, next) ? null : next;
}

/**
 * Moves one or more items into `toSectionId` as a single block, in the order
 * given. `toIndex` counts within the destination AFTER every moved id has been
 * pulled out of it — the list the rail measures its drop against. Pure; the
 * hook's `moveItems` wraps this. Exported for testing.
 */
export function moveItemsInMeta(
  meta: ProjectMeta,
  itemIds: string[],
  toSectionId: string,
  toIndex: number,
): ProjectMeta {
  const moving = new Set(itemIds);
  const ordered = itemIds.filter((id, index) => itemIds.indexOf(id) === index);
  const sections = meta.sections.map((section) => ({
    ...section,
    itemIds: section.itemIds.filter((id) => !moving.has(id)),
  }));
  const target = sections.find((section) => section.id === toSectionId);
  if (!target) return meta;
  const clampedIndex = Math.max(0, Math.min(toIndex, target.itemIds.length));
  target.itemIds.splice(clampedIndex, 0, ...ordered);
  return { ...meta, sections };
}

/**
 * Removes a section, merging its recipes into a neighbor — the section just
 * before it, or the one just after when deleting the first. Deleting the only
 * section dissolves it back to an implicit ungrouped pool. Pure; the hook's
 * `deleteSection` wraps this. Exported for testing.
 */
export function deleteSectionFromMeta(meta: ProjectMeta, sectionId: string): ProjectMeta {
  const index = meta.sections.findIndex((section) => section.id === sectionId);
  if (index === -1) return meta;
  const target = meta.sections[index];
  if (meta.sections.length === 1) {
    return { ...meta, sections: [{ id: target.id, itemIds: [...target.itemIds] }] };
  }
  // Capture the inheriting neighbor by identity BEFORE removing the target.
  // Computing an index into the post-removal array is off-by-one-prone (the
  // previous version merged into the wrong section, or nowhere at all).
  const neighborId = meta.sections[index > 0 ? index - 1 : index + 1].id;
  const sections = meta.sections
    .filter((section) => section.id !== sectionId)
    .map((section) => ({ ...section, itemIds: [...section.itemIds] }));
  const neighbor = sections.find((section) => section.id === neighborId);
  if (neighbor) {
    neighbor.itemIds = [...neighbor.itemIds, ...target.itemIds];
  }
  return { ...meta, sections };
}

/**
 * What to call this project on screen.
 *
 * One name, resolved in order of how deliberate it was: an explicit rename
 * first, then the cookbook's cover, then the book set aside behind a card job,
 * then what its recipes call it, and only then a generic label. One recipe
 * names its project; several recipe cards go by their date
 * (`datedCardsTitle`), which callers pass in the recipe's place.
 */
export function projectDisplayTitle(
  meta: Pick<ProjectMeta, "projectTitle" | "cover" | "stashedCookbook" | "cookbookMode">,
  firstRecipeTitle?: string,
  extraCount = 0,
): string {
  const explicit = meta.projectTitle?.trim();
  if (explicit) return explicit;
  const cover = meta.cover?.title?.trim() || meta.stashedCookbook?.cover?.title?.trim();
  if (cover) return cover;
  const recipe = firstRecipeTitle?.trim();
  if (recipe) return extraCount > 0 ? `${recipe} + ${extraCount} more` : recipe;
  return meta.cookbookMode ? "Untitled cookbook" : "Recipe cards";
}

/** "Recipe cards Dec 24, 2026", in the cook's own date order. */
export function recipeCardsTitle(at: number): string {
  return `Recipe cards ${new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}`;
}

/** Cards started before this keep going by their first recipe: a project
    someone already knows by a name doesn't change it on its next save. */
export const DATED_CARDS_FROM = Date.UTC(2026, 11, 24);

/**
 * What several recipe cards nobody named are called (Amelia, 2026-12-24): the
 * day the first of them was added, not the first recipe's name, which says
 * nothing about the rest. The day comes from the recipes, so saving again
 * later doesn't move it. Undefined for one recipe, a cookbook, or cards from
 * before `DATED_CARDS_FROM`, which all go by their first recipe.
 */
export function datedCardsTitle(items: readonly Pick<QueueItem, "recipe" | "addedAt">[], cookbookMode: boolean | undefined): string | undefined {
  const added = items.filter((item) => item.recipe).map((item) => item.addedAt);
  if (cookbookMode || added.length < 2) return undefined;
  const started = Math.min(...added);
  return started >= DATED_CARDS_FROM ? recipeCardsTitle(started) : undefined;
}

/**
 * What a project made from another one starts out called (Amelia, 2026-12-23):
 * "Recipe cards from Family Cookbook", or "Cookbook from Holiday Baking". It
 * is an ordinary name from then on, renamed like any other. Undefined when the
 * source has no name of its own: cards nobody named go by their first recipe,
 * and a cookbook isn't "from" one recipe.
 */
export function madeFromTitle(
  source: Pick<ProjectMeta, "projectTitle" | "cover" | "stashedCookbook" | "cookbookMode">,
): string | undefined {
  const name = source.cookbookMode ? source.projectTitle?.trim() || source.cover?.title?.trim() : source.projectTitle?.trim();
  if (!name) return undefined;
  return `${source.cookbookMode ? "Recipe cards" : "Cookbook"} from ${name}`.slice(0, 120).trim();
}

/**
 * What /print calls a project while nobody is signed in (Amelia, 2026-12-21):
 * a name they gave it, or a cookbook's cover title, else "Untitled". Never the
 * first recipe's title: there is no project in Projects yet to be named after
 * it. Signed in, `projectDisplayTitle` names it.
 */
export function signedOutProjectTitle(
  meta: Pick<ProjectMeta, "projectTitle" | "cover" | "stashedCookbook" | "cookbookMode">,
): string {
  const named = projectDisplayTitle(meta);
  return named === "Untitled cookbook" || named === "Recipe cards" ? "Untitled" : named;
}

/**
 * Project meta's state and actions without its effects. `useProjectMeta` is
 * this plus `useProjectMetaLifecycle`; the print page holds the two apart so
 * its provider can run the effects ahead of the page's own
 * (app/print/state/stores.tsx).
 */
export function useProjectMetaState() {
  const [meta, setMeta] = useState<ProjectMeta>(EMPTY_META);
  const [hydrated, setHydrated] = useState(false);
  const metaRef = useRef<ProjectMeta>(EMPTY_META);


  const commit = useCallback((next: ProjectMeta) => {
    metaRef.current = next;
    setMeta(next);
    writeMeta(next);
    noteHistoryCommit("meta", next);
  }, []);

  const update = useCallback(
    (updater: (current: ProjectMeta) => ProjectMeta) => {
      commit(updater(metaRef.current));
    },
    [commit],
  );


  /** Call after computing full `Section[]` (via buildSections) so newly
      auto-assigned items and any implicit first section get persisted. */
  const syncSections = useCallback(
    (sections: Section[]) => {
      const current = metaRef.current;
      const nextSections = syncedSections(current.sections, sections);
      if (nextSections) {
        // Recomputed from the recipes, so it belongs to whatever edit moved them.
        asDerived(() => commit({ ...current, sections: nextSections }));
      }
    },
    [commit],
  );

  const addSection = useCallback(
    (title?: string) => {
      const id = uid();
      update((current) => ({
        ...current,
        sections: [...current.sections, { id, title, showOpener: Boolean(title?.trim()), itemIds: [] }],
      }));
      return id;
    },
    [update],
  );

  const renameSection = useCallback(
    (sectionId: string, title: string | undefined) => {
      update((current) => ({
        ...current,
        sections: current.sections.map((section) =>
          section.id === sectionId ? { ...section, title } : section,
        ),
      }));
    },
    [update],
  );

  /** Sets the opener CARD slot's photo, entirely independent of the facing/art
      page (`setArtPhoto` below) — mirroring `setItemPhotoMode` for recipes.
      `none` clears everything in this slot; `photo` sets the single
      `cardPhotoUrl` (kept if `opts.photoUrl` is omitted) and drops any grid;
      `grid` sets the curated `cardGridImages`. Keeping mode + payload in one
      setter means the persisted mode can never drift out of sync with the
      photo(s) it names. */
  const setCardPhoto = useCallback(
    (
      sectionId: string,
      mode: SlotPhotoMode,
      opts?: { photoUrl?: string; gridImages?: string[] },
    ) => {
      update((current) => ({
        ...current,
        sections: current.sections.map((section) =>
          section.id === sectionId ? sectionWithSlotPhoto(section, "card", mode, opts) : section,
        ),
      }));
    },
    [update],
  );

  /** Sets the facing/art page slot's photo, entirely independent of the
      opener card (`setCardPhoto` above). Same none/photo/grid shape. */
  const setArtPhoto = useCallback(
    (
      sectionId: string,
      mode: SlotPhotoMode,
      opts?: { photoUrl?: string; gridImages?: string[] },
    ) => {
      update((current) => ({
        ...current,
        sections: current.sections.map((section) =>
          section.id === sectionId ? sectionWithSlotPhoto(section, "art", mode, opts) : section,
        ),
      }));
    },
    [update],
  );

  /** The facing page's free-text caption. Alone, it's enough to earn the
      section a facing page — see `Section.artCaption`. */
  const setArtCaption = useCallback(
    (sectionId: string, caption: string | undefined) => {
      update((current) => ({
        ...current,
        sections: current.sections.map((section) =>
          section.id === sectionId ? { ...section, artCaption: caption } : section,
        ),
      }));
    },
    [update],
  );

  /** Chapter-opener description line for a section (cookbook mode).
      `undefined` follows the chapter's recipes (the derived line); `""` is the
      cook having removed it, which prints nothing. The two are not the same, so
      neither is coerced into the other here. */
  const setSectionIntro = useCallback(
    (sectionId: string, intro: string | undefined) => {
      update((current) => ({
        ...current,
        sections: current.sections.map((section) =>
          section.id === sectionId ? { ...section, intro } : section,
        ),
      }));
    },
    [update],
  );

  const updateSection = useCallback(
    (
      sectionId: string,
      patch: Partial<
        Pick<
          ProjectMeta["sections"][number],
          | "title"
          | "titleOverride"
          | "subtitle"
          | "cardPhotoMode"
          | "cardPhotoUrl"
          | "cardGridImages"
          | "cardPhotoPlacement"
          | "artPhotoMode"
          | "artPhotoUrl"
          | "artGridImages"
          | "artCaption"
          | "intro"
          | "showOpener"
          | "numberAsChapter"
        >
      >,
    ) => {
      update((current) => ({
        ...current,
        sections: current.sections.map((section) =>
          section.id === sectionId ? { ...section, ...patch } : section,
        ),
      }));
    },
    [update],
  );

  /** Removes a section, merging its items into a neighbor. Deleting the final
      named section dissolves it back to the implicit ungrouped recipe pool. */
  const deleteSection = useCallback(
    (sectionId: string) => {
      update((current) => deleteSectionFromMeta(current, sectionId));
    },
    [update],
  );

  /** Moves one or more items as a single block — what a drag of a rail
      multi-select commits. Moving the ids one at a time instead would insert
      each against a list still holding its siblings, so a selection dragged
      past its own members would land scattered (see `moveItemsInMeta`). */
  const moveItems = useCallback(
    (itemIds: string[], toSectionId: string, toIndex: number) => {
      update((current) => moveItemsInMeta(current, itemIds, toSectionId, toIndex));
    },
    [update],
  );

  const moveItem = useCallback(
    (itemId: string, toSectionId: string, toIndex: number) => moveItems([itemId], toSectionId, toIndex),
    [moveItems],
  );

  const reorderSections = useCallback(
    (fromIndex: number, toIndex: number) => {
      update((current) => {
        const sections = current.sections.slice();
        const [moved] = sections.splice(fromIndex, 1);
        if (!moved) return current;
        sections.splice(toIndex, 0, moved);
        return { ...current, sections };
      });
    },
    [update],
  );

  const setSectionStructure = useCallback(
    (sections: ProjectMeta["sections"]) => {
      update((current) => ({
        ...current,
        sections: sections.map((section) => ({
          ...section,
          itemIds: [...section.itemIds],
        })),
      }));
    },
    [update],
  );

  const setCover = useCallback(
    (cover: CoverConfig | undefined) => {
      update((current) => ({ ...current, cover }));
    },
    [update],
  );

  const setBackCover = useCallback(
    (backCover: CoverConfig | undefined) => {
      update((current) => ({ ...current, backCover }));
    },
    [update],
  );

  // The optional dedication / front-matter page. Modeled as a CoverConfig (like
  // the back cover — a quiet, template-skinned page) whose `blurb` holds the
  // dedication text; `undefined` means no dedication page.
  const setDedication = useCallback(
    (dedication: CoverConfig | undefined) => {
      update((current) => ({ ...current, dedication }));
    },
    [update],
  );

  const setFrontMatter = useCallback(
    (frontMatter: CookbookFrontMatter | undefined) => {
      update((current) => ({ ...current, frontMatter }));
    },
    [update],
  );

  const setCookbookWelcomeCompleted = useCallback(
    (value: boolean) => {
      update((current) => ({ ...current, cookbookWelcomeCompleted: value }));
    },
    [update],
  );

  // No callers right now — the TOC toggle is gone until a TOC page exists (see
  // `ProjectMeta.tableOfContents`). Left in place as part of this store's
  // surface, alongside the field it writes, so building the feature is a
  // matter of rendering a page rather than re-deriving the state plumbing.
  const setTableOfContents = useCallback(
    (value: boolean) => {
      update((current) => ({ ...current, tableOfContents: value }));
    },
    [update],
  );

  const setSectionDividers = useCallback(
    (value: boolean) => {
      update((current) => ({ ...current, sectionDividers: value }));
    },
    [update],
  );

  /** Changes one element's own style; a property set to `undefined` goes
      back to following the book (see lib/pageLooks.tsx). */
  const setElementStyle = useCallback(
    (page: string, element: string, patch: { [K in keyof ElementStyle]?: ElementStyle[K] | undefined }) => {
      update((current) => ({
        ...current,
        pageLooks: withElementStyle(current.pageLooks, page, element, patch),
      }));
    },
    [update],
  );

  /** Shows or hides one field on every recipe in the book (Recipe details'
      "Show on recipes"). Never touches what a recipe holds. */
  const setFieldShown = useCallback(
    (field: FieldSwitchId, shown: boolean, cookbook: boolean) => {
      update((current) => ({
        ...current,
        fieldSwitches: withFieldShown(current.fieldSwitches, field, shown, cookbook),
      }));
    },
    [update],
  );

  /** Page numbers and the chapter name beside them, together. */
  const setPageFootShown = useCallback(
    (shown: boolean) => {
      update((current) => ({ ...current, fieldSwitches: withPageFootShown(current.fieldSwitches, shown) }));
    },
    [update],
  );

  /** Takes every style off one page at once (Customize theme's Reset clears
      the sizes set for every recipe's parts this way, as one step). */
  const clearPageLook = useCallback(
    (page: string) => {
      update((current) => {
        if (!current.pageLooks?.[page]) return current;
        const next = { ...current.pageLooks };
        delete next[page];
        return { ...current, pageLooks: Object.keys(next).length > 0 ? next : undefined };
      });
    },
    [update],
  );

  /** The book's own word for one heading on every recipe (Recipe design's
      Layout); the default or nothing goes back to each recipe's language. */
  const setBookHeading = useCallback(
    (kind: RecipeHeadingKind, typed: string) => {
      update((current) => ({ ...current, recipeHeadings: withBookHeading(current.recipeHeadings, kind, typed) }));
    },
    [update],
  );
  /** The book's own printed word ("on back", "Serves"...) on every recipe;
      the default or nothing goes back to the default. */
  const setBookWord = useCallback(
    (kind: PrintedWordKind, typed: string) => {
      update((current) => ({ ...current, printedWords: withBookWord(current.printedWords, kind, typed) }));
    },
    [update],
  );
  /** One section heading hidden on every recipe, or brought back. */
  const setBookHeadingShown = useCallback(
    (kind: RecipeHeadingKind, shown: boolean) => {
      update((current) => ({ ...current, recipeHeadings: withBookHeadingShown(current.recipeHeadings, kind, shown) }));
    },
    [update],
  );
  /** Reset layout's part of the book: every recipe's part sizes, section
      headings and printed words back to the defaults (lib/book/layoutReset.ts). */
  const resetBookLayout = useCallback(() => {
    update((current) => {
      const { pageLooks, recipeHeadings, printedWords } = withoutBookLayout({
        themeLayoutCustomized: false,
        pageLooks: current.pageLooks,
        recipeHeadings: current.recipeHeadings,
        printedWords: current.printedWords,
        cardSize: DEFAULT_CARD_SIZE,
        cookbookMode: true,
      });
      return { ...current, pageLooks, recipeHeadings, printedWords };
    });
  }, [update]);
  /** One printed word removed from every recipe, or brought back. */
  const setBookWordShown = useCallback(
    (kind: PrintedWordKind, shown: boolean) => {
      update((current) => ({ ...current, printedWords: withBookWordShown(current.printedWords, kind, shown) }));
    },
    [update],
  );

  const setTocKicker = useCallback(
    (value: string | undefined) => {
      // "" is kept: a cleared label isn't printed. Unset prints the default.
      update((current) => ({ ...current, tocKicker: value }));
    },
    [update],
  );

  const setRailSortMode = useCallback(
    (value: RailSortMode) => {
      // "custom" is the absence of a choice, so it is stored as absence — that
      // keeps a hand-arranged book's document identical to every one saved
      // before this setting existed.
      update((current) => ({ ...current, railSortMode: value === "custom" ? undefined : value }));
    },
    [update],
  );

  /**
   * Remember the source a recipe was just added from.
   *
   * Written on a successful ADD, never on merely selecting a tab: looking to
   * see what is behind Photo is not a decision about how this project gets
   * filled, and a default that moved every time someone glanced at a tab would
   * be worse than one that never moved at all.
   */
  const setLastImportSource = useCallback(
    (value: ImportTab) => {
      // Link is the default, so it is stored as absence — a project filled
      // entirely from links stays byte-identical to one saved before this
      // existed.
      update((current) =>
        current.lastImportSource === (value === "url" ? undefined : value)
          ? current
          : { ...current, lastImportSource: value === "url" ? undefined : value },
      );
    },
    [update],
  );

  const setTocTitle = useCallback(
    (value: string | undefined) => {
      // "" is kept: a cleared heading isn't printed. Unset prints the default.
      update((current) => ({ ...current, tocTitle: value }));
    },
    [update],
  );

  /** Renames the project without touching the cookbook's printed cover.
      Clearing it (empty string) puts the name back to inheriting. */
  const setProjectTitle = useCallback(
    (value: string | undefined) => {
      update((current) => ({ ...current, projectTitle: value?.trim() || undefined }));
    },
    [update],
  );

  const setCookbookMode = useCallback(
    (value: boolean) => {
      update((current) => ({ ...current, cookbookMode: value }));
    },
    [update],
  );

  /** The cookbook's print-format preset (see lib/cookbookPresets.ts). Only the
      physical export geometry changes; the recipe layout engine is untouched. */
  const setCookbookPreset = useCallback(
    (value: CookbookPresetId) => {
      update((current) => ({ ...current, cookbookPreset: value }));
    },
    [update],
  );

  /** Re-enters cookbook mode from a stash saved with the document, restoring
      the cover, chapters, layouts, and every book setting in a single commit.
      Returns false (a no-op) when nothing is stashed, so the caller can fall
      back to scaffolding a fresh book. */
  const restoreCookbook = useCallback(() => {
    if (!metaRef.current.stashedCookbook) return false;
    update((current) => {
      const { stashedCookbook, ...rest } = current;
      return { ...rest, ...stashedCookbook, cookbookMode: true };
    });
    return true;
  }, [update]);

  /** Sets (or, with `undefined`, clears back to the default `full`) a single
      recipe's cookbook page layout. Merges into the existing placement so a
      later heroImageUrl edit doesn't wipe the pageLayout and vice versa. */
  const setItemPlacement = useCallback(
    (itemId: string, placement: RecipePagePlacement | undefined) => {
      update((current) => {
        const next = { ...(current.itemPlacements ?? {}) };
        const merged = { ...next[itemId], ...placement };
        if (!placement || !recipePagePlacementHasValues(merged)) {
          delete next[itemId];
        } else {
          next[itemId] = merged;
        }
        return { ...current, itemPlacements: next };
      });
    },
    [update],
  );

  /** Marks a book as showing only the cook's own photos. See
      `PrintProjectSettings.ownPhotosOnly`. */
  const setOwnPhotosOnly = useCallback(() => {
    update((current) => (current.ownPhotosOnly ? current : { ...current, ownPhotosOnly: true }));
  }, [update]);

  /** See `ProjectMeta.quietTheme`. Only ever turned on, for a book being made. */
  const setQuietTheme = useCallback(() => {
    update((current) => (current.quietTheme ? current : { ...current, quietTheme: true }));
  }, [update]);

  /** Remembers photos the cook uploaded (`PrintProjectSettings.uploadedPhotos`). */
  const addUploadedPhotos = useCallback(
    (urls: string[]) => {
      update((current) => {
        const known = current.uploadedPhotos ?? [];
        const fresh = urls.filter((url) => url && !known.includes(url));
        return fresh.length > 0 ? { ...current, uploadedPhotos: cleanUploadedPhotos([...known, ...fresh]) } : current;
      });
    },
    [update],
  );

  /** See `PrintProjectSettings.websitePhotos`. */
  const setWebsitePhotos = useCallback(
    (value: boolean) => {
      update((current) => ({ ...current, websitePhotos: value || undefined }));
    },
    [update],
  );

  /** Book-wide recipe-photo default (cookbook). See PhotoStyle. */
  const setPhotoStyle = useCallback(
    (value: PhotoStyle) => {
      update((current) => ({ ...current, photoStyle: value }));
    },
    [update],
  );

  /** Book-wide: an in-page photo across the top of the page, or beside the
      title. See `ProjectMeta.photoAbove`. */
  const setPhotoAbove = useCallback(
    (value: boolean) => {
      update((current) => ({ ...current, photoAbove: value || undefined }));
    },
    [update],
  );

  /** Drops every per-recipe photo PLACEMENT override (pageLayout + showPhoto) so
      all recipes fall back to the book-wide `photoStyle` — used when the cook
      picks a book-wide Photos option, which should override individual choices.
      A recipe's custom facing photo + focal point (heroImageUrl/heroFocus*) are
      kept, so a hand-picked full-page image survives the reset. */
  /** Drops every opener's explicit photo placement, on BOTH slots, so chapter
      openers fall back to following the book (see `resolveCardPhotoMode` /
      `resolveArtPhotoMode`). The art itself — a chosen photo, a curated
      collage — is KEPT on both, so the new placement uses it straight away
      and switching back restores exactly what was there. */
  const clearSectionPhotoModes = useCallback(() => {
    update((current) => {
      if (!current.sections.some((section) => section.cardPhotoMode || section.artPhotoMode)) {
        return current;
      }
      return {
        ...current,
        sections: current.sections.map((section) => {
          if (!section.cardPhotoMode && !section.artPhotoMode) return section;
          const next = { ...section };
          delete next.cardPhotoMode;
          delete next.artPhotoMode;
          return next;
        }),
      };
    });
  }, [update]);

  const clearItemPhotoOverrides = useCallback(() => {
    update((current) => {
      const placements = current.itemPlacements;
      if (!placements || Object.keys(placements).length === 0) return current;
      const next: Record<string, RecipePagePlacement> = {};
      for (const [id, placement] of Object.entries(placements)) {
        const kept: RecipePagePlacement = {};
        if (placement.heroImageUrl !== undefined) kept.heroImageUrl = placement.heroImageUrl;
        if (placement.heroFocusX !== undefined) kept.heroFocusX = placement.heroFocusX;
        if (placement.heroFocusY !== undefined) kept.heroFocusY = placement.heroFocusY;
        if (placement.heroZoom !== undefined) kept.heroZoom = placement.heroZoom;
        if (placement.heroCropFor !== undefined) kept.heroCropFor = placement.heroCropFor;
        // The link override is not a photo placement either. Picking a book-wide
        // Photos option must not quietly turn one recipe's link back on or off.
        if (placement.showSourceUrl !== undefined) kept.showSourceUrl = placement.showSourceUrl;
        // The photos this recipe has worn before, which are not a PLACEMENT at
        // all — they are the picker's "put the old one back" list, and the only
        // record that an imported photo replaced by an upload ever existed.
        // Dropping them here meant choosing a book-wide Photos option quietly
        // threw away every photo anyone had swapped out.
        if (placement.photoHistory?.length) kept.photoHistory = placement.photoHistory;
        // The photo itself, in a book of the cook's own photos. A book-wide
        // Photos choice says where photos go, not which ones.
        if (placement.photoUrl !== undefined) kept.photoUrl = placement.photoUrl;
        if (recipePagePlacementHasValues(kept)) next[id] = kept;
      }
      return { ...current, itemPlacements: next };
    });
  }, [update]);

  /** Drops every per-recipe link override so the whole book follows the book-wide
      "Recipe link" setting again -- the link's counterpart to
      `clearItemPhotoOverrides`, used when that setting is toggled. Nothing else
      in a placement is touched. */
  const clearItemLinkOverrides = useCallback(() => {
    update((current) => {
      const placements = current.itemPlacements;
      if (!placements || !Object.values(placements).some((p) => p.showSourceUrl !== undefined)) {
        return current;
      }
      const next: Record<string, RecipePagePlacement> = {};
      for (const [id, placement] of Object.entries(placements)) {
        const { showSourceUrl: _dropped, ...rest } = placement;
        if (recipePagePlacementHasValues(rest)) next[id] = rest;
      }
      return { ...current, itemPlacements: next };
    });
  }, [update]);

  /**
   * Starts a genuinely new project: fresh id, no cookbook, no sections, no stash.
   *
   * Clearing the recipe list used to leave the project IDENTITY in place, and
   * the identity is what autosave writes to. So emptying the queue and adding
   * different recipes did not start something new — it replaced the contents of
   * the saved cookbook the id still pointed at, with no prompt and no undo. It
   * is also why there was no way to make a SECOND cookbook: the only entry point
   * returned you to the one that id already owned.
   *
   * Nothing saved is destroyed. The previous project keeps its own id, its own
   * document, and its own purchase, and stays in the library — this just stops
   * pointing at it.
   *
   * It carries no recipes across, and that matters beyond tidiness: imports
   * into a cookbook don't use the free card import allowance, so a new card
   * project seeded from a book's recipes would hand them out uncounted. Any
   * future "start from these recipes" must charge them as card imports
   * (docs/import-meter-plan.md, section 1.3).
   */
  const startNewProject = useCallback(
    (options: {
      cookbook?: boolean;
      cardsFromCookbook?: boolean;
      /** What it starts out called (`madeFromTitle`). */
      title?: string;
      fieldSwitches?: FieldSwitches;
      fillFrom?: { projectId: string | null; waitingIds: string[]; linked: boolean };
    } = {}) => {
      resetHistory();
      commit({
        ...EMPTY_META,
        projectId: uid(),
        cardsFromCookbook: options.cardsFromCookbook || undefined,
        projectTitle: options.title,
        fieldSwitches: options.fieldSwitches,
        bookFromCards: options.fillFrom ? true : undefined,
        ...(options.fillFrom?.projectId && options.fillFrom.waitingIds.length > 0
          ? {
              fillFromProjectId: options.fillFrom.projectId,
              fillFromLinked: options.fillFrom.linked,
              fillFromItemIds: options.fillFrom.waitingIds,
            }
          : {}),
        cookbookIntent: options.cookbook || undefined,
        cookbookBornFresh: options.cookbook || undefined,
        // A new book starts its optional lines with sample text (see the field).
        optionalLinesExplicit: true,
        sampleLines: true,
        quietTheme: true,
        // Whether the cookbook pitch has been seen is a fact about the PERSON,
        // not the project. Resetting it per project would re-pitch the product
        // to someone already on their second book.
        cookbookWelcomeCompleted: metaRef.current.cookbookWelcomeCompleted,
      });
    },
    [commit],
  );

  /** Clears "the rest of these recipes wait in that card project" once they
      have been added (see `ProjectMeta.fillFromProjectId`). */
  const clearFillFrom = useCallback(
    () => {
      withoutHistory(() =>
        update((current) =>
          current.fillFromProjectId || current.fillFromItemIds
            ? { ...current, fillFromProjectId: undefined, fillFromLinked: undefined, fillFromItemIds: undefined }
            : current,
        ),
      );
    },
    [update],
  );

  /** Consumes the "make this a cookbook" choice carried from the library, so it
      fires exactly once and a later visit doesn't re-scaffold. True only for
      the caller that took it, read from the current value rather than a
      render's: opening the project and the print page's effect both ask, and
      when both did before a re-render the book was built twice and its
      welcome opened again after the cook closed it (2026-12-22). */
  const clearCookbookIntent = useCallback((): boolean => {
    if (!metaRef.current.cookbookIntent) return false;
    update((current) => ({ ...current, cookbookIntent: undefined }));
    return true;
  }, [update]);

  /** Replaces session metadata after a saved account project is verified. */
  /** After a save lands: the local photo URLs it uploaded, swapped for their
      Storage URLs, so the next save has nothing left to upload. */
  const adoptUploadedPhotoUrls = useCallback(
    (uploaded: ReadonlyMap<string, string>) => {
      if (uploaded.size === 0) return;
      withoutHistory(() => update((current) => withRevivedUrls(current, uploaded)));
    },
    [update],
  );

  const replaceMeta = useCallback(
    (next: ProjectMeta) => {
      resetHistory();
      commit(normalizeProjectMeta(next));
    },
    [commit],
  );

  /** Undo and redo's way in (lib/editHistory): the plain commit, so a step
      persists and autosaves like the edit it reverses. */
  const getMeta = useCallback(() => metaRef.current, []);

  /** Updates save identity without replacing newer edits made while an async
      save was in flight. */
  const setProjectId = useCallback(
    (projectId: string) => {
      update((current) => (current.projectId === projectId ? current : { ...current, projectId }));
    },
    [update],
  );

  /** Per-recipe override of how ONE recipe shows its photo, using the same three
      options as the book-wide `photoStyle`: `none` (no photo), `card` (a header
      photo), `full` (a full-page facing photo / image-spread). Stored explicitly
      as a placement so it overrides the book default; the caller clears the
      placement (setItemPlacement with `undefined`) to fall back to the book. */
  const setItemPhotoMode = useCallback(
    (itemId: string, mode: PhotoStyle, heroImageUrl?: string) => {
      update((current) => ({
        ...current,
        itemPlacements: {
          ...(current.itemPlacements ?? {}),
          [itemId]: placementWithPhotoMode(current.itemPlacements?.[itemId], mode, heroImageUrl),
        },
      }));
    },
    [update],
  );

  const projectMeta = {
    meta,
    hydrated,
    syncSections,
    addSection,
    renameSection,
    setCardPhoto,
    setArtPhoto,
    setArtCaption,
    setSectionIntro,
    updateSection,
    deleteSection,
    moveItem,
    moveItems,
    reorderSections,
    setSectionStructure,
    setCover,
    setBackCover,
    setDedication,
    setFrontMatter,
    setCookbookWelcomeCompleted,
    setTableOfContents,
    setTocKicker,
    setElementStyle,
    setFieldShown,
    setPageFootShown,
    clearPageLook,
    setBookHeading,
    setBookWord,
    setBookWordShown,
    resetBookLayout,
    setBookHeadingShown,
    setRailSortMode,
    setLastImportSource,
    setTocTitle,
    setProjectTitle,
    setSectionDividers,
    setCookbookMode,
    setCookbookPreset,
    restoreCookbook,
    setItemPlacement,
    setItemPhotoMode,
    clearItemPhotoOverrides,
    clearItemLinkOverrides,
    clearSectionPhotoModes,
    setPhotoStyle,
    setPhotoAbove,
    setWebsitePhotos,
    setOwnPhotosOnly,
    addUploadedPhotos,
    setQuietTheme,
    startNewProject,
    clearCookbookIntent,
    clearFillFrom,
    replaceMeta,
    getMeta,
    restoreMeta: commit,
    adoptUploadedPhotoUrls,
    setProjectId,
  };
  const lifecycle = { metaRef, setMeta, setHydrated, hydrated, meta, update };
  return [projectMeta, lifecycle] as const;
}

type ProjectMetaLifecycle = ReturnType<typeof useProjectMetaState>[1];

/** Project meta's three effects, unchanged and in their order: hydrate from
    session storage once, flush coalesced writes when the tab goes away, and
    revive signed-out photos' `blob:` URLs. */
export function useProjectMetaLifecycle({ metaRef, setMeta, setHydrated, hydrated, meta, update }: ProjectMetaLifecycle) {
  useEffect(() => {
    const initial = readMeta();
    metaRef.current = initial;
    setMeta(initial);
    writeMeta(initial);
    setHydrated(true);
    // Mount only: the ref and setters are stable.
  }, [metaRef, setMeta, setHydrated]);

  // Meta writes are coalesced (see `META_PERSIST_DEBOUNCE_MS`), so the last few
  // hundred milliseconds of edits can still be in memory when the tab goes
  // away. `pagehide` is the reliable teardown signal (close, navigation, and
  // mobile bfcache freeze); `visibilitychange` → hidden covers backgrounding the
  // app, which on mobile is often the last callback before the page is
  // discarded. Same pair the print page uses to flush its Firestore save — this
  // one protects the local recovery mirror, which is the safety net underneath it.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushMetaWrites();
    };
    window.addEventListener("pagehide", flushMetaWrites);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flushMetaWrites);
      document.removeEventListener("visibilitychange", onVisibility);
      // Unmounting is itself a teardown — don't strand a pending write.
      flushMetaWrites();
    };
  }, []);

  // A photo picked while signed out is a `blob:` URL (see `putPickedPhoto`),
  // and it dies with the document that minted it. Whenever meta arrives
  // holding one from an earlier document (a reload, a phone sign-in redirect,
  // a book reopened from the shelf), swap in a fresh URL for the same bytes.
  useEffect(() => {
    if (!hydrated) return;
    const urls = blobUrlsIn(meta);
    if (urls.length === 0) return;
    let alive = true;
    void reviveLocalPhotoUrls(urls).then((revived) => {
      if (!alive || revived.size === 0) return;
      withoutHistory(() => update((current) => withRevivedUrls(current, revived)));
    });
    return () => {
      alive = false;
    };
  }, [hydrated, meta, update]);
}

export function useProjectMeta() {
  const [projectMeta, lifecycle] = useProjectMetaState();
  useProjectMetaLifecycle(lifecycle);
  return projectMeta;
}
