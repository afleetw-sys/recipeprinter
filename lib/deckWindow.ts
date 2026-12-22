import type { PageSheet } from "@/lib/usePrintSheets";

/**
 * How many slides either side of the active one draw their real pages.
 *
 * The deck used to render every page of the book at full fidelity, always: a
 * 60-recipe cookbook mounted 65 `ScaledPage`s and 5,214 DOM nodes on load, and
 * every one of them was reconciled again on each page crossing. That cost is
 * O(book) in the one place a large book actually gets edited.
 *
 * Two is enough to cover the neighbours a scroll or an arrow key can reach
 * before the next render lands, so nothing is ever seen filling in.
 */
export const DECK_WINDOW = 2;

type Slot = PageSheet["slots"][number];
type RecipeSlot = Extract<NonNullable<Slot>, { kind: "recipe" }>;
const isRecipe = (slot: Slot): slot is RecipeSlot => slot?.kind === "recipe";

/** The pages Recipe design's Sizes reads a size off (ThemeCustomizePanel
    `REPEATED_PARTS`): any recipe, one that prints its link, a chapter opener
    and its facing photo. Notes are below. */
const SAMPLES: Array<(slot: Slot) => boolean> = [
  isRecipe,
  (slot) => isRecipe(slot) && slot.showSourceUrl && Boolean(slot.recipe.sourceUrl),
  (slot) => slot?.kind === "divider",
  (slot) => slot?.kind === "section-photo",
];

/**
 * The sheets the deck always draws, wherever the reader is: the first page
 * that draws each part Sizes lists. Sizes lists a part only once some page
 * draws it, so from the cover of a long book it listed none until you
 * scrolled past a recipe (Amelia, 2026-12-21). At most five pages, usually
 * two or three.
 */
export function sampleSheets(sheets: readonly PageSheet[]): Set<number> {
  const sample = new Set<number>();
  for (const draws of SAMPLES) {
    const at = sheets.findIndex((sheet) => sheet.slots.some(draws));
    if (at >= 0) sample.add(at);
  }
  // Sizes' Notes is a headnote, at the top of a recipe's first page. A book
  // that prints notes at a page's foot instead has no headnote to size.
  const footNotes = (slot: Slot) => isRecipe(slot) && Boolean(slot.front.tail?.length || slot.back?.tail?.length);
  if (!sheets.some((sheet) => sheet.slots.some(footNotes))) {
    const at = sheets.findIndex((sheet) => sheet.slots.some((slot) => isRecipe(slot) && !slot.isContinuation && Boolean(slot.recipe.note?.trim())));
    if (at >= 0) sample.add(at);
  }
  return sample;
}
/** Whether the deck draws a slide's real page: near the reader, or one of the
    sample sheets (`sampleSheets`). */
export function deckDraws(index: number, activeIndex: number, sheetIndexes: readonly (number | null | undefined)[], sample: ReadonlySet<number>): boolean {
  return Math.abs(index - activeIndex) <= DECK_WINDOW || sheetIndexes.some((sheet) => sheet != null && sample.has(sheet));
}
