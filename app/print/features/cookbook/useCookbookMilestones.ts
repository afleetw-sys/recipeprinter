"use client";

/**
 * `cookbook_recipes_reached` (the `cookbook` feature): a book passing 1, 5 and
 * 10 recipes, the sizes the welcome's recipe step is meant to get more books
 * to (lib/welcomeRecipes `COOKBOOK_MILESTONES`).
 *
 * Only recipes added in this visit count. Opening a saved book brings all its
 * recipes in at once, and those were counted when they were added, so a recipe
 * whose `addedAt` is from before this page loaded never moves a book past a
 * size. An import that finishes later (it was parsing) counts when it is ready.
 */
import { useEffect, useRef } from "react";
import { isRecipeEntry } from "@/lib/bookPages";
import { milestonesCrossed } from "@/lib/welcomeRecipes";
import { track } from "@/lib/analytics";
import type { QueueItem } from "@/types/recipe";

export function useCookbookMilestones({
  cookbookMode,
  cookbookId,
  items,
  recipeStep,
}: {
  cookbookMode: boolean;
  cookbookId: string | null;
  items: QueueItem[];
  /** Which last step this book's welcome showed in this visit, if it did. */
  recipeStep: () => "pick" | "import" | undefined;
}) {
  const loadedAt = useRef(Date.now());
  const last = useRef<{ bookId: string | null; ready: Set<string> } | null>(null);

  useEffect(() => {
    const ready = new Set(items.filter((item) => isRecipeEntry(item) && item.status === "ready").map((item) => item.id));
    const before = last.current;
    last.current = { bookId: cookbookId, ready };
    // A different book (or the first look at this one) is a new baseline.
    if (!cookbookMode || !before || before.bookId !== cookbookId) return;
    const arrived = items.filter(
      (item) => ready.has(item.id) && !before.ready.has(item.id) && item.addedAt >= loadedAt.current,
    ).length;
    if (arrived === 0) return;
    for (const count of milestonesCrossed(ready.size - arrived, ready.size)) {
      const step = recipeStep();
      track("cookbook_recipes_reached", { count, ...(cookbookId ? { cookbookId } : {}), ...(step ? { recipeStep: step } : {}) });
    }
    // `recipeStep` is read when a size is passed, not a reason to look again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, cookbookMode, cookbookId]);
}
