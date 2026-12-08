"use client";

import { useCallback, useEffect, useState } from "react";
import { readRecipeChoice, storeRecipeChoice, type RecipeChoice } from "@/lib/recipeChoice";

/**
 * The recipes one import found, waiting for the cook to choose which to add,
 * or to take Pro or the cookbook for all of them (lib/recipeChoice). Kept in
 * session storage so it survives the sign-in redirect and the checkout reload
 * on the way. Read after mount: session storage isn't there during the server
 * render.
 */
export function useRecipeChoiceState() {
  const [recipeChoice, setRecipeChoice] = useState<RecipeChoice | null>(null);
  const holdRecipeChoice = useCallback((next: RecipeChoice | null) => {
    storeRecipeChoice(next);
    setRecipeChoice(next);
  }, []);
  return [{ recipeChoice, holdRecipeChoice }, setRecipeChoice] as const;
}

/** The mount read, run with the other stores' effects ahead of the page's. */
export function useRecipeChoiceLifecycle(setRecipeChoice: (choice: RecipeChoice | null) => void) {
  useEffect(() => {
    setRecipeChoice(readRecipeChoice());
  }, [setRecipeChoice]);
}
