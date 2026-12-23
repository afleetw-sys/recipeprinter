// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { RecipeCardFace } from "@/components/RecipeCardPrint";
import type { RecipeCardEditTarget, RecipeCardInlineEdit } from "@/lib/recipeCardLayout";
import { tailFields } from "@/lib/recipeFields";
import { useRecipeInlineEditor } from "@/lib/useRecipeInlineEditor";
import type { AddableRecipeLine, QueueItem, Recipe } from "@/types/recipe";

// Typing into a line and scrolling to another page threw the words away, and a
// note just added stayed behind as a blank one (found 2026-12-23). The card on
// the page being left stops being the edited one, so its field goes without a
// blur, and nothing else saved it.
//
// The rule, for every kind of field: leaving the page saves exactly what
// clicking out saves, to the recipe the field was on. The real hook drives the
// real card, because a line's typing is only in its field, not in the hook.

afterEach(cleanup);

const recipe: Recipe = {
  title: "Slaw",
  description: "A crisp one.",
  contributor: "Nana",
  category: "Sides",
  sourceUrl: "https://example.com/slaw",
  totalTime: "20 min",
  servings: 4,
  ovenTemp: "350°F",
  ingredients: [{ raw: "2 cups cabbage" }, { raw: "1 lemon", section: "Dressing" }],
  instructions: [{ step: 1, text: "Shred it." }, { step: 2, text: "Whisk.", section: "Dressing" }],
  note: "Keeps three days.\n# Swaps\nUse kale.",
};

/** Where the deck is: its slide, and the page of that slide on screen. */
type Place = { slide: number; sheet: number; recipeId: string };
const HOME: Place = { slide: 0, sheet: 0, recipeId: "r1" };
const ELSEWHERE: Array<[string, Place]> = [
  ["another recipe's page", { slide: 1, sheet: 2, recipeId: "r2" }],
  ["the recipe's next page", { slide: 1, sheet: 2, recipeId: "r1" }],
  ["the other page of the spread, on a phone", { slide: 0, sheet: 1, recipeId: "r2" }],
  ["the recipe's other page of the spread, on a phone", { slide: 0, sheet: 1, recipeId: "r1" }],
];

function open(start: Recipe, cookbookMode: boolean) {
  const made = (id: string, r: Recipe): QueueItem => ({
    id, method: "manual", source: "test", status: "ready", title: r.title, addedAt: 0, recipe: r,
  });
  const now = {} as {
    items: QueueItem[];
    go: (place: Place) => void;
    edit: RecipeCardInlineEdit;
    add: (id: string, line: AddableRecipeLine) => void;
  };
  const keepEditingRef = { current: null as string | null };
  function Deck() {
    const [items, setItems] = useState([made("r1", start), made("r2", { ...start, title: "Soup" })]);
    const [place, go] = useState(HOME);
    const active = items.find((item) => item.id === place.recipeId)!;
    const { activeInlineEdit, addField } = useRecipeInlineEditor({
      items,
      updateRecipe: (id, next) => setItems((all) => all.map((item) => (item.id === id ? { ...item, recipe: next } : item))),
      activeRecipeId: active.id,
      activeRecipeItem: active,
      resetKey: String(place.slide),
      sheetKey: place.sheet,
      keepEditingRef,
    });
    Object.assign(now, { items, go, edit: activeInlineEdit, add: addField });
    const current = items[0].recipe!;
    return (
      <RecipeCardFace
        recipe={current}
        ingredients={current.ingredients}
        instructions={current.instructions}
        tail={tailFields(current, undefined, cookbookMode)}
        side="front"
        showHeader
        showSourceUrl
        layout="standard"
        hasBackFace={false}
        template="classic"
        cookbookMode={cookbookMode}
        inlineEdit={place.sheet === HOME.sheet ? activeInlineEdit : undefined}
      />
    );
  }
  render(<Deck />);
  return { now, keepEditingRef };
}

function type(text: string) {
  const field = document.activeElement as HTMLElement;
  if (field.getAttribute("contenteditable") === "true") {
    // With a line break in it, which a note keeps and the rest save their own way.
    field.innerHTML = `${text}<br>and more`;
    fireEvent.input(field);
  } else {
    fireEvent.change(field, { target: { value: text } });
  }
}

