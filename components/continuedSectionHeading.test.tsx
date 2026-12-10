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

describe("A section heading repeated where its section carries on", () => {
  // A section that runs onto a card's back (or a book's next page) has its
  // heading drawn again there, and that copy named the first line on the back
  // as where the section starts. So Add below, Body and clearing the heading
  // acted on a line in the middle of the section: Body added a line saying
  // "Sauce" under a heading that stayed, and clearing it changed nothing
  // (Amelia, 2026-12-10). Every copy of a heading is the section's heading.
  const recipe: Recipe = {
    title: "Lemon Pasta",
    ingredients: [
      { raw: "1 lb pasta" },
      ...Array.from({ length: 8 }, (_, i) => ({ raw: `ingredient ${i + 1}`, section: "For the sauce" })),
    ],
    instructions: [
      { step: 1, text: "Boil." },
      ...Array.from({ length: 8 }, (_, i) => ({ step: i + 2, text: `step ${i + 2}`, section: "Sauce" })),
    ],
  };

  for (const cookbookMode of [false, true]) {
    for (const layout of ["standard", "stacked"] as const) {
      it(`points at the section's first line (${cookbookMode ? "cookbook" : "card"}, ${layout})`, () => {
        // The back face: each list picks up halfway through its section.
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
            inlineEdit={inlineEdit}
          />,
        );
        for (const kind of ["ingredientSection", "instructionSection"]) {
          const headings = Array.from(container.querySelectorAll(`[data-line-kind='${kind}']`));
          expect(headings.length, kind).toBeGreaterThan(0);
          for (const heading of headings) expect(heading.getAttribute("data-line-index"), kind).toBe("1");
        }
      });
    }
  }
});
