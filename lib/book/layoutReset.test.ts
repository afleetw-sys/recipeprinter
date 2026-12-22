import { describe, expect, it } from "vitest";
import { bookLayoutCustomized, withoutBookLayout, type BookLayoutState } from "@/lib/book/layoutReset";

/* Reset layout puts back everything on the Layout tab (Amelia, 2026-12-21:
 * it reset sizes and columns but left the section headings, the printed words
 * and a card's Size as they were). */

const untouched: BookLayoutState = {
  themeLayoutCustomized: false,
  pageLooks: undefined,
  recipeHeadings: undefined,
  printedWords: undefined,
  cardSize: "letter",
  cookbookMode: false,
};

const changes: Array<[string, Partial<BookLayoutState>]> = [
  ["Scale, sizes or columns", { themeLayoutCustomized: true }],
  ["a part's size for every recipe", { pageLooks: { recipes: { elements: { steps: { partScale: 1.2 } } } } }],
  ["a section heading", { recipeHeadings: { stepsHeading: "Method" } }],
  ["a printed word", { printedWords: { servings: "Makes" } }],
  ["a hidden printed word", { printedWords: { continued: "" } }],
  ["a card's Size", { cardSize: "card-6x4" }],
];

describe("Reset layout", () => {
  it("has nothing to reset on an untouched book", () => {
    expect(bookLayoutCustomized(untouched)).toBe(false);
  });

  for (const [what, change] of changes) {
    it(`offers itself for ${what}, and puts it back`, () => {
      const state = { ...untouched, ...change };
      expect(bookLayoutCustomized(state)).toBe(true);
      const reset = withoutBookLayout(state);
      expect(bookLayoutCustomized({ ...state, ...reset, themeLayoutCustomized: false })).toBe(false);
    });
  }

  it("leaves one recipe's own sizes and a cookbook's page size alone", () => {
    const own = { "recipe:pea-soup": { elements: { steps: { partScale: 1.2 } } } };
    const reset = withoutBookLayout({ ...untouched, pageLooks: { ...own, recipes: { elements: { title: { partScale: 2 } } } } });
    expect(reset.pageLooks).toEqual(own);
    // A cookbook's pages aren't chosen on Layout.
    expect(bookLayoutCustomized({ ...untouched, cookbookMode: true, cardSize: "card-6x4" })).toBe(false);
    expect(withoutBookLayout({ ...untouched, cookbookMode: true, cardSize: "card-6x4" }).cardSize).toBe("card-6x4");
  });
});
