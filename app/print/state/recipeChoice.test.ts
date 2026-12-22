// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useRecipeChoiceState } from "@/app/print/state/recipeChoice";
import { readRecipeChoice, type RecipeChoice } from "@/lib/recipeChoice";
import type { Recipe } from "@/types/recipe";

/* Several imports can each find several recipes before the cook chooses from
 * any of them (two photo batches read side by side in cookbook onboarding,
 * 2026-12-20 replay). Every one of them is offered in turn: none is dropped,
 * which used to leave its placeholder "Reading…" in the book for good and its
 * recipes lost. */

const recipe = (title: string) => ({ title }) as unknown as Recipe;

function choice(itemId: string, found: number, importsLeft?: number): RecipeChoice {
  return {
    itemId,
    source: "image",
    recipes: Array.from({ length: found }, (_, i) => recipe(`${itemId} ${i + 1}`)),
    metered: true,
    counts: true,
    ...(importsLeft !== undefined ? { importsLeft } : {}),
  };
}

beforeEach(() => sessionStorage.clear());

describe("recipes waiting to be chosen", () => {
  it("offers every import's found recipes in turn: none lost, none left waiting", () => {
    const { result } = renderHook(() => useRecipeChoiceState()[0]);
    // Three imports find their recipes, all counted from free imports, before
    // the cook has chosen from any. One is then held again in place (Change
    // recipe's swap).
    act(() => result.current.holdRecipeChoice(choice("a", 5, 9)));
    act(() => result.current.holdRecipeChoice(choice("b", 4, 8)));
    act(() => result.current.holdRecipeChoice(choice("c", 3, 7)));
    act(() => result.current.holdRecipeChoice({ ...choice("b", 4, 8), replacesId: "old" }));

    const offered: RecipeChoice[] = [];
    while (result.current.recipeChoice) {
      const shown = result.current.recipeChoice;
      offered.push(shown);
      // What a reload would bring back is what is on screen.
      expect(readRecipeChoice()?.itemId).toBe(shown.itemId);
      // All of "a" added: its first was on record, four more are now.
      if (shown.itemId === "a") act(() => result.current.spendWaitingImports(4));
      act(() => result.current.settleRecipeChoice(shown.itemId));
    }
    expect(offered.map((it) => it.itemId)).toEqual(["a", "b", "c"]);
    expect(offered[1]).toMatchObject({ replacesId: "old", importsLeft: 4 });
    expect(offered[2]).toMatchObject({ importsLeft: 3 });
    expect(readRecipeChoice()).toBeNull();
  });
});
