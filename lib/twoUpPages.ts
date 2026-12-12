import type { PageSheet, RecipeSheetSlot } from "@/lib/usePrintSheets";

/**
 * Two 4x6 cards on one Letter sheet, stacked one above the other.
 *
 * Stacked, not side by side, because of what a duplex printer does to the
 * back. "Flip on long edge" turns a portrait sheet over left to right, so
 * whatever is on the right of the front ends up behind the LEFT of the back.
 * Side by side, every back sheet would have to swap its two cards, and a
 * printer set to flip the other way would need a different swap. Stacked and
 * centred left to right, the mirror changes nothing: the top card's back
 * prints straight behind the top card. The two cards also sit the same
 * distance from the top and bottom edges, so a short-edge flip still lands
 * every back on a card (the wrong one, upside down), never across the gap.
 *
 * The cards themselves are the ones the deck already laid out: each card's
 * sheet (one card, its front and maybe its back) becomes one half of a
 * Letter page, in deck order. Nothing is re-measured.
 *
 * The two halves always hold two different recipes. A recipe that runs onto a
 * second card never shares a sheet with its own first card: with two-sided
 * off that second card is the first one's back to the cook, and printing the
 * two side by side is a front and back on one sheet (Amelia, 2026-12-06). It
 * goes on the next sheet instead, and the last half of the sheet before stays
 * empty.
 *
 * A job of ONE recipe is the exception that fills both halves: each of its
 * cards prints twice on its own sheet, so a stack of one card (handouts, a
 * dozen copies for a party) comes out two to a page and the print dialog's
 * copies make the rest (Amelia, 2026-12-11). A front and its back still never
 * share a sheet: the two halves are the same card.
 */
export interface TwoUpCard {
  slot: RecipeSheetSlot;
  /** The card's own sheet asked for a back side: real back content, or a
      blank that keeps a duplex job's sheets in step (see `backGroupNeeded`). */
  needsBack: boolean;
}

export interface TwoUpPage {
  /** Top half, then bottom half. `null` is an empty half: the last page of an
      odd number of cards, or one whose next card is the same recipe's. */
  cards: [TwoUpCard | null, TwoUpCard | null];
  /** Print a back side for this sheet of paper. */
  hasBack: boolean;
}

/** Whether the "Print 2 cards per sheet" checkbox shows. */
export function twoPerSheetOffered({
  cardSize,
  cookbookMode,
  recipeCount,
}: {
  cardSize: string;
  cookbookMode: boolean;
  recipeCount: number;
}): boolean {
  return cardSize === "card-6x4" && !cookbookMode && recipeCount >= 1;
}

export function pairCardsOnLetter(sheets: PageSheet[]): TwoUpPage[] {
  const cards: TwoUpCard[] = [];
  for (const sheet of sheets) {
    const slot = sheet.slots.find((candidate) => candidate?.kind === "recipe");
    if (!slot || slot.kind !== "recipe") continue;
    cards.push({ slot, needsBack: sheet.backGroupNeeded });
  }
  // One recipe: every card twice, on a sheet of its own.
  if (cards.length > 0 && cards.every((card) => card.slot.recipeId === cards[0].slot.recipeId)) {
    return cards.map((card, cardIndex) => ({
      cards: [card, card],
      hasBack: cardIndex === cards.length - 1 ? Boolean(card.slot.back) : card.needsBack,
    }));
  }
  const pages: TwoUpPage[] = [];
  let index = 0;
  while (index < cards.length) {
    const top = cards[index];
    const next = cards[index + 1];
    const bottom = next && next.slot.recipeId !== top.slot.recipeId ? next : null;
    index += bottom ? 2 : 1;
    const isLast = index >= cards.length;
    const printsSomething = Boolean(top.slot.back || bottom?.slot.back);
    pages.push({
      cards: [top, bottom],
      // A duplex job gives every card but the last a back, blank or not,
      // which keeps page N's front from landing on page N-1's back. The last
      // sheet has nothing after it to keep in step, so it gets a back only to
      // print one: a card that was not last on its own can be last here.
      hasBack: isLast ? printsSomething : top.needsBack || Boolean(bottom?.needsBack),
    });
  }
  return pages;
}
