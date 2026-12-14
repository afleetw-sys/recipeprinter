import type { CompletenessHint, CompletenessMissing, Recipe, RecipeCompleteness } from "@/types/recipe";

/**
 * CookPilot release 3's `completeness` on a link import: whether the recipe is
 * all there, what is missing and where the rest may be.
 *
 * A partial recipe still imports (a recipe with ingredients or steps is a
 * recipe). The cook is told once, as it lands, and never again: the queue takes
 * the field off the recipe before storing it (`takeCompleteness`), and keeps the
 * mark only for the import's own event and note. Answers from before release 3,
 * pastes and photos carry no field, and land as they always have.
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

const WHAT_IS_MISSING: Record<CompletenessMissing, string> = {
  ingredients: "We found the steps for this recipe but no ingredients.",
  steps: "We found the ingredients for this recipe but no steps.",
  quantities: "We found the ingredients for this recipe but no amounts.",
  "caption-end": "The post's caption was cut short, so this recipe may be missing a part.",
};

const CHECK_THE_ORIGINAL = "Check it against the original before you print.";

function whereTheRestIs(hint: CompletenessHint | null): string {
  switch (hint?.where) {
    case "profile":
      return "The full recipe may be on the creator's profile.";
    case "comments":
      return "The full recipe may be in the post's comments.";
    case "message":
      return "The creator may send the full recipe by message.";
    case "photos":
      return "The full recipe may be on the post's photos.";
    case "video":
      return "The full recipe may be in the video.";
    case "link": {
      const host = isWebAddress(hint.url) ? new URL(hint.url).hostname.replace(/^www\./, "") : "";
      if (host) return `The full recipe may be at ${host}.`;
      return CHECK_THE_ORIGINAL;
    }
    default:
      return CHECK_THE_ORIGINAL;
  }
}

/** The one note a partial import gets as it lands, or null for a complete one. */
export function partialImportNote(mark: RecipeCompleteness | undefined): string | null {
  if (!mark || mark.status !== "partial") return null;
  const first = MISSING.find((item) => mark.missing.includes(item));
  const what = first ? WHAT_IS_MISSING[first] : "This recipe may not be complete.";
  return `${what} ${whereTheRestIs(mark.hint)}`;
}
