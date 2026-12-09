import { firestoreValueSize } from "@/lib/projectSize";
import { contentLimitBytes } from "@/lib/projectContentParts";
import { slimRecipe } from "@/lib/slimIngredients";
import type { QueueItem, Recipe } from "@/types/recipe";

/**
 * How many recipes a project can take before its saved copy stops fitting
 * (docs/engineering-roadmap.md, "Large cookbooks"; Initiative 1, step 3).
 *
 * A saved project keeps every recipe in one Firestore document, which can't
 * pass 1 MiB: about 450 website recipes or 860 from Paprika. Past it every
 * save fails, so the save guard (lib/projectSize.ts) stops the write, and the
 * cook's edits only live on this device. This stops adding first, at 80% of
 * the document, with a message, so a book never reaches a size that can't be
 * kept. The other 20% is room for what a book grows by without adding
 * recipes: edits, chapters, placements and photos' Storage addresses.
 *
 * Every way a recipe gets in passes through lib/queue.ts: an import is refused
 * before it's metered or parsed once the project is full, and a batch (a
 * roundup, a library pick, a Paprika export) keeps the recipes that fit.
 * Nothing already in a project is ever taken out. Splitting a book across
 * documents (A-5) lifts the ceiling; this guard stays as its backstop.
 */

/** Where adding stops: 80% of what a save can hold (one document until split
    books are on, lib/projectContentParts). */
export const PROJECT_CAPACITY_BYTES = Math.floor(contentLimitBytes() * 0.8);

/** A book this far toward the limit is reported once (`project_size_warning`),
    well before adding stops. */
export const PROJECT_SIZE_WARNING_BYTES = contentLimitBytes() * 0.6;

const itemBytesCache = new WeakMap<QueueItem, number>();

/** One item's share of the saved document, counted as lib/projectSize counts
    a save (the recipe slimmed). Cached per item: an edit makes a new item. */
export function itemBytes(item: QueueItem): number {
  const cached = itemBytesCache.get(item);
  if (cached !== undefined) return cached;
  const bytes = firestoreValueSize(item.recipe ? { ...item, recipe: slimRecipe(item.recipe) } : item);
  itemBytesCache.set(item, bytes);
  return bytes;
}

/** The size a recipe will take once it lands as an item: its own bytes plus
    an item's fields (id, source, title, status, method), generously. */
const ITEM_FIELDS_BYTES = 512;

export function recipeBytes(recipe: Recipe): number {
  return firestoreValueSize(slimRecipe(recipe)) + ITEM_FIELDS_BYTES;
}

/** The bytes a project's items take in its saved document. */
export function projectItemBytes(items: readonly QueueItem[]): number {
  let total = 0;
  for (const item of items) total += itemBytes(item);
  return total;
}

/** Whether a project already holds all it can take. */
export function projectFull(usedBytes: number, capacity = PROJECT_CAPACITY_BYTES): boolean {
  return usedBytes >= capacity;
}

/** How many of `incoming`, in order, fit beside what's there. Stops at the
    first that doesn't, so a batch keeps its order and never skips ahead. */
export function fitProjectCapacity<T>(
  usedBytes: number,
  incoming: readonly T[],
  sizeOf: (entry: T) => number,
  capacity = PROJECT_CAPACITY_BYTES,
): number {
  let used = usedBytes;
  for (let index = 0; index < incoming.length; index += 1) {
    used += sizeOf(incoming[index]);
    if (used > capacity) return index;
  }
  return incoming.length;
}

/** What the cook is told when a project is full: that it's reached its
    current capacity (A-5 lifts it) and nothing already in it is lost, plus
    how many of a batch landed. Signed out, the recipes are kept on this
    device, not in an account, so it says so. Amelia's wording, 2026-12-07. */
export function projectFullMessage({
  found,
  kept,
  cookbook,
  signedIn,
}: {
  found: number;
  kept: number;
  cookbook: boolean;
  signedIn: boolean;
}): string {
  const where = signedIn ? "" : " on this device";
  const full = `This ${cookbook ? "cookbook" : "project"} has reached its current capacity. Your existing recipes are saved${where}.`;
  return kept === 0 ? full : `Added ${kept} of ${found} recipes. ${full}`;
}
