"use client";

/**
 * Linked recipes on the print page (the `BookStore`'s content,
 * docs/print-architecture.md; roadmap Initiative 1, step 8). A recipe used in
 * a cookbook and in the cards printed from it is one recipe: an edit in
 * either reaches the other (lib/linkedRecipes, lib/useLinkedRecipes). Moved
 * out of the page unchanged: the same reconciling, the same two toasts, the
 * same note under a linked recipe in the rail.
 */
import { useCallback, useRef } from "react";
import { latestHistoryStep, undoEdit } from "@/lib/editHistory";
import { applyRemoteFields } from "@/lib/linkedRecipes";
import type { useQueue } from "@/lib/queue";
import { useLinkedRecipes } from "@/lib/useLinkedRecipes";
import type { ToastAction } from "@/lib/useToast";
import type { QueueItem } from "@/types/recipe";

export function usePrintLinkedRecipes({
  uid,
  savedProjectId,
  ready,
  items,
  queue,
  cookbookProjectId,
  showToast,
}: {
  uid: string | null;
  /** The project's id once it is saved to the account, else null. */
  savedProjectId: string | null;
  ready: boolean;
  items: QueueItem[] | null;
  queue: ReturnType<typeof useQueue>;
  /** Which project "Updated in … too" was last said for. */
  cookbookProjectId: string | null;
  showToast: (message: string, action?: ToastAction | null) => void;
}) {
  /** "Updated in … too" is said once per project, not on every keystroke. */
  const toldLinkedPushRef = useRef<string | null>(null);
  const linkedRecipes = useLinkedRecipes({
    uid,
    savedProjectId,
    ready,
    items,
    getQueue: queue.getItems,
    commitQueue: queue.restoreItems,
    // The same field changed here and somewhere else. The version on screen
    // was kept; Undo puts the other one back instead (as an edit, so it syncs
    // out and can itself be undone).
    onConflicts: (conflicts) => {
      const message =
        conflicts.length === 1
          ? `Kept your change to ${conflicts[0]!.title}. It was also changed in another project.`
          : `Kept your changes to ${conflicts.length} recipes. They were also changed in another project.`;
      showToast(message, {
        label: "Undo",
        run: () => {
          for (const { itemId, conflicts: fields } of conflicts) {
            const current = queue.getItems().find((item) => item.id === itemId);
            if (!current?.recipe) continue;
            const theirs = Object.fromEntries(fields.map(({ field, theirs: value }) => [field, value]));
            queue.updateRecipe(itemId, applyRemoteFields(current.recipe, theirs));
          }
        },
      });
    },
    // An edit here just changed the same recipe in another saved project. Said
    // once, with the way back: Undo takes the edit back here, and that reaches
    // the other project the same way.
    onPushed: (names) => {
      if (toldLinkedPushRef.current === cookbookProjectId) return;
      toldLinkedPushRef.current = cookbookProjectId;
      const step = latestHistoryStep();
      const message = `Updated in ${names.length === 1 ? names[0] : `${names.length} projects`} too.`;
      showToast(message, {
        label: "Undo",
        run: () => {
          if (step !== null && latestHistoryStep() === step) undoEdit();
        },
      });
    },
  });

  /** The rail's quiet line under a linked recipe: where else it is. */
  const linkedNote = useCallback(
    (itemId: string): string | null => {
      const names = linkedRecipes.alsoIn(itemId);
      if (names.length === 0) return null;
      return names.length === 1 ? `Also in ${names[0]}` : `Also in ${names[0]} and ${names.length - 1} more`;
    },
    [linkedRecipes],
  );

  return { linkedNote };
}
