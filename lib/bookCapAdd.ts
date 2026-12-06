/**
 * An unbought cookbook whose free preview is full (`bookRoomLeft` is 0):
 * every control that adds a NEW recipe to it says so with this label and goes
 * to checkout first. One label, so the rail's Add button and Organize's
 * chapter Add buttons can't drift apart again.
 */
export const BUY_AND_ADD_RECIPES = "Buy & add recipes";

type AddLabelInput = {
  cookbookMode: boolean;
  recipeCount: number;
  /** The free preview is full, so adding goes to checkout first. */
  bookCapReached: boolean;
  /** The cook has a gifted cookbook to spend, so it unlocks rather than buys. */
  gift: boolean;
};

/**
 * The phone bottom bar's Add tile. The rail's Add button changes to
 * "Buy & add recipes" when a free preview is full; this tile goes to the same
 * checkout, so it says so too, in the few words a 92px tile has room for.
 */
export function phoneAddTileLabel({ cookbookMode, recipeCount, bookCapReached, gift }: AddLabelInput): string {
  if (bookCapReached) return gift ? "Unlock & add" : "Buy & add";
  return cookbookMode ? "Add recipe" : recipeCount > 0 ? "Add more" : "Add recipe";
}

/**
 * The phone Pages view's Add menu item for a recipe, in the book or in the
 * open chapter. Both go to checkout first on a full free preview.
 */
export function phonePagesAddRecipeLabel({ bookCapReached, gift }: AddLabelInput): string {
  if (bookCapReached) return gift ? "Unlock & add recipes" : BUY_AND_ADD_RECIPES;
  return "Recipe";
}

/**
 * The "Add recipe" on the empty page beside a chapter opener, in the deck on
 * phone and desktop alike. It goes through the same gate as the rail's Add.
 */
export function chapterBlankAddRecipeLabel({ bookCapReached, gift }: AddLabelInput): string {
  if (bookCapReached) return gift ? "Unlock & add recipes" : BUY_AND_ADD_RECIPES;
  return "Add recipe";
}
