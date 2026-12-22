"use client";

import { isBookPage } from "@/lib/bookPages";
import { recipeLayout } from "@/lib/recipeLayoutChoice";
import type { BookPageContent } from "@/types/recipe";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePromoCredit } from "@/lib/promoCredit";
import {
  assembleSpreads,
  getRecipeFaces,
  planCookbookSection,
  recipeNeedsBackSide,
  type BookPageKind,
  type CookbookPlanItem,
  type RecipeFace,
} from "@/lib/recipeCardLayout";
import {
  defaultSectionGridImages,
  resolveCardPhotoMode,
  resolveArtPhotoMode,
  sectionHasArtPage,
  sectionDisplayTitle,
  type PhotoStyle,
} from "@/lib/project";
import { paginateTocEntries } from "@/lib/tocPagination";
import { withLiveRecipes } from "@/lib/liveSheetContent";
import { chapterRecipeTitles } from "@/lib/chapterIntro";
import { recipeLinkOn } from "@/lib/recipeLink";
import { DEFAULT_FONT_SCALE, type FontScale } from "@/lib/fontScale";
import {
  ElementPageProvider,
  elementScale,
  pageElements,
  pageStylesKey,
  recipeBudgetScale,
  recipeFloorScale,
  recipePageAddress,
  recipeTextSizes,
  type PageLooks,
} from "@/lib/pageLooks";
import { DEFAULT_PHOTO_SCALE, type PhotoScale } from "@/lib/photoScale";
import { DEFAULT_ART_SCALE, type ArtScale } from "@/lib/artScale";
import {
  getCookbookPreset,
  presetCardHeightIn,
  presetCardVars,
} from "@/lib/cookbookPresets";
import { heroCrop, sectionsWithBookPhotos } from "@/lib/bookPhotos";
import { RecipeFaceMeasurer } from "@/components/RecipeFaceMeasurer";
import { noteBookLayout } from "@/lib/perfTelemetry";
import { persistedFaces, persistFaces } from "@/lib/persistedFaces";
import { fieldsKey, tailFields, type FieldSwitches } from "@/lib/recipeFields";
import { fontsKey, type ThemeFont } from "@/lib/themeFonts";
import type {
  CookbookPresetId,
  CoverConfig,
  PrintCardSize,
  QueueItem,
  Recipe,
  RecipePageLayout,
  RecipePagePlacement,
  RecipePrintTemplate,
  Section,
  SlotPhotoMode,
} from "@/types/recipe";

// Every physical sheet holds exactly one recipe-card slot, for every card
// size: a letter card is the size of the page, and a 6x4 card gets its own
// precut sheet rather than sharing one with another card.
const SLOTS_PER_SHEET = 1;

// How many recipes may be measured concurrently. Each mounted `RecipeFaceMeasurer`
// runs its own off-screen card tree and a settle loop that forces layout reads;
// mounting all of a large cookbook's recipes at once floods the main thread with
// hidden measurement DOM and (historically) starved React's passive-effect flush
// so the probes never ran — the exact failure the harness documents and works
// around with a sliding window. Only the first N unsettled recipes mount; each
// drops out of the pool as it settles (its measured faces become non-null),
// which pulls the next one in — the window advances itself with no cursor. Small
// books (≤ N recipes) are unaffected. Mirrors the harness's `BATCH_SIZE`
// rationale, sized down for a live page so the rest of the UI stays responsive
// during a cold load rather than tuned purely for sweep throughput.
const MEASURE_WINDOW_SIZE = 8;

/** The `sheets` value while a measurement pass is still running. A single
    shared array rather than a fresh `[]`, so the memos derived from it keep
    their identities and skip too — see the gate in `sheets`. */
const NO_SHEETS_YET: PageSheet[] = [];

// Measured faces are addressed by EVERY input that changes a card's rendered
// height, not just the recipe and size. This used to be `id::size` alone, with
// the other inputs stored alongside the entry and compared on read — so a
// mismatch threw the result away and the next measurement overwrote the same
// slot. That made the cache exactly one configuration deep: switching theme, or
// the Photos control, or the recipe link, re-measured the entire book, and
// switching back re-measured it again rather than reading the result computed
// seconds earlier. Folding the discriminators into the key means each
// configuration keeps its own entry and a return trip is free.
//
// `cookbookMode` belongs here for a second reason: it genuinely changes the
// card (the source link moves into the header and the footer is dropped, see
// RecipeCardFace), so faces measured in card mode do not describe the same card
// in book mode. The old comparison never checked it at all, so entering a
// cookbook could reuse card-mode faces — a stale height feeding the layout,
// which is the clipping class this whole system exists to prevent.
function faceKey(
  id: string,
  size: PrintCardSize,
  template: RecipePrintTemplate,
  hasPhoto: boolean,
  sourceUrlOn: boolean,
  cookbookMode: boolean,
  // The page a cookbook recipe is measured against is its format's sheet
  // (`presetCardDims`), so a face measured for US Letter doesn't describe the
  // same recipe on Hardcover 8x10 (H3). Empty outside cookbook pages.
  pageFormat: string,
  // The website's blurb is part of the note or it is not, and a note is the
  // tallest thing on a card after the photo. A face measured with the box
  // ticked describes a different card from one measured without it, so the two
  // must never share an entry — that is the stale-height clipping this cache
  // exists to prevent.
  descriptionOn: boolean,
  // A Pro card on a free theme drops the brand line and the space it held
  // (`.recipe-print-page--pro` in print.css), so it is a taller canvas for
  // the same recipe and must not reuse a face measured with the line.
  brandHidden: boolean,
  // The promo line (lib/promoCredit.tsx) holds footer room on the faces it
  // prints on.
  promoCredit: boolean,
  // The cook's text size: bigger type is a taller recipe on the same card.
  fontScale: FontScale,
  // The cook's photo size: a bigger header photo leaves the recipe less room.
  photoScale: PhotoScale,
  // This recipe's own element styles (lib/pageLooks.tsx): Biggest steps
  // are a taller recipe too.
  stylesKey: string,
  // The theme's field switches (lib/recipeFields.ts): a description, a
  // byline or notes at the foot make a different page.
  fieldsKey: string,
): string {
  return `${id}::${size}::${template}::${hasPhoto ? 1 : 0}::${sourceUrlOn ? 1 : 0}::${cookbookMode ? 1 : 0}::${pageFormat}::${descriptionOn ? 1 : 0}::${brandHidden ? 1 : 0}::${promoCredit ? 1 : 0}::${fontScale}::${photoScale}::${stylesKey}::${fieldsKey}`;
}

// Ceiling on retained measurements, evicted oldest-first. Entries are cheap —
// each holds a recipe reference and arrays of references into that recipe's own
// ingredient/step objects, not copies — and a real session visits a handful of
// configurations, so this never binds in practice. It exists so a cache whose
// keys are driven by user actions can't grow without limit across a long
// editing session. An evicted entry simply re-measures, which is what would
// have happened on every switch before this cache existed.
const MAX_MEASURED_FACE_ENTRIES = 2000;

function withMeasuredFace<T>(current: Record<string, T>, key: string, entry: T): Record<string, T> {
  const next = { ...current, [key]: entry };
  const keys = Object.keys(next);
  if (keys.length <= MAX_MEASURED_FACE_ENTRIES) return next;
  // Object key order is insertion order for string keys, so the head is the
  // oldest. Re-inserting an existing key keeps its original position, which is
  // fine here: what matters is bounding the map, not perfect recency.
  for (const stale of keys.slice(0, keys.length - MAX_MEASURED_FACE_ENTRIES)) {
    delete next[stale];
  }
  return next;
}

// One card-sized slot on a physical sheet: a recipe's front (and, once it's
// paired up during the back pass below, its back/continuation). `null` means
// the slot is unused — the sheet ran out of recipes before filling every slot.
export interface RecipeSheetSlot {
  kind: "recipe";
  recipeId: string;
  recipe: Recipe;
  label: string;
  front: RecipeFace;
  back: RecipeFace | null;
  hasBack: boolean;
  isContinuation: boolean;
  queueIndex: number;
  /** Which turn this recipe takes in a theme that varies by turn (Supper's
      utensil, Poster's colour). In a cookbook it is the chapter number, so a
      chapter's recipes all match and the next chapter takes the next turn,
      the first chapter (and any recipes before it) on turn 0. Absent on plain recipe
      cards, which take turns recipe by recipe (`queueIndex`). */
  styleIndex?: number;
  /** The fully-resolved "show this card's header photo" decision (book-wide
      default + per-page override + whether a photo exists + image-spread
      suppression). The renderer uses this directly, so measurement and render
      can't disagree on the card's height. */
  showPhoto: boolean;
  /** The fully-resolved "show this card's source link" decision (book-wide
      setting + this recipe's own override -- see `recipeLinkOn`). Carried on
      the slot for the same reason as `showPhoto`: the renderer draws exactly
      what was measured. */
  showSourceUrl: boolean;
  /** Suppress the card's own header photo — set for an `image-spread` recipe,
      whose photo already fills the facing page, so it isn't shown twice. */
  hidePhoto?: boolean;
  /** The photo goes across the top of the page instead of beside the title
      (see `photoAboveFor`). Measured the same way, so it can't clip. */
  photoAbove?: boolean;
}

