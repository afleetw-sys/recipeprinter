"use client";

import { useEffect, useState } from "react";
import { RecipeLoadingState } from "@/components/RecipeLoadingState";
import { SiteHeader } from "@/components/SiteHeader";
import type { QueueItem } from "@/types/recipe";

/**
 * A book that arrives already holding recipes (opened from Projects, or this
 * tab's own book after a reload) stays behind the loading screen until it is
 * drawn. The first layout measures every recipe before showing any, and
 * meanwhile the page showed the book's contents and empty chapters with no
 * recipes, for up to 20 seconds on a 400-recipe book: a book that looked open
 * and empty (e2e/book-opens-with-recipes.spec.ts).
 *
 * Not `awaitingFirstLayout`: the empty workspace before the book arrived
 * already counts as a finished layout, and it is what stayed on screen. So the
 * wait is "the layout on screen isn't this book's yet" (`layoutCurrent`).
 * Decided once, when the book is first there, so an import landing in an empty
 * workspace keeps its own per-recipe placeholders, and over for good once the
 * book is drawn: later settings changes keep the last layout up.
 */
export function useBookOpening({
  items,
  waiting,
  importInbound,
  layoutCurrent,
}: {
  items: QueueItem[] | null;
  /** The project itself is still loading (the page's own loading gate). */
  waiting: boolean;
  importInbound: boolean;
  layoutCurrent: boolean;
}): boolean {
  const [openingWithRecipes, setOpeningWithRecipes] = useState<boolean | null>(null);
  useEffect(() => {
    if (openingWithRecipes !== null || items === null || waiting) return;
    setOpeningWithRecipes(!importInbound && items.some((item) => item.recipe));
  }, [openingWithRecipes, items, waiting, importInbound]);
  useEffect(() => {
    if (openingWithRecipes && layoutCurrent) setOpeningWithRecipes(false);
  }, [openingWithRecipes, layoutCurrent]);
  return Boolean(openingWithRecipes && !layoutCurrent);
}

/**
 * The page's loading screen. `over` lays it over the workspace, which stays
 * mounted underneath laying the book out, so the two waits read as one.
 */
export function PrintLoadingScreen({ label, over = false }: { label: string; over?: boolean }) {
  return (
    <div className={`h-full flex flex-col${over ? " recipe-print-opening" : ""}`}>
      <SiteHeader sticky chrome />
      <RecipeLoadingState className="flex-1" label={label} />
    </div>
  );
}
