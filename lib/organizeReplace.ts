import { ingredientText } from "@/lib/recipeCardLayout";
import type { Recipe, RecipeIngredient, RecipeInstruction } from "@/types/recipe";

/**
 * Find and replace across a cookbook, from the organizer.
 *
 * The organizer's search box is the Find half. Opening Replace switches what it
 * matches: from "every word somewhere in the recipe" (a way to FIND a recipe)
 * to this exact phrase in the text the cook wrote (a way to CHANGE it), so the
 * tiles left showing are exactly the recipes a Replace would touch.
 *
 * Only words that print: the title, ingredient lines and their headings, steps
 * and their headings, and the notes. Never a source URL, a tag or a chapter
 * name, which have their own places to change.
 */

export type ReplaceScope = "all" | "title" | "ingredients" | "steps" | "notes";

export const REPLACE_SCOPE_OPTIONS: Array<{ value: ReplaceScope; label: string }> = [
  { value: "all", label: "Everything" },
  { value: "title", label: "Titles" },
  { value: "ingredients", label: "Ingredients" },
  { value: "steps", label: "Steps" },
  { value: "notes", label: "Notes" },
];

export interface ReplaceOptions {
  scope: ReplaceScope;
  /** "butter" leaves "buttermilk" alone. */
  wholeWord: boolean;
  /** Off: "butter" finds "Butter", and the replacement takes its capital. */
  matchCase: boolean;
}

/** Everything, any case, part words: the same as Figma's find. A replace
    that would hit "buttermilk" shows it on that recipe's tile before anything
    changes, with Whole words one tick away. */
export const DEFAULT_REPLACE_OPTIONS: ReplaceOptions = { scope: "all", wholeWord: false, matchCase: false };

/** Whether the cook has narrowed the search from its defaults, which turns
    the organizer's loose search into this exact-phrase one. */
export function isNarrowedSearch(options: ReplaceOptions): boolean {
  return options.scope !== "all" || options.wholeWord || options.matchCase;
}

/** One line the replace changes, for the tile's before and after. */
export interface ReplaceChange {
  /** The text around the first match, cut to a short window. */
  before: string;
  /** What is matched inside `before`, at [start, end). */
  start: number;
  end: number;
  /** What goes in its place, cased to fit. */
  replacement: string;
}

export interface RecipeReplacePlan {
  /** The recipe after the replace. */
  next: Recipe;
  /** Every match, across every field. */
  count: number;
  /** The first few lines it changes, in reading order. */
  changes: ReplaceChange[];
  /** Replacing would leave no ingredient and no step, which is no longer a
      recipe (one half is enough, both gone is not). Such a recipe is skipped. */
  wouldEmpty: boolean;
}

/** A letter in any alphabet with case, or a digit. Not a `\p{L}` regex: the
    `u` flag is past this project's ES5 target. */
const isLetter = (char: string) => char.toLowerCase() !== char.toUpperCase();

function isWordChar(char: string | undefined): boolean {
  return Boolean(char) && (isLetter(char!) || /[0-9]/.test(char!));
}

/** Where `find` occurs in `text`, without overlaps. No lookbehind: it crashes
    every page on Safari before 16.4. */
function findMatches(text: string, find: string, options: ReplaceOptions): Array<[number, number]> {
  if (!find || !text) return [];
  const haystack = options.matchCase ? text : text.toLowerCase();
  const needle = options.matchCase ? find : find.toLowerCase();
  // Lower-casing can change a string's length ("İ"); fall back to exact case
  // rather than cut the text at the wrong place.
  if (haystack.length !== text.length || needle.length !== find.length) {
    return options.matchCase ? [] : findMatches(text, find, { ...options, matchCase: true });
  }
  const matches: Array<[number, number]> = [];
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) break;
    const end = at + needle.length;
    const bounded =
      !options.wholeWord ||
      ((!isWordChar(needle[0]) || !isWordChar(text[at - 1])) &&
        (!isWordChar(needle[needle.length - 1]) || !isWordChar(text[end])));
    if (bounded) {
      matches.push([at, end]);
      from = end;
    } else {
      from = at + 1;
    }
  }
  return matches;
}

/** The replacement in the matched text's case, unless the cook typed capitals
    of their own: "Butter" becomes "Margarine", "BUTTER" becomes "MARGARINE". */
