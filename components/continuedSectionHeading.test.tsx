// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RecipeCardFace } from "@/components/RecipeCardPrint";
import type { RecipeCardInlineEdit } from "@/lib/recipeCardLayout";
import type { Recipe } from "@/types/recipe";

afterEach(cleanup);

const noop = () => {};
const inlineEdit = new Proxy({ editingTarget: null, value: "" } as unknown as RecipeCardInlineEdit, {
  get: (target, key) => (key in target ? target[key as keyof RecipeCardInlineEdit] : noop),
});

describe("A section that carries on onto the next face", () => {
  // A section that ran onto a card's back (or a book's next page) had its
  // heading printed again there, so the cook read "For the sauce" twice
  // (Amelia, 2026-12-11). The back carries on under the heading the front
  // printed; a section that starts on the back still gets its heading.
  const recipe: Recipe = {
    title: "Lemon Pasta",
    ingredients: [
      { raw: "1 lb pasta" },
      ...Array.from({ length: 8 }, (_, i) => ({ raw: `sauce ingredient ${i + 1}`, section: "For the sauce" })),
      ...Array.from({ length: 3 }, (_, i) => ({ raw: `topping ${i + 1}`, section: "To serve" })),
    ],
    instructions: [
      { step: 1, text: "Boil." },
      ...Array.from({ length: 8 }, (_, i) => ({ step: i + 2, text: `step ${i + 2}`, section: "Sauce" })),
      ...Array.from({ length: 3 }, (_, i) => ({ step: i + 10, text: `step ${i + 10}`, section: "Serve" })),
    ],
  };

  for (const cookbookMode of [false, true]) {
    for (const layout of ["standard", "stacked"] as const) {
      for (const editing of [false, true]) {
        it(`prints only the headings of sections that start on it (${cookbookMode ? "cookbook" : "card"}, ${layout}, ${editing ? "editing" : "reading"})`, () => {
          // The back face: each list picks up halfway through its first section.
          const { container } = render(
            <RecipeCardFace
              recipe={recipe}
              ingredients={recipe.ingredients.slice(5)}
              instructions={recipe.instructions.slice(5)}
              side="back"
              showHeader={false}
              continued
              layout={layout}
              hasBackFace
              template="classic"
              cookbookMode={cookbookMode}
              inlineEdit={editing ? inlineEdit : undefined}
            />,
          );
          const headings = Array.from(container.querySelectorAll(".recipe-card__section-title"))
            .filter((h) => !h.closest("[aria-hidden='true']"))
            // The heading's own words, not its "Add below" button's.
            .map((h) =>
              Array.from(h.childNodes)
                .filter((n) => !(n instanceof Element && n.closest("button")))
                .map((n) => n.textContent)
                .join("")
                .trim(),
            );
          expect(headings).toEqual(["To serve", "Serve"]);
        });
      }
    }
  }
});
