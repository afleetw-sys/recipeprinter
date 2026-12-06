import { describe, expect, it } from "vitest";
import { phoneAddTileLabel, phonePagesAddRecipeLabel } from "@/lib/bookCapAdd";

// Every phone control that adds a recipe went to checkout on a full free
// preview while still saying "Add recipe" / "Recipe" (the rail said "Buy & add
// recipes"): the bottom bar's Add tile, then the Pages view's Add menu. Whatever
// else each says, a full preview must change it, and only a full preview.
const PHONE_ADD_LABELS = { "Add tile": phoneAddTileLabel, "Pages Add menu": phonePagesAddRecipeLabel };

describe.each(Object.entries(PHONE_ADD_LABELS))("%s", (_name, label) => {
  const plain = label({ cookbookMode: true, recipeCount: 10, bookCapReached: false, gift: false });

  it("changes when a free preview is full, bought or gifted", () => {
    for (const gift of [false, true]) {
      const full = label({ cookbookMode: true, recipeCount: 10, bookCapReached: true, gift });
      expect(full).not.toBe(plain);
    }
    const bought = label({ cookbookMode: true, recipeCount: 10, bookCapReached: true, gift: false });
    const gifted = label({ cookbookMode: true, recipeCount: 10, bookCapReached: true, gift: true });
    expect(gifted).not.toBe(bought);
  });

  it("stays an add when there is room", () => {
    for (const recipeCount of [0, 3, 9]) {
      expect(label({ cookbookMode: true, recipeCount, bookCapReached: false, gift: false })).toBe(plain);
    }
  });
});
