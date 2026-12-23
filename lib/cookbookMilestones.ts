/**
 * The book sizes worth counting: a first recipe, a start, and the ten every
 * buyer's book had (Amelia, 2026-12-16: of 86 people who opened an empty
 * cookbook none bought, and every buyer's book had at least ten recipes).
 * Watched per book (`cookbook_recipes_reached`).
 */
export const COOKBOOK_MILESTONES = [1, 5, 10] as const;
export type CookbookMilestone = (typeof COOKBOOK_MILESTONES)[number];

/** The milestones a book passed going from `before` recipes to `after`. */
export function milestonesCrossed(before: number, after: number): CookbookMilestone[] {
  return COOKBOOK_MILESTONES.filter((mark) => before < mark && after >= mark);
}
