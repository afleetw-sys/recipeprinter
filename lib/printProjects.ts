"use client";

import { inBackground } from "@/lib/backgroundWork";
import type {
  CookbookFrontMatter,
  CoverConfig,
  PrintCardSize,
  PrintProject,
  PrintProjectContent,
  PrintProjectSettings,
  PrintProjectSummary,
  RecipePagePlacement,
  RecipePrintTemplate,
  Section,
  StashedCookbook,
} from "@/types/recipe";
import { uid } from "@/lib/ids";
import type { FontScale } from "@/lib/fontScale";
import type { PhotoScale } from "@/lib/photoScale";
import type { ThemeLooks } from "@/lib/themeLooks";
import { metaSectionsFromFull, type ProjectMeta } from "@/lib/project";
import { stripUndefined } from "@/lib/firebase/stripUndefined";
import { slimRecipe } from "@/lib/slimIngredients";
import { projectLibraryChanged } from "@/lib/projectCount";
import {
  recipePrinterProjectPath,
  recipePrinterProjectsPath,
  recipePrinterUserPhotoRoot,
} from "@/lib/firebase/recipePrinterPaths";
import { withServerReadDeadline } from "@/lib/serverReadDeadline";
import { firestoreValueSize } from "@/lib/projectSize";
import {
  chooseContentForm,
  contentPartId,
  joinContent,
  MAX_CONTENT_PARTS,
  splitContent,
  type ContentPart,
} from "@/lib/projectContentParts";
import { shareInFlight } from "@/lib/shareInFlight";

/** The subdocument holding the recipes. One per project; see `PrintProjectContent`. */
const CONTENT_DOC = ["content", "main"] as const;

/** Up to four recipe photos in book order — the projects grid's cover mosaic. */
function coverThumbsOf(sections: Section[]): string[] {
  const urls = sections.flatMap((section) => section.items.map((item) => item.recipe?.image));
  return Array.from(new Set(urls.filter((url): url is string => Boolean(url)))).slice(0, 4);
}

function recipeCountOf(sections: Section[]): number {
  // Recipes only: a book's blank pages are not recipes in it.
  return sections.reduce((count, section) => count + section.items.filter((item) => !item.pageKind).length, 0);
}

/** Where a split book's recipes are, on its parent (lib/projectContentParts). */
interface StoredContentForm {
  contentVersion?: number;
  contentParts?: number;
  contentWriteId?: string;
}

/** Splits a project into the document that gets listed and the one that does not. */
function splitProject(project: PrintProject): { parent: Record<string, unknown>; content: PrintProjectContent } {
  // The content form's own fields are decided per save, never carried in.
  const { sections, itemPlacements, stashedCookbook, contentParts: _parts, contentWriteId: _writeId, ...rest } =
    project as PrintProject & StoredContentForm;
  return {
    parent: {
      ...rest,
      contentVersion: 2,
      sections: metaSectionsFromFull(sections),
      recipeCount: recipeCountOf(sections),
      coverThumbs: coverThumbsOf(sections),
    },
    content: { sections, itemPlacements, stashedCookbook },
  };
}

/** True for a document written before the split, which still carries its recipes inline. */
function isInlineDocument(data: Record<string, unknown>): boolean {
  if (data.contentVersion === 2 || data.contentVersion === 3) return false;
  const sections = data.sections;
  if (!Array.isArray(sections) || sections.length === 0) return true;
  return "items" in (sections[0] as Record<string, unknown>);
}

/**
 * The listed fields of a project held in full.
 *
 * For the device shelf, which stores whole `PrintProject`s in localStorage and
 * renders them through the same card as account projects — so the card can take
 * one shape rather than branching on where a book came from.
 */
export function summarizePrintProject(project: PrintProject): PrintProjectSummary {
  const sections = project.sections ?? [];
  return {
    id: project.id,
    kind: project.kind,
    revision: project.revision,
    ownerUid: project.ownerUid,
    title: project.title,
    sourceProjectId: project.sourceProjectId,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    recipeCount: recipeCountOf(sections),
    coverThumbs: coverThumbsOf(sections),
    sections: metaSectionsFromFull(sections),
    contentVersion: project.contentVersion,
  };
}

/** The listed fields, however the document happens to be stored. */
function summaryOf(data: Record<string, unknown>): PrintProjectSummary {
  if (!isInlineDocument(data)) return data as unknown as PrintProjectSummary;
  return { ...summarizePrintProject(data as unknown as PrintProject), contentVersion: 1 };
}

/**
 * Drops the parsed breakdown from any ingredient that already carries the whole
 * line.
 *
 * `ingredientText` prints `raw` when it exists and only composes a line from
 * amount/unit/name/note when it does not — so for an imported recipe those
 * parts are the same sentence stored a second time and never rendered. On a
 * representative 80-recipe cookbook that was 56KB of a 237KB document, about a
 * quarter of the headroom under Firestore's 1MiB per-document ceiling.
 *
 * Applied at the save boundary rather than on import, which means a book
 * written before this slims itself the next time it is saved. Nothing has to
 * migrate, and nothing is lost that anyone could see: a row keeps `raw` and
 * `section`, and `section` is grouping rather than a duplicate.
 */
export function slimIngredients(project: PrintProject): PrintProject {
  return {
    ...project,
    sections: project.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => {
        if (!item.recipe) return item;
        const recipe = slimRecipe(item.recipe);
        return recipe === item.recipe ? item : { ...item, recipe };
      }),
    })),
  };
}

export function createPrintProjectId(): string {
  return uid();
}

export interface AssembleProjectParams {
  id: string;
  ownerUid: string;
  title?: string;
  /** See `PrintProject.sourceProjectId`. */
  sourceProjectId?: string;
  /** A name the cook typed. Carried through so a rename survives being saved
      and reopened — see `PrintProject.projectTitle`. */
  projectTitle?: string;
  sections: Section[];
  cover?: CoverConfig;
  backCover?: CoverConfig;
  dedication?: CoverConfig;
  frontMatter?: CookbookFrontMatter;
  settings: PrintProjectSettings;
  itemPlacements?: Record<string, RecipePagePlacement>;
  /** A book set aside by switching to recipe cards — see `StashedCookbook`.
      Persisted so "switch back to Cookbook" restores it after a reload, rather
      than finding no stash and scaffolding a fresh book over it. */
  stashedCookbook?: StashedCookbook;
  createdAt?: number;
  revision?: number;
  kind?: "cookbook" | "printProject";
}

