/**
 * Recipes a signed-out visitor imported on this browser, kept so they can be
 * added again without another import, after closing the tab or running out of
 * free imports (Amelia, 2026-12-11). Not unfinished projects: only recipes that
 * imported successfully, one row per recipe, in the same shape and with the
 * same ids Your recipes keeps for an account (lib/recipeLibrary), so a recipe
 * imported twice is one row here and one row there.
 *
 * Only what this browser imported itself is ever written here, from the
 * import's own success (`keepImportedRecipes`), so nothing another customer
 * imported, cached or otherwise, can arrive here and skip the allowance.
 *
 * On sign-in the rows move into that account's Your recipes
 * (`adoptLocalHistory`) and leave the browser, so the next person to use it
 * signed out starts with none. A failed move keeps them here for the next
 * sign-in. While signed in nothing is written here: the account keeps them.
 */
import { useSyncExternalStore } from "react";
import type { LibraryRecipeDoc } from "@/lib/recipeLibrary";

const STORAGE_KEY = "recipeprinter:recipe-history:v1";
/** Enough for months of imports; the oldest go first past it. */
export const LOCAL_HISTORY_MAX = 150;
/** About a third of a browser's usual 5 MB, leaving room for the open project. */
export const LOCAL_HISTORY_MAX_BYTES = 1_500_000;

export type LocalHistoryEntry = LibraryRecipeDoc & { id: string };

const listeners = new Set<() => void>();

/** Hears every change, for a list that shows the history. */
export function subscribeLocalHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Newest first. Unreadable is the same as empty. */
export function readLocalHistory(): LocalHistoryEntry[] {
  try {
    const raw = storage()?.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is LocalHistoryEntry =>
        typeof entry?.id === "string" &&
        typeof entry?.importedAt === "number" &&
        Boolean(entry?.recipe) &&
        typeof entry.recipe === "object" &&
        // A recipe as an import made it: anything else (an older or edited
        // copy) is left out rather than allowed to break the list.
        Array.isArray(entry.recipe.ingredients) &&
        Array.isArray(entry.recipe.instructions) &&
        entry.recipe.ingredients.every((line: unknown) => typeof line === "object" && line !== null) &&
        entry.recipe.instructions.every((line: unknown) => typeof line === "object" && line !== null),
    );
  } catch {
    return [];
  }
}

export function hasLocalHistory(): boolean {
  return readLocalHistory().length > 0;
}

let snapshot: { raw: string | null; entries: LocalHistoryEntry[] } = { raw: null, entries: [] };
function currentSnapshot(): LocalHistoryEntry[] {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw !== snapshot.raw) snapshot = { raw, entries: readLocalHistory() };
  return snapshot.entries;
}
const NONE: LocalHistoryEntry[] = [];

/** This browser's signed-out recipes, kept current as they change. */
export function useLocalHistory(): LocalHistoryEntry[] {
  return useSyncExternalStore(subscribeLocalHistory, currentSnapshot, () => NONE);
}

/**
 * Writes the list, newest first, dropping the oldest past the row and size
 * limits, and again if the browser says it's full. Never throws.
 */
function writeLocalHistory(entries: LocalHistoryEntry[]): void {
  const store = storage();
  if (!store) return;
  let kept = [...entries].sort((a, b) => b.importedAt - a.importedAt).slice(0, LOCAL_HISTORY_MAX);
  let json = JSON.stringify(kept);
  while (kept.length > 0 && json.length > LOCAL_HISTORY_MAX_BYTES) {
    kept = kept.slice(0, -1);
    json = JSON.stringify(kept);
  }
  for (;;) {
    try {
      if (kept.length === 0) store.removeItem(STORAGE_KEY);
      else store.setItem(STORAGE_KEY, json);
      break;
    } catch {
      // Full: the oldest half goes, and if nothing fits, nothing is kept.
      if (kept.length <= 1) {
        try {
          store.removeItem(STORAGE_KEY);
        } catch {
          /* blocked */
        }
        break;
      }
      kept = kept.slice(0, Math.ceil(kept.length / 2));
      json = JSON.stringify(kept);
    }
  }
  listeners.forEach((listener) => listener());
}

/** Keeps these rows, replacing any with the same id (the same recipe again). */
export function rememberLocally(entries: LocalHistoryEntry[]): void {
  if (entries.length === 0) return;
  const ids = new Set(entries.map((entry) => entry.id));
  writeLocalHistory([...entries, ...readLocalHistory().filter((entry) => !ids.has(entry.id))]);
}

/** Takes rows out once an account holds them. */
export function forgetLocally(ids: string[]): void {
  if (ids.length === 0) return;
  const gone = new Set(ids);
  writeLocalHistory(readLocalHistory().filter((entry) => !gone.has(entry.id)));
}

let adopting: Promise<void> | null = null;

/**
 * Moves this browser's rows into the account's Your recipes, then off the
 * browser. A row the account already has is left as the account has it (it
 * may have been edited there). A failure leaves every row unmoved here, for
 * the next sign-in or page load to try again. One move at a time.
 */
export function adoptLocalHistory(uid: string): Promise<void> {
  if (adopting) return adopting;
  const entries = readLocalHistory();
  if (entries.length === 0) return Promise.resolve();
  adopting = (async () => {
    try {
      const [{ doc, runTransaction }, { getDb }, { stripUndefined }, { libraryPath }] = await Promise.all([
        import("firebase/firestore"),
        import("@/lib/firebase/db"),
        import("@/lib/firebase/stripUndefined"),
        import("@/lib/recipeLibrary"),
      ]);
      const db = getDb();
      // Firestore takes 500 writes a commit; recipes are big, so far fewer.
      for (let index = 0; index < entries.length; index += 25) {
        const chunk = entries.slice(index, index + 25);
        await runTransaction(db, async (transaction) => {
          const refs = chunk.map((entry) => doc(db, ...libraryPath(uid), entry.id));
          const existing = await Promise.all(refs.map((ref) => transaction.get(ref)));
          chunk.forEach((entry, at) => {
            if (existing[at].exists()) return;
            const { id: _id, ...stored } = entry;
            transaction.set(refs[at], stripUndefined(stored));
          });
        });
        forgetLocally(chunk.map((entry) => entry.id));
      }
    } catch (error) {
      console.warn("RecipePrinter: could not move this browser's recipes into Your recipes", error);
    } finally {
      adopting = null;
    }
  })();
  return adopting;
}
