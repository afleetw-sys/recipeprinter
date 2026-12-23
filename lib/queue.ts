"use client";

import { isBookPage, newBlankPage } from "@/lib/bookPages";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ImportMethod, QueueItem, Recipe } from "@/types/recipe";
import { track, truncateReason, type ImportContextProps } from "@/lib/analytics";
import { ImportError, parseImages, parseText, parseUrlAll, titleOnlyPaste } from "@/lib/parser";
import { captureFailedImportImages, recordFailedImport } from "@/lib/failedImportCapture";
import { noteImported, noteRecipeEdited } from "@/lib/importCorrections";
import { placeholderHostMessage } from "@/lib/friendlyErrors";
import { canonicalUrl, unwrapRedirectUrl } from "@/lib/importUrl";
import { prepareImageDataUrls } from "@/lib/imageImport";
import { fetchLinkedPdf, isPdf } from "@/lib/pdfImport";
import { looksLikePdfLink, PDF_LINK_REASON } from "@/lib/pdfLink";
import { normalizeImportURL, withoutWebsiteDescription } from "@/lib/cookpilot";
import { hostnameOf as rawHostnameOf } from "@/lib/url";
import { uid } from "@/lib/ids";
import { deleteLocalPhoto, isBlobUrl, localPhotoUrls, reviveLocalPhotoUrls } from "@/lib/localPhotos";
import { localProjectPhotoIds } from "@/lib/localProjects";
import { sessionStore } from "@/lib/storage";
import { QUEUE_SESSION_KEY, recoverWorkingDraft, saveWorkingDraft } from "@/lib/workingDraft";
import { noteWorkingCopyStored } from "@/lib/workingBase";
import { holdWork } from "@/lib/workInProgress";
import { releaseImportPreview, setImportPreview } from "@/lib/importPreviews";
import { fitBookRoom } from "@/lib/cookbookFreeSize";
import { fitProjectCapacity, itemBytes, projectFull, projectItemBytes, recipeBytes } from "@/lib/projectCapacity";
import { choiceLimit, needsChoice, readRecipeChoice, type RecipeChoice } from "@/lib/recipeChoice";
import { historyIsRecording, noteHistoryCommit, resetHistory, withoutHistory } from "@/lib/editHistory";
import { storeImportedPhoto, withImportedPhoto } from "@/lib/importedPhoto";
import {
  SKIPPED,
  importRefused,
  meterUnchecked,
  isRecipeAppPick,
  meterGateFor,
  importsLeftFor,
  rememberedImportUsage,
  reservationCounts,
  type ImportUsage,
  meterImportedFields,
  meterMsOf,
  meterDedupeInput,
  readyDedupeInput,
  reserveImport,
  settleImport,
  type MeteredMethod,
  type Reservation,
} from "@/lib/importMeter";
import {
  nextImportIndex,
  noteImportTiming,
  openImportTiming,
  takeImportTiming,
  type ImportFileKind,
  type ImportTiming,
} from "@/lib/importTiming";
import { keepImportedRecipes } from "@/lib/recipeLibrary";
import { completenessFields, takeCompleteness } from "@/lib/importCompleteness";
import { tryInsteadFor } from "@/lib/importFailureReason";

// The print queue is session-based for the MVP, no accounts, no saved library.
// It survives navigation to /print (same tab) via sessionStorage.
export const QUEUE_STORAGE_KEY = QUEUE_SESSION_KEY;
export const CURRENT_PRINT_JOB_STORAGE_KEY = "recipeprinter:print-job:current:v1";
// sessionStorage is wiped when the tab closes, so every write is also backed up
// to the device, together with the book around these recipes, as one snapshot
// a fresh tab restores (lib/workingDraft). The session copy stays the truth for
// its own tab: two open tabs keep independent live queues.

interface PrintJob {
  ids: string[];
}

export function printableRecipe(recipe: Recipe): Recipe {
  return {
    title: recipe.title || "Untitled recipe",
    // Only while set: an emptied title stays deleted through every later edit.
    ...(recipe.titleRemoved ? { titleRemoved: true } : {}),
    description: recipe.description,
    note: recipe.note,
    image: recipe.image,
    // The cook's own photo choice (see `Recipe.imageChosen`): dropping it here
    // made a photo picked in a book of the cook's own photos read as a
    // website's, and vanish from the page.
    imageChosen: recipe.imageChosen,
    sourceUrl: recipe.sourceUrl,
    sourceName: recipe.sourceName,
    language: recipe.language,
    prepTime: recipe.prepTime,
    cookTime: recipe.cookTime,
    totalTime: recipe.totalTime,
    servings: recipe.servings,
    yield: recipe.yield,
    ovenTemp: recipe.ovenTemp,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    ingredientsHeading: recipe.ingredientsHeading,
    stepsHeading: recipe.stepsHeading,
    notesHeading: recipe.notesHeading,
    ingredientList: recipe.ingredientList,
    stepList: recipe.stepList,
    noteList: recipe.noteList,
    labels: recipe.labels,
    contributor: recipe.contributor,
    contributedBy: recipe.contributedBy,
    category: recipe.category,
  };
}

/** `recipe_imported`'s `language`, when the parser knew it. */
function languageOf(recipe: Recipe | undefined): { language?: string } {
  return recipe?.language ? { language: recipe.language } : {};
}

function printableQueueItem(item: QueueItem): QueueItem {
  if (!item.recipe) return item;
  const recipe = printableRecipe(item.recipe);
  return {
    ...item,
    title: recipe.title || "Untitled recipe",
    recipe,
  };
}

function printableQueue(items: QueueItem[]): QueueItem[] {
  return items.map(printableQueueItem);
}

export function readQueue(): QueueItem[] {
  // Land anything the throttle is still holding, so this reads the queue as it
  // actually is rather than as it was up to a quarter second ago.
  flushQueueWrites();
  // The per-tab session copy is authoritative. A fresh tab (one the phone
  // threw away and reopened) first fills it from the device's snapshot.
  recoverWorkingDraft();
  const raw = sessionStore.get(QUEUE_STORAGE_KEY);
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  // A read stays pure: it never rewrites storage, even when sanitizing
  // normalized a field. The next `commit` persists that.
  const sanitized = settleInterruptedParses(withoutBlankNotes(printableQueue(parsed as QueueItem[])));
  return sanitized;
}

export function createCurrentPrintJob(ids: string[]): boolean {
  if (ids.length === 0) return false;
  return sessionStore.setJson(CURRENT_PRINT_JOB_STORAGE_KEY, { ids } satisfies PrintJob);
}

export function readCurrentPrintJobIds(): string[] | null {
  const job = sessionStore.getJson<Partial<PrintJob>>(CURRENT_PRINT_JOB_STORAGE_KEY);
  if (!job || !Array.isArray(job.ids)) return null;
  return job.ids.filter((value): value is string => typeof value === "string");
}

/**
 * The print job as live recipes: each job id projected onto the queue's
 * content, keeping only ready recipes and the book's own pages. `null` while
 * the job is still loading.
 *
 * Returns `previous` itself when it already holds exactly these recipes. The
 * deck's sections, sheets and displayed layout all hang off this array's
 * identity, and the ids can arrive as a new array with nothing new in it: React
 * re-runs a starved `setJobIds((current) => [...current, id])` on every render
 * that skips past it. A fresh array each time re-laid-out the deck, whose
 * effect set state, which rendered again, until React gave up with "Maximum
 * update depth exceeded" (2026-10-09).
 */
export function projectPrintJob(
  jobIds: readonly string[] | null,
  queueItems: readonly QueueItem[],
  previous: QueueItem[] | null,
): QueueItem[] | null {
  if (jobIds === null) return null;
  const byId = new Map(queueItems.map((it) => [it.id, it] as const));
  const next = jobIds
    .map((id) => byId.get(id))
    // A book's own pages (a blank page) have no recipe and are ready as made.
    .filter((it): it is QueueItem => Boolean(it && it.status === "ready" && (it.recipe || isBookPage(it))));
  const unchanged =
    previous !== null &&
    previous.length === next.length &&
    previous.every((item, index) => item === next[index]);
  return unchanged ? previous : next;
}

function serializeQueue(items: QueueItem[]): string | null {
  try {
    return JSON.stringify(printableQueue(items));
  } catch {
    return null;
  }
}

function writeSerializedQueue(serialized: string) {
  // A failed write is survivable: the queue stays correct in memory for this
  // page, it just won't survive a navigation.
  noteWorkingCopyStored("queue", sessionStore.set(QUEUE_STORAGE_KEY, serialized));
  saveWorkingDraft();
}

// ─────────────────────────────────────────────────────────────────────────────
// Coalesced persistence for the queue mirror.
//
// `commit` runs on every keystroke in an inline recipe field, and it used to
// `JSON.stringify` EVERY item and perform two synchronous storage writes
// between one typed character and the next. On a 200-recipe book that is a
// ~400 kB serialize and ~800 kB of blocking main-thread I/O, per character.
//
// lib/project.ts already solved exactly this for project meta and its reasoning
// applies unchanged, so this mirrors it deliberately: a "schedule on first
// write, land on the timer" THROTTLE rather than a resetting debounce, so
// continuous typing cannot starve the write and nothing is ever more than one
// window away from persisted.
//
// The pending value is the item array, not its serialization — so the
// stringify moves off the keystroke too, not just the write.
//
// Unlike the meta throttle this one also has to flush before a READ: the two
// free functions below build on `readQueue()`, which reads storage, so a
// pending write would let them append to a stale queue and drop recent edits.
const QUEUE_PERSIST_THROTTLE_MS = 250;

let pendingQueueItems: QueueItem[] | null = null;
let queuePersistTimer: ReturnType<typeof setTimeout> | null = null;
let lastWrittenQueueJson: string | null = null;