/**
 * The print-layout half of a project's settings: what the cook has set up on
 * screen, or — filing from outside the workspace, where there is no live state
 * to read — whatever their stored device preferences say.
 *
 * The half that does NOT come from the book's own metadata, which is the line
 * `projectContentFromMeta` draws.
 */
export interface PrintLayoutSettings {
  cardSize: PrintCardSize;
  template: RecipePrintTemplate;
  doubleSided: boolean;
  showPhoto: boolean;
  showSourceUrl: boolean;
  /** Per-project rather than a device preference, so absent when filing from
      outside the workspace — `writePrintSettings` has never stored it. */
  showDescription?: boolean;
  showCutLines: boolean;
  /** The current theme's text and photo size, resolved, for the exports that
      draw only that theme. `themeLooks` holds every theme's. */
  fontScale?: FontScale;
  photoScale?: PhotoScale;
  themeLooks?: ThemeLooks;
}

/**
 * The book's settings that keep one name and one value in the workspace
 * (`ProjectMeta`) and in the saved document (`PrintProjectSettings`).
 *
 * Saving copies each of them out and opening a book copies each of them back,
 * both from this list. They used to be two hand-written lists, one per
 * direction, and a setting added to one and not the other saved without ever
 * coming back (or came back without ever being saved). A new book setting is
 * now its field on both types and its name here.
 *
 * The two that differ between the sides stay mapped by hand where they're
 * used: `cookbookMode`, which opening a book works out from more than the
 * stored flag (`savedProjectOpensAsCookbook`), and `cookbookPreset`, saved as
 * `bookPreset`.
 */
export const BOOK_SETTING_KEYS = [
  "cookbookWelcomeCompleted",
  "tableOfContents",
  "sectionDividers",
  "tocKicker",
  "tocTitle",
  "photoStyle",
  "photoAbove",
  "ownPhotosOnly",
  "websitePhotos",
  "uploadedPhotos",
  "pageLooks",
  "fieldSwitches",
  "sampleLines",
  "quietTheme",
  "optionalLinesExplicit",
  "railSortMode",
  "lastImportSource",
] as const satisfies readonly (keyof ProjectMeta & keyof PrintProjectSettings)[];

type BookSettingKey = (typeof BOOK_SETTING_KEYS)[number];
type BookSettings = { [K in BookSettingKey]?: ProjectMeta[K] & PrintProjectSettings[K] };

function pickBookSettings(source: Partial<Record<BookSettingKey, unknown>>): BookSettings {
  const out: Record<string, unknown> = {};
  for (const key of BOOK_SETTING_KEYS) out[key] = source[key];
  return out as BookSettings;
}

/** The book's settings, as a saved document keeps them. */
export function bookSettingsFromMeta(meta: ProjectMeta): BookSettings {
  return pickBookSettings(meta);
}

/** The book's settings, as the workspace keeps them. `replaceMeta` normalizes
    what comes back, so anything a stored document holds wrongly is dropped
    there, once, for every setting. */
export function bookSettingsToMeta(settings: PrintProjectSettings): BookSettings {
  return pickBookSettings(settings);
}

/**
 * Everything a saved project takes from the working copy's metadata.
 *
 * Three places built this by hand: the account save and the PDF export on the
 * print page, and `fileProjectLocally` on the way out of the workspace. They
 * were written to agree — `fileProjectLocally` said so, "the same rule
 * `currentProject` applies on the print page" — and they did not: the device
 * shelf dropped `railSortMode`, so a book filed on the way out and reopened
 * later came back having forgotten it was sorted A-Z.
 *
 * A book set aside is still a book, which is the rule all three need and the
 * one most easily got wrong. "Print as recipe cards instead" moves the cover,
 * chapters and front matter into `stashedCookbook` and leaves `meta` almost
 * empty — and the autosave that followed wrote that emptiness straight over the
 * saved document. A purchased cookbook came back as `kind: "printProject"`,
 * renamed after whichever recipe happened to be first, with its cover and
 * dedication deleted from the record. So the stash counts as proof of what this
 * document IS, and supplies the fields the live meta no longer has.
 * `settings.cookbookMode` still tracks the live view, so reopening lands the
 * cook back in recipe cards where they left off — the DOCUMENT is a cookbook,
 * the VIEW is cards.
 *
 * What each caller still owns is what genuinely differs: which document this is
 * (`id`, `ownerUid`, `revision`), what is in it (`sections`), and what it is
 * called — the workspace derives a title from the cook's name for the project,
 * the shelf from the recipes, and neither answer suits the other.
 */
export function projectContentFromMeta(
  meta: ProjectMeta,
  layout: PrintLayoutSettings,
): Pick<
  AssembleProjectParams,
  | "projectTitle"
  | "cover"
  | "backCover"
  | "dedication"
  | "frontMatter"
  | "kind"
  | "settings"
  | "itemPlacements"
  | "stashedCookbook"
  | "sourceProjectId"
> {
  const stash = meta.stashedCookbook;
  return {
    // Saved beside the resolved title so a reopened project can tell a rename
    // from a cover name. Folding the two together would force a choice between
    // losing the rename and having cover edits stop renaming the project.
    projectTitle: meta.projectTitle,
    sourceProjectId: meta.sourceProjectId,
    cover: meta.cover ?? stash?.cover,
    backCover: meta.backCover ?? stash?.backCover,
    dedication: meta.dedication ?? stash?.dedication,
    frontMatter: meta.frontMatter ?? stash?.frontMatter,
    kind: meta.cookbookMode || meta.stashedCookbook ? "cookbook" : "printProject",
    settings: {
      ...layout,
      ...bookSettingsFromMeta(meta),
      cookbookMode: meta.cookbookMode,
      bookPreset: meta.cookbookPreset,
    },
    itemPlacements: meta.itemPlacements,
    stashedCookbook: meta.stashedCookbook,
  };
}

/**
 * The workspace's book from a saved document: `projectContentFromMeta` read
 * backwards. Every part a save writes comes back from here, so the two are
 * kept side by side and tested as a round trip (lib/projectContentFromMeta
 * .test.ts): the opening page's link to the book it was copied from used to
 * be written and never read, so the next save erased it.
 *
 * Not normalized: the caller hands it to `replaceMeta`, which does that once
 * for everything.
 */
export function metaFromProject(project: PrintProject): ProjectMeta {
  return {
    projectId: project.id,
    // Absent on documents saved before renames were persisted, which is
    // exactly right: those never had one.
    projectTitle: project.projectTitle,
    sourceProjectId: project.sourceProjectId,
    cookbookMode: savedProjectOpensAsCookbook(project),
    cookbookPreset: project.settings.bookPreset,
    ...bookSettingsToMeta(project.settings),
    cover: project.cover,
    backCover: project.backCover,
    dedication: project.dedication,
    frontMatter: project.frontMatter,
    itemPlacements: project.itemPlacements,
    // Restores a book this project set aside, so the Cookbook toggle brings it
    // back instead of scaffolding a fresh one over it.
    stashedCookbook: project.stashedCookbook,
    sections: metaSectionsFromFull(project.sections),
  };
}