/** Every field the card opens: what it is, and a card that prints it. */
const FIELDS: Array<[RecipeCardEditTarget, { book?: boolean }]> = [
  [{ kind: "title" }, {}],
  [{ kind: "field", field: "description" }, {}],
  [{ kind: "field", field: "contributor" }, {}],
  [{ kind: "field", field: "category" }, {}],
  [{ kind: "description" }, { book: true }],
  [{ kind: "cookTime" }, {}],
  [{ kind: "cookTime" }, { book: true }],
  [{ kind: "servings" }, {}],
  [{ kind: "ovenTemp" }, {}],
  [{ kind: "sourceUrl" }, {}],
  [{ kind: "label", label: "servings" }, { book: true }],
  [{ kind: "ingredient", index: 0 }, {}],
  [{ kind: "ingredientSection", index: 1 }, {}],
  [{ kind: "ingredientsHeading" }, {}],
  [{ kind: "step", index: 0 }, {}],
  [{ kind: "instructionSection", index: 1 }, {}],
  [{ kind: "stepsHeading" }, {}],
  [{ kind: "noteLine", index: 0 }, {}],
  [{ kind: "noteSection", index: 1 }, {}],
  [{ kind: "notesHeading" }, {}],
];

describe("leaving the page with a field open", () => {
  for (const [target, { book = false }] of FIELDS) {
    it(`saves ${JSON.stringify(target)}${book ? " in a book" : ""} as clicking out does`, () => {
      const typeInto = () => {
        cleanup();
        const deck = open(recipe, book);
        act(() => deck.now.edit.onFocusTarget(target, "before"));
        expect(document.activeElement, "the field is open").not.toBe(document.body);
        type("Typed 9");
        return deck;
      };
      const clickedOut = typeInto();
      act(() => (document.activeElement as HTMLElement).blur());
      const saved = clickedOut.now.items.map((item) => item.recipe);
      expect(JSON.stringify(saved[0])).toContain("Typed 9");

      for (const [where, place] of ELSEWHERE) {
        const { now } = typeInto();
        act(() => now.go(place));
        expect(now.items.map((item) => item.recipe), where).toEqual(saved);
        act(() => now.go(HOME));
        expect(now.edit.editingTarget, `${where}: closed`).toBeNull();
      }
    });
  }

  it("takes a new line nothing was typed in away with it", () => {
    for (const line of ["note", "steps", "ingredients"] as const) {
      const empty = { title: "Slaw", ingredients: [], instructions: [] };
      for (const [where, place] of ELSEWHERE.slice(0, 3)) {
        cleanup();
        const { now } = open(empty, false);
        act(() => now.add("r1", line));
        act(() => now.go(place));
        expect(now.items[0].recipe, `${line}, ${where}`).toMatchObject({ ingredients: [], instructions: [] });
        expect(now.items[0].recipe?.note, `${line}, ${where}`).toBeUndefined();
      }
    }
  });

  // With "+ Notes" following a note to the page it prints on, the page changes
  // before the new line has a field, and the last field's words were saved into
  // it: one recipe's note over the next one's (found in the merge queue,
  // 2026-12-23).
  it("never saves one line's words into another that is only just opening", () => {
    for (const line of ["note", "steps", "ingredients"] as const) {
      cleanup();
      const { now } = open({ title: "Slaw", ingredients: [], instructions: [] }, true);
      act(() => now.add("r1", line));
      type("Mine 1");
      act(() => (document.activeElement as HTMLElement).blur());
      expect(JSON.stringify(now.items[0].recipe), line).toContain("Mine 1");

      // The next recipe's line opens, its card not drawn yet.
      act(() => now.go({ slide: 1, sheet: 2, recipeId: "r2" }));
      act(() => now.add("r2", line));
      act(() => now.go({ slide: 1, sheet: 3, recipeId: "r2" }));
      expect(JSON.stringify(now.items[1].recipe), line).not.toContain("Mine 1");
      expect(now.edit.editingTarget, `${line}: still open`).not.toBeNull();
      act(() => now.go({ slide: 2, sheet: 4, recipeId: "r2" }));
      expect(now.items[1].recipe, line).toMatchObject({ ingredients: [], instructions: [] });
      expect(now.items[1].recipe?.note, line).toBeUndefined();
    }
  });

  it("saves nothing after Escape, and keeps a field open when its own page moves", () => {
    const { now, keepEditingRef } = open(recipe, false);
    const step: RecipeCardEditTarget = { kind: "step", index: 0 };
    act(() => now.edit.onFocusTarget(step, "Shred it."));
    type("Typed 9");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    act(() => now.go(ELSEWHERE[0][1]));
    expect(now.items[0].recipe).toEqual(recipe);

    act(() => now.go(HOME));
    act(() => now.edit.onFocusTarget(step, "Shred it."));
    keepEditingRef.current = "r1";
    act(() => now.go({ ...HOME, slide: 3 }));
    expect(now.edit.editingTarget).toEqual(step);
  });
});
