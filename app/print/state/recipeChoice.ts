"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { readRecipeChoice, storeRecipeChoice, type RecipeChoice } from "@/lib/recipeChoice";

/**
 * The recipes imports found, waiting for the cook to choose which to add, or
 * to take Pro or the cookbook for all of them (lib/recipeChoice).
 *
 * Several can wait at once: two photo batches read side by side each find
 * their recipes before the cook has chosen from either. They are offered one
 * after another, in the order they were found (`recipeChoice` is the one on
 * screen). Until 2026-12-22 there was room for one, and a second import's
 * recipes replaced the first's: its placeholder sat "Reading…" in the book for
 * good and its recipes were lost.
 *
 * The one on screen is kept in session storage, in the same form as before,
 * so it survives the sign-in redirect and the checkout reload on the way to
 * Pro or the book. The ones waiting behind it live in this document only:
 * after a reload their placeholders show as interrupted imports to add again
 * (`settleInterruptedParses` in lib/queue), never as a stuck "Reading…". Read
 * after mount: session storage isn't there during the server render.
 */
export function useRecipeChoiceState() {
  const [choices, setChoices] = useState<RecipeChoice[]>([]);
  // The list as last set, so two calls in one event each work on what the
  // one before left, not on the last render.
  const choicesRef = useRef<RecipeChoice[]>([]);
  const update = useCallback((next: RecipeChoice[]) => {
    choicesRef.current = next;
    storeRecipeChoice(next[0] ?? null);
    setChoices(next);
  }, []);
  /** Adds an import's found recipes to the ones waiting, or asks again in
      place when the same import is held again. */
  const holdRecipeChoice = useCallback(
    (choice: RecipeChoice) => {
      const list = choicesRef.current;
      update(
        list.some((it) => it.itemId === choice.itemId)
          ? list.map((it) => (it.itemId === choice.itemId ? choice : it))
          : [...list, choice],
      );
    },
    [update],
  );
  /** One import chosen from (or closed, or gone): the next one is offered. */
  const settleRecipeChoice = useCallback(
    (itemId: string) => {
      const list = choicesRef.current;
      if (list.some((it) => it.itemId === itemId)) update(list.filter((it) => it.itemId !== itemId));
    },
    [update],
  );
  /**
   * Free imports a choice just used past its own first recipe (which was on
   * record when it was found), taken off what the ones still waiting offer:
   * they were counted from the same meter answer, before it was spent. Each
   * keeps at least its own first recipe, which the meter already let through.
   */
  const spendWaitingImports = useCallback(
    (spent: number) => {
      const list = choicesRef.current;
      if (!(spent > 0) || !list.some((it) => typeof it.importsLeft === "number")) return;
      update(
        list.map((it) =>
          typeof it.importsLeft === "number" ? { ...it, importsLeft: Math.max(1, it.importsLeft - spent) } : it,
        ),
      );
    },
    [update],
  );
  const restore = useCallback((stored: RecipeChoice | null) => {
    const next = stored ? [stored] : [];
    choicesRef.current = next;
    setChoices(next);
  }, []);
  const recipeChoice = choices[0] ?? null;
  return [{ recipeChoice, holdRecipeChoice, settleRecipeChoice, spendWaitingImports }, restore] as const;
}

/** The mount read, run with the other stores' effects ahead of the page's. */
export function useRecipeChoiceLifecycle(setRecipeChoice: (choice: RecipeChoice | null) => void) {
  useEffect(() => {
    setRecipeChoice(readRecipeChoice());
  }, [setRecipeChoice]);
}
