/**
 * The cook's saved recipes as a source for the Add dialog, signed in and not
 * mid-swap (A-3, out of the print page). A memo, no effects.
 */
import { useMemo } from "react";
import type { useQueue } from "@/lib/queue";
import type { QueueItem } from "@/types/recipe";
import { User } from "firebase/auth";

export interface SavedRecipesSourceDeps {
  cookPilotUser: User | null;
  swapDialogOpen: boolean;
  cookbookProjectId: string;
  queue: ReturnType<typeof useQueue>;
}

export function useSavedRecipesSource({ cookPilotUser, swapDialogOpen, cookbookProjectId, queue }: SavedRecipesSourceDeps) {
  const savedRecipesSource = useMemo(
    () =>
      cookPilotUser && !swapDialogOpen
        ? {
            uid: cookPilotUser.uid,
            currentProjectId: cookbookProjectId,
            // Recipes the cook already has: previewed in full on any plan, the
            // same as a book's recipes printed as cards. Printing more than one
            // card is what asks for Pro; a book's free size still applies.
            onAdd: (copies: QueueItem[]) => queue.addReadyRecipes(copies, { pickedAsMulti: true }),
          }
        : null,
    // `addReadyRecipes` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cookPilotUser, swapDialogOpen, cookbookProjectId],
  );

  return { savedRecipesSource };
}
