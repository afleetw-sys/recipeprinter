import { describe, expect, it } from "vitest";
import type { PageSheet, RecipeSheetSlot } from "@/lib/usePrintSheets";
import type { RecipeFace } from "@/lib/recipeCardLayout";
import { pairCardsOnLetter, twoPerSheetOffered } from "@/lib/twoUpPages";

/**
 * The sheets a 4x6 card job hands the two-up print, built the way
 * usePrintSheets builds them: one sheet per card, and with two-sided on the
 * card's next face rides along as its back. `faces` is each recipe's face count.
 */
function cardSheets(faces: number[], twoSided: boolean): PageSheet[] {
  const sheets: PageSheet[] = [];
  faces.forEach((count, recipeIndex) => {
    const recipeId = `r${recipeIndex}`;
    const face = (index: number) => ({ id: `${recipeId}-face${index}` }) as unknown as RecipeFace;
    for (let index = 0; index < count; index += twoSided ? 2 : 1) {
      const back = twoSided && index + 1 < count ? face(index + 1) : null;
      const slot = {
        kind: "recipe",
        recipeId,
        front: face(index),
        back,
        hasBack: count > 1,
        isContinuation: index > 0,
        queueIndex: recipeIndex,
      } as unknown as RecipeSheetSlot;
      sheets.push({ id: `sheet-${sheets.length}`, slots: [slot], backGroupNeeded: Boolean(back) });
    }
  });
  // A duplex job gives every recipe sheet but the last a back (usePrintSheets).
  if (twoSided) sheets.forEach((sheet, index) => (sheet.backGroupNeeded ||= index < sheets.length - 1));
  return sheets;
}

describe("two 4x6 cards on a Letter sheet", () => {
  it("puts two different recipes on a sheet, or one recipe's same card twice", () => {
    // Two-up is offered for any 4x6 card job, one recipe included.
    expect(twoPerSheetOffered({ cardSize: "card-6x4", cookbookMode: false, recipeCount: 0 })).toBe(false);
    expect(twoPerSheetOffered({ cardSize: "card-6x4", cookbookMode: false, recipeCount: 1 })).toBe(true);
    expect(twoPerSheetOffered({ cardSize: "card-6x4", cookbookMode: false, recipeCount: 2 })).toBe(true);

    const decks = [[1], [2], [3], [4], [1, 1], [2, 1], [1, 2], [1, 2, 1], [3, 3], [2, 2, 2]];
    for (const twoSided of [false, true]) {
      for (const deck of decks) {
        const sheets = cardSheets(deck, twoSided);
        const pages = pairCardsOnLetter(sheets);
        const where = `${JSON.stringify(deck)} two-sided ${twoSided ? "on" : "off"}`;
        const oneRecipe = deck.length === 1;

        for (const page of pages) {
          const [top, bottom] = page.cards;
          // A card's back (or, two-sided off, its continuation) never shares
          // the sheet with its front: one recipe's sheet holds the same card
          // twice, anything else two different recipes.
          if (oneRecipe) expect(bottom?.slot, where).toBe(top?.slot);
          else if (top && bottom) expect(top.slot.recipeId, where).not.toBe(bottom.slot.recipeId);
          // A back that has content always prints behind its front.
          if (top?.slot.back || bottom?.slot.back) expect(page.hasBack, where).toBe(true);
        }

        // Every card prints once, or one recipe's cards each twice.
        const printed = pages.flatMap((page) => (oneRecipe ? [page.cards[0]] : page.cards)).filter((card) => card !== null);
        const expected = sheets.map((sheet) => sheet.slots[0]);
        expect(printed.map((card) => card.slot), where).toEqual(expected);
      }
    }
  });
});
