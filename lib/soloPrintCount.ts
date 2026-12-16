/**
 * How many different recipes this tab has printed or downloaded on their own
 * today: one recipe in the job, the free plan's way. Add more reads it so a
 * cook who has printed three one at a time hears "Print the rest all at once"
 * rather than the general pitch (lib/proUpgradeCopy `printedOneAtATime`,
 * Amelia 2026-12-15), and `paywall_viewed` carries it so the two can be
 * compared.
 *
 * Per tab (sessionStorage) and per local day, so "today" in the dialog is
 * true. A print counts when its dialog closes (afterprint fires whether the
 * cook printed, saved or cancelled; nothing tells them apart), a download
 * when its file is made.
 *
 * Stored shape, new on 2026-12-15 with no older form: `{ day, recipes }`,
 * `day` the local date ("2026-12-15") and `recipes` the distinct keys
 * printed. Anything else under the key reads as nothing printed.
 */

const STORAGE_KEY = "rpPrintedOneAtATime";
/** More than any count the dialog could need; keeps the entry small. */
const MAX_KEYS = 50;

interface Stored {
  day: string;
  recipes: string[];
}

/** One item of a print job: enough to tell recipes apart. */
export interface PrintedItem {
  id: string;
  recipe?: { sourceUrl?: string; title?: string } | null;
}

function localDay(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function sessionStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function read(storage: Storage | null, now: Date): string[] {
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null") as Partial<Stored> | null;
    if (!parsed || parsed.day !== localDay(now) || !Array.isArray(parsed.recipes)) return [];
    return parsed.recipes.filter((key): key is string => typeof key === "string");
  } catch {
    return [];
  }
}

/** Which recipe an item is, the same across a swap and a reload: its source
    link when it has one, else the item itself. */
function recipeKey(item: PrintedItem): string {
  return item.recipe?.sourceUrl?.trim() || `item:${item.id}`;
}

/**
 * A print or download of `items` finished. Counted only when it held exactly
 * one recipe: a job of several is already the thing Pro sells.
 */
export function recordFinishedPrint(
  items: readonly PrintedItem[] | null | undefined,
  storage: Storage | null = sessionStore(),
  now: Date = new Date(),
): void {
  const recipes = (items ?? []).filter((item) => item.recipe);
  if (recipes.length !== 1 || !storage) return;
  const key = recipeKey(recipes[0]);
  const printed = read(storage, now);
  if (printed.includes(key)) return;
  const next: Stored = { day: localDay(now), recipes: [...printed, key].slice(-MAX_KEYS) };
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or refused: the count only shapes a sentence.
  }
}

/** Distinct recipes this tab has printed one at a time today. */
export function printedOneAtATime(storage: Storage | null = sessionStore(), now: Date = new Date()): number {
  return read(storage, now).length;
}
