import { FREE_COOKBOOK_RECIPES, IMPORT_ALLOWANCE_LIVE } from "@/lib/freeImports";

/**
 * A cookbook's free preview size (docs/import-meter-plan.md, 3.2).
 *
 * An unbought book can hold up to `FREE_COOKBOOK_RECIPES` recipes, from any
 * source. Buying that book lifts the cap, so does Pro, and a card project
 * never has one. Pro's imports are already unlimited and paid for, so a Pro
 * member building a big book costs nothing a free one wouldn't; the book's
 * price is then for the finished book, at download. Before this, a Pro member
 * who had read "Unlimited imports" met "10 of 10 free" in their book and took
 * it for the app not knowing they'd paid (Amelia, 2026-12-03). It counts recipes IN the book, so the number is the one the
 * rail shows and deleting a recipe frees a space.
 *
 * A book that already holds more than the cap (an older book) keeps every
 * recipe: only adding more is gated. Checked in the browser only, like the
 * rest of the cookbook lock; exporting stays server-checked.
 */

/**
 * How many more recipes this project can take, or null when nothing caps it.
 * `locked` is the cookbook's own "not bought" state; while that is still
 * loading the book isn't capped, so a slow purchase check never blocks an add.
 */
export function bookRoomLeft(input: {
  cookbookMode: boolean;
  locked: boolean;
  recipeCount: number;
  live?: boolean;
  cap?: number;
  /** A Pro member: no cap. Cancelling Pro brings it back, over a book that
      keeps every recipe (only adding more is gated, as for an older book). */
  pro?: boolean;
}): number | null {
  if (!(input.live ?? IMPORT_ALLOWANCE_LIVE)) return null;
  if (!input.cookbookMode || !input.locked || input.pro) return null;
  return Math.max(0, (input.cap ?? FREE_COOKBOOK_RECIPES) - input.recipeCount);
}

/** The recipes that fit, in order. With no cap, all of them. */
export function fitBookRoom<T>(incoming: T[], room: number | null): T[] {
  return room === null ? incoming : incoming.slice(0, room);
}

/**
 * Whether a book made from recipe cards may now take the recipes that didn't
 * fit its free preview (`ProjectMeta.fillFromProjectId`): only once THIS book
 * is confirmed bought, never while that is still being checked (when
 * `bookRoomLeft` deliberately doesn't cap), or for a Pro member, whose book
 * has no cap either.
 */
export function waitingRecipesMayArrive(input: {
  waitingIn: string | undefined;
  signedIn: boolean;
  cookbookMode: boolean;
  bookBought: boolean;
  pro?: boolean;
}): boolean {
  return Boolean(input.waitingIn) && input.signedIn && input.cookbookMode && (input.bookBought || Boolean(input.pro));
}
