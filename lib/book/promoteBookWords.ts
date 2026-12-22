import {
  DEFAULT_RECIPE_HEADINGS,
  DEFAULT_RECIPE_LABELS,
  RECIPE_HEADING_KINDS,
  normalizeBookHeadings,
  normalizeBookWords,
  type BookHeadings,
  type BookWords,
  type RecipeHeadingKind,
  type RecipeLabelKind,
} from "@/lib/bookWords";
import { defaultRecipeHeading } from "@/lib/recipeHeadings";
import type { PrintProject, QueueItem, Recipe } from "@/types/recipe";

/**
 * A word a cook changed recipe by recipe becomes the book's (Amelia,
 * 2026-12-22).
 *
 * Before the book had its own headings and printed words (Layout's Recipe
 * headings & fields), the only way to say "Étapes" instead of "Steps", or to
 * drop "Category", was on every recipe. A book where most recipes say the same
 * thing is a book-wide choice made the long way. When a project opens, that
 * choice moves to the book: it shows under Layout, and every recipe added
 * later gets it.
 *
 * Nothing printed changes:
 * - recipes that said it stop saying it themselves and follow the book, which
 *   now says it;
 * - recipes the word prints on that still had the default keep the default,
 *   written onto the recipe (in its own language for a heading);
 * - recipes with a different word of their own keep it.
 * A linked recipe (one shared with another project) that said it keeps saying
 * it: the other project doesn't have this book's setting.
 *
 * Only where the book has nothing of its own for that word, and only for a
 * clear majority: at least MIN_RECIPES recipes, and more than half of those
 * the word prints on. So it applies once; the next open finds the book's word.
 */
export const MIN_RECIPES = 3;

type Part =
  | { kind: RecipeHeadingKind; heading: true }
  | { kind: RecipeLabelKind; heading: false };

const LABEL_KINDS = Object.keys(DEFAULT_RECIPE_LABELS) as RecipeLabelKind[];
const PARTS: Part[] = [
  ...RECIPE_HEADING_KINDS.map((kind) => ({ kind, heading: true }) as const),
  ...LABEL_KINDS.map((kind) => ({ kind, heading: false }) as const),
];

/** Whether this word prints on this recipe: there is something under it. */
function prints(recipe: Recipe, part: Part): boolean {
  switch (part.kind) {
    case "ingredientsHeading":
      return recipe.ingredients.length > 0;
    case "stepsHeading":
      return recipe.instructions.length > 0;
    case "notesHeading":
      return Boolean(recipe.note?.trim());
    case "time":
      return Boolean(recipe.totalTime || recipe.cookTime || recipe.prepTime);
    case "servings":
      return Boolean(recipe.servings ?? recipe.yield);
    case "oven":
      return Boolean(recipe.ovenTemp?.trim());
    case "contributedBy":
      return Boolean(recipe.contributedBy?.trim());
    case "contributor":
      return Boolean(recipe.contributor?.trim());
    case "category":
      return Boolean(recipe.category?.trim());
  }
}

function own(recipe: Recipe, part: Part): string | undefined {
  return part.heading ? recipe[part.kind] : recipe.labels?.[part.kind];
}

function withOwn(recipe: Recipe, part: Part, value: string | undefined): Recipe {
  if (part.heading) {
    const next = { ...recipe };
    if (value === undefined) delete next[part.kind];
    else next[part.kind] = value;
    return next;
  }
  const labels = { ...recipe.labels };
  if (value === undefined) delete labels[part.kind];
  else labels[part.kind] = value;
  return { ...recipe, labels: Object.keys(labels).length > 0 ? labels : undefined };
}

function isDefault(part: Part, value: string): boolean {
  const fallback = part.heading ? DEFAULT_RECIPE_HEADINGS[part.kind] : DEFAULT_RECIPE_LABELS[part.kind];
  return value.trim().toLocaleLowerCase() === fallback.toLocaleLowerCase();
}

/** The word most of the recipes it prints on share, if it's a clear majority. */
function sharedWord(items: QueueItem[], part: Part): string | null {
  const counts = new Map<string, number>();
  let printing = 0;
  for (const item of items) {
    if (!item.recipe || !prints(item.recipe, part)) continue;
    printing += 1;
    const value = own(item.recipe, part);
    if (value === undefined || isDefault(part, value)) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  let best: [string, number] | null = null;
  for (const entry of counts) if (!best || entry[1] > best[1]) best = entry;
  if (!best) return null;
  const [value, count] = best;
  return count >= MIN_RECIPES && count * 2 > printing ? value : null;
}

/**
 * The project with each shared word moved to the book, or the same object
 * when there is nothing to move.
 */
export function promoteSharedBookWords(project: PrintProject): PrintProject {
  const items = project.sections.flatMap((section) => section.items);
  let headings: BookHeadings = { ...normalizeBookHeadings(project.settings.recipeHeadings) };
  let words: BookWords = { ...normalizeBookWords(project.settings.printedWords) };
  const edits = new Map<string, Recipe>();
  let changed = false;

  for (const part of PARTS) {
    const book = part.heading ? headings[part.kind] : words[part.kind];
    if (book !== undefined) continue;
    const value = sharedWord(items, part);
    if (value === null) continue;
    changed = true;
    if (part.heading) headings = { ...headings, [part.kind]: value };
    else words = { ...words, [part.kind]: value };
    for (const item of items) {
      const recipe = edits.get(item.id) ?? item.recipe;
      if (!recipe) continue;
      const current = own(recipe, part);
      // A linked recipe keeps saying it: the other project reads its word.
      if (current === value) {
        if (!item.link) edits.set(item.id, withOwn(recipe, part, undefined));
      }
      else if (current === undefined && prints(recipe, part)) {
        // What it prints today, kept: the default, in its language.
        const kept = part.heading ? defaultRecipeHeading(part.kind, recipe.language) : DEFAULT_RECIPE_LABELS[part.kind];
        edits.set(item.id, withOwn(recipe, part, kept));
      }
    }
  }
  if (!changed) return project;

  return {
    ...project,
    settings: {
      ...project.settings,
      recipeHeadings: normalizeBookHeadings(headings),
      printedWords: normalizeBookWords(words),
    },
    sections: project.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => {
        const recipe = edits.get(item.id);
        return recipe ? { ...item, recipe } : item;
      }),
    })),
  };
}
