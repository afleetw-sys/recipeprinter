import type { ListChoice, ListStyle, Recipe } from "@/types/recipe";

/**
 * A recipe's three lists, and how each is marked: bullets, numbers or nothing.
 * The cook picks it per recipe from the list button on the text bar, the way a
 * document editor's list button works. It's the recipe's, like bold, so it
 * goes with the recipe into every format.
 *
 * Each list keeps the look it has always had until the cook changes it, and
 * that default is stored as nothing: ingredients bulleted, steps numbered,
 * notes as paragraphs. Numbers count through the whole list, so a list that
 * runs on to the next card or page keeps counting there.
 */
export type RecipeList = "ingredients" | "steps" | "note";

const DEFAULT_STYLE: Record<RecipeList, ListStyle | null> = {
  ingredients: "bullet",
  steps: "number",
  note: null,
};

function stored(recipe: Recipe, list: RecipeList): ListChoice | undefined {
  if (list === "ingredients") return recipe.ingredientList;
  if (list === "steps") return recipe.stepList;
  return recipe.noteList;
}

/** How one of the recipe's lists is marked, or null for no markers. */
export function listStyle(recipe: Recipe, list: RecipeList): ListStyle | null {
  const value = stored(recipe, list);
  if (value === "bullet" || value === "number") return value;
  if (value === "none") return null;
  return DEFAULT_STYLE[list];
}

/** The recipe with one list marked another way: its default stored as absent. */
export function withListStyle(recipe: Recipe, list: RecipeList, style: ListStyle | null): Recipe {
  const value: ListChoice | undefined = style === DEFAULT_STYLE[list] ? undefined : (style ?? "none");
  if (list === "ingredients") return { ...recipe, ingredientList: value };
  if (list === "steps") return { ...recipe, stepList: value };
  return { ...recipe, noteList: value === "none" ? undefined : value };
}
