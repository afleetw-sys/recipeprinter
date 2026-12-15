// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RecipeCardFace } from "@/components/RecipeCardPrint";
import { ElementPageProvider } from "@/lib/pageLooks";
import type { RecipeCardInlineEdit } from "@/lib/recipeCardLayout";
import type { Recipe } from "@/types/recipe";

afterEach(cleanup);

const noop = () => {};
const inlineEdit = new Proxy({ editingTarget: null, value: "" } as unknown as RecipeCardInlineEdit, {
  get: (target, key) => (key in target ? target[key as keyof RecipeCardInlineEdit] : noop),
});

// Every labelled fact, each label and value worded so it is found on its own.
const recipe: Recipe = {
  title: "Plum cake",
  totalTime: "45 min",
  servings: 7,
  ovenTemp: "375°F",
  contributedBy: "Aunt Rosa",
  contributor: "Joy of Cooking",
  category: "Dessert",
  labels: { time: "Ready in", servings: "Feeds", oven: "Heat", contributedBy: "From", contributor: "Via", category: "Course" },
  ingredients: [{ name: "1 cup flour" }],
  instructions: [{ step: 1, text: "Bake." }],
};

const LABELS: Array<[label: string, value: string]> = [
  ["Ready in", "45"],
  ["Feeds", "7"],
  ["Heat", "375"],
  ["From", "Aunt Rosa"],
  ["Via", "Joy of Cooking"],
  ["Course", "Dessert"],
];

/** The innermost element showing `text`, as printed words or a field's value. */
function holder(root: HTMLElement, text: string): Element | null {
  for (const field of Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"))) {
    if (field.value.includes(text)) return field;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.includes(text)) return node.parentElement;
  }
  return null;
}

describe("A fact's label and its value are sized apart", () => {
  // Amelia, 2026-12-15: "why can't the 'contributor' title and the actual
  // contributor text be different sizing.. it seems they scale together". The
  // text bar sizes the part round the words clicked, and each line of facts
  // was one part, labels and values together. Every label, on every face that
  // shows it, printed and while edited, has to be a part of its own.
  for (const cookbookMode of [false, true]) {
    for (const editable of [false, true]) {
      it(`${cookbookMode ? "cookbook page" : "recipe card"}, ${editable ? "editing" : "printed"}`, () => {
        const { container } = render(
          <ElementPageProvider page="recipe:r1" looks={undefined}>
            <RecipeCardFace
              recipe={recipe}
              ingredients={recipe.ingredients}
              instructions={recipe.instructions}
              side="front"
              showHeader
              layout="standard"
              hasBackFace={false}
              showSourceUrl
              template="classic"
              cookbookMode={cookbookMode}
              inlineEdit={editable ? inlineEdit : undefined}
            />
          </ElementPageProvider>,
        );
        let checked = 0;
        for (const [label, value] of LABELS) {
          const labelNode = holder(container, label);
          if (!labelNode) continue;
          const valueNode = holder(container, value);
          expect(valueNode, `${value} is shown with its label ${label}`).not.toBeNull();
          const labelPart = labelNode.closest("[data-element]");
          const valuePart = valueNode!.closest("[data-element]");
          expect(labelPart, `${label} can be sized`).not.toBeNull();
          expect(valuePart, `${value} can be sized`).not.toBeNull();
          expect(labelPart!.contains(valueNode!), `sizing ${label} leaves ${value} alone`).toBe(false);
          expect(valuePart!.contains(labelNode), `sizing ${value} leaves ${label} alone`).toBe(false);
          checked += 1;
        }
        // The card's line shows Serves and Oven; a cookbook every fact.
        expect(checked).toBeGreaterThanOrEqual(cookbookMode ? LABELS.length : 2);
      });
    }
  }
});
