// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RecipeCardFace } from "@/components/RecipeCardPrint";
import { RecipeFieldsProvider } from "@/lib/recipeFieldsContext";
import { applyRecipeTargetEdit } from "@/lib/useRecipeInlineEditor";
import { printableRecipe } from "@/lib/printableRecipe";
import { removedHeadingsName } from "@/lib/recipeHeadings";
import type { FieldSwitches } from "@/lib/recipeFields";
import type { RecipeCardInlineEdit } from "@/lib/recipeCardLayout";
import type { Recipe } from "@/types/recipe";

const noop = () => {};
const inlineEdit = new Proxy({ editingTarget: null, value: "" } as unknown as RecipeCardInlineEdit, {
  get: (target, key) => (key in target ? target[key as keyof RecipeCardInlineEdit] : noop),
});

afterEach(cleanup);

/**
 * Nothing the app prints on its own is forced on the cook (Amelia,
 * 2026-12-21): the "continued" notes go with the book's switch, and a deleted
 * title stays deleted.
 */
const recipe: Recipe = {
  title: "Lemon Pasta",
  ingredients: Array.from({ length: 6 }, (_, i) => ({ raw: `ingredient ${i + 1}` })),
  instructions: Array.from({ length: 6 }, (_, i) => ({ step: i + 1, text: `step ${i + 1}` })),
  note: "Line one.\n\nLine two.",
};

function face(r: Recipe, side: "front" | "back", cookbookMode: boolean, switches?: FieldSwitches, showEmpty = false) {
  return render(
    <RecipeFieldsProvider value={switches}>
      <RecipeCardFace
        recipe={r}
        ingredients={side === "front" ? r.ingredients : []}
        instructions={side === "front" ? r.instructions.slice(0, 3) : r.instructions.slice(3)}
        side={side}
        showHeader={side === "front"}
        continued={side === "back"}
        layout="standard"
        hasBackFace
        template="classic"
        cookbookMode={cookbookMode}
        showEmptyFields={showEmpty}
        inlineEdit={showEmpty ? inlineEdit : undefined}
      />
    </RecipeFieldsProvider>,
  ).container;
}

describe("the continued notes", () => {
  for (const cookbookMode of [false, true]) {
    for (const side of ["front", "back"] as const) {
      // Heading on, and removed: a removed heading used to leave the note alone.
      for (const stepsHeading of [undefined, ""]) {
        it(`print while on and go when switched off (${cookbookMode ? "cookbook" : "card"}, ${side}, heading ${stepsHeading === "" ? "removed" : "on"})`, () => {
          const r = { ...recipe, stepsHeading };
          expect(face(r, side, cookbookMode).querySelector(".recipe-card__continued-inline")).not.toBeNull();
          cleanup();
          expect(face(r, side, cookbookMode, { continued: false }).querySelector(".recipe-card__continued-inline")).toBeNull();
        });
      }
    }
  }
});

describe("a deleted title", () => {
  it("prints nothing, keeps the name, survives later edits, and comes back with +", () => {
    const deleted = applyRecipeTargetEdit(printableRecipe(recipe), { kind: "title" }, "  ", false);
    expect(deleted.titleRemoved).toBe(true);
    expect(deleted.title).toBe("Lemon Pasta");
    // A later edit elsewhere keeps it deleted.
    const edited = printableRecipe({ ...deleted, servings: "4" });
    expect(edited.titleRemoved).toBe(true);
    expect(face(edited, "front", true).querySelector(".recipe-card__title")).toBeNull();
    cleanup();
    // While the page shows what can come back: a muted copy, which never prints.
    expect(face(edited, "front", true, undefined, true).querySelector(".recipe-card__title--empty")?.textContent).toBe("Lemon Pasta");
    cleanup();
    expect(removedHeadingsName(edited)).not.toBeNull();
    // Typed again: printed again.
    const back = applyRecipeTargetEdit(edited, { kind: "title" }, "Lemony Pasta", false);
    expect(back.titleRemoved).toBeUndefined();
    expect(face(back, "front", true).querySelector(".recipe-card__title")?.textContent).toBe("Lemony Pasta");
  });

  it("an old recipe, with no such field, prints its title as before", () => {
    const old = printableRecipe(JSON.parse(JSON.stringify(recipe)));
    expect("titleRemoved" in old).toBe(false);
    expect(face(old, "front", false).querySelector(".recipe-card__title")?.textContent).toBe("Lemon Pasta");
  });
});
