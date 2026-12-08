/**
 * Where imported recipes land in the book, and what a Swap does with them
 * (roadmap Initiative 1, A-2 "Workflows": the first, add and swap, because
 * its bugs kept coming back: recipes landing on the first page, a failed
 * swap leaving the old recipe beside the failure). Moved out of the print
 * page's effects unchanged.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import type { AddRecipeTarget } from "@/lib/addRecipeTarget";

/**
 * Where the next recipe the Add dialog brings in goes: a chapter and a
 * position in it, and what its loading placeholder follows (a recipe id, a
 * chapter id, or null for "goes last"). One value: the three always change
 * together.
 */
export interface AddTarget {
  sectionId: string | null;
  index: number | null;
  afterRecipeId: string | null;
}

export const NO_ADD_TARGET: AddTarget = { sectionId: null, index: null, afterRecipeId: null };

/** An `addRecipeTarget` / `replacementTarget` result as the add target; none is index 0. */
export function addTargetFrom(target: AddRecipeTarget | null, fallbackSectionId: string | null = null): AddTarget {
  return { sectionId: target?.sectionId ?? fallbackSectionId, index: target?.index ?? 0, afterRecipeId: target?.anchorId ?? null };
}

/**
 * The end of a chapter: the loading placeholder follows the chapter's last
 * recipe, or sits after the opener of an empty chapter (an untitled group has
 * no opener, so it goes last).
 */
export function chapterEndTarget(section: { id: string; title?: string; items: ReadonlyArray<{ id: string }> }): AddTarget {
  return {
    sectionId: section.id,
    index: section.items.length,
    afterRecipeId: section.items[section.items.length - 1]?.id ?? (section.title?.trim() ? section.id : null),
  };
}

/**
 * The recipe Swap recipe is replacing. `baseline` is null until the cook adds
 * something in the dialog, then holds the queue ids from before that add, so
 * the first recipe outside it is the replacement.
 */
export interface Swap {
  oldId: string;
  baseline: ReadonlySet<string> | null;
}

export interface Landing {
  /** Into the print job, in order. */
  add: string[];
  /** Placed in the target chapter, one after another from its index. */
  moves: Array<{ id: string; sectionId: string; index: number }>;
  /** The swap's replacement, which takes the old recipe's place, or null. */
  swappedIn: string | null;
  /** While the replacement's page is drawn, its loading card follows this. */
  afterRecipeIdWhileSwapping: string | null;
  /** The recipe to bring into view, unless one is already waiting. */
  focus: string;
}

/**
 * Recipes that just finished importing for this book (`newlyReady`, in queue
 * order): where they go, and whether they complete a swap.
 *
 * `navRecipeIds` is the deck's page order, for where the old recipe stood.
 */
export function planLanding({
  newlyReady,
  target,
  sectionIds,
  sectionLength,
  swap,
  navRecipeIds,
}: {
  newlyReady: readonly string[];
  target: AddTarget;
  sectionIds: readonly string[];
  sectionLength: (sectionId: string) => number;
  swap: Swap | null;
  navRecipeIds: ReadonlyArray<string | undefined>;
}): Landing | null {
  if (newlyReady.length === 0) return null;
  const moves: Landing["moves"] = [];
  if (target.sectionId && sectionIds.includes(target.sectionId)) {
    const insertAt = target.index ?? sectionLength(target.sectionId);
    newlyReady.forEach((id, offset) => moves.push({ id, sectionId: target.sectionId!, index: insertAt + offset }));
  }
  const swappedIn = swap?.baseline ? (newlyReady.find((id) => !swap.baseline!.has(id)) ?? null) : null;
  let afterRecipeIdWhileSwapping: string | null = null;
  if (swap && swappedIn) {
    const oldIndex = navRecipeIds.findIndex((id) => id === swap.oldId);
    afterRecipeIdWhileSwapping = oldIndex > 0 ? (navRecipeIds[oldIndex - 1] ?? null) : null;
  }
  return { add: [...newlyReady], moves, swappedIn, afterRecipeIdWhileSwapping, focus: swappedIn ?? newlyReady[0]! };
}

/**
 * An armed swap, after the queue changed: still waiting, over with nothing to
 * do (the old recipe went, or the dialog added nothing new, a link already in
 * the deck), or failed (every new import failed), in which case the failure
 * takes the old recipe's place, the way a successful one would.
 */
export function swapOutcome(
  swap: Swap | null,
  queue: ReadonlyArray<{ id: string; status: string }>,
): "none" | "waiting" | "over" | "failed" {
  if (!swap?.baseline) return "none";
  const fresh = queue.filter((item) => !swap.baseline!.has(item.id));
  const oldGone = !queue.some((item) => item.id === swap.oldId);
  if (oldGone || fresh.length === 0) return "over";
  if (fresh.every((item) => item.status === "error")) return "failed";
  return "waiting";
}
