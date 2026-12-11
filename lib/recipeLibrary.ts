"use client";

import type { PrintProject, QueueItem, Recipe } from "@/types/recipe";
import { importSearchText } from "@/lib/importSummary";
import { ingredientText } from "@/lib/recipeCardLayout";
import { isBookPage } from "@/lib/bookPages";
import { copiesOfPickedRecipes } from "@/lib/savedRecipeCopies";
import { recipeToShare } from "@/lib/linkedRecipes";
import { projectListTitle } from "@/lib/projectLibrary";
import { uid as newId } from "@/lib/ids";

/**
 * Your recipes: every recipe a signed-in cook has brought in, wherever it went.
 *
 * It is a history: a recipe stays until the cook deletes it here, whatever
 * happens to the projects it was in. Two halves, merged when the list is drawn:
 * - Recipes in saved projects, read from the projects themselves, so an edit
 *   made in a project is what this list shows while the project has it.
 * - Kept copies, in the account's own `recipes` collection. Every parsed
 *   import is kept the moment it succeeds (`keepImportedRecipes`), and every
 *   recipe in a project is kept as the project saves, as it is deleted, and
 *   when this list loads (`keepProjectRecipes`). That is what keeps a recipe
 *   here once it leaves its project: removed from a deck, or the whole project
 *   deleted. Before 2026-12-03 only parsed imports were kept, so a recipe that
 *   was typed in, picked from CookPilot or Paprika, or edited in a project went
 *   from this list along with the project.
 *
 * One row per recipe. The same page imported twice, or an import that is also
 * in a project, is one row, showing the project's (edited) copy. Using a row
 * always makes a separate copy (lib/savedRecipeCopies), never a link.
 */

const LIBRARY_LIMIT = 2000;

export interface LibraryRecipeDoc {
  recipe: Recipe;
  title: string;
  method: string;
  source: string;
  sourceUrl?: string;
  importedAt: number;
  /** A row the cook removed from Your recipes that lives on in a project:
      the project keeps its copy, the list stops showing it. `rowKey` is the
      row's `key`. */
  hidden?: boolean;
  /** On a hidden marker, the row it hides. On a copy kept from a project, the
      key that project copy's row goes by, so a row removed while the project
      had it stays removed once the project is gone. */
  rowKey?: string;
}

export interface LibraryProjectRef {
  id: string;
  title: string;
  cookbook: boolean;
}

export interface LibraryRow {
  key: string;
  title: string;
  image?: string;
  sourceHost?: string;
  addedAt: number;
  /** When the recipe was last changed: its project's last save, or the import. */
  editedAt: number;
  projects: LibraryProjectRef[];
  searchText: string;
  /** The copy to show and to use. */
  recipe: Recipe;
  item: QueueItem;
  /** Where `recipe` came from when it is a project's copy. */
  project?: PrintProject;
  /** The kept imports behind this row (what Delete removes). */
  libraryDocIds: string[];
  /** The links (a book and its cards) any copy in this row shares through. */
  linkIds: string[];
}

export type LibrarySort = "newest" | "oldest" | "edited" | "az";
/** "all", "loose" (in no project) or a project id. */
export type LibraryFilter = string;

export function libraryPath(uid: string) {
  return ["products", "recipePrinter", "users", uid, "recipes"] as const;
}

/** A page's address without what varies between visits to it. */
export function normalizeSourceUrl(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) return undefined;
    parsed.hash = "";
    Array.from(parsed.searchParams.keys()).forEach((key) => {
      if (/^(utm_|fbclid|gclid|mc_|ref$|igshid|si$)/i.test(key)) parsed.searchParams.delete(key);
    });
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "");
    const query = parsed.searchParams.toString();
    return `${host}${path}${query ? `?${query}` : ""}`;
  } catch {
    return undefined;
  }
}

function hostOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function titleKey(title: string | undefined): string {
  return (title ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** What makes two copies the same recipe: the page and the title (a roundup
    page holds several), or nothing when there is no page to go by. */
function sameRecipeKey(sourceUrl: string | undefined, title: string | undefined): string | undefined {
  const page = normalizeSourceUrl(sourceUrl);
  return page ? `${page}#${titleKey(title)}` : undefined;
}

function sourceUrlOf(item: Pick<QueueItem, "originalUrl">, recipe: Recipe): string | undefined {
  return recipe.sourceUrl || item.originalUrl || undefined;
}

/** Only images that will still load later: a `blob:` or `data:` photo dies with
    the page (or would bloat the document), and is left out. */
function lastingImage(image: string | undefined): string | undefined {
  return image && /^https:\/\//.test(image) ? image : undefined;
}

function hiddenDocIdFor(rowKey: string): string {
  return `h_${fnv1a(rowKey)}_${fnv1a(rowKey.split("").reverse().join(""))}`;
}

/** The same page imported again overwrites its row rather than adding one,
    and so does the same recipe kept again from a project. */
function libraryDocIdFor(item: QueueItem, recipe: Recipe): string {
  const key = sameRecipeKey(sourceUrlOf(item, recipe), recipe.title);
  if (key) return `u_${fnv1a(key)}_${fnv1a(key.split("").reverse().join(""))}`;
  // A book and its cards are one recipe: one kept copy between them.
  if (item.link?.id) return `l_${item.link.id.replace(/\//g, "_")}`;
  return `i_${item.id.replace(/\//g, "_")}`;
}

/** The key a project copy's row goes by (see `buildLibraryRows`). */
function projectRowKey(project: PrintProject, item: QueueItem, recipe: Recipe): string {
  return (
    (item.link?.id && `link_${item.link.id}`) ||
    sameRecipeKey(sourceUrlOf(item, recipe), recipe.title) ||
    `p_${project.id}_${item.id}`
  );
}

async function signedInUid(): Promise<string | null> {
  const { currentFirebaseAuth } = await import("@/lib/firebase/client");
  const user = currentFirebaseAuth()?.currentUser;
  return user && !user.isAnonymous ? user.uid : null;
}

/** An import as Your recipes keeps it. */
function importedEntry(item: QueueItem, now: number): LibraryRecipeDoc {
  const recipe = item.recipe!;
  return {
    recipe: { ...recipe, image: lastingImage(recipe.image) },
    title: recipe.title || item.title || "Untitled recipe",
    method: item.method,
    source: item.source ?? "",
    sourceUrl: sourceUrlOf(item, recipe),
    importedAt: now,
  };
}

/**
 * Keeps successful imports: in Your recipes for a signed-in cook, on this
 * browser for a signed-out one (lib/localRecipeHistory). Fire and forget: a failure
 * here never touches the import, and the recipe is still in the open project.
 */
export async function keepImportedRecipes(items: QueueItem[]): Promise<void> {
  try {
    const ready = items.filter((item) => item.recipe && !isBookPage(item));
    if (ready.length === 0) return;
    const uid = await signedInUid();
    if (!uid) {
      // Signed out: kept on this browser, to move into Your recipes on
      // sign-in (lib/localRecipeHistory).
      const { rememberLocally } = await import("@/lib/localRecipeHistory");
      const now = Date.now();
      rememberLocally(ready.map((item) => ({ id: libraryDocIdFor(item, item.recipe!), ...importedEntry(item, now) })));
      return;
    }
    const [{ doc, runTransaction }, { getDb }, { stripUndefined }] = await Promise.all([
      import("firebase/firestore"),
      import("@/lib/firebase/db"),
      import("@/lib/firebase/stripUndefined"),
    ]);
    const db = getDb();
    const now = Date.now();
    const written: string[] = [];
    // A transaction, like every other save here (lib/printProjects): it
    // commits in one request, where a batch opens Firestore's streaming write
    // channel and leaves it open, which WebKit reports as an error when the
    // page moves on (and would hold Safari's print() while it lasts).
    await runTransaction(db, async (transaction) => {
      for (const item of ready) {
        const recipe = item.recipe!;
        const entry = importedEntry(item, now);
        const id = libraryDocIdFor(item, recipe);
        transaction.set(doc(db, ...libraryPath(uid), id), stripUndefined(entry));
        written.push(id);
        // Importing a page again brings back a row that was removed from the list.
        const page = sameRecipeKey(entry.sourceUrl, recipe.title);
        if (page) transaction.delete(doc(db, ...libraryPath(uid), hiddenDocIdFor(page)));
      }
    });
    // A fresh import replaced whatever a project kept under that id, so the
    // project's copy is written again on its next save.
    forgetKept(uid, written);
  } catch (error) {
    console.warn("RecipePrinter: could not keep an import in Your recipes", error);
  }
}

type KeptDoc = LibraryRecipeDoc & { id: string };

/** Keys in a fixed order, so the same recipe always prints the same. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** What a kept copy says, as Firestore stores it (undefined fields gone),
    leaving out when it was kept: the same recipe kept again changes nothing. */
function keptFingerprint(entry: LibraryRecipeDoc): string {
  const stored = JSON.parse(JSON.stringify(entry)) as Partial<KeptDoc>;
  delete stored.importedAt;
  delete stored.id;
  return fnv1a(stableJson(stored));
}

/**
 * What this device last kept for each copy, so a project's autosave writes
 * only the recipes that changed. In memory, and in localStorage so a reload
 * doesn't rewrite a whole cookbook. Never the record itself: losing it only
 * costs a rewrite.
 */
const keptOnThisDevice = new Map<string, Map<string, string>>();

function keptCache(uid: string): Map<string, string> {
  let cache = keptOnThisDevice.get(uid);
  if (cache) return cache;
  cache = new Map();
  try {
    const raw = globalThis.localStorage?.getItem(`rp-library-kept:${uid}`);
    if (raw) Object.entries(JSON.parse(raw) as Record<string, string>).forEach(([id, print]) => cache!.set(id, print));
  } catch {
    // Unreadable is the same as empty.
  }
  keptOnThisDevice.set(uid, cache);
  return cache;
}

function storeKeptCache(uid: string): void {
  try {
    globalThis.localStorage?.setItem(`rp-library-kept:${uid}`, JSON.stringify(Object.fromEntries(keptCache(uid))));
  } catch {
    // Full or blocked: the next session rewrites, nothing is lost.
  }
}

function forgetKept(uid: string, ids: string[]): void {
  const cache = keptCache(uid);
  ids.forEach((id) => cache.delete(id));
  storeKeptCache(uid);
}

/** Every recipe in a project, as the copy Your recipes keeps of it. */
function keptCopiesOf(project: PrintProject): Array<{ id: string; entry: LibraryRecipeDoc }> {
  const ownPhotosOnly = Boolean(project.settings?.cookbookMode && project.settings?.ownPhotosOnly);
  const copies: Array<{ id: string; entry: LibraryRecipeDoc }> = [];
  for (const section of project.sections ?? []) {
    for (const item of section.items ?? []) {
      if (!item.recipe || item.status !== "ready" || isBookPage(item)) continue;
      // As the project shows it: its photo choice applied, like a pick.
      const recipe = recipeToShare(item.recipe, project.itemPlacements?.[item.id], ownPhotosOnly);
      copies.push({
        id: libraryDocIdFor(item, recipe),
        entry: {
          recipe: { ...recipe, image: lastingImage(recipe.image) },
          title: recipe.title || item.title || "Untitled recipe",
          method: item.method,
          source: item.source ?? "",
          sourceUrl: sourceUrlOf(item, recipe),
          importedAt: Math.round(item.addedAt || project.createdAt || Date.now()),
          rowKey: projectRowKey(project, item, recipe),
        },
      });
    }
  }
  return copies;
}

/** One keep at a time, so two saves never race over what is already kept. */
let keeping: Promise<unknown> = Promise.resolve();

/** Firestore takes 500 writes a commit; recipes are big, so far fewer. */
const KEEP_CHUNK = 50;

/**
 * Keeps a copy of every recipe in these projects in Your recipes, so the
 * recipes outlive the projects. Called on every project save, before a
 * project is deleted, and when Your recipes loads (which also catches recipes
 * saved before this existed).
 *
 * Writes only copies that changed: `existing` is what the account already
 * holds, when the caller has read it, and this device remembers the rest.
 * Answers every copy it holds now, written or not, for the page to show
 * without a re-read. Never throws: a recipe that fails to keep is still in its
 * project, and is kept on the next save.
 */
export function keepProjectRecipes(
  projects: Array<PrintProject | null | undefined>,
  options: { uid?: string; existing?: KeptDoc[] } = {},
): Promise<KeptDoc[]> {
  const run = keeping.then(async (): Promise<KeptDoc[]> => {
    try {
      const owned = projects.filter((project): project is PrintProject => Boolean(project));
      if (owned.length === 0) return [];
      const uid = options.uid ?? (await signedInUid());
      if (!uid) return [];
      const cache = keptCache(uid);
      for (const entry of options.existing ?? []) {
        if (!entry.hidden && entry.recipe) cache.set(entry.id, keptFingerprint(entry));
      }
      const wanted = keptCopiesFor(uid, owned, options.existing ?? []);
      const toWrite = wanted.filter((copy) => cache.get(copy.id) !== keptFingerprint(copy));
      if (toWrite.length > 0) {
        const [{ doc, runTransaction }, { getDb }, { stripUndefined }] = await Promise.all([
          import("firebase/firestore"),
          import("@/lib/firebase/db"),
          import("@/lib/firebase/stripUndefined"),
        ]);
        const db = getDb();
        for (let index = 0; index < toWrite.length; index += KEEP_CHUNK) {
          const chunk = toWrite.slice(index, index + KEEP_CHUNK);
          // A transaction, not a batch: see `keepImportedRecipes`.
          await runTransaction(db, async (transaction) => {
            for (const { id, ...entry } of chunk) {
              transaction.set(doc(db, ...libraryPath(uid), id), stripUndefined(entry));
            }
          });
          chunk.forEach((copy) => cache.set(copy.id, keptFingerprint(copy)));
          storeKeptCache(uid);
        }
      }
      return wanted;
    } catch (error) {
      console.warn("RecipePrinter: could not keep a project's recipes in Your recipes", error);
      return [];
    }
  });
  keeping = run;
  return run;
}

/**
 * Keeps a project's recipes before it is deleted. Waits for the project's
 * recipes to arrive only for a signed-in owner, so a delete never hangs on a
 * read it has no use for.
 */
export async function keepRecipesOfDeletedProject(
  ownerUid: string,
  project: Promise<PrintProject | null>,
): Promise<void> {
  const uid = await signedInUid().catch(() => null);
  if (!uid || uid !== ownerUid) return;
  await keepProjectRecipes([await project.catch(() => null)], { uid });
}

/** The photos kept copies use: a deleted project's photo that one of them
    shows is still in use. */
export async function libraryPhotoUrls(uid: string): Promise<string[]> {
  const docs = await loadLibraryRecipes(uid);
  return docs.flatMap((entry) => (entry.recipe ? JSON.stringify(entry.recipe).match(/https:\/\/[^"\\\s]+/g) ?? [] : []));
}

export async function loadLibraryRecipes(uid: string): Promise<Array<LibraryRecipeDoc & { id: string }>> {
  const [{ collection, getDocsFromServer, limit, orderBy, query }, { getDb }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
  ]);
  const snapshot = await getDocsFromServer(
    query(collection(getDb(), ...libraryPath(uid)), orderBy("importedAt", "desc"), limit(LIBRARY_LIMIT)),
  );
  return snapshot.docs.map((entry) => ({ id: entry.id, ...(entry.data() as LibraryRecipeDoc) }));
}

/**
 * Takes rows out of Your recipes (a recipe that imported wrong, say). A kept
 * import is deleted. A recipe that is also in a project stays in the project,
 * which is the cook's to edit there; the list just stops showing it. Answers
 * the documents as they now stand, for the page to show without a re-read.
 */
export async function removeLibraryRows(
  uid: string,
  rows: LibraryRow[],
): Promise<{ deletedIds: string[]; hidden: Array<LibraryRecipeDoc & { id: string }> }> {
  const [{ doc, runTransaction }, { getDb }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
  ]);
  const db = getDb();
  const deletedIds: string[] = [];
  const hidden: Array<LibraryRecipeDoc & { id: string }> = [];
  const now = Date.now();
  // A transaction, not a batch: see `keepImportedRecipes`.
  await runTransaction(db, async (transaction) => {
    deletedIds.length = 0;
    hidden.length = 0;
    for (const row of rows) {
      for (const id of row.libraryDocIds) {
        transaction.delete(doc(db, ...libraryPath(uid), id));
        deletedIds.push(id);
      }
      if (row.projects.length > 0) {
        const marker = {
          id: hiddenDocIdFor(row.key),
          hidden: true,
          rowKey: row.key,
          title: row.title,
          recipe: {} as Recipe,
          method: "hidden",
          source: "",
          importedAt: now,
        };
        const { id, ...data } = marker;
        transaction.set(doc(db, ...libraryPath(uid), id), data);
        hidden.push(marker);
      }
    }
  });
  forgetKept(uid, deletedIds);
  return { deletedIds, hidden };
}

function searchTextOf(recipe: Recipe, ...extra: Array<string | undefined>): string {
  return importSearchText(
    recipe.title,
    recipe.sourceName,
    hostOf(recipe.sourceUrl),
    ...extra,
    ...(recipe.tags ?? []),
    ...(recipe.ingredients ?? []).map(ingredientText),
  );
}

/** A title as a cook would read it: case, spacing, punctuation and accents
    aside ("Lemon  Chicken!" is "lemon chicken"). */
function looseTitleKey(title: string | undefined): string {
  return (title ?? "")
    .replace(/&amp;/gi, "&")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s!-/:-@[-`{-~\u00a0-\u00bf\u2000-\u206f\u3000-\u303f]+/g, " ")
    .trim();
}

/** The words of a recipe, for telling copies apart when there is no page to go
    by (a photo or pasted recipe). Nothing to compare when it has no
    ingredients or steps. */
function contentKey(recipe: Recipe): string | undefined {
  const lines = [
    ...(recipe.ingredients ?? []).map(ingredientText),
    ...(recipe.instructions ?? []).map((step) => step?.text ?? ""),
  ]
    .map(looseTitleKey)
    .filter(Boolean);
  if (lines.length === 0) return undefined;
  const text = [looseTitleKey(recipe.title), ...lines].join("|");
  return `c_${fnv1a(text)}_${fnv1a(text.split("").reverse().join(""))}`;
}

/**
 * Every name one copy of a recipe goes by. Two copies sharing any of them are
 * the same recipe. Picks from Your recipes make separate copies with nothing
 * tying them to where they came from, so a recipe is known by its link (a
 * book and its cards), its page (each address it was read from, with its
 * title, as a roundup page holds several) and its words (a photo or pasted
 * recipe, or a copy that lost its page).
 */
function matchKeysOf(recipe: Recipe, urls: Array<string | undefined>, linkId?: string): string[] {
  const keys: string[] = [];
  if (linkId) keys.push(`link_${linkId}`);
  for (const url of urls) {
    const page = normalizeSourceUrl(url);
    if (page) keys.push(`m_${page}#${looseTitleKey(recipe.title)}`);
  }
  const words = contentKey(recipe);
  if (words) keys.push(words);
  return keys;
}

interface LibraryCopy {
  /** The row's key when this copy is the one shown: kept as it always was,
      since removed rows are remembered by it. */
  key: string;
  /** Every other key this copy's row was ever given, for removed rows. */
  aliases: string[];
  match: string[];
  project?: PrintProject;
  ref?: LibraryProjectRef;
  item: QueueItem;
  recipe: Recipe;
  doc?: LibraryRecipeDoc & { id: string };
}

/**
 * One row per recipe, from the kept imports and the saved projects, and the
 * one rule both "Your recipes" lists use (/projects, and the Add recipes
 * picker, which passes no imports). A project copy wins over the import it
 * started as (it may have been edited), and the most recently saved project
 * wins among projects.
 */
export function buildLibraryRows(
  docs: Array<LibraryRecipeDoc & { id: string }>,
  projects: PrintProject[],
): LibraryRow[] {
  const hiddenKeys = new Set(docs.flatMap((entry) => (entry.hidden && entry.rowKey ? [entry.rowKey] : [])));
  const newestFirst = [...projects].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const copies: LibraryCopy[] = [];

  for (const project of newestFirst) {
    const ref: LibraryProjectRef = {
      id: project.id,
      title: projectListTitle(project),
      cookbook: project.kind !== "printProject",
    };
    for (const section of project.sections ?? []) {
      for (const item of section.items ?? []) {
        if (!item.recipe || item.status !== "ready" || isBookPage(item)) continue;
        const recipe = item.recipe;
        const linkKey = item.link?.id ? `link_${item.link.id}` : undefined;
        const pageKey = sameRecipeKey(sourceUrlOf(item, recipe), recipe.title);
        const ownKey = `p_${project.id}_${item.id}`;
        copies.push({
          key: linkKey || pageKey || ownKey,
          aliases: [linkKey, pageKey, ownKey].filter((key): key is string => Boolean(key)),
          match: matchKeysOf(recipe, [recipe.sourceUrl, item.originalUrl], item.link?.id),
          project,
          ref,
          item,
          recipe,
        });
      }
    }
  }

  for (const entry of docs) {
    if (!entry.recipe || entry.hidden) continue;
    const pageKey = sameRecipeKey(entry.sourceUrl, entry.recipe.title);
    const ownKey = `d_${entry.id}`;
    copies.push({
      key: pageKey ?? ownKey,
      aliases: [pageKey, ownKey, entry.rowKey].filter((key): key is string => Boolean(key)),
      match: matchKeysOf(entry.recipe, [entry.sourceUrl, entry.recipe.sourceUrl]),
      item: {
        id: entry.id,
        method: entry.method as QueueItem["method"],
        source: entry.source,
        originalUrl: entry.sourceUrl,
        status: "ready",
        title: entry.title,
        recipe: entry.recipe,
        addedAt: entry.importedAt,
      },
      recipe: entry.recipe,
      doc: entry,
    });
  }

  // Copies that share any key are one recipe, even through a third copy (a
  // picked copy with the page, and another of it without).
  const parent = copies.map((_, index) => index);
  const find = (index: number): number => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  const firstWithKey = new Map<string, number>();
  copies.forEach((copy, index) => {
    for (const key of copy.match) {
      const other = firstWithKey.get(key);
      if (other === undefined) firstWithKey.set(key, index);
      else {
        const [a, b] = [find(other), find(index)];
        // The earlier copy leads: projects come first, newest first.
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
  });

  const groups = new Map<number, LibraryCopy[]>();
  copies.forEach((copy, index) => {
    const root = find(index);
    const group = groups.get(root);
    if (group) group.push(copy);
    else groups.set(root, [copy]);
  });

  const rows: LibraryRow[] = [];
  groups.forEach((group) => {
    if (group.some((copy) => copy.aliases.some((key) => hiddenKeys.has(key)))) return;
    const shown = group[0];
    const projectRefs: LibraryProjectRef[] = [];
    const libraryDocIds: string[] = [];
    let addedAt = Infinity;
    for (const copy of group) {
      if (copy.ref && !projectRefs.some((ref) => ref.id === copy.ref!.id)) projectRefs.push(copy.ref);
      if (copy.doc && !libraryDocIds.includes(copy.doc.id)) libraryDocIds.push(copy.doc.id);
      const added = copy.doc ? copy.doc.importedAt : copy.item.addedAt || copy.project?.createdAt;
      if (added) addedAt = Math.min(addedAt, added);
    }
    const editedAt = shown.project
      ? shown.project.updatedAt || shown.item.addedAt || 0
      : shown.doc?.importedAt || 0;
    const sourceHost = hostOf(shown.doc ? shown.doc.sourceUrl : sourceUrlOf(shown.item, shown.recipe));
    rows.push({
      key: shown.key,
      title: shown.doc ? shown.doc.title : shown.recipe.title || shown.item.title || "Untitled recipe",
      image: shown.recipe.image || undefined,
      sourceHost,
      addedAt: Number.isFinite(addedAt) ? addedAt : editedAt,
      editedAt,
      projects: projectRefs,
      searchText: searchTextOf(shown.recipe, sourceHost, ...projectRefs.map((ref) => ref.title)),
      recipe: shown.recipe,
      item: shown.item,
      project: shown.project,
      libraryDocIds,
      linkIds: Array.from(new Set(group.flatMap((copy) => (copy.item.link?.id ? [copy.item.link.id] : [])))),
    });
  });
  return rows;
}

export function visibleLibraryRows(
  rows: LibraryRow[],
  { query, filter, sort }: { query: string; filter: LibraryFilter; sort: LibrarySort },
): LibraryRow[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = rows.filter((row) => {
    if (filter === "loose" && row.projects.length > 0) return false;
    if (filter !== "all" && filter !== "loose" && !row.projects.some((ref) => ref.id === filter)) return false;
    return terms.every((term) => row.searchText.includes(term));
  });
  const byTitle = (a: LibraryRow, b: LibraryRow) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true });
  return filtered.sort((a, b) => {
    if (sort === "az") return byTitle(a, b);
    if (sort === "oldest") return a.addedAt - b.addedAt || byTitle(a, b);
    if (sort === "edited") return b.editedAt - a.editedAt || byTitle(a, b);
    return b.addedAt - a.addedAt || byTitle(a, b);
  });
}

/** Separate copies of the chosen rows, ready to open in a new project. */
export function copiesOfLibraryRows(rows: LibraryRow[]): QueueItem[] {
  return rows.map((row) => {
    if (row.project) return copiesOfPickedRecipes([{ project: row.project, item: row.item }])[0];
    return {
      id: newId(),
      method: row.item.method,
      source: row.item.source,
      originalUrl: row.item.originalUrl,
      status: "ready",
      title: row.title,
      recipe: { ...row.recipe },
      addedAt: Date.now(),
    };
  });
}

/** The copies `keepProjectRecipes` holds for these projects, without writing. */
function keptCopiesFor(uid: string, projects: PrintProject[], existing: KeptDoc[]): KeptDoc[] {
  const hiddenKeys = new Set(existing.flatMap((entry) => (entry.hidden && entry.rowKey ? [entry.rowKey] : [])));
  const byId = new Map(existing.map((entry) => [entry.id, entry]));
  const copies = new Map<string, KeptDoc>();
  for (const project of projects) {
    if (project.ownerUid && project.ownerUid !== uid) continue;
    for (const { id, entry } of keptCopiesOf(project)) {
      if ((entry.rowKey && hiddenKeys.has(entry.rowKey)) || copies.has(id)) continue;
      const kept = byId.get(id);
      const importedAt = kept && !kept.hidden ? Math.min(entry.importedAt, kept.importedAt || Infinity) : entry.importedAt;
      copies.set(id, { id, ...entry, importedAt });
    }
  }
  return Array.from(copies.values());
}

/**
 * Every saved project in full, a few at a time, plus the kept copies.
 * `onProgress` hears what has arrived so far: first once the kept imports and
 * the first few projects are in, then after each later few, so the Recipes
 * list can show its first rows without waiting for every project.
 */
export async function loadLibrary(
  uid: string,
  projectIds: string[],
  onProgress?: (part: { docs: Array<LibraryRecipeDoc & { id: string }>; projects: PrintProject[] }) => void,
): Promise<{ docs: Array<LibraryRecipeDoc & { id: string }>; projects: PrintProject[] }> {
  const { loadPrintProject } = await import("@/lib/printProjects");
  const projects: PrintProject[] = [];
  // Kept imports are the newer half: until firestore.rules carries the
  // recipes/{id} match, reading them is refused, and the projects' recipes
  // should still show. Any other failure is still a failure to load.
  const docsPromise = loadLibraryRecipes(uid).catch((error: { code?: string }) => {
    if (error?.code === "permission-denied") return [];
    throw error;
  });
  let index = 0;
  do {
    const batch = await Promise.all(
      projectIds.slice(index, index + 4).map((id) => loadPrintProject(uid, id).catch(() => null)),
    );
    batch.forEach((project) => project && projects.push(project));
    index += 4;
    onProgress?.(withKeptCopies(uid, await docsPromise, [...projects]));
  } while (index < projectIds.length);
  const docs = await docsPromise;
  // Every project recipe kept, including ones saved before projects kept
  // them. Not awaited: the list shows the copies now, so a project deleted on
  // this page leaves its recipes listed, and the writes finish behind it.
  void keepProjectRecipes(projects, { uid, existing: docs });
  return withKeptCopies(uid, docs, projects);
}

/** The kept docs with these projects' copies folded in, as the list reads them. */
function withKeptCopies(
  uid: string,
  docs: KeptDoc[],
  projects: PrintProject[],
): { docs: Array<LibraryRecipeDoc & { id: string }>; projects: PrintProject[] } {
  const kept = new Map(keptCopiesFor(uid, projects, docs).map((entry) => [entry.id, entry]));
  return { docs: [...docs.filter((entry) => !kept.has(entry.id)), ...Array.from(kept.values())], projects };
}