/** Writes any coalesced queue straight through. Safe to call with nothing pending. */
export function flushQueueWrites(): void {
  if (queuePersistTimer !== null) {
    clearTimeout(queuePersistTimer);
    queuePersistTimer = null;
  }
  const pending = pendingQueueItems;
  pendingQueueItems = null;
  if (pending === null) return;
  const serialized = serializeQueue(pending);
  if (!serialized || serialized === lastWrittenQueueJson) return;
  lastWrittenQueueJson = serialized;
  writeSerializedQueue(serialized);
}

/** Exported for tests — the throttle is the part with no UI in front of it and
    a working set to lose if it is wrong. `commit` is the only real caller. */
export const __scheduleQueueWriteForTest = (items: QueueItem[]): void => scheduleQueueWrite(items);

function scheduleQueueWrite(items: QueueItem[]): void {
  pendingQueueItems = items;
  if (queuePersistTimer !== null) return;
  queuePersistTimer = setTimeout(flushQueueWrites, QUEUE_PERSIST_THROTTLE_MS);
}

/** A shared card's slug IS its identity in the queue, the same way a Paprika
    recipe's archive uid is (`paprikaQueueId`). Deterministic so opening the
    same link twice is the same recipe rather than a second copy of it. */
function sharedQueueId(slug: string): string {
  return `shared:${slug}`;
}

/**
 * Seeds a fully-parsed recipe straight into this browser's session queue,
 * status "ready" — no parsing step, used by the /print/[slug] loader to hand
 * a shared recipe off to the real /print page. This is a local copy in the
 * visitor's own session storage: editing it (via the normal print-page
 * inline editor) only ever touches this copy, never the shared source doc.
 *
 * Idempotent per slug. The id used to be a fresh `uid()` every time, so every
 * visit to the same link added another identical recipe to the deck — a link
 * in a newsletter that somebody opens twice, or a bookmark, and the print job
 * quietly has the same card in it twice. Every other way in already dedupes:
 * `addUrl` on the canonical URL, `addReadyRecipes` on the item id.
 *
 * A recipe already in the queue is LEFT ALONE, not refreshed from the shared
 * document. It is the visitor's copy by then and they may have edited it, and
 * silently replacing their edits with the source is the one thing this function
 * promises not to do.
 */
export function seedSharedQueueItem(recipe: Recipe, source: string): string {
  const id = sharedQueueId(source);
  const current = readQueue();
  if (current.some((item) => item.id === id)) return id;
  const item: QueueItem = {
    id,
    method: "shared",
    source,
    status: "ready",
    title: recipe.title || "Untitled recipe",
    recipe,
    addedAt: Date.now(),
  };
  const next = [...current, item];
  const serialized = serializeQueue(next);
  if (serialized) {
    lastWrittenQueueJson = serialized;
    writeSerializedQueue(serialized);
  }
  return id;
}

/**
 * Drops the IndexedDB photos of departing recipes — but only the ones nothing
 * else is holding.
 *
 * A `localPhotoId` names bytes in a shared store (lib/localPhotos), and the
 * queue is not their only owner: a project filed on the device shelf stores the
 * SAME id and reads the bytes back through `rehydrateLocalPhotos` when it is
 * reopened. Deleting on the queue's say-so alone destroyed those books.
 *
 * Leaving the workspace is where it bit, because the two steps run back to back
 * in one synchronous breath (see `handleNavigateHome` on the print page and the
 * mount effect in components/PrinterWorkspace):
 *
 *     fileProjectLocally(items, meta)   // the shelf copy now references the photos
 *     handleSaveProject(filed)          // suspends at its first await
 *     queue.clear()                     // …and used to delete them here
 *
 * That cost the filed book every photo it had. It also cost the ACCOUNT copy
 * them: `deleteLocalPhoto` revokes the object URL synchronously, and the save it
 * had just overtaken reaches `fetch(blob:…)` one microtask later, where a
 * revoked URL fails — `materializeOrKeep` then keeps the dead `blob:` string and
 * writes it to Firestore, on top of the real Storage URLs an earlier save had
 * put there.
 *
 * So ask the shelf first. Both callers pass the queue as it is AFTER the
 * removal, so a photo two recipes share survives losing one of them.
 *
 * Errs towards keeping: a photo nothing points at any more costs a little disk
 * (the store's own standing trade — see `deleteLocalPhoto`), and one deleted
 * early costs someone a picture they cannot get back.
 */
function releaseLocalPhotos(going: readonly QueueItem[], keeping: readonly QueueItem[]): void {
  const departing = going
    .map((item) => item.localPhotoId)
    .filter((photoId): photoId is string => Boolean(photoId));
  if (departing.length === 0) return;
  const stillQueued = new Set(
    keeping.map((item) => item.localPhotoId).filter((photoId): photoId is string => Boolean(photoId)),
  );
  const shelved = localProjectPhotoIds();
  for (const photoId of departing) {
    if (stillQueued.has(photoId) || shelved.has(photoId)) continue;
    void deleteLocalPhoto(photoId);
  }
}

/** Exported for tests. The rule this enforces has no UI in front of it and a
    book's photographs to lose if it is wrong — the same reasoning as
    `__scheduleQueueWriteForTest` above. */
export const __releaseLocalPhotosForTest = releaseLocalPhotos;

function hostnameOf(url: string): string {
  return rawHostnameOf(normalizeImportURL(url)) ?? url;
}

/**
 * The imports this document is working on right now.
 *
 * A parse only ever runs inside the document that started it, so a `parsing`
 * item found in storage that is not in here has nothing behind it: the page that
 * was waiting on it is gone. Module scope is what makes this mean "this
 * document". A client-side navigation keeps it, so an import started on one
 * screen is still live on the next, and a real load throws it away with the rest
 * of the module, which is exactly when every stored `parsing` item becomes an
 * orphan.
 */
const importHolds = new Map<string, () => void>();
/** Each live import also holds lib/workInProgress, so a stale-build reload
    waits for it rather than leave it "parsing" (lib/staleBuildRecovery). */
const liveParseIds = {
  has: (id: string): boolean => importHolds.has(id),
  add: (id: string): void => {
    if (!importHolds.has(id)) importHolds.set(id, holdWork("import"));
  },
  delete: (id: string): void => {
    importHolds.get(id)?.();
    importHolds.delete(id);
  },
};
/** Live too: an import whose recipes are waiting for the cook to choose
    (lib/recipeChoice). That choice outlives a reload (the sign-in redirect on
    the way to Pro), and its placeholder has to outlive it with it, not turn
    into an interrupted import. */
const parseIsLive = (id: string): boolean => liveParseIds.has(id) || readRecipeChoice()?.itemId === id;

/**
 * The import's own event fields (its parse timing, meter answer and source),
 * held from the moment it found several recipes until the cook chooses, so
 * the `recipe_imported` events `addChosenRecipes` sends match an import that
 * landed by itself. This document only: after a reload they are sent without.
 */
const choiceEventFields = new Map<string, Record<string, unknown>>();

/**
 * How long a failed import waits on its `debugInbox` row before reporting the
 * failure. The event used to be awaited behind the row and the upload: when
 * either one stalled, the failure never reached analytics at all, so the
 * slowest sessions were the ones we couldn't see.
 */
const FAILED_CAPTURE_WAIT_MS = 3_000;

/** Resolves when `work` settles or `ms` passes, whichever is first. */
function settledWithin(work: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, ms);
    work.then(done, done);
  });
}

const INTERRUPTED_IMPORT_MESSAGE =
  "This import was interrupted before it finished. Add it again to import it.";

/**
 * Turns `parsing` items nobody is parsing into failures the deck already knows
 * how to show.
 *
 * Left as `parsing` they are invisible (the deck only awaits imports it started
 * itself) and permanent (nothing ever resumes or expires one), and the same link
 * pasted again matched them as a duplicate and did nothing at all.
 */
export function settleInterruptedParses(
  items: QueueItem[],
  isLive: (id: string) => boolean = parseIsLive,
): QueueItem[] {
  if (!items.some((item) => item.status === "parsing" && !isLive(item.id))) return items;
  return items.map((item) =>
    item.status === "parsing" && !isLive(item.id)
      ? {
          ...item,
          status: "error" as const,
          error: INTERRUPTED_IMPORT_MESSAGE,
          errorCode: "unknown" as const,
          interrupted: true,
        }
      : item,
  );
}

/**
 * Drops a blank note nobody is typing in. "+ Notes" stores one while its line
 * is open, and the page holds a line of room for it; from 2026-12-15 to
 * 2026-12-23 the deck could move away and leave it behind, and on a full card
 * or page that room printed as an empty side. No line is open when a queue is
 * read or a project opened, so any blank note there is a leftover.
 */
function withoutBlankNotes(items: QueueItem[]): QueueItem[] {
  if (!items.some((item) => item.recipe?.note?.trim() === "")) return items;
  return items.map((item) =>
    item.recipe?.note?.trim() === "" ? { ...item, recipe: { ...item.recipe, note: undefined } } : item,
  );
}

function isSameImportUrl(item: QueueItem, key: string): boolean {
  return item.method === "url" && Boolean(item.originalUrl) && canonicalUrl(item.originalUrl as string) === key;
}

/**
 * The item a pasted link is a duplicate of, if there is one worth pointing at.
 *
 * Only something the cook can actually have: a finished recipe, an import still
 * running here, or a failure the parser really gave. An interrupted import is
 * none of those, so it is not a duplicate; it is the thing they are trying
 * again (see `withoutSupersededImports`).
 */
export function findDuplicateImport(
  items: QueueItem[],
  key: string,
  isLive: (id: string) => boolean = parseIsLive,
): QueueItem | undefined {
  return items.find(
    (item) =>
      isSameImportUrl(item, key) &&
      (item.status === "ready" ||
        (item.status === "parsing" && isLive(item.id)) ||
        (item.status === "error" && !item.interrupted)),
  );
}

