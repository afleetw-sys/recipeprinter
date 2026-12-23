import type { QueueItem, Recipe } from "@/types/recipe";

/*
 * What this device stores of a recipe: everything that prints or can be edited,
 * and none of the rest an import brings (tags, nutrition, the author). The queue
 * (lib/queue) stores and reads its recipes through this, so two copies of a
 * recipe can only be compared in this form (lib/book/conflictMerge).
 */

export function printableRecipe(recipe: Recipe): Recipe {
  return {
    title: recipe.title || "Untitled recipe",
    // Only while set: an emptied title stays deleted through every later edit.
    ...(recipe.titleRemoved ? { titleRemoved: true } : {}),
    description: recipe.description,
    note: recipe.note,
    image: recipe.image,
    // The cook's own photo choice (see `Recipe.imageChosen`): dropping it here
    // made a photo picked in a book of the cook's own photos read as a
    // website's, and vanish from the page.
    imageChosen: recipe.imageChosen,
    sourceUrl: recipe.sourceUrl,
    sourceName: recipe.sourceName,
    language: recipe.language,
    prepTime: recipe.prepTime,
    cookTime: recipe.cookTime,
    totalTime: recipe.totalTime,
    servings: recipe.servings,
    yield: recipe.yield,
    ovenTemp: recipe.ovenTemp,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    ingredientsHeading: recipe.ingredientsHeading,
    stepsHeading: recipe.stepsHeading,
    notesHeading: recipe.notesHeading,
    ingredientList: recipe.ingredientList,
    stepList: recipe.stepList,
    noteList: recipe.noteList,
    labels: recipe.labels,
    contributor: recipe.contributor,
    contributedBy: recipe.contributedBy,
    category: recipe.category,
  };
}

export function printableQueueItem(item: QueueItem): QueueItem {
  if (!item.recipe) return item;
  const recipe = printableRecipe(item.recipe);
  return {
    ...item,
    title: recipe.title || "Untitled recipe",
    recipe,
  };
}
