"use client";

/**
 * A delete waiting for the cook's confirm, on the print page (the
 * `BookStore`'s content, docs/print-architecture.md; roadmap Initiative 1,
 * step 8). Moved out of the page unchanged: the same four kinds, the same
 * dialog, the same removals (lib/book/deletion.ts says what each removes).
 */
import { useCallback, useRef, useState } from "react";
import { applyDeleteEdits, deleteEdits, type DeleteTarget, type PendingDelete } from "@/lib/book/deletion";

export function usePendingDelete(target: DeleteTarget) {
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  // The removals as of this render. They are fresh functions each render, so
  // the confirms read them here and keep their identity until the pending
  // delete itself changes.
  const targetRef = useRef(target);
  targetRef.current = target;

  const confirmDelete = useCallback(() => {
    if (!pendingDelete) return;
    applyDeleteEdits(deleteEdits(pendingDelete), targetRef.current);
    setPendingDelete(null);
  }, [pendingDelete]);

  /** A chapter and every recipe in it. */
  const confirmDeleteWithSectionRecipes = useCallback(() => {
    if (!pendingDelete || pendingDelete.kind !== "section") return;
    applyDeleteEdits(deleteEdits(pendingDelete, true), targetRef.current);
    setPendingDelete(null);
  }, [pendingDelete]);
  const cancelDelete = useCallback(() => setPendingDelete(null), []);

  return {
    pendingDelete,
    /** Stable (a state setter), for the callbacks that ask. */
    askToDelete: setPendingDelete,
    cancelDelete,
    confirmDelete,
    confirmDeleteWithSectionRecipes,
  };
}

/** What the confirm dialog says for `pending`. */
export function deleteDialogText(pending: PendingDelete | null, cookbookMode: boolean) {
  return {
    title: pending?.title ?? "this item",
    description:
      pending?.kind === "section"
        ? "The chapter page and grouping will be removed from this cookbook."
        : pending?.kind === "cover"
          ? "You can add it back from the page list at any time."
          : pending?.kind === "recipes" && pending.ids.length > 1
            ? "They'll be removed from this cookbook."
            : cookbookMode
              ? "It'll be removed from this cookbook."
              : "It'll be removed from your pages.",
    primaryLabel:
      pending?.kind === "section"
        ? "Delete chapter"
        : pending?.kind === "cover"
          ? pending.side === "dedication"
            ? "Remove dedication"
            : pending.side === "back"
              ? "Remove back cover"
              : "Remove cover"
          : pending?.kind === "recipes" && pending.ids.length > 1
            ? "Delete recipes"
            : "Delete recipe",
    verb: pending?.kind === "cover" ? ("Remove" as const) : ("Delete" as const),
    sectionRecipeCount: pending?.kind === "section" ? pending.recipeIds.length : undefined,
  };
}