/**
 * Which of the two experiences a saved document opens in.
 *
 * Recipe cards and cookbooks are separate places to be, and which one you were
 * in is the cook's choice — so `settings.cookbookMode` answers this whenever
 * the document carries it.
 *
 * What makes this a function rather than a `??` is the documents that do not.
 * "Print as recipe cards instead" left `cookbookMode` unset rather than false;
 * an unset field is dropped on the way into Firestore, and the fallback was the
 * document's KIND — which is "cookbook" for any project holding a stashed book,
 * deliberately and permanently, so that a purchase and a cover survive being
 * set aside. The two together meant choosing recipe cards lasted exactly as
 * long as the tab: every reopen put the cook back in the book they had left.
 *
 * So a stash answers for those: a book is only in `stashedCookbook` because
 * somebody moved it there, and moving it there IS leaving cookbook mode. Only a
 * document with neither a recorded view nor a stash falls back to its kind.
 */
export function savedProjectOpensAsCookbook(
  project: Pick<PrintProject, "kind" | "stashedCookbook"> & {
    settings: Pick<PrintProjectSettings, "cookbookMode">;
  },
): boolean {
  if (project.settings.cookbookMode !== undefined) return project.settings.cookbookMode;
  if (project.stashedCookbook) return false;
  return project.kind === "cookbook";
}

/** Assembles a full `PrintProject` snapshot from the /print page's working
    state at the moment of saving — the one place the section/cover/title
    layer (lib/project.ts) and the device-local print-layout preferences
    (lib/printSettings.ts) actually get combined into the canonical document. */
export function assemblePrintProject(params: AssembleProjectParams): PrintProject {
  const now = Date.now();
  return {
    id: params.id,
    kind: params.kind ?? (params.settings.cookbookMode ? "cookbook" : "printProject"),
    revision: params.revision ?? 0,
    ownerUid: params.ownerUid,
    title: params.title,
    projectTitle: params.projectTitle,
    sourceProjectId: params.sourceProjectId,
    sections: params.sections,
    cover: params.cover,
    backCover: params.backCover,
    dedication: params.dedication,
    frontMatter: params.frontMatter,
    settings: params.settings,
    itemPlacements: params.itemPlacements,
    stashedCookbook: params.stashedCookbook,
    createdAt: params.createdAt ?? now,
    updatedAt: now,
  };
}

export class PrintProjectConflictError extends Error {
  constructor() {
    super("This project was updated somewhere else.");
    this.name = "PrintProjectConflictError";
  }
}

/* ── Skipping the content write when the recipes did not change ──────────────
   A save writes two documents: the small parent the projects list reads, and
   `content/main`, which holds every recipe and is the one with real size to it
   (see `loadPrintProjectSummaries` — ~151 kB against ~1.7 kB on a modest book,
   and the ceiling is Firestore's 1 MiB).

   Autosave fires 1.5s after any settled edit, and most edits are not recipes:
   a duplex checkbox, the book's title, a cover photo, the contents toggle, a
   print preset. Every one of those used to re-upload the entire book to store
   a change that lives wholly in the parent. On a large cookbook an editing
   session was dozens of half-megabyte uploads, which is felt on a phone.

   What makes it safe to skip is that BOTH halves of the key have to match:

     revision  — the parent revision this tab last wrote. If anything else has
                 written the project since, the revision has moved and we write
                 the content again. This is what covers the dangerous case:
                 `resolveConflictByOverwriting` re-reads the remote revision and
                 saves on top of another tab's content, so "unchanged since MY
                 last write" is not "unchanged in the document".
     signature — of the exact object we would have written.

   Errors fall the safe way. A signature that disagrees when the content is
   really identical costs one redundant write, which is what happened on every
   save before this. A signature that agrees requires the serialized content to
   be byte-identical, which is the thing being asserted.

   Session-scoped on purpose: a tab that has not written this project has no
   idea what is in the document and always writes. */

interface LastContentWrite {
  /** The parent revision that write produced. */
  revision: number;
  signature: string;
}

const lastContentWrites = new Map<string, LastContentWrite>();

function contentWriteKey(ownerUid: string, projectId: string): string {
  return `${ownerUid}/${projectId}`;
}

/**
 * A short, collision-resistant stand-in for the serialized content document.
 *
 * The full string is the obvious thing to keep and the wrong one: it is up to a
 * megabyte, the print page already retains a whole-book fingerprint of its own
 * (`lastSavedFingerprintRef`), and a second full copy per open project is real
 * memory on the device least able to spare it.
 *
 * Length plus two independently-seeded FNV-1a passes. Two different books
 * colliding would have to agree on all three, and a collision is the one error
 * here that loses a write — hence not a single 32-bit hash.
 */