// Section dividers and covers are always alone on their own sheet.
export interface DividerSheetSlot {
  kind: "divider";
  id: string;
  /** The section's real name — feeds the TOC, running header and chapter
      numbering. Never blank on a named section. */
  title: string;
  /** What actually prints on the opener page. Usually equals `title`; can
      diverge to empty when the cook has hidden it there (see
      `Section.titleOverride`) without touching the section's real name. */
  displayTitle: string;
  recipeTitles: string[];
  /** 1-based chapter ordinal among the sections that get an opener. */
  chapterNumber: number;
  showChapterNumber?: boolean;
  /** Chapter-opener photo/intro (cookbook mode); undefined = none. */
  subtitle?: string;
  /** The opener CARD's own photo slot — independent of the facing/art page's
      (`SectionPhotoSheetSlot` below). */
  cardPhotoMode: SlotPhotoMode;
  cardPhotoUrl?: string;
  cardGridImages?: string[];
  /** In page or filling the page (`Section.cardPhotoPlacement`). */
  cardPhotoPlacement?: "card" | "background";
  intro?: string;
}

// The full-page photo (or curated grid) that FACES a section opener — the
// section-level counterpart to an image-spread recipe's `ImageSheetSlot`.
// Emitted right after its divider sheet; single-sided, carries a folio but shows
// none, and pairs with the opener into one spread (see `assembleSpreads`).
export interface SectionPhotoSheetSlot {
  kind: "section-photo";
  /** The section this photo page belongs to — shared with the divider slot's id
      so the two group adjacently in the navigator. */
  sectionId: string;
  title: string;
  mode: SlotPhotoMode;
  /** `photo` mode: the single full-bleed photo. */
  photoUrl?: string;
  /** `grid` mode: the curated collage photos (already resolved / auto-filled). */
  gridImages?: string[];
  /** Free-text caption. On its own (no photo, `mode: "none"`) it's still what
      earns this section a facing page — see `hasFacing` at the emission site. */
  caption?: string;
}

export interface CoverSheetSlot {
  kind: "cover";
  id: string;
  cover: CoverConfig;
  /** `dedication` is a cover-like front-matter page after the front cover. */
  side: "front" | "back" | "dedication";
}

// One line in the table of contents: a chapter heading or a recipe under it,
// each with the printed page it lands on.
export interface TocEntry {
  kind: "chapter" | "recipe";
  title: string;
  pageNumber?: number;
  chapterNumber?: number;
  /** A chapter heading repeated at the top of a contents page because its
      recipes ran over from the page before — "Desserts (continued)". Carries
      the chapter's own page number; see lib/tocPagination.ts. */
  continued?: boolean;
}

export interface TocSheetSlot {
  kind: "toc";
  id: string;
  entries: TocEntry[];
  /** A contents page after the first: it carries a small "continued" kicker
      instead of repeating the heading, and its list picks up where the previous
      page ran out of room (see lib/tocPagination.ts). */
  continued?: boolean;
}

// The full-bleed facing photo of an `image-spread` recipe (cookbook mode).
// Alone on its own letter page, immediately before the recipe's card page.
export interface ImageSheetSlot {
  kind: "image";
  /** The recipe this photo belongs to — id shared with the recipe slot so the
      two group adjacently in the navigator. */
  recipeId: string;
  label: string;
  imageUrl: string;
  /** Object-position focal point (0–100%) for the full-bleed crop; undefined =
      centered. Carried on the slot so print/preview and the measurer all render
      the same crop the cook set. */
  focusX?: number;
  focusY?: number;
  /** Zoom past the cover fit, about that focal point. 1/undefined = no zoom. */
  zoom?: number;
  queueIndex: number;
}

/** `sheets`, in the coarser terms `assembleSpreads` reasons in. */
function bookPageKindOf(sheet: PageSheet): BookPageKind {
  if (sheet.layoutKind === "section-photo") return "section-photo";
  if (sheet.layoutKind === "image") return "image-photo";
  const slot = sheet.slots.find((candidate): candidate is SheetSlot => candidate !== null);
  if (slot?.kind === "cover") {
    if (slot.side === "back") return "back";
    if (slot.side === "dedication") return "dedication";
    return "cover";
  }
  if (slot?.kind === "divider") return "chapter";
  if (slot?.kind === "toc") return "toc";
  if (slot?.kind === "blank" && slot.pairsAs === "toc") return "toc";
  return "content";
}

/**
 * Turns every spread gap `assembleSpreads` (the deck's own two-page "book
 * view", unchanged) would draw into a real blank page, mutating `sheets` in
 * place.
 *
 * assembleSpreads won't split an atomic pair apart to keep pace with
 * whatever came before it — a recipe beside its own full-page photo, a
 * chapter beside its facing art, a contents block that runs long. It orphans
 * the single page ahead of the pair instead, and the deck draws an empty box
 * for the missing half. That's the right call for the PREVIEW, which only
 * has to look correct — but the export used to just print one page per sheet
 * in order, nothing there, so the file disagreed with the book on screen: a
 * recipe alone on its own page with a blank drawn beside it printed with
 * nothing after it at all.
 *
 * This reruns assembleSpreads on the sheets actually being built — not a
 * second, parallel rule that could drift from the deck's own — and closes
 * every orphan it finds, except the very last one: a lone page ending the
 * book has nothing left to protect, and a printed blank final page is the
 * bug this used to have in the other direction (see the `trailing` handling
 * in PrintDeck). Recomputed from scratch each pass rather than tracked
 * through the splice, so an insertion can never read a stale index —
 * book-sized inputs make the O(pages²) worst case irrelevant.
 */
export function closeSpreadGaps(sheets: PageSheet[]): void {
  let guard = sheets.length;
  while (guard > 0) {
    guard -= 1;
    const gapSpreads = assembleSpreads(sheets.map(bookPageKindOf));
    const gapIndex = gapSpreads.findIndex(
      (spread, index) =>
        (spread.single && spread.left === null && spread.right === null) ||
        (!spread.single && spread.right === null && index < gapSpreads.length - 1),
    );
    if (gapIndex === -1) return;
    const gap = gapSpreads[gapIndex];
    // An empty page 1 (see assembleSpreads) goes in front of the pair that
    // could not start there; every other gap goes after the page it orphaned.
    const orphanIndex = gap.single ? null : gap.left;
    const insertAt = gap.single ? (gapSpreads[gapIndex + 1]?.left ?? 0) : (gap.left ?? -1) + 1;
    // Only the contents' own exclusive pairing needs this (see BlankSheetSlot);
    // every other orphan pairs with any right-hand page under the default rule.
    const pairsAs = orphanIndex !== null && bookPageKindOf(sheets[orphanIndex]) === "toc"
      ? ("toc" as const)
      : undefined;
    sheets.splice(insertAt, 0, {
      id: `sheet-gap-blank-${insertAt}`,
      slots: [{ kind: "blank", id: `gap-blank-${insertAt}`, pairsAs }],
      backGroupNeeded: false,
    });
  }
}

/**
 * Why the blank leaf at `index` is there, in a line the preview shows on it
 * (never printed). An empty page with no explanation reads as a bug.
 *
 * Read from the page after it, because that is the page each blank exists
 * for: closeSpreadGaps only ever adds one to move what follows onto a
 * left-hand page.
 */
export function blankPageReason(sheets: PageSheet[], index: number): string {
  if (sheets[index - 1]?.slots.some((slot) => slot?.kind === "toc")) {
    return "Prints blank so nothing sits beside the contents.";
  }
  if (sheets[index + 1]?.layoutKind === "image") return "Prints blank so the photo sits beside its recipe.";
  if (sheets[index + 2]?.layoutKind === "section-photo") {
    return "Prints blank so the chapter sits beside its photo.";
  }
  return "Prints blank so the next two pages sit side by side.";
}

/**
 * A deliberately empty leaf, there so a pair of pages lies open together.
 *
 * Not decoration and not a mistake: page 1 is on the RIGHT, because a print
 * service cannot print the inside of a cover, and every spread after it pairs
 * (2,3), (4,5) and so on. A recipe beside its own photo, or a chapter beside
 * its art, has to start on an even page, and closeSpreadGaps adds one of these
 * wherever it would not.
 */
export interface BlankSheetSlot {
  kind: "blank";
  id: string;
  /** What this blank counts as for assembleSpreads' own pairing rules (see
      closeSpreadGaps) — not what it looks like. A blank closing a gap next
      to an orphaned contents page has to read as "toc" too, because
      assembleSpreads only pairs a contents page with ANOTHER contents page;
      a blank that reads as generic content would leave it orphaned again
      and cascade into inserting one blank after another. Every other gap
      (a recipe or chapter orphaned ahead of a facing-photo pair) has no such
      exclusivity — the default pairing rule takes any right-hand page — so
      this stays absent there. */
  pairsAs?: "toc";
  /** A blank page the cook added (lib/bookPages), not one closing a gap: it
      is theirs, so it is listed, can be deleted, carries a page number, and
      reads as an ordinary page to the spread rules. */
  pageId?: string;
  /** What the cook has put on that page; empty, it prints as a blank page in
      the book's theme. */
  pageContent?: BookPageContent;
}

