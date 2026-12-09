// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { RecipeCardFace } from "@/components/RecipeCardPrint";
import { useRecipeInlineEditor } from "@/lib/useRecipeInlineEditor";
import { tailFields } from "@/lib/recipeFields";
import type { QueueItem, Recipe } from "@/types/recipe";

// Enter in the middle of a line split it, and the new line below opened with
// the caret at its END: typing after "Toss it with farro.|Add beluga lentils."
// went after "lentils." instead of in front of "Add" (found 2026-12-08). Any
// text editor puts you at the start of the line Enter just made.
//
// The rule, for every line Enter splits (an ingredient, a step, a note): the
// new line opens with the caret at its start. The real editor hook drives the
// real card, so the split, the redraw and the new field's caret are all theirs.

afterEach(cleanup);

const recipe: Recipe = {
  title: "Slaw",
  ingredients: [{ raw: "2 cups cabbage, shredded" }],
  instructions: [{ step: 1, text: "Toss it with farro. Add beluga lentils." }],
  note: "Keeps three days. Freezes well.",
};

function Card() {
  const [items, setItems] = useState<QueueItem[]>([
    { id: "r1", method: "manual", source: "test", status: "ready", title: recipe.title, addedAt: 0, recipe },
  ]);
  const item = items[0];
  const { activeInlineEdit } = useRecipeInlineEditor({
    items,
    updateRecipe: (_id, next) => setItems([{ ...item, recipe: next }]),
    activeRecipeId: item.id,
    activeRecipeItem: item,
  });
  const current = item.recipe!;
  return (
    <RecipeCardFace
      recipe={current}
      ingredients={current.ingredients}
      instructions={current.instructions}
      tail={tailFields(current, undefined, false)}
      side="front"
      showHeader
      layout="standard"
      hasBackFace={false}
      template="classic"
      inlineEdit={activeInlineEdit}
    />
  );
}

/** The caret's place in the focused field, counted in its plain text. */
function caretOffset(field: Element): number {
  const selection = window.getSelection()!;
  const range = document.createRange();
  range.selectNodeContents(field);
  range.setEnd(selection.anchorNode!, selection.anchorOffset);
  return range.toString().length;
}

function putCaret(field: Element, offset: number) {
  const text = field.firstChild!;
  const range = document.createRange();
  range.setStart(text, offset);
  range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

describe("Enter in the middle of a line", () => {
  const lines: Array<[string, string, string]> = [
    ["ingredient", ".recipe-card__ingredients li", "2 cups cabbage, "],
    ["step", ".recipe-card__method li", "Toss it with farro. "],
    ["note", ".recipe-card__tail-text", "Keeps three days. "],
  ];
  for (const [name, selector, before] of lines) {
    it(`opens the new ${name} line with the caret at its start`, () => {
      const { container } = render(<Card />);
      fireEvent.click(container.querySelector(selector)!);
      const field = document.activeElement!;
      expect(field.getAttribute("contenteditable"), name).toBe("true");

      putCaret(field, before.length);
      fireEvent.keyDown(field, { key: "Enter" });

      const next = document.activeElement!;
      expect(next, name).not.toBe(field);
      expect(next.getAttribute("contenteditable"), name).toBe("true");
      expect(caretOffset(next), name).toBe(0);
    });
  }
});
