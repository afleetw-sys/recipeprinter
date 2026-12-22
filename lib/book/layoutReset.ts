/**
 * What Recipe design's Reset layout puts back: everything on the Layout tab
 * for all recipes. The theme's Scale, sizes and Columns (lib/themeLooks.ts
 * `withoutLayout`, done by the caller), each part's size for every recipe or
 * chapter, the section headings, the printed words, and a card's Size. It
 * used to leave the headings, the words and the Size as they were (Amelia,
 * 2026-12-21), so a reset never got back to where the book started.
 *
 * Not the Photos choice: which photos print is set recipe by recipe from it,
 * and a reset of the look shouldn't take away each recipe's photo. Not one
 * recipe's own changes either: This recipe has its own reset.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import { REPEATED_PART_ADDRESSES } from "@/lib/pageLookRules";
import type { BookHeadings, BookWords } from "@/lib/recipeHeadings";
import type { PageLooks, PrintCardSize } from "@/types/recipe";

export const DEFAULT_CARD_SIZE: PrintCardSize = "letter";

export interface BookLayoutState {
  /** The theme's Scale, sizes or Columns differ from how it ships. */
  themeLayoutCustomized: boolean;
  pageLooks: PageLooks | undefined;
  recipeHeadings: BookHeadings | undefined;
  printedWords: BookWords | undefined;
  cardSize: PrintCardSize;
  /** A cookbook's page size isn't chosen on Layout (it's the book's preset). */
  cookbookMode: boolean;
}

/** Whether Reset layout has anything to put back. */
export function bookLayoutCustomized(state: BookLayoutState): boolean {
  return (
    state.themeLayoutCustomized ||
    REPEATED_PART_ADDRESSES.some((address) => Boolean(state.pageLooks?.[address])) ||
    state.recipeHeadings !== undefined ||
    state.printedWords !== undefined ||
    (!state.cookbookMode && state.cardSize !== DEFAULT_CARD_SIZE)
  );
}

/** The book's settings with its layout put back. */
export function withoutBookLayout(
  state: BookLayoutState,
): Pick<BookLayoutState, "pageLooks" | "recipeHeadings" | "printedWords" | "cardSize"> {
  const pageLooks = { ...state.pageLooks };
  for (const address of REPEATED_PART_ADDRESSES) delete pageLooks[address];
  return {
    pageLooks: Object.keys(pageLooks).length > 0 ? pageLooks : undefined,
    recipeHeadings: undefined,
    printedWords: undefined,
    cardSize: state.cookbookMode ? state.cardSize : DEFAULT_CARD_SIZE,
  };
}
