/**
 * The book's sort: custom order or A–Z within each chapter, and the custom
 * order A–Z replaced (the `BookStore`'s content, docs/print-architecture.md;
 * roadmap Initiative 1, step 8). Moved out of the print page unchanged.
 *
 * Sorting is a real reorder, not a view: the organizer shows the book, so A–Z
 * moves the pages themselves (lib/sectionSort.ts). Switching back to custom
 * restores the arrangement A–Z replaced, rather than leaving the book
 * alphabetized forever, until a recipe placed by hand spends it.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import { sortSectionsByTitle } from "@/lib/sectionSort";
import type { RailSortMode } from "@/types/recipe";

export interface SortSwitch<Section> {
  mode: RailSortMode;
  /** The chapters' new arrangement, or `null` to leave them as they are. */
  structure: Section[] | null;
  /** The custom order to restore on the way back, kept or spent. */
  customOrderUndo: Section[] | null;
}

/** Picking `to` in "Sort by" while the book is sorted `from`; `null`: no change. */
export function switchSort<Section extends { itemIds: string[] }>(
  from: RailSortMode,
  to: RailSortMode,
  sections: readonly Section[],
  customOrderUndo: Section[] | null,
  titleFor: (itemId: string) => string,
): SortSwitch<Section> | null {
  if (to === from) return null;
  if (to === "title") {
    return { mode: "title", structure: sortSectionsByTitle(sections, titleFor), customOrderUndo: structuredClone([...sections]) };
  }
  return { mode: "custom", structure: customOrderUndo, customOrderUndo: null };
}

/**
 * A recipe placed by hand IS the custom order, so the sort goes back to
 * custom and the pre-sort snapshot is spent. False when there is nothing to
 * change.
 */
export function placingByHandChangesSort(mode: RailSortMode, customOrderUndo: unknown[] | null): boolean {
  return mode !== "custom" || customOrderUndo !== null;
}