export type SheetSlot =
  | RecipeSheetSlot
  | DividerSheetSlot
  | SectionPhotoSheetSlot
  | CoverSheetSlot
  | TocSheetSlot
  | BlankSheetSlot
  | ImageSheetSlot;

// One two-page spread in the cookbook "book view": `left`/`right` are indices
// into `sheets` (null = a blank filler page); `single` marks a standalone
// cover/back-cover shown as one centered page. See `assembleSpreads`.
export interface DeckSpread {
  left: number | null;
  right: number | null;
  single: boolean;
}

// One physical sheet of paper that will actually come out of the printer.
// Every sheet has exactly one slot — the card is the page, for every size —
// kept as a single-element array rather than a bare field so the rest of
// this module (and its callers) can still iterate/index it uniformly.
// `backGroupNeeded` covers both cases where a back side must print: real
// back content in the slot, or (for duplex jobs) a fully blank back so a
// later sheet's front doesn't land on this sheet's back.
export interface PageSheet {
  id: string;
  slots: (SheetSlot | null)[];
  backGroupNeeded: boolean;
  /** Printed page number (cookbook mode); undefined on cover/TOC pages, which
      carry no folio. */
  pageNumber?: number;
  /** Running header text for this page (book title / chapter name). */
  runningHeader?: string;
  /** Per-recipe page layout (cookbook mode). `undefined`/`full` renders one
      card per sheet; `image` is a full-bleed facing photo page (image-spread),
      and `section-photo` is a section opener's facing full-page/grid photo —
      both single-sided (never get a duplex back) and folio-consuming. */
  layoutKind?: "image" | "section-photo";
}

// The unit the on-screen navigator (rail + deck) browses by: one face at a
// time. Several `NavItem`s can point at the same sheet/slotIndex for a
// recipe's continuation pages — that's what lets a recipe's later faces still
// browse and flip independently on screen.
export interface NavItem {
  kind: "recipe" | "divider" | "cover" | "toc" | "image" | "section-photo" | "blank";
  /** The underlying recipe/divider/cover id — named `recipeId` for recipes so
      existing lookups by id keep working unchanged. */
  recipeId: string;
  sheetIndex: number;
  slotIndex: number;
  label: string;
  pageLabel: string;
  flip: boolean;
  /** This face continues the one before it rather than starting something new
      (a contents page that ran long). Chrome that edits the page's own heading
      belongs on the first face only. */
  continued?: boolean;
}

interface UsePrintSheetsOptions {
  /** Preferred input: section-grouped items, in the order they should print.
      `items` is accepted for back-compat and is treated as a single
      untitled section — existing single/multi-recipe callers don't need to
      change to keep working exactly as before. */
  sections?: Section[];
  items?: QueueItem[] | null;
  cover?: CoverConfig;
  backCover?: CoverConfig;
  /** Optional dedication / front-matter page, placed after the front cover and
      before the table of contents. A cover-like page whose `blurb` is the text. */
  dedication?: CoverConfig;
  /** Cookbook mode: emit a table-of-contents page after the cover, and page
      numbers + running headers on the body pages. */
  tableOfContents?: boolean;
  /** Book title for the running header / TOC (falls back to the cover title). */
  bookTitle?: string;
  /** Cookbook mode: enables per-recipe page layouts (`full`/`image-spread`).
      Off (plain card printing) ignores `itemPlacements` entirely and every
      recipe prints one-card-per-sheet exactly as before. */
  cookbookMode?: boolean;
  /** Per-recipe page layout, keyed by `QueueItem.id` (cookbook mode only). */
  itemPlacements?: Record<string, RecipePagePlacement>;
  /** Book-wide "Full page" photo default (cookbook): every recipe with an image
      defaults to a full-page image spread unless its own placement overrides. */
  defaultFullPage?: boolean;
  /** The book shows only photos the cook added, never a recipe's imported
      image (see lib/bookPhotos.ts). A recipe with no photo yet shows none,
      the same as in any other book. */
  ownPhotosOnly?: boolean;
  /** With `ownPhotosOnly`, also show photos recipes imported from websites. */
  websitePhotos?: boolean;
  /** The book-wide Photos choice itself (cookbook). Chapter openers with no
      placement of their own follow it — see `resolveCardPhotoMode` /
      `resolveArtPhotoMode`. */
  photoStyle?: PhotoStyle;
  /** The book-wide `ProjectMeta.photoAbove`. */
  photoAbove?: boolean;
  cardSize: PrintCardSize;
  doubleSided: boolean;
  photosOn: boolean;
  /** The book-wide "Recipe link" default. A cookbook recipe's own placement
      can override it -- see `linkOnFor`. */
  sourceUrlOn: boolean;
  descriptionOn: boolean;
  /** Pro: no "Printed with RecipePrinter" line, and no space held for it. */
  brandHidden?: boolean;
  template: RecipePrintTemplate;
  /** The cook's text size (lib/fontScale.ts), applied to every recipe page. */
  fontScale?: FontScale;
  /** Single elements' own styles (lib/pageLooks.tsx). */
  pageLooks?: PageLooks;
  /** The cook's photo size (lib/photoScale.ts), on every recipe page's photo. */
  photoScale?: PhotoScale;
  /** Customize theme's Stacked layout (lib/themeLooks.ts): ingredients above
      the steps on every recipe, never side by side. */
  stacked?: boolean;
  /** Customize theme's Side by side layout (lib/themeLooks.ts): ingredients
      beside the steps on every recipe, carried on to the next page. */
  sideBySide?: boolean;
  /** The theme's field switches (lib/recipeFields.ts). */
  fieldSwitches?: FieldSwitches;
  /** The cook's fonts in place of the theme's (lib/themeFonts.ts). The page
      root carries them; here they only key the measurements, since other
      fonts break lines elsewhere. */
  titleFont?: ThemeFont | null;
  /** The theme art's size (lib/artScale.ts): drawn from the page root, and
      measured, since the room kept clear for the art changes with it. */
  artScale?: ArtScale;
  textFont?: ThemeFont | null;
  /** The book's print format. In cookbook mode the page — and so the card every
      recipe is measured against — IS this preset's sheet (see `presetCardDims`).
      Absent outside cookbook mode and on books saved before presets existed,
      both of which fall back to the default. */
  preset?: CookbookPresetId;
}

/**
 * Packs an ordered set of sections into physical sheets/slots, and the flat
 * rail/deck navigation order derived from them. Also owns the measurement-
 * correction loop: `getRecipeFaces` is a text-length budget guess, not a
 * measurement of a recipe's actual rendered size, so `RecipeFaceMeasurer`
 * (rendered off-screen via the returned `measurers` element — drop it into
 * the tree once) corrects any face that actually overflows, and `sheets`
 * prefers that measured result over the raw guess once it's settled.
 *
 * Each section's recipes are packed independently (a section boundary always
 * starts a fresh sheet — recipes never share a physical sheet across a
 * section, which is also the right behavior for a book with chapters), then
 * concatenated with divider/cover sheets spliced in at the boundaries.
 */
/** A layout's part of a measurement key: a stacked recipe is a different
    arrangement on the same card. */
function layoutKey(layout: { stacked?: boolean; sideBySide?: boolean }): string {
  return layout.stacked ? "s" : layout.sideBySide ? "b" : "a";
}