/** The queue without earlier attempts at this link that never finished, so
    adding it again replaces them rather than sitting beside them. */
export function withoutSupersededImports(
  items: QueueItem[],
  key: string,
  isLive: (id: string) => boolean = parseIsLive,
): QueueItem[] {
  return items.filter(
    (item) =>
      !(
        isSameImportUrl(item, key) &&
        ((item.status === "error" && item.interrupted) || (item.status === "parsing" && !isLive(item.id)))
      ),
  );
}

/**
 * The queue a new import joins: for an account that can only hold one recipe,
 * without the imports that failed.
 *
 * A failed import is not a recipe, so it never counted toward the limit and a
 * second one could be added beside it. But its card offers "Try another way",
 * and taking it after the new recipe had landed gave a free account two
 * recipes at once. For one recipe, a new import IS the next attempt, so it
 * replaces the failure. Pro and cookbooks keep failures where they are: with
 * room for many recipes, each failed card is its own to-do.
 */
export function queueForNewImport(current: QueueItem[], singleRecipeOnly: boolean): QueueItem[] {
  return singleRecipeOnly ? current.filter((item) => item.status !== "error") : current;
}

/** Where an extra recipe got refused because the account can only ever carry
    one outside Pro/cookbook mode — see `singleRecipeOnly` below. A link,
    photo or paste that finds several asks instead (lib/recipeChoice), so this
    is only ever a library commit that arrived oversized. */
export interface MultiRecipeBlockedInfo {
  source: "library";
  /** How many recipes the selection held — always > 1. */
  foundCount: number;
}

/** The failed item's `tryInstead`, when CookPilot's reason names another way in. */
function tryInsteadOf(err: unknown): Pick<QueueItem, "tryInstead"> {
  const tab = err instanceof ImportError ? tryInsteadFor(err.meta?.cookPilotReason) : undefined;
  return tab ? { tryInstead: tab } : {};
}

/** CookPilot's reasons for an import its AI couldn't do: the provider didn't
    answer (`ai-unavailable`, release 3) or the spend budget held it back
    (`ai-busy`, release 2c). Ours, never the input's. */
const AI_OUTAGE_REASONS = new Set(["ai-unavailable", "ai-busy"]);

/** The other recipes one import found, as items of their own beside `base`,
    mirroring its link so retry and dedupe still key off the same source. */
function extraItemsFor(base: QueueItem | undefined, fallbackSource: string, recipes: Recipe[]): QueueItem[] {
  return recipes.map((recipe) => ({
    id: uid(),
    method: base?.method ?? "url",
    source: base?.source ?? fallbackSource,
    originalUrl: base?.originalUrl,
    status: "ready",
    title: recipe.title || "Untitled recipe",
    recipe,
    addedAt: Date.now(),
  }));
}

/**
 * Puts the second recipe on of one import on record as imports of their own:
 * a roundup that adds four uses four free imports, not one (Amelia,
 * 2026-12-14). The first is the import's own reservation. One at a time, so
 * the server counts them in order, and none past a refusal. Each is keyed on
 * the import's link or paste plus the recipe, so adding the same recipe from
 * the same page again later is a repeat, as it is for a single-recipe link.
 * Fire and forget, like `settleImport`: the recipes are already on the page.
 */
function countExtraImports(
  importId: string,
  method: MeteredMethod,
  dedupeInput: string | undefined,
  extras: Recipe[],
): void {
  if (extras.length === 0) return;
  void (async () => {
    for (const [index, recipe] of extras.entries()) {
      const extraId = `${importId}-r${index + 2}`;
      const reservation = await reserveImport({
        importId: extraId,
        method,
        ...(dedupeInput ? { dedupeInput: `${dedupeInput}\n${recipe.title || index + 2}` } : {}),
      });
      if (reservation.status !== "reserved" || !reservation.result.allowed) return;
      settleImport(extraId, "success");
    }
  })();
}

/** Options every parser-backed `add*` takes. */
/**
 * Whether photos being read are going into a cookbook: the book is open, the
 * import box says so, or the import lands in a book that is still being made
 * (`meterExempt`). Such photos are never a reason to pitch Pro (`parseImages`).
 */
function photosForCookbook(
  cookbookMode: boolean,
  importContext: ImportContextProps | undefined,
  opts: AddImportOptions | undefined,
): boolean {
  return cookbookMode || importContext?.context === "cookbook" || opts?.meterExempt === true;
}

export interface AddImportOptions {
  /** Swap recipe: this recipe is being replaced by the one added, so it
      doesn't count toward the one-recipe card limit (see `addReadyRecipes`). */
  replacesId?: string;
  /**
   * This import lands in a cookbook that is being built in the same tick, so
   * `cookbookMode` isn't true yet: never meter it (see `meterGateFor`), and
   * never hold it to the one-recipe card limit (see `addReadyRecipes`).
   */
  meterExempt?: boolean;
  /**
   * These ready recipes were picked in a library on a page that already let
   * this account pick more than one (`singleSelect` was off there, so it read
   * the account as Pro). Arriving on /print, they land before /print's own
   * entitlement check has answered, when the one-recipe ceiling still reads
   * every account as Free; holding them to it kept only the first of a Pro
   * member's Select all. The picker's answer stands. Print still asks for Pro
   * before printing more than one recipe.
   */
  pickedAsMulti?: boolean;
}

/** Recipes that didn't fit an unbought cookbook's free preview size. */
/** Adding stopped at the project's capacity: `found` arrived, `kept` landed. */
export interface ProjectFullInfo {
  found: number;
  kept: number;
}

export interface BookCapInfo {
  /** How many arrived, and how many of them were kept. */
  found: number;
  kept: number;
  /** The ready recipes that didn't fit (a library pick), held so buying the
      book can add them without importing them again. Absent for a parse
      that found several, which keeps only what fit. */
  withheld?: QueueItem[];
}

/** An import that didn't start because the free allowance is used up, or
    (`kind: "image_hourly"`) a free photo import outside a cookbook that
    CookPilot refused for the hour. Either way the cook sees the Pro offer
    and no failed import. */
export interface ImportLimitInfo {
  source: ImportMethod;
  /** The server's count, when it answered; absent if it couldn't be reached. */
  usage?: ImportUsage;
  kind?: "image_hourly";
}

/**
 * The queue's state and actions without its effects. `useQueue` is this plus
 * `useQueueLifecycle`; the print page holds the two apart so its provider can
 * run the effects ahead of the page's own (app/print/state/stores.tsx).
 */
