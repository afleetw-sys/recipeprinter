/**
 * The organizer's Replace across the book, as one undo step with the toast
 * that carries the way back (A-3, out of the print page). No effects.
 */
import { useCallback } from "react";
import type { useQueue } from "@/lib/queue";
import { latestHistoryStep, undoEdit } from "@/lib/editHistory";
import type { QueueItem, Recipe } from "@/types/recipe";
import { ToastAction } from "@/lib/useToast";

export interface OrganizeReplaceDeps {
  queue: ReturnType<typeof useQueue>;
  showToast: (message: string, action?: ToastAction | null) => void;
}

export function useOrganizeReplace({ queue, showToast }: OrganizeReplaceDeps) {
  /**
   * The organizer's Replace (lib/organizeReplace): every changed recipe in one
   * synchronous burst, so the edit history takes it as ONE step and a linked
   * recipe syncs out like any edit. The toast carries the only way back from
   * across the book at once, which is what earns it a toast (lib/useToast).
   */
  const replaceInRecipes = useCallback(
    (changes: Array<{ id: string; recipe: Recipe }>, count: number) => {
      const before = changes
        .map(({ id }) => queue.getItems().find((item) => item.id === id))
        .filter((item): item is QueueItem & { recipe: Recipe } => Boolean(item?.recipe))
        .map((item) => ({ id: item.id, recipe: item.recipe }));
      for (const { id, recipe } of changes) queue.updateRecipe(id, recipe);
      const step = latestHistoryStep();
      const recipes = changes.length === 1 ? "1 recipe" : `${changes.length} recipes`;
      const message = count === 1 ? `Replaced 1 match in ${recipes}` : `Replaced ${count} matches in ${recipes}`;
      showToast(message, {
        label: "Undo",
        run: () => {
          if (step !== null && latestHistoryStep() === step) undoEdit();
          else for (const { id, recipe } of before) queue.updateRecipe(id, recipe);
        },
      });
    },
    // `queue.updateRecipe` and `getItems` are stable; the toast setters are state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queue.updateRecipe, queue.getItems],
  );

  return { replaceInRecipes };
}
