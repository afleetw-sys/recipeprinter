/**
 * The new cookbook welcome's last step (components/CookbookWelcomeRecipes.tsx):
 * a cook imports recipes, or picks ones they imported before from the Apps
 * tab. Every cookbook buyer had at least ten recipes in their
 * book, and of 86 people who opened an empty one, none bought (Amelia,
 * 2026-12-16), so the welcome ends with recipes in the book.
 */

/** Which version of the step a cook sees, or "loading" while that is unknown. */
export type WelcomeRecipeStep = "pick" | "import";

/**
 * Decided once the answer can't change under the cook: sign-in has settled
 * (before it does, a signed-in cook reads as signed out, with nothing saved),
 * and the saved recipes have all arrived. A list that failed to load offers
 * importing, which always works, rather than holding the cook on a spinner.
 */
export function welcomeRecipeStep(input: {
  authReady: boolean;
  settled: boolean;
  failed: boolean;
  savedCount: number;
}): WelcomeRecipeStep | "loading" {
  if (!input.authReady) return "loading";
  if (input.failed) return "import";
  if (!input.settled) return "loading";
  return input.savedCount > 0 ? "pick" : "import";
}

/**
 * Saved recipes start unticked (Amelia, 2026-12-21: a cook who wants recipes
 * they imported before adds them from the Apps tab's RecipePrinter tile), so
 * `picked` is the selection. Recipes already in the book are never chosen again.
 */
export function pickedIds(ids: readonly string[], picked: ReadonlySet<string>, inBook: ReadonlySet<string>): string[] {
  return ids.filter((id) => picked.has(id) && !inBook.has(id));
}

/**
 * Recipes imported on the step are chosen until the cook unticks them, so
 * `unticked` is what is kept, not the selection: an import that lands after
 * the list first showed starts ticked too.
 */
export function chosenIds(ids: readonly string[], unticked: ReadonlySet<string>, inBook: ReadonlySet<string>): string[] {
  return ids.filter((id) => !unticked.has(id) && !inBook.has(id));
}

/**
 * Select all / Clear over what is on screen (a search narrows it): every one
 * put in `set` when `include`, else taken out. Recipes already in the book are
 * left alone.
 */
export function setAllIn(
  set: ReadonlySet<string>,
  visible: readonly string[],
  inBook: ReadonlySet<string>,
  include: boolean,
): Set<string> {
  const next = new Set(set);
  for (const id of visible) {
    if (inBook.has(id)) continue;
    if (include) next.add(id);
    else next.delete(id);
  }
  return next;
}

/** One recipe in or out of `set`. */
export function toggleIn(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/**
 * The book sizes worth counting: a first recipe, a start, and the ten every
 * buyer's book had. Watched per book to see whether the welcome gets more
 * books there (`cookbook_recipes_reached`).
 */
export const COOKBOOK_MILESTONES = [1, 5, 10] as const;
export type CookbookMilestone = (typeof COOKBOOK_MILESTONES)[number];

/** The milestones a book passed going from `before` recipes to `after`. */
export function milestonesCrossed(before: number, after: number): CookbookMilestone[] {
  return COOKBOOK_MILESTONES.filter((mark) => before < mark && after >= mark);
}