export function usePrintSheets({
  sections: sectionsProp,
  items,
  cover,
  backCover,
  dedication,
  tableOfContents,
  bookTitle,
  cookbookMode,
  itemPlacements,
  defaultFullPage,
  photoStyle,
  photoAbove = false,
  ownPhotosOnly = false,
  websitePhotos = false,
  cardSize,
  doubleSided,
  photosOn,
  sourceUrlOn,
  descriptionOn,
  brandHidden = false,
  template,
  fontScale = DEFAULT_FONT_SCALE,
  pageLooks,
  photoScale = DEFAULT_PHOTO_SCALE,
  stacked = false,
  sideBySide = false,
  fieldSwitches,
  titleFont = null,
  artScale = DEFAULT_ART_SCALE,
  textFont = null,
  preset,
}: UsePrintSheetsOptions) {
  // "Printed from recipeprinter.com" holds footer room on the faces it prints
  // on, so it is part of each face's measurement key (lib/promoCredit.tsx).
  const promoCredit = usePromoCredit();
  // Everything below reads `recipe.image` as "the photo this book shows", so
  // a book of the cook's own photos swaps it here, once, for the photo they
  // added (or none).
  const sections = useMemo<Section[]>(() => {
    const base = sectionsProp ?? [{ id: "__default", items: items ?? [] }];
    return sectionsWithBookPhotos(base, itemPlacements, Boolean(cookbookMode) && ownPhotosOnly, websitePhotos);
  }, [sectionsProp, items, itemPlacements, cookbookMode, ownPhotosOnly, websitePhotos]);

  const allItems = useMemo(() => sections.flatMap((section) => section.items), [sections]);

  // A cookbook page is its preset's whole sheet, and that is the box a recipe
  // has to be measured against — measuring on one page height and printing on
  // another is precisely the clipping this hook's correction loop exists to
  // prevent (see `presetCardDims`). Outside cookbook mode nothing carries these
  // and the fixed card sizes in print.css apply, unchanged.
  const bookPreset = useMemo(() => getCookbookPreset(preset), [preset]);
  const cardVars = useMemo(
    () => (cookbookMode ? (presetCardVars(bookPreset) as React.CSSProperties) : undefined),
    [cookbookMode, bookPreset],
  );

  // Per-recipe page layouts (`full`/`image-spread`) only apply in cookbook mode,
  // and only when the book prints on letter. Outside cookbook mode this is always
  // false, so the resolvers below reduce to "every recipe is `full` at the global
  // `cardSize`" — i.e. byte-for-byte the plain recipe-card behavior.
  const cookbookLayouts = Boolean(cookbookMode) && cardSize === "letter";
  const measuredPageFormat = cookbookLayouts ? bookPreset.id : "";


  // The same decision for the source link. A link line changes a card's height
  // just as a photo does, so this feeds measurement (the face key, the
  // measurer, the packing guess) and each slot's render from one place.
  const linkOnFor = useCallback(
    (id: string): boolean => recipeLinkOn(sourceUrlOn, Boolean(cookbookMode), itemPlacements?.[id]),
    [cookbookMode, itemPlacements, sourceUrlOn],
  );

  // Whether a recipe's in-page photo goes across the top of its page rather
  // than beside its title: its own choice, else the book's. A cookbook page
  // only; a card keeps its photo beside the title. A wide photo makes a
  // different page, so it is part of the measurement key (`stylesKeyFor`)
  // and handed to the measurer and the slot from here alike.
  const photoAboveFor = useCallback(
    (id: string): boolean =>
      cookbookLayouts && (itemPlacements?.[id]?.photoAbove ?? photoAbove),
    [cookbookLayouts, itemPlacements, photoAbove],
  );
  // Each recipe's Ingredients and steps layout: its own when it has one
  // (cards and cookbooks alike), the book's otherwise (lib/recipeLayoutChoice).
  const layoutFor = useCallback(
    (id: string) => recipeLayout({ stacked, sideBySide }, itemPlacements?.[id]),
    [stacked, sideBySide, itemPlacements],
  );

  // ── Measured faces (real rendered heights) ───────────────────────────────
  // `getRecipeFaces` is a text-length budget guess, not a measurement of the
  // recipe's actual rendered size — occasionally it guesses a face fits when it
  // doesn't, and the fixed card height's `overflow: hidden` at print time
  // silently truncates the extra content. `RecipeFaceMeasurer` renders each
  // recipe's guessed faces off-screen at real size, corrects any that actually
  // overflow, and reports the fixed-up pages here; the packing below prefers
  // this measured result and only falls back to the raw guess for a recipe whose
  // measurement hasn't settled yet (e.g. the instant it's added), so nothing
  // ever waits on it to render.
  //
  // Addressed by the full configuration (see `faceKey`), so a recipe measured
  // for a `letter` cookbook, a `card-6x4` job, and each theme all coexist
  // instead of taking turns in one slot.
  const [measuredFaces, setMeasuredFaces] = useState<
    Record<string, { recipe: Recipe; pages: RecipeFace[] }>
  >({});

  // A recipe's own element styles: part of its measurement key, and the size
  // its first page-split guess is made at (see lib/pageLooks.tsx).
  // The theme's layout and fonts ride along: a stacked recipe is a different
  // arrangement on the same card, and other fonts are other line breaks.
  const stylesKeyFor = useCallback(
    (id: string) =>
      `${pageStylesKey(pageElements(pageLooks, recipePageAddress(id)))}::${layoutKey(layoutFor(id))}::${fontsKey(titleFont, textFont)}${photoAboveFor(id) ? "::above" : ""}${artScale === DEFAULT_ART_SCALE ? "" : `::art${artScale}`}`,
    [pageLooks, layoutFor, titleFont, textFont, photoAboveFor, artScale],
  );
  const budgetScaleFor = useCallback(
    (id: string) => recipeBudgetScale(fontScale, recipeTextSizes(pageLooks, id, fontScale)),
    [fontScale, pageLooks],
  );

  const switchesKey = fieldsKey(fieldSwitches);
  // By value: the export page reads the switches out of its settings afresh
  // every render, and a new object each time re-ran every layout below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const switches = useMemo(() => fieldSwitches, [switchesKey]);
  /** What prints after this recipe's steps in the current theme. */
  const tailFor = useCallback(
    (recipe: Recipe) => tailFields(recipe, switches, cookbookLayouts),
    [switches, cookbookLayouts],
  );

  const faceKeyFor = useCallback(
    (id: string, hasPhoto: boolean, size: PrintCardSize) =>
      faceKey(id, size, template, hasPhoto, linkOnFor(id), cookbookLayouts, measuredPageFormat, descriptionOn, brandHidden, promoCredit, fontScale, photoScale, stylesKeyFor(id), switchesKey),
    [linkOnFor, template, cookbookLayouts, measuredPageFormat, descriptionOn, brandHidden, promoCredit, fontScale, photoScale, stylesKeyFor, switchesKey],
  );
  const measuredFacesFor = useCallback(
    (id: string, recipe: Recipe, hasPhoto: boolean, size: PrintCardSize): RecipeFace[] | null => {
      const key = faceKeyFor(id, hasPhoto, size);
      const entry = measuredFaces[key];
      // Recipe CONTENT is the one discriminator a string key can't carry: an
      // inline edit keeps the same id, so a measurement of the pre-edit recipe
      // has to be rejected on identity. Everything else is in the key.
      if (entry && entry.recipe === recipe) return entry.pages;
      // Measured on an earlier visit, for this exact content, build and
      // browser (lib/persistedFaces.ts).
      return persistedFaces(key, recipe);
    },
    [measuredFaces, faceKeyFor],
  );

  // Resolves each recipe's per-page layout: an explicit placement, else the
  // book-wide default — a full-page image spread when "Full page" is on and the
  // recipe actually has a photo, otherwise a plain full card. A cookbook always
  // gives each recipe its own full page. Outside cookbook mode everything is
  // `full`.
  //
  // An image spread WITHOUT a photo resolves to `full`, whether the layout was
  // chosen explicitly or inherited. The book-wide fallback already checked for
  // a photo; the explicit override did not, and that hole was a dead end:
  // `image-spread` makes the card drop its header photo AND hide its "Add
  // photo" button (the control belongs on the facing page instead), while
  // `planCookbookSheets` emits no facing page at all with no `heroImageUrl` to
  // put on it. So choosing "Full page" on a recipe that had no photo yet took
  // away the only control that could give it one. The stored intent is kept —
  // add a photo and the spread appears on its own.
  const cookbookResolution = useMemo(() => {
    const layoutOf = new Map<string, RecipePageLayout>();
    if (!cookbookLayouts) return { layoutOf };

    for (const item of allItems) {
      if (!item.recipe) continue;
      // A book of the cook's own photos keeps one photo per recipe (the
      // book's `image`, see lib/bookPhotos), never a separate full-page copy.
      const fallback: RecipePageLayout = defaultFullPage && item.recipe.image ? "image-spread" : "full";
      const resolved = itemPlacements?.[item.id]?.pageLayout || fallback;
      const hero = ownPhotosOnly
        ? item.recipe.image
        : itemPlacements?.[item.id]?.heroImageUrl || item.recipe.image;
      layoutOf.set(item.id, resolved === "image-spread" && !hero ? "full" : resolved);
    }
    return { layoutOf };
  }, [cookbookLayouts, allItems, itemPlacements, defaultFullPage, ownPhotosOnly]);

  // The effective "show this recipe's header photo" decision, per recipe. A
  // per-recipe override wins over the book-wide `photosOn` default, in a
  // cookbook and on recipe cards alike (turning photos off for everything and
  // then back on for one recipe is the same wish in both); either way there has
  // to actually be a photo. Single source of truth
  // for BOTH measurement (a header photo changes card height) and what the slot
  // renders, so the two can never disagree and clip.
  //
  // A recipe with no photo shows none, in every book: no empty space held for
  // one, as a missing note holds none (Amelia, 2026-11-29). The screen is the
  // page as it prints. The page toolbar's Add photo is where one is added.
  const photoOnFor = useCallback(
    (id: string, recipe: Recipe): boolean => {
      if (!recipe.image) return false;
      // A full-page photo is the facing page; its recipe page has no header
      // photo, and measuring it with one broke the text onto the next page
      // early (Amelia, 2026-12-03; lib/usePrintSheets.test.tsx).
      if (cookbookResolution.layoutOf.get(id) === "image-spread") return false;
      return itemPlacements?.[id]?.showPhoto ?? photosOn;
    },
    [itemPlacements, photosOn, cookbookResolution],
  );

  const measuredRecipeItems = useMemo(
    () =>
      allItems
        .filter((item): item is QueueItem & { recipe: Recipe } => Boolean(item.recipe))
        .map((item) => ({
          id: item.id,
          recipe: item.recipe,
          hasPhoto: photoOnFor(item.id, item.recipe),
          size: cardSize,
        })),
    [allItems, photoOnFor, cardSize],
  );

  // Whether any recipe actually spills past its front, which decides if a
  // recipe's overflow continues on the BACK of its own card or starts a whole
  // new card. Read from the measured faces, not `recipeNeedsBackSide`'s
  // character-budget guess: the two disagree on ~4% of layouts, and when the
  // guess said "fits on one page" while the measurement needed two, this stayed
  // false and the second face was pushed onto a separate card instead of the
  // back of the same one — front/back silently stopped working for exactly the
  // recipes near the boundary. Falls back to the guess only for a recipe whose
  // measurement hasn't landed yet, and the preview is held blank until it has.
  //
  // A recipe being measured again after an edit keeps its last measurement
  // meanwhile. The guess counts no notes, so a card whose back held only its
  // notes read as one-sided for that moment, this went false and back, and
  // the deck turned the card to its front every time a line on the back was
  // retyped (Amelia, 2026-12-15; e2e/back-stays-after-edit.spec.ts).
  const hasRecipeBackSide = useMemo(
    () =>
      measuredRecipeItems.some(({ id, recipe, hasPhoto, size }) => {
        const measured = measuredFacesFor(id, recipe, hasPhoto, size) ?? measuredFaces[faceKeyFor(id, hasPhoto, size)]?.pages;
        if (measured) return measured.length > 1;
        return recipeNeedsBackSide(recipe, size, {
          hasPhoto,
          showSourceUrl: linkOnFor(id),
          template,
          fontScale: budgetScaleFor(id),
          forceStacked: layoutFor(id).stacked,
          sideBySide: layoutFor(id).sideBySide,
          tail: tailFor(recipe),
        });
      }),
    [measuredRecipeItems, measuredFacesFor, measuredFaces, faceKeyFor, linkOnFor, template, budgetScaleFor, layoutFor, tailFor],
  );
  // A bound cookbook never uses the front/back "flip" model: a recipe's overflow
  // continues on the NEXT page (a new leaf), not the back of the same sheet.
  // Keeping duplex here would make one PageSheet print as two physical pages,
  // which silently breaks the book's recto/verso spread parity AND the TOC page
  // numbers / folios (both count one-per-sheet). So duplex applies only to the
  // plain card path.
  const continueOnBack = hasRecipeBackSide && doubleSided && !cookbookLayouts;

  const printLayoutReady = useMemo(
    () =>
      measuredRecipeItems.length > 0 &&
      measuredRecipeItems.every(
        ({ id, recipe, hasPhoto, size }) => measuredFacesFor(id, recipe, hasPhoto, size) !== null,
      ),
    [measuredRecipeItems, measuredFacesFor],
  );

  /**
   * Whether a finished layout is what this render would produce.
   *
   * The same condition the double-buffer effect below uses to decide whether to
   * PUT a layout on screen, named once so the two can never drift — which is
   * the whole basis for the gate in `sheets`: work whose result that effect
   * will not take is work nobody will ever see.
   */
  const layoutSettled = printLayoutReady || measuredRecipeItems.length === 0;

  // Real-user timing of the waits that grow with a book (lib/perfTelemetry).
  // Reads only; changes nothing on the page.
  useEffect(() => {
    noteBookLayout(printLayoutReady, measuredRecipeItems.length, cookbookLayouts);
  }, [printLayoutReady, measuredRecipeItems.length, cookbookLayouts]);

  const sheets = useMemo<PageSheet[]>(() => {
    // Nothing is paginated while a measurement pass is still running.
    //
    // `onSettled` fires from a macrotask, one recipe at a time, so React cannot
    // batch them: every settled recipe used to produce a fresh `measuredFaces`,
    // a fresh `measuredFacesFor`, and a complete re-pagination of the entire
    // book — packing every sheet, laying out the contents, assembling every
    // spread. On a two-hundred-recipe cookbook that is two hundred full
    // paginations during one cold load.
    //
    // And all but the last were discarded. `displayedLayout` only ever advances
    // on `layoutSettled`, so the intermediate layouts were computed, handed to
    // `navItems` and `spreads`, and dropped — the double-buffer's entire
    // purpose is that a half-measured book never reaches the screen.
    //
    // So this computes once per pass, when the pass finishes, instead of once
    // per recipe in it. Nothing about measurement changes: the same recipes are
    // measured in the same order at the same speed, and the window below still
    // advances on every settle. What changes is that the answer is worked out
    // when somebody is going to read it.
    //
    // The stable empty array matters — a fresh `[]` each time would give
    // `navItems` and `spreads` new identities and hand the work straight back.
    if (!layoutSettled) return NO_SHEETS_YET;

    const slotCount = SLOTS_PER_SHEET;

    interface Column {
      recipeId: string;
      recipe: Recipe;
      label: string;
      faces: RecipeFace[];
      hasBack: boolean;
      idx: number;
      queueIndex: number;
    }

    // Exactly today's single-list packing algorithm, scoped to one section's
    // items — `queueIndexOffset` keeps the nav-grouping key monotonic across
    // sections so recipe ordering stays correct end-to-end.
    function buildSectionSheets(
      sectionItems: QueueItem[],
      queueIndexOffset: number,
      idPrefix: string,
      styleIndex?: number,
    ): PageSheet[] {
      const queue: Column[] = [];
      for (const item of sectionItems) {
        if (!item.recipe) continue;
        const recipe = item.recipe;
        const hasPhoto = photoOnFor(item.id, recipe);
        const faces =
          measuredFacesFor(item.id, recipe, hasPhoto, cardSize) ??
          getRecipeFaces(recipe, cardSize, {
            hasPhoto,
            showSourceUrl: linkOnFor(item.id),
            template,
            fontScale: budgetScaleFor(item.id),
            forceStacked: layoutFor(item.id).stacked,
            sideBySide: layoutFor(item.id).sideBySide,
            tail: tailFor(recipe),
          }).pages;
        queue.push({
          recipeId: item.id,
          recipe,
          label: recipe.title || "Recipe",
          faces,
          hasBack: faces.length > 1,
          idx: 0,
          queueIndex: queueIndexOffset + queue.length,
        });
      }

      const columns: (Column | null)[] = new Array(slotCount).fill(null);

      function fillColumn(slotIndex: number): Column | null {
        let column = columns[slotIndex];
        if (!column || column.idx >= column.faces.length) {
          column = queue.shift() ?? null;
        }
        columns[slotIndex] = column;
        return column;
      }

      function takeFace(slotIndex: number) {
        const column = fillColumn(slotIndex);
        if (!column) return null;
        const faceIndex = column.idx;
        const face = column.faces[faceIndex];
        column.idx += 1;
        return { column, face, faceIndex };
      }

      const out: PageSheet[] = [];
      let sheetNum = 0;

      while (queue.length > 0 || columns.some((column) => column && column.idx < column.faces.length)) {
        const takes = Array.from({ length: slotCount }, (_, slotIndex) => takeFace(slotIndex));
        if (takes.every((take) => take === null)) break;
        sheetNum += 1;

        const slots: (SheetSlot | null)[] = takes.map((take) =>
          take
            ? {
                kind: "recipe",
                recipeId: take.column.recipeId,
                recipe: take.column.recipe,
                label: take.column.label,
                front: take.face,
                back: null,
                hasBack: take.column.hasBack,
                isContinuation: take.faceIndex > 0,
                queueIndex: take.column.queueIndex,
                styleIndex,
                showPhoto: photoOnFor(take.column.recipeId, take.column.recipe),
                showSourceUrl: linkOnFor(take.column.recipeId),
              }
            : null,
        );

        let anyBack = false;
        if (continueOnBack) {
          takes.forEach((take, slotIndex) => {
            if (!take) return;
            const column = take.column;
            if (column.idx < column.faces.length) {
              (slots[slotIndex] as RecipeSheetSlot).back = column.faces[column.idx];
              column.idx += 1;
              anyBack = true;
            }
          });
        }

        out.push({
          id: `sheet-${idPrefix}-${sheetNum}`,
          slots,
          backGroupNeeded: anyBack,
        });
      }

      return out;
    }

    // The measured (or, until measurement lands, guessed) faces for one recipe,
    // at the job's `cardSize`. The only place cookbook packing looks up faces.
    function facesForItem(item: QueueItem & { recipe: Recipe }): RecipeFace[] {
      const hasPhoto = photoOnFor(item.id, item.recipe);
      return (
        measuredFacesFor(item.id, item.recipe, hasPhoto, cardSize) ??
        getRecipeFaces(item.recipe, cardSize, {
          hasPhoto,
          showSourceUrl: linkOnFor(item.id),
          template,
          fontScale: budgetScaleFor(item.id),
          forceStacked: layoutFor(item.id).stacked,
          sideBySide: layoutFor(item.id).sideBySide,
          tail: tailFor(item.recipe),
        }).pages
      );
    }

    // All cookbook recipes, each with its faces and a stable global queueIndex.
    const cookbookRecipeInfo = new Map<
      string,
      { item: QueueItem & { recipe: Recipe }; faces: RecipeFace[]; queueIndex: number }
    >();
    if (cookbookLayouts) {
      allItems
        .filter((item): item is QueueItem & { recipe: Recipe } => Boolean(item.recipe))
        .forEach((item, index) =>
          cookbookRecipeInfo.set(item.id, { item, faces: facesForItem(item), queueIndex: index }),
        );
    }

    // Cookbook packing: the sheet SHAPE (which recipe/face lands where, photo
    // pages, duplex backs) is decided by the pure, unit-tested
    // `planCookbookSection`; this resolves each planned face index back to a
    // real `RecipeFace` and attaches recipe/label/queueIndex. Only used in
    // cookbook mode — the default one-card path is untouched.
    /**
     * A chapter's pages, with the cook's blank pages where they put them. The
     * recipes between two blank pages are laid out as a run of their own, so
     * a blank page sits exactly where it was placed instead of being packed
     * around; closeSpreadGaps keeps the spreads right afterwards.
     */
    function buildCookbookSectionSheets(sectionItems: QueueItem[], idPrefix: string, styleIndex?: number): PageSheet[] {
      const out: PageSheet[] = [];
      let run: QueueItem[] = [];
      let runIndex = 0;
      const flush = () => {
        if (run.length === 0) return;
        out.push(...buildCookbookRunSheets(run, runIndex === 0 ? idPrefix : `${idPrefix}-r${runIndex}`, styleIndex));
        run = [];
        runIndex += 1;
      };
      for (const item of sectionItems) {
        if (!isBookPage(item)) {
          run.push(item);
          continue;
        }
        flush();
        out.push({
          id: `sheet-page-${item.id}`,
          slots: [{ kind: "blank", id: item.id, pageId: item.id, pageContent: item.pageContent }],
          backGroupNeeded: false,
        });
      }
      flush();
      return out;
    }

    function buildCookbookRunSheets(sectionItems: QueueItem[], idPrefix: string, styleIndex?: number): PageSheet[] {
      const { layoutOf } = cookbookResolution;
      const planItems: CookbookPlanItem[] = [];
      for (const item of sectionItems) {
        if (!item.recipe) continue;
        const info = cookbookRecipeInfo.get(item.id);
        if (!info) continue;
        const layout = layoutOf.get(item.id) ?? "full";
        planItems.push({
          id: item.id,
          layout,
          faceCount: info.faces.length,
          heroImageUrl: ownPhotosOnly
            ? item.recipe.image
            : itemPlacements?.[item.id]?.heroImageUrl || item.recipe.image,
        });
      }

      const plan = planCookbookSection(planItems, { continueOnBack });

      return plan.map((planSheet, sheetIndex) => {
        const slots: (SheetSlot | null)[] = planSheet.slots.map((planSlot) => {
          if (!planSlot) return null;
          const entry = cookbookRecipeInfo.get(planSlot.itemId);
          if (!entry) return null;
          if (planSlot.kind === "image") {
            const placement = itemPlacements?.[planSlot.itemId];
            return {
              kind: "image",
              recipeId: planSlot.itemId,
              label: entry.item.recipe.title || "Recipe",
              imageUrl: planSlot.heroImageUrl,
              ...heroCrop(placement, planSlot.heroImageUrl),
              queueIndex: entry.queueIndex,
            };
          }
          const isImageSpread = layoutOf.get(planSlot.itemId) === "image-spread";
          return {
            kind: "recipe",
            recipeId: planSlot.itemId,
            recipe: entry.item.recipe,
            label: entry.item.recipe.title || "Recipe",
            front: entry.faces[planSlot.frontFace],
            back: planSlot.backFace !== null ? entry.faces[planSlot.backFace] : null,
            hasBack: planSlot.faceCount > 1,
            isContinuation: planSlot.frontFace > 0,
            queueIndex: entry.queueIndex,
            styleIndex,
            // Per-page photo decision; an image-spread recipe has none here
            // (photoOnFor), its photo is the facing page.
            showPhoto: photoOnFor(planSlot.itemId, entry.item.recipe),
            photoAbove: photoAboveFor(planSlot.itemId),
            showSourceUrl: linkOnFor(planSlot.itemId),
            // An image-spread recipe's photo fills the facing page, so its card
            // drops its own header photo (no duplicate).
            hidePhoto: isImageSpread,
          };
        });
        return {
          id: `sheet-${idPrefix}-cb-${sheetIndex + 1}`,
          slots,
          backGroupNeeded: planSheet.backGroupNeeded,
          layoutKind: planSheet.layoutKind,
        };
      });
    }

    const out: PageSheet[] = [];

    if (cover) {
      out.push({
        id: "sheet-cover-front",
        slots: [{ kind: "cover", id: "cover-front", cover, side: "front" }],
        backGroupNeeded: false,
      });
    }

    // Front matter: a dedication page on its own sheet, right after the cover
    // and before the TOC (spliced in below at an index that accounts for it).
    if (dedication) {
      out.push({
        id: "sheet-cover-dedication",
        slots: [{ kind: "cover", id: "cover-dedication", cover: dedication, side: "dedication" }],
        backGroupNeeded: false,
      });
    }

    let queueIndexCursor = 0;
    let chapterNumber = 0;
    sections.forEach((section) => {
      if (section.title?.trim()) {
        chapterNumber += 1;
        // This chapter's own recipe photos — what a derived opener draws on, so
        // following the book never means printing an empty band or a blank
        // facing page. A section with no photos at all stays typographic.
        const ownImages = section.items
          .map((item) => item.recipe?.image)
          .filter((url): url is string => Boolean(url))
          .slice(0, 9);
        // The opener card's own photo slot — entirely independent of the
        // facing page below (a cook can set either, both, or neither).
        const cardMode = resolveCardPhotoMode(section, cookbookLayouts ? photoStyle : undefined);
        const cardPhoto = section.cardPhotoUrl ?? ownImages[0];
        const cardGridImages =
          cardMode === "grid"
            ? section.cardGridImages?.length
              ? section.cardGridImages
              : defaultSectionGridImages(ownImages)
            : [];
        out.push({
          id: `sheet-divider-${section.id}`,
          slots: [{
            kind: "divider",
            id: section.id,
            title: section.title,
            displayTitle: sectionDisplayTitle(section),
            chapterNumber,
            showChapterNumber: Boolean(section.numberAsChapter),
            subtitle: section.subtitle,
            cardPhotoMode: cardMode,
            cardPhotoUrl: cardMode === "photo" ? cardPhoto : undefined,
            cardGridImages: cardMode === "grid" ? cardGridImages : undefined,
            cardPhotoPlacement: section.cardPhotoPlacement,
            intro: section.intro,
            recipeTitles: chapterRecipeTitles(section.items),
          }],
          backGroupNeeded: false,
        });

        // The facing page is a separate leaf, entirely independent of the
        // card above — it exists whenever IT has a photo, a collage, or a
        // caption, never just because the card does (or doesn't). Skip it
        // when there's nothing to show yet (mode set but no photo picked, and
        // no caption) so we never print a blank.
        if (cookbookLayouts) {
          const artMode = resolveArtPhotoMode(section, photoStyle);
          const artPhoto = section.artPhotoUrl ?? ownImages[0];
          const artGridImages =
            artMode === "grid"
              ? section.artGridImages?.length
                ? section.artGridImages
                : defaultSectionGridImages(ownImages)
              : [];
          const hasFacing = sectionHasArtPage(section, ownImages, photoStyle);
          if (hasFacing) {
            out.push({
              id: `sheet-section-photo-${section.id}`,
              slots: [{
                kind: "section-photo",
                sectionId: section.id,
                title: section.title,
                mode: artMode,
                photoUrl: artMode === "photo" ? artPhoto : undefined,
                gridImages: artMode === "grid" ? artGridImages : undefined,
                caption: section.artCaption,
              }],
              backGroupNeeded: false,
              layoutKind: "section-photo",
            });
          }
        }
      }
      // A cookbook's take-turns themes turn once per chapter, the first chapter
      // (and anything before it) on the first turn. See `styleIndex`.
      const chapterStyleIndex = cookbookMode ? Math.max(chapterNumber - 1, 0) : undefined;
      out.push(
        ...(cookbookLayouts
          ? buildCookbookSectionSheets(section.items, section.id, chapterStyleIndex)
          : buildSectionSheets(section.items, queueIndexCursor, section.id, chapterStyleIndex)),
      );
      queueIndexCursor += section.items.filter((item) => item.recipe).length;
    });

    if (backCover) {
      out.push({
        id: "sheet-cover-back",
        slots: [{ kind: "cover", id: "cover-back", cover: backCover, side: "back" }],
        backGroupNeeded: false,
      });
    }

    // ── Page numbering + table of contents (cookbook mode) ──────────────────
    // A numbering pass over the finished sheet order (not the recipe packing):
    // body pages (chapter openers + recipe pages) get a running page number and
    // a running header; covers and the TOC itself carry no folio. The TOC is
    // then built from that numbering and spliced in right after the front cover.
    {
      /**
       * Numbering runs whether or not there is a table of contents.
       *
       * It used to be inside `if (tableOfContents)`, which made "what page is
       * this?" a side effect of asking for a contents page — so with the TOC
       * off, no sheet knew its own number and anything wanting to SAY a page
       * number (the page strip below the deck) had nothing to say. The contents
       * is built from the numbering, not the other way round.
       */
      const title = bookTitle?.trim() || cover?.title?.trim() || "";
      const tocEntries: TocEntry[] = [];
      let pageNo = 0;
      let currentChapter = "";
      for (const sheet of out) {
        // A full-page (image-spread) photo, or a section opener's facing
        // full-page/grid photo, is a real printed page, so it must consume a page
        // number even though it shows no folio itself — otherwise every recipe
        // after it, and its TOC entry, drifts below the true page.
        if (sheet.layoutKind === "image" || sheet.layoutKind === "section-photo") {
          pageNo += 1;
          // It KEEPS that number even though it prints no folio. Skipping the
          // assignment is what left the page strip unable to tell you which
          // page a facing photo is — the number existed, it just wasn't written
          // down anywhere. `layoutKind` is what suppresses the printed folio
          // (see ScaledPage), not the absence of a number.
          sheet.pageNumber = pageNo;
          continue;
        }
        // The cook's own blank page is a real page of the book: it takes the
        // next number, though like a photo page it prints no folio.
        if (sheet.slots.some((slot) => slot?.kind === "blank" && slot.pageId)) {
          pageNo += 1;
          sheet.pageNumber = pageNo;
          continue;
        }
        const dividerSlot = sheet.slots.find((slot) => slot?.kind === "divider") as
          | DividerSheetSlot
          | undefined;
        const recipeSlots = sheet.slots.filter(
          (slot): slot is RecipeSheetSlot => slot?.kind === "recipe",
        );
        if (dividerSlot) {
          pageNo += 1;
          sheet.pageNumber = pageNo;
          currentChapter = dividerSlot.title;
          tocEntries.push({
            kind: "chapter",
            title: dividerSlot.title,
            pageNumber: pageNo,
            chapterNumber: dividerSlot.chapterNumber,
          });
          continue;
        }
        if (recipeSlots.length > 0) {
          pageNo += 1;
          sheet.pageNumber = pageNo;
          sheet.runningHeader = currentChapter || title;
          for (const slot of recipeSlots) {
            if (!slot.isContinuation) {
              tocEntries.push({ kind: "recipe", title: slot.label, pageNumber: pageNo });
            }
          }
        }
      }

      // Built even before there is anything to list. A new book shows where
      // its contents will go (the face says so on screen) instead of a page
      // appearing out of nowhere when the first recipe lands.
      if (tableOfContents) {
        // A long book's contents runs onto as many pages as it needs. The page
        // is `overflow: hidden`, so anything past the first page's bottom edge
        // used to be silently clipped — recipes with no listing at all.
        const tocSheets: PageSheet[] = paginateTocEntries(
          tocEntries,
          presetCardHeightIn(bookPreset),
          elementScale(pageElements(pageLooks, "toc")?.entries, fontScale),
        ).map((pageEntries, index) => ({
          id: index === 0 ? "sheet-toc" : `sheet-toc-${index + 1}`,
          slots: [
            {
              kind: "toc",
              id: index === 0 ? "toc" : `toc-${index + 1}`,
              entries: pageEntries,
              continued: index > 0,
            },
          ],
          backGroupNeeded: false,
        }));
        // Insert after the front-matter pages already emitted (cover, then
        // dedication) so the order is cover → dedication → contents → chapters.
        out.splice((cover ? 1 : 0) + (dedication ? 1 : 0), 0, ...tocSheets);
      }
    }

    // A duplex job needs every recipe sheet but the last to emit a back side —
    // even a fully blank one — so the physical page count stays in sync and a
    // later sheet's front doesn't land on the back of an earlier one. Cover
    // and divider sheets are always single-sided and sit outside this padding;
    // so are `image` (image-spread photo) sheets, which are full-bleed and
    // never carry a duplex back.
    if (continueOnBack) {
      const isRecipeSheet = (sheet: PageSheet) =>
        !sheet.layoutKind && sheet.slots.some((slot) => slot?.kind === "recipe");
      const lastRecipeSheetIndex = out.reduce(
        (lastIndex, sheet, index) => (isRecipeSheet(sheet) ? index : lastIndex),
        -1,
      );
      out.forEach((sheet, index) => {
        if (!isRecipeSheet(sheet)) return;
        sheet.backGroupNeeded = sheet.backGroupNeeded || index !== lastRecipeSheetIndex;
      });
    }

    // Close every spread gap with a real page, not just a preview one — see
    // closeSpreadGaps for the reasoning. Cookbook layouts only: assembleSpreads
    // (and the deck's own "book view") is a no-op outside cookbook mode.
    if (cookbookLayouts) closeSpreadGaps(out);

    return out;
  }, [layoutSettled, sections, allItems, cover, backCover, dedication, tableOfContents, bookTitle, cardSize, continueOnBack, photoOnFor, linkOnFor, photoStyle, template, measuredFacesFor, cookbookMode, cookbookLayouts, cookbookResolution, itemPlacements, bookPreset, ownPhotosOnly, fontScale, pageLooks, budgetScaleFor, layoutFor, tailFor, photoAboveFor]);

  // What the rail and deck actually browse: one face per item, in physical
  // sheet order, except that a recipe's own faces (front + any continuations)
  // always stay grouped together at the position of that recipe's first
  // appearance — a `Map` naturally preserves that: each key's position is
  // fixed the first time it's seen, exactly what both recipe continuation-
  // grouping and a divider/cover's simple single-entry order need.
  const navItems = useMemo<NavItem[]>(() => {
    const groups = new Map<string, NavItem[]>();
    sheets.forEach((sheet, sheetIndex) => {
      sheet.slots.forEach((slot, slotIndex) => {
        if (!slot) return;
        if (slot.kind === "recipe") {
          const navItem: NavItem = {
            kind: "recipe",
            recipeId: slot.recipeId,
            sheetIndex,
            slotIndex,
            label: slot.label,
            pageLabel: !continueOnBack
              ? slot.isContinuation
                ? "Continued"
                : slot.hasBack
                  ? "Page 1"
                  : "One page"
              : slot.isContinuation
                ? "Continued"
                : slot.back
                  ? "Two-sided"
                  : "One-sided",
            flip: slot.back !== null,
          };
          const key = `recipe:${slot.queueIndex}`;
          const group = groups.get(key);
          if (group) group.push(navItem);
          else groups.set(key, [navItem]);
        } else if (slot.kind === "blank" && slot.pageId) {
          groups.set(`page:${slot.pageId}`, [
            {
              kind: "blank",
              recipeId: slot.pageId,
              sheetIndex,
              slotIndex,
              label: slot.pageContent?.title?.trim() || "Blank page",
              pageLabel: "Page",
              flip: false,
            },
          ]);
        } else if (slot.kind === "divider") {
          groups.set(`divider:${slot.id}`, [
            {
              kind: "divider",
              recipeId: slot.id,
              sheetIndex,
              slotIndex,
              label: slot.title,
              pageLabel: "Section",
              flip: false,
            },
          ]);
        } else if (slot.kind === "toc") {
          // Every contents face shares one nav group (keyed on the first page's
          // id, like a recipe's continuation faces) so the pages stay adjacent
          // in the rail and the deck browses them in order.
          const navItem: NavItem = {
            kind: "toc",
            recipeId: slot.id,
            sheetIndex,
            slotIndex,
            label: "Contents",
            pageLabel: slot.continued ? "Continued" : "Contents",
            flip: false,
            continued: slot.continued,
          };
          const group = groups.get("toc:toc");
          if (group) group.push(navItem);
          else groups.set("toc:toc", [navItem]);
        } else if (slot.kind === "image") {
          // An image-spread's facing photo shares its recipe's nav group (same
          // queueIndex) so the two sit adjacent; the image sheet is emitted
          // first, so it lands just before the recipe's card face.
          const navItem: NavItem = {
            kind: "image",
            recipeId: slot.recipeId,
            sheetIndex,
            slotIndex,
            label: slot.label,
            pageLabel: "Photo",
            flip: false,
          };
          const key = `recipe:${slot.queueIndex}`;
          const group = groups.get(key);
          if (group) group.push(navItem);
          else groups.set(key, [navItem]);
        } else if (slot.kind === "section-photo") {
          // A section opener's facing photo/grid page shares the opener's nav
          // group so the two sit adjacent; the divider sheet is emitted first,
          // so this lands just after it.
          const navItem: NavItem = {
            kind: "section-photo",
            recipeId: slot.sectionId,
            sheetIndex,
            slotIndex,
            label: slot.title,
            pageLabel: "Photo",
            flip: false,
          };
          const key = `divider:${slot.sectionId}`;
          const group = groups.get(key);
          if (group) group.push(navItem);
          else groups.set(key, [navItem]);
        } else if (slot.kind === "blank") {
          // A blank is a page of the printed book but not a thing to
          // browse: it has no content to edit and nothing to say in the rail.
          return;
        } else {
          const coverLabel =
            slot.side === "front" ? "Cover" : slot.side === "dedication" ? "Dedication" : "Back cover";
          groups.set(`cover:${slot.id}`, [
            {
              kind: "cover",
              recipeId: slot.id,
              sheetIndex,
              slotIndex,
              label: slot.side === "dedication" ? coverLabel : slot.cover.title || coverLabel,
              pageLabel: coverLabel,
              flip: false,
            },
          ]);
        }
      });
    });
    return Array.from(groups.values()).flat();
  }, [sheets, continueOnBack]);

  // Cookbook "book view": group the physical pages (`sheets`) into two-page
  // spreads for the deck, with real book parity (see `assembleSpreads`). Left /
  // right are indices into `sheets`; `null` is a blank filler. Empty outside
  // cookbook mode, where the deck stays one page per slide.
  const spreads = useMemo<DeckSpread[]>(() => {
    if (!cookbookLayouts) return [];
    // Reuse `bookPageKindOf`, not a second copy of its mapping — a copy here
    // once forgot that a gap-closing blank still reads as "toc" (see
    // `BlankSheetSlot.pairsAs`), so the deck re-orphaned both the contents'
    // last page and its own padding blank, drawing a whole phantom blank
    // spread beside a book that was already correctly paginated.
    const kinds: BookPageKind[] = sheets.map(bookPageKindOf);
    return assembleSpreads(kinds);
  }, [cookbookLayouts, sheets]);

  // Off-screen measurement pass — drop this into the tree once; it never
  // renders anything visible itself.
  //
  // Only recipes still awaiting a result get a measurer. A settled one used to
  // stay mounted for the life of the session holding a full off-screen copy of
  // every one of its faces, purely as a monument to work already finished (on a
  // 60-recipe project: 18,240 DOM nodes that nothing would ever read again).
  //
  // `measuredFacesFor` is exactly the right predicate to mount on, because it
  // already *is* the definition of "needs measuring": it returns null both for
  // a recipe never measured and for one whose stored result no longer matches
  // the current recipe/size/template/photo/link, which is precisely when a
  // fresh pass is required. So a settled measurer unmounts, and any change that
  // invalidates its result mounts a new one — with clean state, which is what a
  // re-measure wants anyway.
  //
  // Note this can't loop: `onSettled` writes an entry built from the very same
  // values `measuredFacesFor` compares against, so the recipe it just settled
  // reads back as measured on the next render. RecipeFaceMeasurer's in-render
  // reset still earns its keep for the other case — an edit landing *while* a
  // measurer is mounted and mid-pass, where React reuses the instance because
  // recipe content isn't part of the key below.
  const measurers = (
    <>
      {measuredRecipeItems
        .filter(({ id, recipe, hasPhoto, size }) => measuredFacesFor(id, recipe, hasPhoto, size) === null)
        // Bound how many measure concurrently — the window advances itself as
        // each settles out of the unsettled set above (see MEASURE_WINDOW_SIZE).
        .slice(0, MEASURE_WINDOW_SIZE)
        .map(({ id, recipe, hasPhoto, size }) => (
          <ElementPageProvider
            key={faceKey(id, size, template, hasPhoto, linkOnFor(id), cookbookLayouts, measuredPageFormat, descriptionOn, brandHidden, promoCredit, fontScale, photoScale, stylesKeyFor(id), switchesKey)}
            page={recipePageAddress(id)}
            looks={pageLooks}
          >
          <RecipeFaceMeasurer
            // THE result key, not a lookalike. A measurer that has settled
            // never measures again for the same props, so its React key must
            // change whenever the key its result is stored under does. This
            // used to be a hand-kept copy of `faceKey` that had fallen behind
            // it (brandHidden, descriptionOn): when Pro's brand line loaded
            // mid-measure, the result landed under the old key, the new one
            // never filled, and a project opened from the account page sat
            // loading until a hard refresh. Using `faceKey` itself means the
            // two can no longer drift.
            key={faceKey(id, size, template, hasPhoto, linkOnFor(id), cookbookLayouts, measuredPageFormat, descriptionOn, brandHidden, promoCredit, fontScale, photoScale, stylesKeyFor(id), switchesKey)}
            recipe={recipe}
            size={size}
            template={template}
            hasPhoto={hasPhoto}
            photoAbove={photoAboveFor(id)}
            showSourceUrl={linkOnFor(id)}
            cookbookMode={cookbookLayouts}
            cardVars={cardVars}
            fontScale={fontScale}
            budgetScale={budgetScaleFor(id)}
            forceStacked={layoutFor(id).stacked}
            sideBySide={layoutFor(id).sideBySide}
            tail={tailFor(recipe)}
            floorScale={recipeFloorScale(fontScale, recipeTextSizes(pageLooks, id, fontScale))}
            photoScale={photoScale}
            onSettled={(pages) => {
              const key = faceKey(id, size, template, hasPhoto, linkOnFor(id), cookbookLayouts, measuredPageFormat, descriptionOn, brandHidden, promoCredit, fontScale, photoScale, stylesKeyFor(id), switchesKey);
              persistFaces(key, recipe, pages);
              setMeasuredFaces((current) => withMeasuredFace(current, key, { recipe, pages }));
            }}
          />
          </ElementPageProvider>
        ))}
    </>
  );

  // ── Double-buffering ──────────────────────────────────────────────────────
  // The preview paints the last COMPLETE layout, never a half-finished one.
  //
  // `sheets` above falls back to `getRecipeFaces`' character-budget guess for
  // anything not yet measured, and that guess visibly disagrees with the
  // measured result — which is what used to make a card reflow in front of the
  // user. Blanking the preview while measuring hid the reflow but replaced it
  // with the whole preview vanishing on every settings change, which reads far
  // worse: toggling one checkbox emptied the screen for a beat.
  //
  // So keep the previous layout on screen and swap the whole thing in one go
  // once the new measurement lands, the way a drawing app keeps showing the
  // last frame while it renders the next. Nothing here touches how layout is
  // measured — it only decides which finished layout is on screen.
  //
  // The committed config travels WITH its sheets. Card size and template must
  // not update ahead of the faces they belong to, or the card would briefly
  // wear 6x4 chrome while still holding letter pagination — which is exactly
  // the clipping this all exists to prevent.
  const committedLayout = useMemo(
    () => ({ sheets, navItems, spreads, cardSize, template, photosOn, doubleSided, fontScale, photoScale }),
    [sheets, navItems, spreads, cardSize, template, photosOn, doubleSided, fontScale, photoScale],
  );
  type CommittedLayout = typeof committedLayout;
  // `null` until the very first measurement lands. On a cold load there is no
  // previous frame to hold, so the caller shows a placeholder — but only then.
  const [displayedLayout, setDisplayedLayout] = useState<CommittedLayout | null>(null);
  useEffect(() => {
    if (layoutSettled) setDisplayedLayout(committedLayout);
  }, [layoutSettled, committedLayout]);

  // The held layout, with each recipe's latest text: an edit shows the moment
  // its field closes instead of flashing back to the pre-edit words while the
  // new layout measures (see lib/liveSheetContent).
  const liveRecipes = useMemo(
    () =>
      new Map(
        allItems
          .filter((item): item is QueueItem & { recipe: Recipe } => Boolean(item.recipe))
          .map((item) => [item.id, item.recipe]),
      ),
    [allItems],
  );
  const shownSheets = useMemo(
    () => withLiveRecipes(displayedLayout?.sheets ?? NO_SHEETS_YET, liveRecipes),
    [displayedLayout, liveRecipes],
  );

  return {
    hasRecipeBackSide,
    continueOnBack,
    measuredRecipeItems,
    printLayoutReady,
    layoutSettled,
    /** Sheets for the layout currently ON SCREEN (may lag by one measurement). */
    sheets: shownSheets,
    navItems: displayedLayout?.navItems ?? [],
    /** Two-page spreads over the displayed sheets (cookbook book view); empty
        outside cookbook mode. */
    spreads: displayedLayout?.spreads ?? [],
    /** The size/template/photo/link the displayed sheets were measured for. */
    previewConfig: displayedLayout,
    /** Whether the layout on screen is the one for the current settings, not a
        frame held while the next one measures or swaps in. Anything that turns
        a recipe into a page index (landing on a recipe that just changed) must
        wait for this: against the held frame, a page that is about to move
        names whichever page takes its place. */
    layoutCurrent: displayedLayout === committedLayout,
    /** True only before the first layout has ever landed — nothing to show yet. */
    awaitingFirstLayout: displayedLayout === null && measuredRecipeItems.length > 0,
    /** The layout each recipe resolves to (full / image-spread). Keyed by item id. */
    resolvedLayouts: cookbookResolution.layoutOf,
    measurers,
  };
}
