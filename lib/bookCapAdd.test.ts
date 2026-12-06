import { describe, expect, it } from "vitest";
import { phoneAddTileLabel } from "@/lib/bookCapAdd";

// The phone's Add tile went to checkout on a full free preview while still
// saying "Add recipe" (the rail said "Buy & add recipes"). Whatever else the
// tile says, a full preview must change it, and only a full preview.
describe("phoneAddTileLabel", () => {
  const plain = phoneAddTileLabel({ cookbookMode: true, recipeCount: 10, bookCapReached: false, gift: false });

  it("changes when a free preview is full, bought or gifted", () => {
    for (const gift of [false, true]) {
      const full = phoneAddTileLabel({ cookbookMode: true, recipeCount: 10, bookCapReached: true, gift });
      expect(full).not.toBe(plain);
    }
    const bought = phoneAddTileLabel({ cookbookMode: true, recipeCount: 10, bookCapReached: true, gift: false });
    const gifted = phoneAddTileLabel({ cookbookMode: true, recipeCount: 10, bookCapReached: true, gift: true });
    expect(gifted).not.toBe(bought);
  });

  it("stays an add when there is room", () => {
    for (const recipeCount of [0, 3, 9]) {
      expect(phoneAddTileLabel({ cookbookMode: true, recipeCount, bookCapReached: false, gift: false })).toBe(plain);
    }
  });
});
