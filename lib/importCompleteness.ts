import type { CompletenessHint, CompletenessMissing, Recipe, RecipeCompleteness } from "@/types/recipe";

/**
 * CookPilot release 3's `completeness` on a link import: whether the recipe is
 * all there, what is missing and where the rest may be.
 *
 * A partial recipe still imports (a recipe with ingredients or steps is a
 * recipe), and the cook isn't told: the note that said what was missing was
 * removed (Amelia, 2026-12-17). The queue takes the field off the recipe before
 * storing it (`takeCompleteness`), and keeps the mark only for the import's own
 * event. Answers from before release 3, pastes and photos carry no field, and
 * land as they always have.
 */

const MISSING: readonly CompletenessMissing[] = ["ingredients", "steps", "quantities", "caption-end"];
const PLACES = new Set(["profile", "comments", "message", "photos", "video"]);

/** CookPilot's field as RecipePrinter keeps it, or undefined when it is absent or not the shape we know. */
export function readCompleteness(raw: unknown): RecipeCompleteness | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { status, missing, hint } = raw as { status?: unknown; missing?: unknown; hint?: unknown };
  if (status !== "complete" && status !== "partial") return undefined;
  const known = Array.isArray(missing)
    ? MISSING.filter((item) => (missing as unknown[]).includes(item))
    : [];
  return { status, missing: known, hint: readHint(hint) };
}

function readHint(raw: unknown): CompletenessHint | null {
  if (!raw || typeof raw !== "object") return null;
  const { where, url } = raw as { where?: unknown; url?: unknown };
  if (where === "link") return typeof url === "string" && isWebAddress(url) ? { where, url } : null;
  return typeof where === "string" && PLACES.has(where) ? ({ where } as CompletenessHint) : null;
}

// Not `URL.canParse`: Safari before 17 has no such function.
function isWebAddress(url: string): boolean {
  try {
    return /^https?:$/.test(new URL(url).protocol);
  } catch {
    return false;
  }
}

const marks = new WeakMap<Recipe, RecipeCompleteness>();

/** The recipe without its mark, to store; the mark stays with that object for `completenessOf`. */
export function takeCompleteness(recipe: Recipe): Recipe {
  if (!("completeness" in recipe)) return recipe;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { completeness, ...rest } = recipe;
  const mark = readCompleteness(completeness);
  if (mark) marks.set(rest, mark);
  return rest;
}

/** The mark `takeCompleteness` took off this recipe, if it had one. */
export function completenessOf(recipe: Recipe | undefined): RecipeCompleteness | undefined {
  return recipe ? marks.get(recipe) : undefined;
}

/** `recipe_imported`'s fields: how often imports are partial, and what they lack. */
export function completenessFields(recipe: Recipe | undefined): Record<string, string | string[]> {
  const mark = completenessOf(recipe);
  if (!mark) return {};
  return {
    completeness: mark.status,
    ...(mark.status === "partial"
      ? { completenessMissing: mark.missing, completenessHint: mark.hint?.where ?? "none" }
      : {}),
  };
}