function casedLike(matched: string, replacement: string, options: ReplaceOptions): string {
  if (options.matchCase || !replacement || replacement !== replacement.toLowerCase()) return replacement;
  const letters = Array.from(matched).filter(isLetter).join("");
  if (letters.length > 1 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
    return replacement.toUpperCase();
  }
  const first = letters[0];
  if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement[0]!.toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

/** How much of a line shows either side of the match on a tile. */
const CONTEXT_CHARS = 18;
/** Lines a plan keeps for its preview. */
const PREVIEW_CHANGES = 3;

interface FieldResult {
  text: string;
  count: number;
  /** A repeat of a heading already counted: changed, but counted once. */
  changed?: boolean;
}

const touched = (result: FieldResult) => result.count > 0 || Boolean(result.changed);

function replaceInText(
  text: string | undefined,
  find: string,
  replacement: string,
  options: ReplaceOptions,
  changes: ReplaceChange[],
): FieldResult {
  const value = text ?? "";
  const matches = findMatches(value, find, options);
  if (matches.length === 0) return { text: value, count: 0 };
  if (changes.length < PREVIEW_CHANGES) {
    const [start, end] = matches[0]!;
    const from = Math.max(0, start - CONTEXT_CHARS);
    const to = Math.min(value.length, end + CONTEXT_CHARS);
    const lead = from > 0 ? "…" : "";
    const tail = to < value.length ? "…" : "";
    changes.push({
      before: lead + value.slice(from, to) + tail,
      start: start - from + lead.length,
      end: end - from + lead.length,
      replacement: casedLike(value.slice(start, end), replacement, options),
    });
  }
  let out = "";
  let last = 0;
  for (const [start, end] of matches) {
    out += value.slice(last, start) + casedLike(value.slice(start, end), replacement, options);
    last = end;
  }
  out += value.slice(last);
  // Removing a word leaves its spaces behind: "1 cup  butter".
  if (!replacement) out = out.replace(/[ \t]{2,}/g, " ").trim();
  return { text: out, count: matches.length };
}

/**
 * A list's heading is stored on every row under it, but prints once, so it
 * counts and previews once per run of rows: each row still gets the new text,
 * and only the first carries the count.
 */
function sectionHeadings(find: string, replacement: string, options: ReplaceOptions, changes: ReplaceChange[]) {
  let previous: string | undefined;
  let previousResult: FieldResult = { text: "", count: 0 };
  return (section: string | undefined): FieldResult => {
    if (section && section === previous) {
      return previousResult.count ? { text: previousResult.text, count: 0, changed: true } : previousResult;
    }
    previous = section;
    previousResult = replaceInText(section, find, replacement, options, changes);
    return previousResult;
  };
}

const inScope = (scope: ReplaceScope, field: Exclude<ReplaceScope, "all">) => scope === "all" || scope === field;

/**
 * What replacing `find` with `replacement` does to one recipe. `null` when it
 * has no match, so the organizer can leave that tile out.
 */
export function planRecipeReplace(
  recipe: Recipe | undefined,
  find: string,
  replacement: string,
  options: ReplaceOptions,
): RecipeReplacePlan | null {
  if (!recipe || !find.trim()) return null;
  const changes: ReplaceChange[] = [];
  let count = 0;
  const next: Recipe = { ...recipe };

  if (inScope(options.scope, "title")) {
    const result = replaceInText(recipe.title, find, replacement, options, changes);
    if (result.count) {
      next.title = result.text;
      count += result.count;
    }
  }

  if (inScope(options.scope, "ingredients")) {
    let changed = false;
    const ingredients: RecipeIngredient[] = [];
    const headingOnce = sectionHeadings(find, replacement, options, changes);
    for (const ingredient of recipe.ingredients ?? []) {
      const line = replaceInText(ingredientText(ingredient), find, replacement, options, changes);
      const heading = headingOnce(ingredient.section);
      if (!line.count && !touched(heading)) {
        ingredients.push(ingredient);
        continue;
      }
      changed = true;
      count += line.count + heading.count;
      // A line emptied by the replace goes, rather than printing a bare bullet.
      if (line.count && !line.text.trim()) continue;
      const nextIngredient: RecipeIngredient = line.count
        ? // The whole line as it now prints. The parsed parts were a fallback
          // for a missing `raw`, and would now say the old words.
          { raw: line.text, ...(ingredient.section ? { section: ingredient.section } : {}) }
        : { ...ingredient };
      if (touched(heading)) {
        if (heading.text.trim()) nextIngredient.section = heading.text;
        else delete nextIngredient.section;
      }
      ingredients.push(nextIngredient);
    }
    if (changed) next.ingredients = ingredients;
  }

  if (inScope(options.scope, "steps")) {
    let changed = false;
    const steps: RecipeInstruction[] = [];
    const headingOnce = sectionHeadings(find, replacement, options, changes);
    for (const step of recipe.instructions ?? []) {
      const text = replaceInText(step.text, find, replacement, options, changes);
      const heading = headingOnce(step.section);
      if (!text.count && !touched(heading)) {
        steps.push(step);
        continue;
      }
      changed = true;
      count += text.count + heading.count;
      if (text.count && !text.text.trim()) continue;
      const nextStep: RecipeInstruction = { ...step, text: text.text };
      if (touched(heading)) {
        if (heading.text.trim()) nextStep.section = heading.text;
        else delete nextStep.section;
      }
      steps.push(nextStep);
    }
    if (changed) next.instructions = steps.map((step, index) => ({ ...step, step: index + 1 }));
  }

  if (inScope(options.scope, "notes")) {
    for (const field of ["description", "note"] as const) {
      const result = replaceInText(recipe[field], find, replacement, options, changes);
      if (result.count) {
        next[field] = result.text;
        count += result.count;
      }
    }
  }

  if (count === 0) return null;
  const hadContent = (recipe.ingredients?.length ?? 0) > 0 || (recipe.instructions?.length ?? 0) > 0;
  const wouldEmpty =
    hadContent && (next.ingredients?.length ?? 0) === 0 && (next.instructions?.length ?? 0) === 0;
  return { next, count, changes, wouldEmpty };
}