export function useQueueState() {
  // Latest-value refs, not state: entitlement (customerInfo, cookbookMode)
  // isn't known yet at the point a caller calls `useQueue()` — it's computed
  // later in the same render, from state this hook doesn't own — so it
  // arrives through `configureImportGates` instead of a constructor
  // argument. Reading through a ref rather than component state keeps
  // `runParse`/`addReadyRecipes`'s identity stable across entitlement
  // changing, and reading it fresh at the moment a recipe actually lands
  // (rather than a value captured once) is what lets a mid-session upgrade
  // unlock the very next import with no reload.
  const singleRecipeOnlyRef = useRef(false);
  // What the imports are filling, for the import events (see
  // `ImportContextProps`). Set alongside the gate, for the same reason.
  const importContextRef = useRef<ImportContextProps | undefined>(undefined);
  // Where an import lands, and whether this browser already knows the cook is
  // Pro: together they decide whether `runParse` asks the import meter, and
  // the first two go on `recipe_imported`.
  const cookbookModeRef = useRef(false);
  const bookBoughtRef = useRef(false);
  const bookIdRef = useRef<string | undefined>(undefined);
  const clientProRef = useRef(false);
  const onMultiRecipeBlockedRef = useRef<((info: MultiRecipeBlockedInfo) => void) | undefined>(
    undefined,
  );
  const onImportLimitReachedRef = useRef<((info: ImportLimitInfo) => void) | undefined>(undefined);
  // An unbought cookbook's free size, or null when nothing caps this project
  // (see lib/cookbookFreeSize). Counted against the recipes in the queue.
  const bookCapRef = useRef<number | null>(null);
  const onBookCapReachedRef = useRef<((info: BookCapInfo) => void) | undefined>(undefined);
  const onBatchAddedRef = useRef<((count: number) => void) | undefined>(undefined);
  const onProjectFullRef = useRef<((info: ProjectFullInfo) => void) | undefined>(undefined);
  const onRecipesFoundRef = useRef<((choice: RecipeChoice) => void) | undefined>(undefined);
  /** How many more recipes the book can take right now; null for no cap. */
  const bookRoom = (): number | null =>
    bookCapRef.current === null
      ? null
      : Math.max(0, bookCapRef.current - itemsRef.current.filter((item) => item.status === "ready").length);
  /** What the project's saved copy holds now, leaving out one item (an
      import's own placeholder) (lib/projectCapacity.ts). */
  const usedBytes = (except?: string): number =>
    projectItemBytes(except ? itemsRef.current.filter((item) => item.id !== except) : itemsRef.current);
  /** Adding stopped at the project's capacity: said once per add. */
  const reportProjectFull = (found: number, kept: number) => {
    track("project_capacity_reached", { found, kept, cookbook: cookbookModeRef.current });
    onProjectFullRef.current?.({ found, kept });
  };
  /**
   * True for an account with neither Pro nor cookbook mode: outside a
   * cookbook, printing more than one recipe at a time is the premium action
   * itself (see "several_recipes" in
   * lib/access/plans.ts) — "there is nothing to grandfather or
   * preview here." So this isn't recipe-count-dependent the way
   * `multiRecipeAddLocked` is: a free/non-cookbook account can never end up
   * with more than one recipe, full stop, whether it already has one or is
   * completely empty. An import that finds more recipes than that (or an
   * unbought cookbook's free size) leaves room for goes to `onRecipesFound`,
   * and the cook chooses. `onMultiRecipeBlocked` is defense in depth: the
   * library pickers shouldn't let a locked account commit more than one.
   *
   * `cookbookMode` and `clientPro` are the import meter's exemptions (see
   * `meterGateFor` in lib/importMeter): neither a cookbook import nor one by a
   * visitor this browser knows is Pro is ever metered.
   *
   * Called unconditionally on every render rather than from an effect: it
   * only ever assigns refs, so there's nothing to gain from delaying it a
   * tick, and calling it plainly keeps the gate correct even within the
   * render that first computes entitlement, rather than one render behind.
   */
  const configureImportGates = useCallback(
    (config: {
      singleRecipeOnly: boolean;
      cookbookMode?: boolean;
      /** This cookbook is bought. Meaningless outside cookbook mode. */
      bookBought?: boolean;
      /** The open book's id, sent with a bought book's imports (lib/importMeter `METER_TICKETS`). */
      bookId?: string;
      clientPro?: boolean;
      onMultiRecipeBlocked?: (info: MultiRecipeBlockedInfo) => void;
      /** An import found more recipes than can be added: the page asks which
          (or offers the way to all of them), then calls `addChosenRecipes`. */
      onRecipesFound?: (choice: RecipeChoice) => void;
      /** A free import was refused because the allowance is used up. */
      onImportLimitReached?: (info: ImportLimitInfo) => void;
      /** An unbought cookbook's free size; null or absent for no cap. */
      bookCap?: number | null;
      /** Recipes arrived that the book's free size had no room for. */
      onBookCapReached?: (info: BookCapInfo) => void;
      /** One action brought in more than one recipe (a roundup link, a
          multi-recipe photo, a library pick) and all of them landed. Not
          called when `onBookCapReached` already said how many were kept. */
      onBatchAdded?: (count: number) => void;
      /** Adding stopped because the project's saved copy is full
          (lib/projectCapacity.ts): nothing landed, or some of a batch. */
      onProjectFull?: (info: ProjectFullInfo) => void;
      importContext?: ImportContextProps;
    }) => {
      singleRecipeOnlyRef.current = config.singleRecipeOnly;
      cookbookModeRef.current = Boolean(config.cookbookMode);
      bookBoughtRef.current = Boolean(config.bookBought);
      bookIdRef.current = config.bookId;
      clientProRef.current = Boolean(config.clientPro);
      onMultiRecipeBlockedRef.current = config.onMultiRecipeBlocked;
      onRecipesFoundRef.current = config.onRecipesFound;
      onImportLimitReachedRef.current = config.onImportLimitReached;
      bookCapRef.current = config.bookCap ?? null;
      onBookCapReachedRef.current = config.onBookCapReached;
      onBatchAddedRef.current = config.onBatchAdded;
      onProjectFullRef.current = config.onProjectFull;
      importContextRef.current = config.importContext;
    },
    [],
  );

  /**
   * Where a recipe landed, for `recipe_imported`. Read when it lands, after
   * any recipes it brought have been committed, so `bookRecipes` is the
   * book's size with this import in it.
   */
  const landingFields = (): { cookbook?: true; bookRecipes?: number; bookBought?: boolean } => {
    if (!cookbookModeRef.current) return {};
    return {
      cookbook: true,
      bookRecipes: itemsRef.current.filter((item) => item.status === "ready").length,
      bookBought: bookBoughtRef.current,
    };
  };

  const [items, setItems] = useState<QueueItem[]>([]);

  const withoutFailedIfSingle = (current: QueueItem[]): QueueItem[] =>
    queueForNewImport(current, singleRecipeOnlyRef.current);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  // Bumped on every `focusItem` call — even when the same id is focused twice in
  // a row (re-importing the same URL). Consumers key their "already added"
  // scroll-and-shake cue off this so a repeat duplicate re-triggers the motion,
  // which a plain `focusedItemId` (unchanged value) could not.
  const [focusNonce, setFocusNonce] = useState(0);
  const focusNonceRef = useRef(0);
  const [hydrated, setHydrated] = useState(false);
  const [hydratedWithItems, setHydratedWithItems] = useState(false);
  const itemsRef = useRef<QueueItem[]>([]);

  const commit = useCallback((next: QueueItem[]) => {
    itemsRef.current = next;
    setItems(next);
    // Costs one assignment and, at most, one timer. The serialize and the two
    // storage writes happen on the throttle — see QUEUE_PERSIST_THROTTLE_MS.
    scheduleQueueWrite(next);
    noteHistoryCommit("queue", next);
  }, []);

  /**
   * Re-point locally-held photos at this document.
   *
   * A Paprika photo lives in IndexedDB and is shown through an object URL, and
   * an object URL dies with the document that made it — so the one the queue
   * was serialized with is a dead string in a fresh tab, and so is the one
   * inside a project filed to the on-device shelf last week. The bytes are
   * still there; this mints a new URL for them and patches the items.
   *
   * Only items carrying a `localPhotoId` are touched, and only when their
   * image is missing or is one of those dead URLs — a photo already uploaded
   * to Storage on save is a real URL and must be left exactly as it is.
   *
   * Runs on every path that brings items in from storage: the mount hydrate
   * and `replaceAll` (opening a saved project). A photo that resolves to
   * nothing is left alone; the recipe simply shows without it.
   */
  const rehydrateLocalPhotos = useCallback(
    async (candidates: QueueItem[]) => {
      // A photo picked in the editor while signed out has no `localPhotoId`:
      // it is a bare `blob:` URL recorded by lib/localPhotos (`putPickedPhoto`),
      // and it is brought back through that record instead.
      const picked = candidates
        .map((item) => item.recipe?.image)
        .filter((image): image is string => !!image && isBlobUrl(image));
      if (picked.length > 0) {
        const revived = await reviveLocalPhotoUrls(picked);
        if (revived.size > 0) {
          withoutHistory(() =>
            commit(
              itemsRef.current.map((item) => {
                const url = item.recipe?.image ? revived.get(item.recipe.image) : undefined;
                return url && item.recipe ? { ...item, recipe: { ...item.recipe, image: url } } : item;
              }),
            ),
          );
        }
      }
      const stale = candidates.filter(
        (item) => item.localPhotoId && (!item.recipe?.image || isBlobUrl(item.recipe.image)),
      );
      if (stale.length === 0) return;
      // One pass over IndexedDB for the whole set, not one open per photo. This
      // used to be a `for…await`, and since every store operation opens and
      // closes the database itself (see lib/idb), a Paprika library of four
      // hundred photos meant four hundred sequential opens before the first
      // picture could appear.
      const byPhotoId = await localPhotoUrls(stale.map((item) => item.localPhotoId as string));
      const resolved = new Map<string, string>();
      for (const item of stale) {
        const url = byPhotoId.get(item.localPhotoId as string);
        if (url) resolved.set(item.id, url);
      }
      if (resolved.size === 0) return;
      // Applied against the live list, not the one passed in — the cook may
      // well have added something while IndexedDB was being read.
      withoutHistory(() =>
        commit(
          itemsRef.current.map((item) => {
            const url = resolved.get(item.id);
            return url && item.recipe ? { ...item, recipe: { ...item.recipe, image: url } } : item;
          }),
        ),
      );
    },
    [commit],
  );

  /** Undo and redo's way in (lib/editHistory), alongside `commit` itself. */
  const getItems = useCallback(() => itemsRef.current, []);

  const focusItem = useCallback(
    (id: string) => {
      const existing = itemsRef.current.find((it) => it.id === id);
      if (!existing) return;
      setFocusedItemId(id);
      focusNonceRef.current += 1;
      setFocusNonce(focusNonceRef.current);
    },
    [],
  );

  // Live-edit a queued recipe's content. Drives `commit`, so the hook's React
  // `items` — the single content owner the print deck derives from — updates in
  // step with storage. No separate page copy to keep in sync.
  const updateRecipe = useCallback(
    (id: string, recipe: Recipe) => {
      const nextRecipe = printableRecipe(recipe);
      noteRecipeEdited(id, nextRecipe);
      const next = itemsRef.current.map((it) =>
        it.id === id
          ? { ...it, recipe: nextRecipe, title: nextRecipe.title || "Untitled recipe" }
          : it,
      );
      commit(next);
    },
    [commit],
  );

  /**
   * Points recipes at the Storage copies of photos this browser was holding.
   *
   * Called after a save has actually landed. `materializeProjectPhotos` uploads
   * from the working copy but hands its result to the SAVE, so without this the
   * queue went on holding the `blob:` URL and every later save re-uploaded the
   * same bytes — see `MaterializedPhotos`.
   *
   * `localPhotoId` is deliberately kept. The IndexedDB copy is still what the
   * device shelf's older entries reference (see `releaseLocalPhotos`), and
   * `rehydrateLocalPhotos` only ever replaces an image that is missing or a
   * dead object URL, so a real Storage URL is safe beside it.
   */
  const adoptUploadedPhotos = useCallback(
    (uploaded: ReadonlyMap<string, string>) => {
      if (uploaded.size === 0) return;
      let changed = false;
      const next = itemsRef.current.map((item) => {
        const url = uploaded.get(item.id);
        if (!url || !item.recipe || item.recipe.image === url) return item;
        changed = true;
        return { ...item, recipe: { ...item.recipe, image: url } };
      });
      if (changed) withoutHistory(() => commit(next));
    },
    [commit],
  );

  const patch = useCallback(
    (id: string, changes: Partial<QueueItem>) => {
      let changed = false;
      const next = itemsRef.current.map((it) => {
        if (it.id !== id) return it;
        for (const [key, value] of Object.entries(changes) as Array<
          [keyof QueueItem, QueueItem[keyof QueueItem]]
        >) {
          if (!Object.is(it[key], value)) {
            changed = true;
            break;
          }
        }
        return changed ? { ...it, ...changes } : it;
      });
      if (changed) commit(next);
    },
    [commit],
  );

  // `origin` rides along purely for analytics: every import path funnels
  // through here, so this is the one place that can report success and
  // failure as a matched pair. Only the hostname is ever recorded, never the
  // full URL — which site broke is useful, what someone is cooking is not
  // ours to keep.
  const runParse = useCallback(
    async (
      id: string,
      // `url` is the submitted link, set by the two URL callers and by nobody
      // else. It is separated out below rather than read straight off `origin`
      // because the outcome events spread `origin` wholesale — see `outcome`.
      // `fileKind` and `pageCount`: what an image import was handed (a PDF's
      // kind is noted once it is read, lib/importTiming).
      origin: { source: ImportMethod; hostname?: string; url?: string; fileKind?: ImportFileKind; pageCount?: number },
      // A URL parse can yield several recipes (a "roundup" page); image/text parses
      // yield one. A multi result lands the first recipe on this item and blooms the
      // rest into their own ready items — see below.
      work: () => Promise<Recipe | Recipe[]>,
      // The exact input handed to the parser, stashed for debugging if the parse
      // fails (see lib/failedImportCapture.ts): the photos for an image import,
      // or the pasted text / URL for the others. An image import passes a live
      // array it rewrites once the photos compress, so a decode failure keeps
      // the originals and a parse failure keeps what the parser actually saw.
      //
      // `meterExempt` says the import lands in a cookbook that doesn't exist
      // yet (see `meterGateFor`). `dedupeInput` is what the meter dedupes on:
      // the canonical link, or the normalized paste.
      opts?: {
        failedImages?: Array<Blob | string>;
        failedText?: string;
        meterExempt?: boolean;
        dedupeInput?: string;
      },
    ) => {
      // The full URL belongs to the STARTED event only. `recipe_imported` and
      // `recipe_import_failed` below both spread their origin wholesale, and an
      // extra property on a variable (unlike an object literal) is invisible to
      // TypeScript's excess-property check — so widening `origin` without this
      // split would have quietly put the URL on all three, past the closed map
      // in lib/analytics.ts that exists to stop exactly that. Destructuring
      // makes the narrowing the compiler's job instead of a promise in a
      // comment: `outcome` has no `url` to leak.
      const { url, ...outcome } = origin;
      // A full project takes nothing more: refused before the meter or the
      // parser hears of it, so it costs the cook no import.
      if (projectFull(usedBytes(id))) {
        commit(itemsRef.current.filter((item) => item.id !== id));
        reportProjectFull(1, 0);
        return;
      }
      liveParseIds.add(id);
      patch(id, { status: "parsing", error: undefined });
      // When the cook handed the import over, before anything is awaited:
      // a `capture` on the analytics queue, so it neither waits on anything
      // nor touches the parser path. The meter's wait is reported on the
      // outcome events instead, so this keeps meaning "an import began".
      // The context is read once, at the start: the import belongs to the
      // project it began in.
      const context = importContextRef.current ?? {};
      // Which import of this page load this is (lib/importTiming), counted at
      // the start so the meter's share of a first import is a first import's.
      const importIndex = nextImportIndex();
      track("recipe_import_started", { ...outcome, ...context, importId: id, ...(url ? { url } : {}) });
      // The meter reserves BEFORE any parser request starts, and is awaited:
      // a free import is only parsed once the server has it on record. It
      // waits up to 20 seconds for an answer; out of reach, a few imports a
      // day go ahead on grace and are put on record later (lib/importMeter).
      // Inside the `parsing` state, so the deck shows the import as under way
      // the whole time.
      const metered =
        meterGateFor({
          method: origin.source,
          cookbookMode: cookbookModeRef.current,
          clientPro: clientProRef.current,
          override: opts?.meterExempt,
          bookBought: bookBoughtRef.current,
        }) === "reserve";
      const reservation: Reservation = metered
        ? await reserveImport({
            importId: id,
            method: origin.source as MeteredMethod,
            dedupeInput: opts?.dedupeInput,
            ...(cookbookModeRef.current && bookBoughtRef.current && bookIdRef.current
              ? { bookId: bookIdRef.current }
              : {}),
          })
        : SKIPPED;
      // Out of free imports: the parse never starts, so nothing is spent and
      // nothing is counted. The placeholder goes (there is no failure to show
      // or retry), and the page says why. Everything the cook already has is
      // untouched.
      if (importRefused(reservation)) {
        liveParseIds.delete(id);
        commit(itemsRef.current.filter((it) => it.id !== id));
        const usage =
          reservation.status === "reserved" ? reservation.result.usage : rememberedImportUsage() ?? undefined;
        track("import_limit_reached", {
          ...outcome,
          ...context,
          importId: id,
          ...(usage ? { used: usage.used, limit: usage.limit } : {}),
        });
        onImportLimitReachedRef.current?.({ source: origin.source, ...(usage ? { usage } : {}) });
        return;
      }
      let settled = false;
      // Handed to the cook to choose from: still this document's import, so
      // it stays live until `addChosenRecipes` lands it.
      let awaitingChoice = false;
      const settle = (result: "success" | "failure") => {
        if (!metered || settled) return;
        settled = true;
        settleImport(id, result);
      };
      // Timing only, for the events below (lib/importTiming, audit F1): how
      // long the parse took, and the link parser's own breakdown of it.
      openImportTiming(id);
      const parseStartedAt = performance.now();
      let parseTiming: ImportTiming & { parseMs?: number; importIndex: number } = { importIndex };
      const endParseTiming = () => {
        parseTiming = {
          importIndex,
          parseMs: Math.round(performance.now() - parseStartedAt),
          ...takeImportTiming(id),
        };
      };
      try {
        if (meterUnchecked(reservation, undefined, { importId: id, method: origin.source as MeteredMethod })) {
          throw new ImportError(
            "We couldn't check your free imports just now, so this one hasn't started. Please try again in a moment.",
            "meter_unavailable",
          );
        }
        const result = await work();
        endParseTiming();
        // A URL import is a website's page, and we keep none of a website's
        // own description (see `withoutWebsiteDescription`). The parser path
        // already drops it; this holds at the point of storage regardless.
        // Completeness (release 3) is kept for the event and the note, never
        // stored on the recipe (lib/importCompleteness).
        const recipes = (Array.isArray(result) ? result : [result]).map((recipe) =>
          takeCompleteness(origin.source === "url" ? withoutWebsiteDescription(recipe) : recipe),
        );
        // parseUrlAll/parseImages/parseText throw rather than resolve empty, so this
        // is a defensive guard, not an expected branch.
        if (recipes.length === 0) {
          throw new ImportError(
            "We couldn't find a complete recipe on that page. Try another link or paste the recipe text instead.",
            "no_recipe",
          );
        }
        if (recipes.length > 1) {
          track("multi_recipe_found", {
            source: origin.source,
            hostname: origin.hostname,
            count: recipes.length,
          });
        }
        // More recipes than can be added: a free account outside a cookbook
        // adds one (see `singleRecipeOnly` on this hook's options), and an
        // unbought cookbook has its free size. The cook chooses which, or takes
        // the way to all of them, whatever kind of import found them. Until
        // then the item stays a placeholder and the meter entry stays open, so
        // closing the picker counts nothing (lib/recipeChoice,
        // `addChosenRecipes`). Pro, a bought book, or a book with room for them
        // all take everything, unasked.
        // Each recipe added counts as one free import, so a counted import
        // asks even when everything fits, and never offers more than the
        // free imports left.
        const counts = metered && reservationCounts(reservation);
        const importsLeft = counts ? importsLeftFor(reservation) : null;
        const limit = choiceLimit({ singleRecipeOnly: singleRecipeOnlyRef.current, bookRoom: bookRoom(), importsLeft });
        const ask = onRecipesFoundRef.current;
        if (needsChoice(recipes.length, limit, counts) && ask) {
          if (singleRecipeOnlyRef.current) {
            track("pro_feature_encountered", {
              feature: "batch_print",
              source: origin.source === "image" ? "photo_multi_recipe" : "url_multi_recipe",
            });
          }
          awaitingChoice = true;
          choiceEventFields.set(id, {
            ...outcome,
            ...context,
            ...meterMsOf(reservation),
            ...meterImportedFields(reservation),
            ...parseTiming,
          });
          ask({
            itemId: id,
            source: origin.source === "image" || origin.source === "text" ? origin.source : "url",
            recipes,
            metered,
            ...(counts ? { counts } : {}),
            ...(importsLeft !== null ? { importsLeft } : {}),
            ...(opts?.dedupeInput ? { dedupeInput: opts.dedupeInput } : {}),
          });
          return;
        }
        // Nobody to ask (a page that never wired the picker): the first ones
        // that fit, rather than more than the account can hold.
        const allowed = limit === null ? recipes : recipes.slice(0, limit);
        // The first always lands (a full project was refused above); the rest
        // of a roundup while the project has room.
        const kept = allowed.slice(0, Math.max(1, fitProjectCapacity(usedBytes(id), allowed, recipeBytes)));
        const [first, ...rest] = kept;
        patch(id, { status: "ready", recipe: first, title: first.title || "Untitled recipe" });
        // Once per import, however many recipes a roundup brings.
        settle("success");
        // Watch for the cook rewriting it, the sign this "success" read the
        // recipe wrong (lib/importCorrections). Against the printable form,
        // the same one their edits arrive in.
        noteImported(id, origin.source, opts?.failedText ?? "", printableRecipe(first), parseTiming.fileKind ?? origin.fileKind);
        if (kept.length < allowed.length) {
          reportProjectFull(recipes.length, kept.length);
        } else if (!singleRecipeOnlyRef.current && kept.length < recipes.length) {
          onBookCapReachedRef.current?.({ found: recipes.length, kept: kept.length });
        }
        let extras: QueueItem[] = [];
        if (rest.length > 0) {
          // A roundup URL: keep the first recipe on this item and add the rest as
          // their own ready items.
          const base = itemsRef.current.find((it) => it.id === id);
          extras = extraItemsFor(base, origin.hostname ?? "", rest);
          commit([...itemsRef.current, ...extras]);
          if (counts) countExtraImports(id, origin.source as MeteredMethod, opts?.dedupeInput, rest);
          if (kept.length === recipes.length) onBatchAddedRef.current?.(kept.length);
        }
        // After the extras are in, so a cookbook's `bookRecipes` counts them.
        // One event per recipe, with the bloomed ones marked `extra`.
        const landing = {
          ...landingFields(),
          ...meterMsOf(reservation),
          ...meterImportedFields(reservation),
        };
        // The import's timing on its own event only: on every roundup extra
        // too, one slow import would count once per recipe it held.
        track("recipe_imported", {
          ...outcome,
          ...context,
          importId: id,
          ...landing,
          ...parseTiming,
          ...languageOf(first),
          ...completenessFields(first),
        });
        rest.forEach((recipe) =>
          track("recipe_imported", {
            ...outcome,
            ...context,
            importId: id,
            extra: true,
            ...landing,
            ...languageOf(recipe),
            ...completenessFields(recipe),
          }),
        );
        // Kept in Your recipes for a signed-in cook (lib/recipeLibrary).
        const landed = itemsRef.current.find((it) => it.id === id);
        if (landed) void keepImportedRecipes([{ ...landed, status: "ready", recipe: first }, ...extras]);
      } catch (err) {
        // Unless the parse succeeded and something after it threw.
        if (parseTiming.parseMs === undefined) endParseTiming();
        settle("failure");
        // A reserved documentation domain gets its own answer. The generic
        // "check the link and try again" treats a deliberate placeholder as a
        // typo in a real address, and it is the one failure where we know
        // exactly what happened.
        const meterDown = err instanceof ImportError && err.code === "meter_unavailable";
        const placeholder = origin.hostname && !meterDown ? placeholderHostMessage(origin.hostname) : null;
        const reason = truncateReason(err);
        const category = err instanceof ImportError ? err.code : "unknown";
        // The free hourly photo limit outside a cookbook: a limit, not a failed
        // import, so the cook gets the Pro offer alone, as for the used-up
        // allowance above (Amelia, 2026-12-01). The event below still counts
        // it, as `rate_limited`. A page that wired no offer keeps the card.
        const upgradeInstead = err instanceof ImportError && err.offersPro && onImportLimitReachedRef.current;
        if (upgradeInstead) {
          commit(itemsRef.current.filter((it) => it.id !== id));
          upgradeInstead({ source: origin.source, kind: "image_hourly" });
        } else patch(id, {
          status: "error",
          error:
            placeholder ??
            (err instanceof ImportError
              ? err.message
              : "We couldn't import that recipe. Check the source and try again."),
          // Carried on the item so the toast can be short without inventing a
          // reason: a placeholder host is its own bucket, not a parse failure.
          errorCode: placeholder ? "placeholder" : category,
          ...(err instanceof ImportError && err.offersPro ? { offersPro: true } : {}),
          ...tryInsteadOf(err),
        });
        // A reserved address is someone trying the box out, not a site that
        // failed to parse, so nothing about it is worth reproducing later. It
        // stays out of `debugInbox` entirely: the inbox is the list you read to
        // find real bugs, and every placeholder in it is a row you have to
        // recognise and dismiss before you reach one that matters.
        //
        // A search results page is kept out for the same reason. There is
        // nothing to reproduce: the parser was never asked, and the URL alone
        // already says everything the row could. PostHog still counts them
        // (`search_page`), which is where "how often does this happen" belongs.
        const answeredFromTheUrl =
          Boolean(placeholder) ||
          category === "search_page" ||
          category === "joined_links" ||
          category === "meter_unavailable";
        // Our AI was down or held back (G9): nothing about the input to
        // reproduce, and an outage wrote a row (and photo bytes) per import.
        // The event below still counts every one.
        const ourAIOutage =
          err instanceof ImportError && AI_OUTAGE_REASONS.has(err.meta?.cookPilotReason ?? "");
        let debugPath: string | null = null;
        if (!answeredFromTheUrl && !ourAIOutage) {
          // Best-effort: stash the failed input and link the event to it.
          // Capture never throws (see module).
          const captureMeta = { source: origin.source, category, reason };
          // Bytes to Storage (only an image has any): the folder is decided
          // now and the upload runs on by itself for as long as it takes, so
          // neither the row nor the event waits on it. Then one row in
          // `debugInbox` either way, carrying the URL or the pasted text itself
          // and a pointer to those bytes.
          debugPath = opts?.failedImages?.length
            ? captureFailedImportImages(opts.failedImages, captureMeta)
            : null;
          const row = recordFailedImport(captureMeta, {
            payload: opts?.failedText,
            imagePath: debugPath,
            imageCount: opts?.failedImages?.length ?? 0,
          });
          // The row carries on by itself past this; only the event stops waiting.
          await settledWithin(row, FAILED_CAPTURE_WAIT_MS);
        }
        track("recipe_import_failed", {
          ...outcome,
          reason,
          // Its own bucket, so a placeholder is never counted among the
          // not_found and unknown failures that describe the real parser.
          category: placeholder ? "placeholder" : category,
          ...(debugPath ? { debugPath } : {}),
          // Which bot-protection product refused us. Only ever set alongside
          // `blocked`, and only by the route, which is the one place that sees
          // the response itself.
          ...(err instanceof ImportError && err.meta ? err.meta : {}),
          ...meterMsOf(reservation),
          ...parseTiming,
        });
      } finally {
        if (!awaitingChoice) liveParseIds.delete(id);
      }
    },
    [patch, commit],
  );

  /**
   * A PDF read in the browser into its text, or its pages as photos when it is
   * a scan (lib/pdfImport), then parsed exactly as photos are, several recipes
   * and all. Shared by a PDF chosen in the Photo tab and one behind a link.
   * `failedImages` is filled with what was sent, for the failure capture.
   */
  const readPdfRecipes = useCallback(
    async (id: string, file: File, opts: AddImportOptions | undefined, failedImages: Array<Blob | string>) => {
      const { readPdfForImport } = await import("@/lib/pdfImport");
      const input = await readPdfForImport(file, (preview) => setImportPreview(id, preview));
      noteImportTiming(id, { fileKind: input.kind === "text" ? "pdf-text" : "pdf-scan", pageCount: input.pageCount });
      const forCookbook = photosForCookbook(cookbookModeRef.current, importContextRef.current, opts);
      if (input.kind === "text") {
        if (input.preview) failedImages.push(input.preview);
        return parseImages([], { forCookbook, ocrText: input.ocrText, fromPdf: true, importId: id });
      }
      failedImages.splice(0, failedImages.length, ...input.images);
      // A scanned page is the cook's own card or page, so in a cookbook it
      // becomes the recipe's photo the way a photo import's does. A typed
      // PDF's page is just text, so it doesn't.
      const storedPhoto =
        importContextRef.current?.context === "cookbook" ? storeImportedPhoto(input.images[0]) : undefined;
      return withImportedPhoto(await parseImages(input.images, { forCookbook, fromPdf: true, importId: id }), storedPhoto);
    },
    [],
  );

  const addUrl = useCallback(
    (rawUrl: string, opts?: AddImportOptions) => {
      const url = rawUrl.trim();
      if (!url) return;
      const key = canonicalUrl(unwrapRedirectUrl(url));
      const duplicate = key ? findDuplicateImport(itemsRef.current, key) : null;
      if (duplicate) {
        focusItem(duplicate.id);
        return;
      }

      // A redirect wrapper is resolved here, not at parse time, so everything
      // downstream sees the site the cook actually meant: the queue item is
      // titled with the recipe's host rather than `google.com`, the dedupe key
      // matches the same recipe pasted directly, and analytics records which
      // recipe site we struggled with instead of which doorway led to it.
      const normalizedUrl = unwrapRedirectUrl(normalizeImportURL(url));
      // Compute the hostname once — hostnameOf re-normalizes and re-parses its
      // input, so the source/title/analytics all reuse this instead of 3 calls.
      const host = hostnameOf(normalizedUrl);
      const id = uid();
      const item: QueueItem = {
        id,
        method: "url",
        source: host,
        originalUrl: normalizedUrl,
        status: "parsing",
        title: host,
        addedAt: Date.now(),
      };
      // An earlier attempt at this same link that never finished is replaced,
      // not kept beside the new one.
      const rest = withoutFailedIfSingle(
        key ? withoutSupersededImports(itemsRef.current, key) : itemsRef.current,
      );
      commit([...rest, item]);
      // A link to a PDF is read as a PDF, the way a recipe pasted into this box
      // is read as text (lib/pdfLink). An address that says it's a file skips
      // the parser, which can't read one; any other link goes to the parser,
      // and comes back here if CookPilot finds a PDF behind it.
      const failedImages: Array<Blob | string> = [];
      const readLinkedPdf = async () =>
        readPdfRecipes(id, await fetchLinkedPdf(normalizedUrl), opts, failedImages);
      const work = looksLikePdfLink(normalizedUrl)
        ? readLinkedPdf
        : async () => {
            try {
              return await parseUrlAll(normalizedUrl, { importId: id });
            } catch (err) {
              if (err instanceof ImportError && err.meta?.cookPilotReason === PDF_LINK_REASON) return readLinkedPdf();
              throw err;
            }
          };
      void runParse(
        id,
        // `normalizedUrl`, the same string handed to the parser — not `rawUrl`.
        // A link recorded in a form the parser was never given is a link that
        // reproduces something else, which is the one job this property has.
        // Normalizing only adds a missing scheme and unwraps a redirect
        // doorway; the query string is untouched.
        { source: "url", hostname: host, url: normalizedUrl },
        work,
        {
          failedText: normalizedUrl,
          failedImages,
          meterExempt: opts?.meterExempt,
          dedupeInput: meterDedupeInput({ kind: "url", url }),
        },
      ).finally(() => releaseImportPreview(id));
    },
    [commit, focusItem, readPdfRecipes, runParse],
  );

  /** The queue item every photo import starts as, before anything is read. */
  const queueImageItem = useCallback(
    (label: string): string => {
      const id = uid();
      const item: QueueItem = {
        id,
        method: "image",
        source: label,
        status: "parsing",
        title: label,
        addedAt: Date.now(),
      };
      commit([...withoutFailedIfSingle(itemsRef.current), item]);
      return id;
    },
    [commit],
  );

  /**
   * A PDF, picked where photos are (it is imported alone: the pickers never
   * mix one with photos). Read in the browser into its text, or its pages as
   * photos when it is a scan (lib/pdfImport), then parsed exactly as photos
   * are, several recipes and all.
   */
  const addPdfFile = useCallback(
    (id: string, file: File, opts?: AddImportOptions) => {
      // Failure captures are images (their storage path is .jpg), so a PDF
      // that can't be opened leaves none, and a read one leaves its pages.
      const failedImages: Array<Blob | string> = [];
      void runParse(id, { source: "image", fileKind: "pdf" }, () => readPdfRecipes(id, file, opts, failedImages), {
        failedImages,
        meterExempt: opts?.meterExempt,
      }).finally(() => releaseImportPreview(id));
    },
    [readPdfRecipes, runParse],
  );

  /**
   * Adds photos straight from the picker — the path every importer takes.
   *
   * Decoding and downscaling them (HEIC transcode included) is part of the
   * import, not a step before it. It used to run in the import form, which
   * meant the queue item only appeared once the photos were ready: the deck sat
   * empty through the slowest part of a photo import, and a photo the browser
   * could not read failed in a form that had already closed behind it, so the
   * import simply evaporated. Now the placeholder goes up first and `runParse`
   * owns the whole job, so a photo import waits, succeeds and fails exactly the
   * way a link does.
   */
  const addImageFiles = useCallback(
    (files: File[], label: string, opts?: AddImportOptions) => {
      if (files.length === 0) return;
      const id = queueImageItem(label);
      if (isPdf(files[0])) {
        addPdfFile(id, files[0], opts);
        return;
      }
      // The placeholder shows the photo being read (see lib/importPreviews).
      setImportPreview(id, files[0]);
      // Live array: the originals until they compress, then what the parser was
      // actually handed. Whichever it holds when something throws is what gets
      // stashed for debugging.
      const failedImages: Array<Blob | string> = [...files];
      // In a cookbook the photo itself becomes the recipe's image (see
      // lib/importedPhoto), saved while the recipe is being read.
      const storedPhoto =
        importContextRef.current?.context === "cookbook" ? storeImportedPhoto(files[0]) : undefined;
      void runParse(
        id,
        { source: "image", fileKind: "photo", pageCount: files.length },
        async () => {
          const images = await prepareImageDataUrls(files);
          failedImages.splice(0, failedImages.length, ...images);
          const forCookbook = photosForCookbook(cookbookModeRef.current, importContextRef.current, opts);
          return withImportedPhoto(await parseImages(images, { forCookbook, importId: id }), storedPhoto);
        },
        { failedImages, meterExempt: opts?.meterExempt },
      ).finally(() => releaseImportPreview(id));
    },
    [addPdfFile, queueImageItem, runParse],
  );

  /** Photos that were already decoded elsewhere — the SEO capture block reads
      them on its own page and hands the results over (see lib/pendingImport). */
  const addImages = useCallback(
    (images: string[], label: string, opts?: AddImportOptions) => {
      if (images.length === 0) return;
      const id = queueImageItem(label);
      setImportPreview(id, images[0]);
      const storedPhoto =
        importContextRef.current?.context === "cookbook" ? storeImportedPhoto(images[0]) : undefined;
      void runParse(
        id,
        { source: "image", fileKind: "photo", pageCount: images.length },
        async () => {
          const forCookbook = photosForCookbook(cookbookModeRef.current, importContextRef.current, opts);
          return withImportedPhoto(await parseImages(images, { forCookbook, importId: id }), storedPhoto);
        },
        { failedImages: images, meterExempt: opts?.meterExempt },
      ).finally(() => releaseImportPreview(id));
    },
    [queueImageItem, runParse],
  );

  const addText = useCallback(
    (text: string, opts?: AddImportOptions) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const id = uid();
      // Use the first non-empty line as a provisional title.
      const firstLine = trimmed.split("\n").map((l) => l.trim()).find(Boolean) ?? "Pasted recipe";
      const item: QueueItem = {
        id,
        method: "text",
        source: "Pasted text",
        status: "parsing",
        title: firstLine.slice(0, 60),
        addedAt: Date.now(),
      };
      commit([...withoutFailedIfSingle(itemsRef.current), item]);
      // Just a title: a card to fill in on the page, not an import. Nothing
      // is parsed, so nothing is counted against the free imports.
      const title = titleOnlyPaste(trimmed);
      const work = title
        ? async (): Promise<Recipe> => ({ title, ingredients: [], instructions: [] })
        : () => parseText(trimmed, { importId: id });
      void runParse(id, { source: "text" }, work, {
        failedText: trimmed,
        meterExempt: opts?.meterExempt || title !== null,
        dedupeInput: meterDedupeInput({ kind: "text", text: trimmed }),
      });
    },
    [commit, runParse],
  );

  /** Recipe-app picks waiting on the meter, so a second tap can't count one twice. */
  const reservingReadyIds = useRef(new Set<string>());

  /**
   * Asks the meter for each recipe-app pick in turn and answers the ones it
   * allowed. Each one is an import of its own: reserved, then settled as a
   * success straight away, since there's no parse that could fail. A recipe
   * already counted in the 30 days uses nothing (the server's dedupe, on its
   * id in the app). At the first refusal the rest stop there, and the page
   * says why, exactly as for a link. A meter that can't be reached lets them
   * through, as it does every import (see lib/importMeter).
   */
  const reserveReadyRecipes = useCallback(async (recipes: QueueItem[]): Promise<QueueItem[]> => {
    const allowed: QueueItem[] = [];
    recipes.forEach((recipe) => reservingReadyIds.current.add(recipe.id));
    try {
      for (const recipe of recipes) {
        const importId = uid();
        const method = recipe.method as MeteredMethod;
        const reservation = await reserveImport({ importId, method, dedupeInput: readyDedupeInput(recipe) });
        if (importRefused(reservation)) {
          const usage =
            reservation.status === "reserved" ? reservation.result.usage : rememberedImportUsage() ?? undefined;
          track("import_limit_reached", {
            source: method,
            ...importContextRef.current,
            importId,
            ...(usage ? { used: usage.used, limit: usage.limit } : {}),
          });
          onImportLimitReachedRef.current?.({ source: method, ...(usage ? { usage } : {}) });
          break;
        }
        settleImport(importId, "success");
        allowed.push(recipe);
      }
    } finally {
      recipes.forEach((recipe) => reservingReadyIds.current.delete(recipe.id));
    }
    return allowed;
  }, []);

  /**
   * Adds recipes that arrive already parsed — a CookPilot library, a Paprika
   * export. These skip `runParse` (there is nothing to parse), but each one is
   * still an import, so on the free plan each asks the meter first, exactly
   * like a link does (see `reserveReadyRecipes`). Answers how many landed.
   *
   * Async only when the meter is asked: otherwise the recipes are committed
   * before this returns, as they always were.
   */
  const addReadyRecipes = useCallback(
    async (recipes: QueueItem[], opts?: AddImportOptions): Promise<number> => {
      if (recipes.length === 0) return 0;
      const existingIds = new Set(itemsRef.current.map((item) => item.id));
      let nextRecipes = recipes.filter(
        (recipe) => !existingIds.has(recipe.id) && !reservingReadyIds.current.has(recipe.id),
      );
      // Same one-recipe ceiling as the bloom in `runParse` — the library
      // pickers already refuse to let a locked account select more than fits
      // (see `singleSelect`/`locked` on RecipeSourceList), so this only ever
      // bites if a commit somehow arrives oversized anyway. Never drop
      // silently: whatever this trims, `onMultiRecipeBlocked` says so.
      // A swap's pick takes the place of `replacesId`, which the page removes
      // once it lands, so that recipe doesn't count against the one allowed.
      const kept = withoutFailedIfSingle(itemsRef.current).filter((item) => item.id !== opts?.replacesId);
      // A pick handed over from the homepage's Cookbook tab arrives before the
      // book is switched on, so the gate above still reads "cards". It is a
      // book, and a book holds every recipe it was given (see `meterExempt`).
      if (singleRecipeOnlyRef.current && !opts?.meterExempt && !opts?.pickedAsMulti) {
        const allowed = Math.max(0, 1 - kept.length);
        if (nextRecipes.length > allowed) {
          onMultiRecipeBlockedRef.current?.({ source: "library", foundCount: nextRecipes.length });
          track("pro_feature_encountered", { feature: "batch_print", source: "library_multi_select" });
        }
        nextRecipes = nextRecipes.slice(0, allowed);
      }
      // An unbought cookbook's free size, for recipes that arrive ready.
      const fitting = fitBookRoom(nextRecipes, bookRoom());
      const capped = fitting.length < nextRecipes.length;
      if (capped) {
        onBookCapReachedRef.current?.({
          found: nextRecipes.length,
          kept: fitting.length,
          withheld: nextRecipes.slice(fitting.length),
        });
        nextRecipes = fitting;
      }
      // What the project's saved copy has room for (lib/projectCapacity.ts).
      const fits = fitProjectCapacity(projectItemBytes(kept), nextRecipes, itemBytes);
      const full = fits < nextRecipes.length;
      if (full) {
        reportProjectFull(nextRecipes.length, fits);
        nextRecipes = nextRecipes.slice(0, fits);
      }
      if (nextRecipes.length === 0) return 0;
      // Only a fresh pick from a recipe app is an import. A copy of a recipe
      // the cook already has (Your recipes, Print as recipe cards, one printed
      // on its own) arrives under a new id and is never counted again.
      const picks = nextRecipes.filter(isRecipeAppPick);
      const metered =
        picks.length > 0 &&
        meterGateFor({
          method: picks[0]!.method,
          cookbookMode: cookbookModeRef.current,
          clientPro: clientProRef.current,
          override: opts?.meterExempt,
        }) === "reserve";
      if (metered) {
        const allowed = new Set(await reserveReadyRecipes(picks));
        // The wait was short, but the list can have moved under it.
        const nowIds = new Set(itemsRef.current.map((item) => item.id));
        nextRecipes = nextRecipes.filter(
          (recipe) => !nowIds.has(recipe.id) && (!isRecipeAppPick(recipe) || allowed.has(recipe)),
        );
        if (nextRecipes.length === 0) return 0;
      }
      const keptNow = metered
        ? withoutFailedIfSingle(itemsRef.current).filter((item) => item.id !== opts?.replacesId)
        : kept;
      commit([...keptNow, ...nextRecipes]);
      if (!capped && !full && nextRecipes.length > 1) onBatchAddedRef.current?.(nextRecipes.length);
      // These can arrive from ANOTHER document: a Paprika pick made on the home
      // page is handed to /print through lib/pendingImport, and an object URL
      // dies with the document that minted it. A soft navigation keeps the same
      // document and hides that, so it only shows up on the hard-navigation
      // path — a photo silently missing from a recipe that plainly had one.
      // No-ops when the images are live or remote, which is every other caller.
      void rehydrateLocalPhotos(nextRecipes);
      // These arrive already parsed, so they never touch runParse — count them
      // here or the library sources silently miss from every import total.
      // No started/failed pair: there's no parse step that could fail.
      const landing = landingFields();
      nextRecipes.forEach((recipe) => {
        track("recipe_imported", {
          source: recipe.method,
          ...importContextRef.current,
          ...landing,
          ...languageOf(recipe.recipe),
        });
      });
      return nextRecipes.length;
    },
    [commit, rehydrateLocalPhotos, reserveReadyRecipes],
  );

  /**
   * Lands what the cook chose from an import that found several recipes (see
   * lib/recipeChoice) where the import's placeholder was, each mirroring its
   * link so retry and dedupe still key off the same source. They were parsed
   * with the import, so nothing is parsed again.
   *
   * This is where the import settles with the meter, once, however many were
   * chosen. Choosing none is closing the picker: the placeholder goes and the
   * import settles as a failure, so it never counts toward the free imports.
   *
   * The limits are applied again rather than trusted from the picker, because
   * the account can change while it is open (Pro bought from it, or the book
   * bought, takes them all). Answers how many landed.
   */
  const addChosenRecipes = useCallback(
    (choice: RecipeChoice, chosen: Recipe[]) => {
      liveParseIds.delete(choice.itemId);
      const eventFields = choiceEventFields.get(choice.itemId) ?? {};
      choiceEventFields.delete(choice.itemId);
      const base = itemsRef.current.find((it) => it.id === choice.itemId);
      // Still counted only while the meter would still count it: Pro, or the
      // book, bought from the picker takes them all uncounted.
      const counts =
        choice.counts === true &&
        meterGateFor({
          method: choice.source,
          cookbookMode: cookbookModeRef.current,
          clientPro: clientProRef.current,
          bookBought: bookBoughtRef.current,
        }) === "reserve";
      const limit = choiceLimit({
        singleRecipeOnly: singleRecipeOnlyRef.current,
        bookRoom: bookRoom(),
        importsLeft: counts ? choice.importsLeft ?? null : null,
      });
      const allowed = !base ? [] : limit === null ? chosen : chosen.slice(0, limit);
      // The project may have filled while the picker was open.
      const landing = allowed.slice(0, fitProjectCapacity(usedBytes(choice.itemId), allowed, recipeBytes));
      if (landing.length < allowed.length) reportProjectFull(allowed.length, landing.length);
      if (!base || landing.length === 0) {
        if (base) commit(itemsRef.current.filter((it) => it.id !== choice.itemId));
        if (choice.metered) settleImport(choice.itemId, "failure");
        return 0;
      }
      // Every chosen recipe is a new item, in the placeholder's place. Not the
      // placeholder itself: after a reload (the sign-in redirect on the way to
      // Pro) the print page reads it as something queued before it arrived,
      // and never pulls it into the job.
      const chosenItems = extraItemsFor(base, base.source, landing);
      commit(itemsRef.current.flatMap((it) => (it.id === choice.itemId ? chosenItems : [it])));
      if (choice.metered) settleImport(choice.itemId, "success");
      if (counts) countExtraImports(choice.itemId, choice.source, choice.dedupeInput, landing.slice(1));
      // After the recipes are in, so a cookbook's `bookRecipes` counts them.
      const fields = {
        source: base.method,
        ...(base.method === "url" && base.source ? { hostname: base.source } : {}),
        ...importContextRef.current,
        ...eventFields,
        importId: choice.itemId,
        chosen: true,
        ...landingFields(),
      };
      const [first, ...rest] = landing;
      track("recipe_imported", { ...fields, ...languageOf(first), ...completenessFields(first) });
      rest.forEach((recipe) =>
        track("recipe_imported", { ...fields, extra: true, ...languageOf(recipe), ...completenessFields(recipe) }),
      );
      void keepImportedRecipes(chosenItems);
      return landing.length;
    },
    [commit],
  );

  /**
   * Adds a blank page to the queue. Not an import: nothing is parsed, metered
   * or tracked, and it never counts toward a book's free recipes. The caller
   * puts it in the print job and in a chapter.
   */
  const addBlankPage = useCallback(() => {
    const page = newBlankPage();
    commit([...itemsRef.current, page]);
    return page.id;
  }, [commit]);

  /** Changes what is on one of the book's own pages. Only those pages: a
      recipe is never touched here. */
  const updateBookPage = useCallback(
    (id: string, changes: Partial<Pick<QueueItem, "pageContent" | "title">>) => {
      if (!isBookPage(itemsRef.current.find((it) => it.id === id))) return;
      patch(id, changes);
    },
    [patch],
  );

  const remove = useCallback(
    (id: string) => {
      const going = itemsRef.current.find((it) => it.id === id);
      commit(itemsRef.current.filter((it) => it.id !== id));
      // Undo can bring the recipe back, so its photo stays while it might.
      if (going && !historyIsRecording()) releaseLocalPhotos([going], itemsRef.current);
    },
    [commit],
  );

  const clear = useCallback(() => {
    const going = itemsRef.current;
    setFocusedItemId(null);
    resetHistory();
    commit([]);
    releaseLocalPhotos(going, itemsRef.current);
  }, [commit]);

  /** Replaces the browser queue when opening a saved project. */
  const replaceAll = useCallback(
    (incoming: QueueItem[]) => {
      // A project saved mid-import carries `parsing` items no parse is behind.
      const next = settleInterruptedParses(withoutBlankNotes(incoming));
      setFocusedItemId(next[0]?.id ?? null);
      resetHistory();
      commit(next);
      // The project may be older than this document — any photo it is still
      // holding locally needs a URL that works here.
      void rehydrateLocalPhotos(next);
    },
    [commit, rehydrateLocalPhotos],
  );

  const queue = {
    items,
    focusedItemId,
    focusNonce,
    hydrated,
    hydratedWithItems,
    addUrl,
    addImages,
    addImageFiles,
    addText,
    addReadyRecipes,
    addBlankPage,
    updateBookPage,
    addChosenRecipes,
    adoptUploadedPhotos,
    remove,
    clear,
    replaceAll,
    getItems,
    restoreItems: commit,
    focusItem,
    updateRecipe,
    configureImportGates,
  };
  const lifecycle = { itemsRef, setItems, setHydratedWithItems, setHydrated, rehydrateLocalPhotos };
  return [queue, lifecycle] as const;
}

