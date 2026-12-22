import type { Recipe } from "@/types/recipe";

/**
 * The words a whole book prints the same way: its section headings and the
 * small printed words (labels, "on back", "continued"), as the project stores
 * them (`settings.recipeHeadings`, `settings.printedWords`). Kept apart from
 * lib/recipeHeadings.ts, which also holds every language's wording, so
 * lib/project.ts can read a saved book on every page without that table
 * (bundle check, 2026-12-22).
 */
export type RecipeHeadingKind = "ingredientsHeading" | "stepsHeading" | "notesHeading";

export const DEFAULT_RECIPE_HEADINGS: Record<RecipeHeadingKind, string> = {
  ingredientsHeading: "Ingredients",
  stepsHeading: "Steps",
  notesHeading: "Notes",
};

/**
 * The book's own headings (`ProjectMeta.recipeHeadings`, Recipe design's
 * Layout): one word for every recipe in the book that hasn't renamed its own.
 * A recipe's own heading (or its removal) wins over the book's; the book's
 * wins over the default in the recipe's language, since it is the cook's
 * explicit choice. Absent: the default, translated as before.
 */
export type BookHeadings = Partial<Record<RecipeHeadingKind, string>>;

/** Every section heading a recipe has, in order. */
export const RECIPE_HEADING_KINDS = Object.keys(DEFAULT_RECIPE_HEADINGS) as RecipeHeadingKind[];
/** Long enough for any heading; a hand-edited document can't flood a page. */
const MAX_BOOK_HEADING = 60;

/** Stored book headings, read defensively: known kinds, words, or `""` for
    a heading hidden on every recipe (2026-12-21; a release from before reads
    that as the default). */
export function normalizeBookHeadings(stored: unknown): BookHeadings | undefined {
  if (!stored || typeof stored !== "object") return undefined;
  const headings: BookHeadings = {};
  for (const kind of RECIPE_HEADING_KINDS) {
    const value = (stored as Record<string, unknown>)[kind];
    if (value === "" || (typeof value === "string" && value.trim())) headings[kind] = value.trim().slice(0, MAX_BOOK_HEADING);
  }
  return Object.keys(headings).length > 0 ? headings : undefined;
}

/** The book's headings with one set as typed: the English default (any
    case) or nothing goes back to the default, translated per recipe. */
export function withBookHeading(headings: BookHeadings | undefined, kind: RecipeHeadingKind, typed: string): BookHeadings | undefined {
  const trimmed = typed.trim();
  const next: BookHeadings = { ...headings };
  if (!trimmed || trimmed.toLocaleLowerCase() === DEFAULT_RECIPE_HEADINGS[kind].toLocaleLowerCase()) delete next[kind];
  else next[kind] = trimmed;
  return normalizeBookHeadings(next);
}

/** The book's headings with one hidden on every recipe, or brought back
    (at each recipe's default). */
export function withBookHeadingShown(headings: BookHeadings | undefined, kind: RecipeHeadingKind, shown: boolean): BookHeadings | undefined {
  const next: BookHeadings = { ...headings };
  if (shown) delete next[kind];
  else next[kind] = "";
  return normalizeBookHeadings(next);
}

export type RecipeLabelKind = keyof NonNullable<Recipe["labels"]>;

export const DEFAULT_RECIPE_LABELS: Record<RecipeLabelKind, string> = {
  time: "Cook time",
  servings: "Serves",
  oven: "Oven",
  contributedBy: "Contributor",
  contributor: "Source",
  category: "Category",
};

/**
 * The other words a recipe prints that aren't its own text, set once for the
 * whole book (`ProjectMeta.printedWords`, Recipe design's Layout, "Printed
 * words"): "on back" and "next page" after the Steps heading where the method
 * runs on, "continued" where Steps, Notes or the contents pick up again, and
 * the labels before a fact's value ("Serves", "Cook time"). Nothing printed
 * is forced (Amelia, 2026-12-21): each can be reworded or removed.
 *
 * Stored the way a recipe's labels are, three states per word:
 * - absent: the default, translated per recipe where the card translates it;
 * - `""`: removed;
 * - anything else: the cook's own word, in every recipe.
 * A recipe's own label still wins over the book's. A separate setting from
 * `recipeHeadings`, so a release from before, which reads only those three
 * headings, never sees (or drops) these.
 */
export type PrintedWordKind = "onBack" | "nextPage" | "continued" | RecipeLabelKind;
export type BookWords = Partial<Record<PrintedWordKind, string>>;

export const DEFAULT_PRINTED_WORDS: Record<PrintedWordKind, string> = {
  onBack: "on back",
  nextPage: "next page",
  continued: "continued",
  ...DEFAULT_RECIPE_LABELS,
};
export const PRINTED_WORD_KINDS = Object.keys(DEFAULT_PRINTED_WORDS) as PrintedWordKind[];

/** Stored printed words, read defensively: known kinds, words or removed. */
export function normalizeBookWords(stored: unknown): BookWords | undefined {
  if (!stored || typeof stored !== "object") return undefined;
  const words: BookWords = {};
  for (const kind of PRINTED_WORD_KINDS) {
    const value = (stored as Record<string, unknown>)[kind];
    // Exactly "" is hidden; spaces alone are nothing set.
    if (value === "" || (typeof value === "string" && value.trim())) words[kind] = value.trim().slice(0, MAX_BOOK_HEADING);
  }
  return Object.keys(words).length > 0 ? words : undefined;
}

/** The book's words with one typed: nothing, or the default (any case),
    goes back to the default; a removed word typed into is shown again. */
export function withBookWord(words: BookWords | undefined, kind: PrintedWordKind, typed: string): BookWords | undefined {
  const trimmed = typed.trim();
  const next: BookWords = { ...words };
  if (!trimmed || trimmed.toLocaleLowerCase() === DEFAULT_PRINTED_WORDS[kind].toLocaleLowerCase()) delete next[kind];
  else next[kind] = trimmed;
  return normalizeBookWords(next);
}

/** The book's words with one removed from every recipe, or brought back
    (at the default). */
export function withBookWordShown(words: BookWords | undefined, kind: PrintedWordKind, shown: boolean): BookWords | undefined {
  const next: BookWords = { ...words };
  if (shown) delete next[kind];
  else next[kind] = "";
  return normalizeBookWords(next);
}