function contentSignature(content: unknown): string {
  const serialized = JSON.stringify(content) ?? "";
  let a = 2166136261;
  let b = 754639011;
  for (let i = 0; i < serialized.length; i += 1) {
    const code = serialized.charCodeAt(i);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b ^ (code + i), 2246822519);
  }
  return `${serialized.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

/* Which saves of each project this tab has made, in the order it made them.

   The revision check refuses any document that moved since this tab last heard
   about it, and it was refusing this tab's own writes along with everyone
   else's. Two ordinary ways to get there:

     - A commit lands and its reply is lost. Firestore retries the transaction,
       the retry reads the revision the first attempt just wrote, and the save
       reports "Newer version found" about itself.
     - A write the page gave up on (SAVE_TIMEOUT_MS) lands anyway. The page
       never learns the revision it made, so its next save conflicts with it.

   Each save stamps the document with its own `saveId`. A moved revision whose
   stamp is one of this tab's earlier saves holds nothing this save lacks, since
   this save was asked for later, so it writes on top. One whose stamp is THIS
   save is the lost reply, and is already done. Anything else, including a save
   of ours newer than this one, is still a conflict.

   The stamps also outlive a reload, per tab in sessionStorage, because a write
   the page stopped waiting for can land just before the page reloads (an iPhone
   tab waking after hours in the background, 2026-12-10). Treating those as
   anyone else's said "Newer version found" about the cook's own book. A stamp
   from before the reload counts as older than every save made since, and is
   only kept when the tab's own stored copy held that save's content (see
   `workingCopyStored`): the reloaded page writes that stored copy, so it must
   never be older than the write it goes on top of. */

const ownSaves = new Map<string, Map<string, number>>();
let ownSaveCount = 0;
/** Plenty for a session: only stamps since the page last heard back matter. */
const OWN_SAVES_KEPT = 50;
type OwnSaveStamps = typeof import("@/lib/ownSaveStamps");

function rememberOwnSave(writeKey: string, saveId: string, stamps: OwnSaveStamps): number {
  const saves = ownSaves.get(writeKey) ?? new Map<string, number>();
  ownSaves.set(writeKey, saves);
  const order = ++ownSaveCount;
  saves.set(saveId, order);
  if (saves.size > OWN_SAVES_KEPT) saves.delete(saves.keys().next().value as string);
  stamps.keepOwnSaveStamp(writeKey, saveId);
  return order;
}

/** This tab's order for a save, or 0 for one it made before the page reloaded. */
function ownSaveOrder(writeKey: string, saveId: string, stamps: OwnSaveStamps): number | undefined {
  const order = ownSaves.get(writeKey)?.get(saveId);
  if (order !== undefined) return order;
  return stamps.hadOwnSaveStamp(writeKey, saveId) ? 0 : undefined;
}

/** Forgets what this tab knows about a project's stored content, so the next
    save writes it in full. Called wherever the document stops being ours to
    reason about — chiefly deletion. */
function forgetContentWrite(ownerUid: string, projectId: string): void {
  lastContentWrites.delete(contentWriteKey(ownerUid, projectId));
}

export async function savePrintProject(project: PrintProject): Promise<PrintProject> {
  if (!project.ownerUid) {
    throw new Error("Saving a project requires being signed in.");
  }
  const [{ doc, runTransaction }, { getDb }, stamps] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
    import("@/lib/ownSaveStamps"),
  ]);
  const db = getDb();
  const ref = doc(db, ...recipePrinterProjectPath(project.ownerUid, project.id));
  const contentRef = doc(db, ...recipePrinterProjectPath(project.ownerUid, project.id), ...CONTENT_DOC);
  const projectPath = recipePrinterProjectPath(project.ownerUid, project.id);
  const partRef = (index: number) => doc(db, ...projectPath, "content", contentPartId(index));
  const writeKey = contentWriteKey(project.ownerUid, project.id);
  const saveId = uid();
  const saveOrder = rememberOwnSave(writeKey, saveId, stamps);
  const committed = await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(ref);
    const stored = existing.exists() ? (existing.data() as Partial<PrintProject>) : undefined;
    const remoteRevision = stored ? Number(stored.revision ?? 0) : 0;
    const expectedRevision = Number(project.revision ?? 0);
    // See `ownSaves`: a moved revision is only a conflict when it is not ours.
    const storedOrder = stored?.saveId ? ownSaveOrder(writeKey, stored.saveId, stamps) : undefined;
    if (stored && remoteRevision !== expectedRevision) {
      if (storedOrder === undefined || storedOrder > saveOrder) {
        throw new PrintProjectConflictError();
      }
    }
    // This very save, retried after its reply was lost: already there, and
    // described exactly as that attempt wrote it.
    const alreadyLanded = storedOrder === saveOrder;
    const created = !stored;
    let next = stripUndefined(slimIngredients({
      ...project,
      saveId,
      revision: alreadyLanded ? remoteRevision : remoteRevision + 1,
      createdAt: stored ? Number(stored.createdAt ?? project.createdAt) : project.createdAt,
      updatedAt: alreadyLanded ? Number(stored?.updatedAt ?? Date.now()) : Date.now(),
      contentVersion: 2 as const,
    })) as PrintProject;
    // Two documents, one transaction. The parent is what the projects list
    // reads; the recipes are what makes it big. Splitting them is the whole
    // point, and doing it in one transaction is what keeps a saved book from
    // ever being half-written — a parent claiming 40 recipes with content from
    // an older save would be worse than either document alone.
    const { parent, content } = splitProject(next);
    const strippedContent = stripUndefined(content);
    const signature = contentSignature(strippedContent);
    if (alreadyLanded) {
      const landed = stored as StoredContentForm;
      return { project: { ...next, contentVersion: landed.contentVersion === 3 ? 3 : 2 } as PrintProject, signature, created };
    }

    // One document, or parts (lib/projectContentParts): by size, and by the
    // form already stored so a book near the line doesn't switch every save.
    const storedForm = (stored ?? {}) as StoredContentForm;
    const form = chooseContentForm({ bytes: firestoreValueSize(strippedContent), storedVersion: storedForm.contentVersion });

    // …and the recipes only when they are not already there. See
    // `lastContentWrites`: a match means THIS tab wrote this exact content at
    // the revision the document still carries, so the write would be a
    // half-megabyte restatement of what is in front of it. The same content at
    // the same revision was stored in the same form, so the parent keeps it.
    const lastWrite = lastContentWrites.get(writeKey);
    const contentAlreadyStored =
      lastWrite !== undefined &&
      lastWrite.revision === remoteRevision &&
      lastWrite.signature === signature;
    const storedParts = storedForm.contentVersion === 3 ? Number(storedForm.contentParts ?? 0) : 0;
    let written: StoredContentForm;
    const contentWrites: Array<() => void> = [];
    if (form === "main") {
      written = { contentVersion: 2 };
      // A skip only holds if `content/main` is what's stored.
      if (!contentAlreadyStored || storedParts > 0) contentWrites.push(() => transaction.set(contentRef, strippedContent));
      // Back from parts: the parent stops naming them, and they go.
      for (let index = 0; index < storedParts; index += 1) contentWrites.push(() => transaction.delete(partRef(index)));
    } else if (contentAlreadyStored && storedParts > 0) {
      written = { contentVersion: 3, contentParts: storedParts, contentWriteId: storedForm.contentWriteId };
    } else {
      const parts: ContentPart[] = splitContent(strippedContent, saveId);
      // Past what a delete knows to remove; never reached under the size limit.
      if (parts.length > MAX_CONTENT_PARTS) throw new Error("This project is too large to save.");
      written = { contentVersion: 3, contentParts: parts.length, contentWriteId: saveId };
      for (const part of parts) {
        // Firestore refuses a field set to `undefined` (part 0 carries the
        // book-wide fields, which a book may not have): stripped like `main`.
        contentWrites.push(() => transaction.set(partRef(part.index), stripUndefined(part) as unknown as Record<string, unknown>));
      }
      for (let index = parts.length; index < storedParts; index += 1) contentWrites.push(() => transaction.delete(partRef(index)));
      // No `content/main` beside parts: an older release, finding none, refuses
      // to open the book instead of showing part of it (lib/projectContentParts).
      contentWrites.push(() => transaction.delete(contentRef));
    }
    transaction.set(ref, stripUndefined({ ...parent, ...written }));
    contentWrites.forEach((write) => write());
    next = { ...next, contentVersion: written.contentVersion } as PrintProject;
    return { project: next, signature, created };
  });

  // Recorded out here rather than inside the callback: Firestore re-runs a
  // transaction body on contention, and a retry must not leave this Map
  // claiming a write that was rolled back.
  lastContentWrites.set(writeKey, {
    revision: Number(committed.project.revision ?? 0),
    signature: committed.signature,
  });
  // A new project: the account menu's count (lib/projectCount) is kept on
  // this device and re-reads itself on this. A save of one that already
  // existed changes nothing it counts.
  if (committed.created) projectLibraryChanged(project.ownerUid);
  // Its recipes are kept in Your recipes too, so they stay there after they
  // leave this project. Not awaited: it never holds a save (or a print).
  void inBackground(import("@/lib/recipeLibrary").then(({ keepProjectRecipes }) => keepProjectRecipes([committed.project])));
  return committed.project;
}

/**
 * Renames a saved project from outside it (the Projects grid), without opening
 * the book.
 *
 * Only the parent document changes: `projectTitle` is the cook's name for it
 * and `title` is what every list reads, so both take the new name. The cover is
 * left alone on purpose, since a cookbook's printed title and its name in
 * Projects are separate things.
 *
 * It moves the revision like any save. A tab or device with this book open
 * would otherwise write its old name straight back over this one on its next
 * autosave; with the revision moved it is told the project changed elsewhere
 * instead. The working copy on THIS device follows along (see
 * `followRenamedRevision` in lib/workingBase), so the rename doesn't look like
 * someone else's edit to the book it came from.
 */
export async function renamePrintProject(
  ownerUid: string,
  projectId: string,
  name: string,
): Promise<{ fromRevision: number; revision: number; updatedAt: number }> {
  const title = name.trim();
  if (!title) throw new Error("A project needs a name.");
  const [{ doc, runTransaction }, { getDb }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
  ]);
  const db = getDb();
  const ref = doc(db, ...recipePrinterProjectPath(ownerUid, projectId));
  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(ref);
    if (!existing.exists()) throw new Error("That project isn't in this account.");
    const fromRevision = Number((existing.data() as Partial<PrintProject>).revision ?? 0);
    const revision = fromRevision + 1;
    const updatedAt = Date.now();
    transaction.update(ref, { title, projectTitle: title, revision, updatedAt, saveId: uid() });
    return { fromRevision, revision, updatedAt };
  });
}

/**
 * Every saved project, as much of one as a list needs.
 *
 * Replaced `loadPrintProjects`, which returned whole `PrintProject`s. Its only
 * two callers are the projects grid and the account menu, and between them they
 * used a title, a date, a recipe count and four thumbnails — so the old
 * signature had every saved cookbook downloaded in full, on page load and on
 * every avatar click. For documents written since the content split that is now
 * a ~1.7 kB read instead of ~151 kB; documents not yet re-saved still come down
 * whole and are summarized here, so nothing regresses while they migrate.
 */
export function loadPrintProjectSummaries(ownerUid: string): Promise<PrintProjectSummary[]> {
  // Six callers want this list, often in the same moment on one page; they
  // share one read rather than each fetching the whole collection (A-9).
  // Each caller gets its own list, so one sorting it can't reorder another's.
  return shareInFlight(`printProjectSummaries:${ownerUid}`, () => readPrintProjectSummaries(ownerUid)).then((list) =>
    list.slice(),
  );
}

async function readPrintProjectSummaries(ownerUid: string): Promise<PrintProjectSummary[]> {
  /**
   * A failed read is not an empty library. Resolving `[]` here made the two
   * indistinguishable: the caller cached the empty list, the account menu hid
   * both sections, and someone with a shelf full of cookbooks was shown a
   * dropdown that quietly said they had none. Rejecting hands them the
   * "couldn't load / try again" both callers already know how to render.
   *
   * From the server, never a cache: offline, it fails rather than answering
   * "No saved projects yet". And never unanswered (lib/serverReadDeadline).
   *
   * One plain request (Firestore Lite), not the live connection: after a big
   * book on an iPhone, the live connection left Projects on "Loading projects…"
   * for about 10 seconds (lib/projectsPageReads.test.ts). If that request fails
   * outright, the list is read the old way, as with `loadPrintProject`.
   */
  let timedOut = false;
  const onTimeout = () => {
    timedOut = true;
  };
  const oneShot = async () => {
    const { readCollectionOnce } = await import("@/lib/firebase/db");
    return withServerReadDeadline(readCollectionOnce(recipePrinterProjectsPath(ownerUid), "updatedAt"), onTimeout);
  };
  const liveRead = async () => {
    const [{ collection, getDocsFromServer, orderBy, query }, { getDb, restartFirestoreNetwork }] =
      await Promise.all([import("firebase/firestore"), import("@/lib/firebase/db")]);
    return withServerReadDeadline(
      getDocsFromServer(query(collection(getDb(), ...recipePrinterProjectsPath(ownerUid)), orderBy("updatedAt", "desc"))),
      restartFirestoreNetwork,
    );
  };
  const snapshot: { docs: Array<{ data(): unknown }> } | null = await oneShot()
    .catch((error: unknown) => {
      if (timedOut) throw error;
      return liveRead();
    })
    .catch(() => null);
  if (!snapshot) {
    throw new Error("Couldn't read saved projects.");
  }
  return snapshot.docs
    .map((snap) => summaryOf(snap.data() as Record<string, unknown>))
    .sort((a, b) => Number(b.updatedAt) - Number(a.updatedAt));
}

/**
 * A whole saved project: the listed parent, rejoined with its recipes.
 *
 * The two reads go out TOGETHER, which is the difference between one round trip
 * and two on the screen a cook actually waits at. Where `content/main` lives is
 * decided entirely by `(ownerUid, projectId)` — the parent is never consulted
 * to find it, only to decide whether it is needed — so there is nothing to wait
 * for before asking for it.
 *
 * The parent still decides what the answer means. A document written before the
 * content split carries its recipes inline and ignores the second read; so does
 * a projectId with nothing behind it. Both pay one extra read of a document
 * that isn't there, which Firestore bills like one that is. That is the trade,
 * and it is worth taking: inline documents re-save themselves into the split
 * shape the first time they are touched, so that cost is shrinking, and the
 * round trip it buys back is paid on every open of every modern book.
 *
 * `null` means the account genuinely has no such project, and NOTHING ELSE. A
 * read that could not be made throws.
 *
 * That distinction is load-bearing, and it used to be thrown away: both reads
 * carried `.catch(() => null)`, so being offline, or a rules deploy, or a
 * dropped connection all answered "there is no such book" — indistinguishable
 * from the truth. The caller believes that answer and acts on it. On /print it
 * falls back to this device's shelf copy and, because a shelved book is by
 * definition one the account does not hold yet, immediately writes it up
 * through `adoptAnonymousProject` — which reads the remote revision rather than
 * checking it, so it cannot conflict. One failed read on a phone therefore
 * replaced a book edited on a laptop with whatever this device last filed.
 *
 * A missing document does not throw in Firestore: `getDoc` resolves with
 * `exists() === false`. So letting an error through costs nothing in the normal
 * case and is the only way to say "I don't know" out loud.
 */
export async function loadPrintProject(ownerUid: string, projectId: string): Promise<PrintProject | null> {
  // One request per document (Firestore Lite), never the live connection: the
  // live one hands back a big book slowly enough that a 400-recipe cookbook
  // failed to open on an iPhone (lib/firebase/db, `getOneShotDb`).
  //
  // If that request fails outright (not slowly: a miss of the deadline is a
  // real answer), the book is read the way it always was, over the live
  // connection. Production differs from staging in ways staging can't show
  // (its App Check, its real books, every customer's network), and a book that
  // opened before this change must never stop opening because of it.
  let timedOut = false;
  try {
    return await loadPrintProjectOneShot(ownerUid, projectId, () => {
      timedOut = true;
    });
  } catch (error) {
    if (timedOut) throw error;
    return loadPrintProjectLive(ownerUid, projectId);
  }
}

async function loadPrintProjectOneShot(
  ownerUid: string,
  projectId: string,
  onTimeout: () => void,
): Promise<PrintProject | null> {
  const [{ doc, getDoc }, db] = await Promise.all([
    import("firebase/firestore/lite"),
    import("@/lib/firebase/db").then(({ getOneShotDb }) => getOneShotDb()),
  ]);
  const projectPath = recipePrinterProjectPath(ownerUid, projectId);
  // Never unanswered: /print waits on this behind "Loading your project…", and
  // a request that hangs without failing would leave it there for good (see
  // lib/serverReadDeadline). There is no connection to restart: each try is a
  // new request.
  const [snap, contentSnap] = await withServerReadDeadline(
    Promise.all([
      getDoc(doc(db, ...projectPath)),
      // The ONE read still allowed to fail quietly, because `hydrate` decides
      // what its absence means: an inline document does not need it, and a split
      // one throws rather than hand back a book with no recipes in it.
      getDoc(doc(db, ...projectPath, ...CONTENT_DOC)).catch(() => null),
    ]),
    onTimeout,
  );
  if (!snap.exists()) return null;
  const data = snap.data();
  if (data.contentVersion !== 3) return hydrate(data, contentSnap);
  // A book too big for one document (lib/projectContentParts): its parts, once
  // the parent has said how many, each one request. A part that can't be read
  // throws, which falls back to the live read; never a book with a gap in it.
  const count = Number(data.contentParts ?? 0);
  const partSnaps = await withServerReadDeadline(
    Promise.all(Array.from({ length: count }, (_, index) => getDoc(doc(db, ...projectPath, "content", contentPartId(index))))),
    onTimeout,
  );
  return hydrateParts(
    data,
    partSnaps.map((part) => (part.exists() ? (part.data() as ContentPart) : undefined)),
  );
}

/** The read every book used before `loadPrintProjectOneShot`, kept as its fallback. */
async function loadPrintProjectLive(ownerUid: string, projectId: string): Promise<PrintProject | null> {
  const [{ doc, getDoc }, { getDb, restartFirestoreNetwork }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
  ]);
  const db = getDb();
  const projectPath = recipePrinterProjectPath(ownerUid, projectId);
  const [snap, contentSnap] = await withServerReadDeadline(
    Promise.all([
      getDoc(doc(db, ...projectPath)),
      getDoc(doc(db, ...projectPath, ...CONTENT_DOC)).catch(() => null),
    ]),
    restartFirestoreNetwork,
  );
  if (!snap.exists()) return null;
  const data = snap.data();
  if (data.contentVersion !== 3) return hydrate(data, contentSnap);
  // A book too big for one document (lib/projectContentParts): its parts, once
  // the parent has said how many. A second round trip, for the few books this
  // size; every other book opens exactly as before. A part that can't be read
  // throws, like the parent: "I don't know", never a book with a gap in it.
  const count = Number(data.contentParts ?? 0);
  const partSnaps = await withServerReadDeadline(
    Promise.all(Array.from({ length: count }, (_, index) => getDoc(doc(db, ...projectPath, "content", contentPartId(index))))),
    restartFirestoreNetwork,
  );
  return hydrateParts(
    data,
    partSnaps.map((part) => (part.exists() ? (part.data() as ContentPart) : undefined)),
  );
}

/**
 * Identity and revision for a saved project, without its recipes.
 *
 * The print page runs this on every signed-in load to answer "is my working
 * copy the same book as the one saved here, and at what revision" — and it was
 * calling `loadPrintProject`, whose own comment says the content is discarded.
 * That was up to a megabyte fetched for two integers, on the app's main screen,
 * every time it opened. Post-split the parent document *is* the answer, so this
 * reads one small document and stops.
 */
/**
 * When a saved book was first made: its `createdAt` (0 for one saved before
 * that field existed), or null when the account has no saved copy. Unlike
 * `loadPrintProjectHead`, a read that fails or runs out of time THROWS: for
 * Studio's grandfathering "couldn't ask" must never read as "a new book".
 */
export async function loadPrintProjectCreatedAt(ownerUid: string, projectId: string): Promise<number | null> {
  const [{ doc, getDoc }, { getDb, restartFirestoreNetwork }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
  ]);
  const found = await withServerReadDeadline(
    getDoc(doc(getDb(), ...recipePrinterProjectPath(ownerUid, projectId))),
    restartFirestoreNetwork,
  );
  if (!found.exists()) return null;
  const createdAt = (found.data() as Partial<PrintProject>).createdAt;
  return typeof createdAt === "number" ? createdAt : 0;
}

export async function loadPrintProjectHead(
  ownerUid: string,
  projectId: string,
): Promise<{ id: string; revision: number; createdAt?: number; updatedAt?: number } | null> {
  const [{ doc, getDoc }, { getDb, restartFirestoreNetwork }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
  ]);
  const db = getDb();
  // With a deadline: the print page holds every save, autosave included, until
  // this answers, so a connection that hangs without dropping left a Save press
  // on "Saving…" for good (lib/serverReadDeadline). No answer in time is
  // treated like any other failed read here, as no saved copy found; adoption
  // checks that belief before it writes (lib/anonymousProjectAdoption).
  const found = await withServerReadDeadline(
    getDoc(doc(db, ...recipePrinterProjectPath(ownerUid, projectId))),
    restartFirestoreNetwork,
  ).catch(() => null);
  if (!found?.exists()) return null;
  const data = found.data() as Partial<PrintProject>;
  return {
    id: String(data.id ?? projectId),
    revision: Number(data.revision ?? 0),
    createdAt: data.createdAt,
    updatedAt: Number(data.updatedAt) || undefined,
  };
}

/**
 * Rejoins a parent document with its recipes.
 *
 * A document written before the split still carries them inline and is returned
 * as-is, so a book saved months ago opens exactly as it did. One written since
 * needs its `content/main`; if that read fails the parent alone is not a usable
 * book — it has section ids and no recipes — so this throws rather than hand
 * back something that would autosave over the real content with nothing.
 *
 * `contentSnap` is handed in already read (see `loadPrintProject`) rather than
 * fetched here, which is what lets the two reads overlap. `null` covers both
 * ways there can be no content to join — the read failed, or the document is
 * genuinely absent — and both end here the same way they always did, in a
 * throw, because the parent alone is not a book either way.
 */
function hydrate(
  data: Record<string, unknown>,
  contentSnap: { exists(): boolean; data(): unknown } | null,
): PrintProject {
  if (isInlineDocument(data)) return data as unknown as PrintProject;
  if (!contentSnap?.exists()) {
    throw new Error("This project's recipes could not be loaded.");
  }
  const content = contentSnap.data() as PrintProjectContent;
  const { recipeCount: _count, coverThumbs: _thumbs, ...parent } = data as Record<string, unknown>;
  return {
    ...(parent as unknown as PrintProject),
    sections: content.sections ?? [],
    itemPlacements: content.itemPlacements,
    stashedCookbook: content.stashedCookbook,
  };
}

/** Rejoins a split parent with its parts (lib/projectContentParts). Throws on
    a missing part or one from another save. */
function hydrateParts(data: Record<string, unknown>, parts: (ContentPart | undefined)[]): PrintProject {
  const content = joinContent(parts, {
    count: Number(data.contentParts ?? 0),
    contentWriteId: String(data.contentWriteId ?? ""),
  });
  const {
    recipeCount: _count,
    coverThumbs: _thumbs,
    contentParts: _parts,
    contentWriteId: _writeId,
    ...parent
  } = data as Record<string, unknown>;
  return {
    ...(parent as unknown as PrintProject),
    sections: content.sections,
    itemPlacements: content.itemPlacements,
    stashedCookbook: content.stashedCookbook,
  };
}

export async function deletePrintProject(
  ownerUid: string,
  projectId: string,
  // Duplicate cleanup passes `keepAssets`. A forked copy only rewrites the
  // *anonymous* photo URLs it adopts, so books that were forked from an earlier
  // copy still point at that copy's `adopted/<id>/` folder — sweeping it while
  // deleting the older document would blank out the book being kept. Orphaned
  // photo objects are cheap; broken images in a kept cookbook are not.
  //
  // `keepUrls`: photos something outside the account still uses, such as this
  // browser's open working copy or a book on its shelf. Never deleted.
  options: { keepAssets?: boolean; keepUrls?: Iterable<string> } = {},
): Promise<void> {
  // Which account photos it uses, read BEFORE the documents go, because the
  // project's content is what names them. That read is the whole cookbook,
  // and on a phone signal it held the delete for up to the 15 seconds a read
  // gets (2026-11-29). So it gets a moment, not the delete's patience: if the
  // recipes haven't arrived by then, the project is deleted anyway and its
  // photos stay in storage, which costs a little space and breaks nothing.
  const projectRead = loadPrintProject(ownerUid, projectId);
  projectRead.catch(() => undefined);
  const ownUrls = options.keepAssets
    ? []
    : await withServerReadDeadline(accountPhotosOf(ownerUid, projectRead), () => undefined, PHOTO_LIST_BUDGET_MS).catch(
        (error) => {
          console.warn("RecipePrinter: could not work out a deleted project's photos", error);
          return [] as string[];
        },
      );
  // Its recipes stay in Your recipes, which is a history: kept before the
  // documents go, since the content is the only place some of them live (one
  // typed in, or picked from CookPilot). This one waits for the recipes, with
  // the read's own deadline, because a delete that skipped it on a slow line
  // would lose them for good. A failure to keep doesn't stop the delete.
  await import("@/lib/recipeLibrary")
    .then(({ keepRecipesOfDeletedProject }) => keepRecipesOfDeletedProject(ownerUid, projectRead))
    .catch((error) => console.warn("RecipePrinter: could not keep a deleted project's recipes", error));
  const [{ doc, deleteDoc }, { getDb }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
  ]);
  const db = getDb();
  // Before anything is removed. What this tab believed about the stored content
  // stops being true the moment the documents go, and a save that raced the
  // delete must write in full rather than trust it.
  forgetContentWrite(ownerUid, projectId);
  // The recipes go first. Deleting a document in Firestore does NOT delete its
  // subcollections, so a parent removed while `content/main` survived would
  // leave an orphan nothing can ever reach: the project no longer lists, and
  // the only path to that document runs through the parent id. Doing it in this
  // order means the worst interruption leaves a listed project whose recipes
  // failed to load, which is visible and retryable, rather than silent storage
  // nobody is billed for by accident.
  //
  // Its failure is NOT swallowed, which it used to be — the parent was then
  // removed anyway, producing exactly the unreachable orphan the ordering is
  // here to avoid. Deleting a document that was never there succeeds in
  // Firestore, so an inline project with no content subdocument still passes
  // straight through this.
  // A split book's parts go with it (lib/projectContentParts). Every id a part
  // can have, without reading which exist: a read here is what held deletes on
  // a slow phone line (2026-11-29), and deleting a document that isn't there
  // succeeds. Together, and before the parent, for the same reason as above.
  const contentDocs = [CONTENT_DOC, ...Array.from({ length: MAX_CONTENT_PARTS }, (_, index) => ["content", contentPartId(index)])];
  await Promise.all(
    contentDocs.map((path) => deleteDoc(doc(db, ...recipePrinterProjectPath(ownerUid, projectId), ...path))),
  );
  await deleteDoc(doc(db, ...recipePrinterProjectPath(ownerUid, projectId)));
  // Gone from the account: the menu's count re-reads (see savePrintProject).
  projectLibraryChanged(ownerUid);
  // The tidy-up runs on its own, not awaited (2026-11-29). It reads every
  // other project in the account, whole, to see which photos are still shared,
  // and walks Storage: on a phone that held the delete dialog for minutes, or
  // for good, though none of it decides whether the project is deleted. It
  // runs after the documents are gone, so an interrupted one leaves a few
  // stray photos, never a book with holes in it.
  void tidyAfterDelete(ownerUid, projectId, ownUrls, options).catch((error) =>
    console.warn("RecipePrinter: could not tidy up after a deleted project", error),
  );
}

/** How long a delete waits to learn which photos are its project's. */
const PHOTO_LIST_BUDGET_MS = 2_000;

/** Everything a deleted project leaves behind that is only its own: its
    adopted-photo folder, its place in shared recipes, and the account photos
    nothing else uses. Best-effort, every part. */
async function tidyAfterDelete(
  ownerUid: string,
  projectId: string,
  ownUrls: readonly string[],
  options: { keepAssets?: boolean; keepUrls?: Iterable<string> },
): Promise<void> {
  // It stops sharing its recipes. Every other project keeps its copy, still
  // linked to the rest; a record this was the last member of goes.
  // A failure leaves a membership the next reconcile tidies.
  await import("@/lib/linkedRecipeStore")
    .then(({ leaveLinkedRecipes }) => leaveLinkedRecipes(ownerUid, projectId))
    .catch((error) => console.warn("RecipePrinter: could not unlink a deleted project's recipes", error));
  if (options.keepAssets) return;
  const [{ deleteObject, listAll, ref }, { getFirebaseStorage }] = await Promise.all([
    import("firebase/storage"),
    import("@/lib/firebase/storage"),
  ]);
  const storage = getFirebaseStorage();
  // Adopted anonymous images are copied under a project-owned prefix, so this
  // folder is safe to remove. User-wide uploads are intentionally retained
  // unless nothing else uses them (below).
  const removeFolder = async (folder: ReturnType<typeof ref>): Promise<void> => {
    const listed = await listAll(folder);
    await Promise.all([
      ...listed.items.map((item) => deleteObject(item)),
      ...listed.prefixes.map((prefix) => removeFolder(prefix)),
    ]);
  };
  await removeFolder(ref(storage, `${recipePrinterUserPhotoRoot(ownerUid)}/adopted/${projectId}`)).catch((error) =>
    console.warn("RecipePrinter: could not remove a deleted project's adopted photos", error),
  );
  if (ownUrls.length === 0) return;
  const unused = await photosNothingElseUses(ownerUid, projectId, ownUrls, options.keepUrls);
  // A photo that fails to delete costs a little storage, not a broken book.
  // A photo's miniature copy (lib/photoPreview) goes with it.
  const { photoObjectsToDelete } = await import("@/lib/photoPreview");
  const withPreviews = unused.flatMap(photoObjectsToDelete);
  await Promise.all(
    withPreviews.map((url) =>
      deleteObject(ref(storage, url)).catch((error) => {
        // Most older photos never had a preview made: nothing to delete.
        if ((error as { code?: string } | null)?.code === "storage/object-not-found") return;
        console.warn("RecipePrinter: could not delete a project photo", error);
      }),
    ),
  );
}

/** Whether a photo URL is one of this account's own uploads, as opposed to a
    recipe site's image, an adopted copy (swept by folder above), or another
    account's file. */
function isAccountUpload(url: string, ownerUid: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    return false;
  }
  const root = `/${recipePrinterUserPhotoRoot(ownerUid)}/`;
  return decoded.includes(root) && !decoded.includes(`${root}adopted/`);
}

/** The account's own uploads a saved project uses. */
async function accountPhotosOf(ownerUid: string, projectRead: Promise<PrintProject | null>): Promise<string[]> {
  const { collectProjectPhotoUrls } = await import("@/lib/photoStorage");
  const project = await projectRead;
  if (!project) return [];
  return (await collectProjectPhotoUrls(project)).filter((url) => isAccountUpload(url, ownerUid));
}

/**
 * The account photos a project uses that nothing else does.
 *
 * Photos live in one folder per account, not per project, and a book copied
 * from another shares its photos. So a photo is only this project's to delete
 * if no other saved project in the account uses it, and nothing outside the
 * account (`keepUrls`) does either.
 */
async function photosNothingElseUses(
  ownerUid: string,
  projectId: string,
  projectUrls: readonly string[],
  keepUrls: Iterable<string> = [],
): Promise<string[]> {
  const { collectProjectPhotoUrls } = await import("@/lib/photoStorage");
  const others = (await loadPrintProjectSummaries(ownerUid)).filter((summary) => summary.id !== projectId);
  const otherProjects = await Promise.all(others.map((summary) => loadPrintProject(ownerUid, summary.id)));
  const inUse: string[] = Array.from(keepUrls);
  // A linked recipe's photo can sit in its shared record before the other
  // projects using it have opened and taken it in (lib/linkedRecipeStore), so
  // those count as in use too.
  const { linkedRecipePhotoUrls } = await import("@/lib/linkedRecipeStore");
  inUse.push(...(await linkedRecipePhotoUrls(ownerUid)));
  // Your recipes keeps its own copy of every recipe, photo included, so a
  // photo one of those shows is in use. Unreadable means unknown, which
  // throws and deletes nothing.
  const { libraryPhotoUrls } = await import("@/lib/recipeLibrary");
  inUse.push(...(await libraryPhotoUrls(ownerUid)));
  for (const other of otherProjects) {
    if (other) inUse.push(...(await collectProjectPhotoUrls(other)));
  }
  return selectPhotosToDelete(ownerUid, projectUrls, inUse);
}

/** The deletion rule on its own, for testing: this account's own uploads from
    the project, minus anything still in use elsewhere. */
export function selectPhotosToDelete(
  ownerUid: string,
  projectUrls: readonly string[],
  inUse: Iterable<string>,
): string[] {
  const kept = new Set(inUse);
  return Array.from(new Set(projectUrls)).filter(
    (url) => isAccountUpload(url, ownerUid) && !kept.has(url),
  );
}


// Exported for tests. The split is the part of this module with no UI in front
// of it and the most to lose if it is wrong: a parent that disagrees with its
// content is a book that lists correctly and opens empty.
export const __splitForTest = splitProject;
export const __summaryOfForTest = summaryOf;