type QueueLifecycle = ReturnType<typeof useQueueState>[1];

/** The queue's two effects: hydrate from session storage once, and flush
    coalesced writes when the tab goes away. Moved here unchanged. */
export function useQueueLifecycle({ itemsRef, setItems, setHydratedWithItems, setHydrated, rehydrateLocalPhotos }: QueueLifecycle) {
  // Hydrate from sessionStorage on mount (client only).
  useEffect(() => {
    const initial = readQueue();
    itemsRef.current = initial;
    lastWrittenQueueJson = serializeQueue(initial);
    setItems(initial);
    setHydratedWithItems(initial.length > 0);
    setHydrated(true);
    void rehydrateLocalPhotos(initial);
    // Mount only: `rehydrateLocalPhotos` is stable, and re-running this would
    // overwrite the live queue with whatever storage held at the time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Queue writes are coalesced (see `QUEUE_PERSIST_THROTTLE_MS`), so the last
  // fraction of a second of edits can still be in memory when the tab goes
  // away. Without this the throttle would be a straight downgrade in
  // durability: today's write is synchronous and therefore never behind.
  //
  // Same pair lib/project.ts uses to protect the meta mirror, for the same
  // reason. `pagehide` is the reliable teardown signal (close, navigation, and
  // mobile bfcache freeze); `visibilitychange` → hidden covers backgrounding,
  // which on mobile is often the last callback before the page is discarded.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushQueueWrites();
    };
    window.addEventListener("pagehide", flushQueueWrites);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flushQueueWrites);
      document.removeEventListener("visibilitychange", onVisibility);
      // Unmounting is itself a teardown — don't strand a pending write.
      flushQueueWrites();
    };
  }, []);
}

export function useQueue() {
  const [queue, lifecycle] = useQueueState();
  useQueueLifecycle(lifecycle);
  return queue;
}
