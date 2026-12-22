/**
 * Recipe design's two scopes (2026-12-21): All recipes, the book's settings,
 * and This recipe, one recipe's own changes on top of them.
 *
 * A recipe's own changes already live where each was built: its photo and
 * link choices on its placement (`RecipePagePlacement`), its part sizes on its
 * page look (`recipe:<id>`, lib/pageLooks.tsx), its headings on the recipe
 * (lib/recipeHeadings.ts). Each overrides only what it names; everything else
 * keeps following the book. This module says which of them a recipe has, and
 * what taking them off leaves, so the panel can mark them and reset them
 * without a second copy of the rules.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import { recipePageAddress, sizedElements, withoutElementSizes } from "@/lib/pageLookRules";
import { DEFAULT_RECIPE_HEADINGS, type RecipeHeadingKind } from "@/lib/recipeHeadings";
import { ownLayoutChoice } from "@/lib/recipeLayoutChoice";
import type { PageLooks, Recipe, RecipePagePlacement } from "@/types/recipe";

export const RECIPE_HEADING_KINDS = Object.keys(DEFAULT_RECIPE_HEADINGS) as RecipeHeadingKind[];

export interface RecipeOverrides {
  /** Its photo layout (none, in the page, above, full page) is its own. */
  photo: boolean;
  /** Its link is shown or hidden apart from the book. */
  link: boolean;
  /** Its ingredients and steps are laid out apart from the book. */
  layout: boolean;
  /** Its parts with a size of their own. */
  sizes: string[];
  /** Its headings renamed or removed. */
  headings: RecipeHeadingKind[];
}

export function recipeOverrides(
  recipeId: string,
  recipe: Recipe,
  placement: RecipePagePlacement | undefined,
  pageLooks: PageLooks | undefined,
): RecipeOverrides {
  return {
    photo:
      placement?.pageLayout !== undefined || placement?.showPhoto !== undefined || placement?.photoAbove !== undefined,
    link: placement?.showSourceUrl !== undefined,
    layout: ownLayoutChoice(placement) !== undefined,
    sizes: sizedElements(pageLooks, recipePageAddress(recipeId)),
    headings: RECIPE_HEADING_KINDS.filter((kind) => recipe[kind] !== undefined),
  };
}

export function hasRecipeOverrides(overrides: RecipeOverrides): boolean {
  return overrides.photo || overrides.link || overrides.layout || overrides.sizes.length > 0 || overrides.headings.length > 0;
}

/** The placement change that puts a recipe's photo back on the book's. The
    photo itself and its crop are the recipe's content, and stay. */
export const FOLLOW_BOOK_PHOTO: RecipePagePlacement = { pageLayout: undefined, showPhoto: undefined, photoAbove: undefined };
export const FOLLOW_BOOK_LINK: RecipePagePlacement = { showSourceUrl: undefined };
export const FOLLOW_BOOK_LAYOUT: RecipePagePlacement = { layout: undefined };

/** The recipe with its headings following the book again. */
export function recipeWithBookHeadings(recipe: Recipe, kinds: readonly RecipeHeadingKind[] = RECIPE_HEADING_KINDS): Recipe {
  const next = { ...recipe };
  for (const kind of kinds) delete next[kind];
  return next;
}

/** The book's page looks with one recipe's own sizes taken off. */
export function pageLooksWithoutRecipeSizes(pageLooks: PageLooks | undefined, recipeId: string): PageLooks | undefined {
  return withoutElementSizes(pageLooks, recipePageAddress(recipeId));
}
