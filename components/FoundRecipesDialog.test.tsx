// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FoundRecipesDialog } from "@/components/FoundRecipesDialog";
import { readRecipeChoice, storeRecipeChoice, type RecipeChoice } from "@/lib/recipeChoice";
import type { Recipe } from "@/types/recipe";

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

const recipes = ["Soup", "Bread", "Pie"].map((title) => ({ title, ingredients: [], instructions: [] }) as unknown as Recipe);
const found: RecipeChoice = { itemId: "a", source: "url", recipes, metered: true };

function open(choice: RecipeChoice) {
  const onGetAll = vi.fn();
  const onAdd = vi.fn();
  render(<FoundRecipesDialog choice={choice} limit={1} cookbook={false} onAdd={onAdd} onCancel={vi.fn()} onGetAll={onGetAll} />);
  return { onGetAll, onAdd };
}

/* The upgrade dialog stands in for the picker while it's open, and signing in
 * on a phone reloads the page. Coming back must not reset what was picked. */
test("the recipe picked is still picked after a look at the plans, and after a reload", () => {
  const { onGetAll } = open(found);
  fireEvent.click(screen.getByText("Pie"));
  fireEvent.click(screen.getByRole("button", { name: /^Get all/ }));
  expect(onGetAll).toHaveBeenCalledExactlyOnceWith([2]);
  cleanup();

  storeRecipeChoice({ ...found, picked: [2] });
  const back = readRecipeChoice()!;
  expect(back.recipes).toHaveLength(3);
  const { onAdd } = open(back);
  fireEvent.click(screen.getByRole("button", { name: "Add recipe" }));
  expect(onAdd).toHaveBeenCalledExactlyOnceWith([back.recipes[2]]);
});

test("a choice stored by an older release, or with a pick that isn't there, opens on the first", () => {
  storeRecipeChoice(found);
  expect(readRecipeChoice()!.picked).toBeUndefined();
  for (const picked of [undefined, [9]]) {
    const { onAdd } = open({ ...found, picked });
    fireEvent.click(screen.getByRole("button", { name: "Add recipe" }));
    expect(onAdd).toHaveBeenCalledExactlyOnceWith([recipes[0]]);
    cleanup();
  }
});
