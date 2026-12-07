import { describe, expect, it } from "vitest";
import {
  addableRecipeLines,
  FIELD_SWITCH_IDS,
  RECIPE_LINE_ORDER,
  type FieldSwitches,
} from "@/lib/recipeFields";

// The "+" list offers every line, on cards and in a cookbook. Books no longer
// have switches to hide a line (Amelia, 2026-12-06), so one saved off before
// then is offered like the rest. Photo follows the book's Photos setting;
// Link, ingredients and steps are always offered.
describe("the + list offers every line", () => {
  const allOn: FieldSwitches = Object.fromEntries(FIELD_SWITCH_IDS.map((id) => [id, true]));
  const book = { photos: true };

  for (const cookbook of [false, true]) {
    const where = cookbook ? "cookbook" : "cards";

    it(`offers every line while everything is on (${where})`, () => {
      expect(addableRecipeLines(allOn, cookbook, book)).toEqual(RECIPE_LINE_ORDER);
    });

    for (const id of FIELD_SWITCH_IDS) {
      it(`still offers ${id} saved switched off (${where})`, () => {
        expect(addableRecipeLines({ ...allOn, [id]: false }, cookbook, book)).toEqual(RECIPE_LINE_ORDER);
      });
    }

    it(`drops Photo when the book has photos off (${where})`, () => {
      expect(addableRecipeLines(allOn, cookbook, { photos: false })).not.toContain("photo");
    });

    it(`always offers ingredients and steps (${where})`, () => {
      const allOff: FieldSwitches = Object.fromEntries(FIELD_SWITCH_IDS.map((id) => [id, false]));
      expect(addableRecipeLines(allOff, cookbook, { photos: false })).toEqual(
        RECIPE_LINE_ORDER.filter((line) => line !== "photo"),
      );
    });
  }
});
