import { useToastStore } from "@/app/print/state/stores";
import { copyText } from "@/lib/copyText";
import { recipeToText } from "@/lib/recipeText";
import type { Recipe } from "@/types/recipe";

/**
 * "Copy recipe text" in the Print button's menu: the recipe that's open, as
 * plain text, on the clipboard (lib/recipeText.ts). Undefined when the page
 * open isn't a recipe, so the menu leaves the row out.
 *
 * It toasts: the clipboard can't be seen, and the menu that was pressed has
 * closed (useToast's rule 4).
 */
export function useCopyRecipeText(recipe: Recipe | null | undefined): (() => void) | undefined {
  const { showToast, showErrorToast } = useToastStore();
  if (!recipe) return undefined;
  return () => {
    void copyText(recipeToText(recipe)).then((ok) => {
      if (ok) showToast("Recipe copied");
      else showErrorToast("We couldn't copy the recipe. Try again.");
    });
  };
}
