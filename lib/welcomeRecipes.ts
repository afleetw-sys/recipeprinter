/**
 * The new cookbook welcome's last step (components/CookbookWelcomeRecipes.tsx):
 * a cook who has imported recipes before chooses which go in, and one who
 * hasn't imports some. Every cookbook buyer had at least ten recipes in their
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
 * Everything is chosen until the cook unticks it, so `unticked` is what is
 * kept, not the selection: a recipe that arrives after the list first showed
 * (the kept imports can land after the projects) starts ticked too. Recipes
 * already in the book are never chosen again.
 */
export function chosenIds(ids: readonly string[], unticked: ReadonlySet<string>, inBook: ReadonlySet<string>): string[] {
  return ids.filter((id) => !unticked.has(id) && !inBook.has(id));
}

/**
 * Select all / Clear over what is on screen (a search narrows it), saved
 * recipes and imports alike: every one unticked when `untick`, else ticked.
 * Recipes already in the book are left alone.
 */
export function setAllUnticked(
  unticked: ReadonlySet<string>,
  visible: readonly string[],
  inBook: ReadonlySet<string>,
  untick: boolean,
): Set<string> {
  const next = new Set(unticked);
  for (const id of visible) {
    if (inBook.has(id)) continue;
    if (untick) next.add(id);
    else next.delete(id);
  }
  return next;
}

/** One recipe's tick. */
export function toggleUnticked(unticked: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(unticked);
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
