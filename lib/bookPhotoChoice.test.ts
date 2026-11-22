import { describe, expect, it } from "vitest";
import { bookPhotoChoice, type RecipePhotoChoice } from "@/lib/bookPhotoChoice";
import type { PhotoStyle } from "@/lib/project";

// The book-wide Photos control (None / In page or In card / Full page) shows a
// choice only when every recipe it applies to uses that choice. Any mix shows
// nothing chosen, in a cookbook and on recipe cards alike.
describe("bookPhotoChoice", () => {
  const books: Array<{ cookbook: boolean; modes: PhotoStyle[] }> = [
    { cookbook: true, modes: ["none", "card", "full"] },
    { cookbook: false, modes: ["none", "card"] },
  ];

  for (const { cookbook, modes } of books) {
    const kind = cookbook ? "cookbook" : "recipe cards";

    it(`${kind}: one shared choice shows; any mix shows nothing`, () => {
      for (const bookDefault of modes) {
        for (const a of modes) {
          for (const b of modes) {
            const recipes: RecipePhotoChoice[] = [
              { mode: a, hasPhoto: true },
              { mode: b, hasPhoto: true },
            ];
            expect(bookPhotoChoice(recipes, bookDefault, cookbook), `${bookDefault}: ${a}+${b}`).toBe(
              a === b ? a : null,
            );
          }
        }
      }
    });
  }

  it("cookbook: a recipe still waiting for its photo counts, since its layout is already chosen", () => {
    const recipes: RecipePhotoChoice[] = [
      { mode: "card", hasPhoto: true },
      { mode: "full", hasPhoto: false },
    ];
    expect(bookPhotoChoice(recipes, "card", true)).toBeNull();
  });

  it("recipe cards: a card with no photo has no choice to make, so it doesn't count", () => {
    const recipes: RecipePhotoChoice[] = [
      { mode: "card", hasPhoto: true },
      { mode: "none", hasPhoto: false },
    ];
    expect(bookPhotoChoice(recipes, "card", false)).toBe("card");
  });

  it("with nothing to count, the book's own setting shows", () => {
    expect(bookPhotoChoice([], "full", true)).toBe("full");
    expect(bookPhotoChoice([{ mode: "card", hasPhoto: false }], "none", false)).toBe("none");
  });
});
