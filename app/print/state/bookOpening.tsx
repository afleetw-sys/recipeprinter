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

/** When the page began waiting to show its book, for `PrintLoadingScreen`'s
    "still loading". Once per page, so the loading screens share one count. */
export function useWaitingSince(): number {
  const [since] = useState(() => Date.now());
  return since;
}

/** How long the loading screen waits before saying it's still going. */
const STILL_LOADING_AFTER_MS = 10_000;

/** What the loading screen says, and what it says once it has run long. */
export function loadingLabels(accountProject: boolean): { label: string; slowLabel: string } {
  return accountProject
    ? { label: "Loading your project…", slowLabel: "Still loading. Big books take a little longer…" }
    : { label: "Preparing…", slowLabel: "Still preparing…" };
}

/**
 * The page's loading screen. `over` lays it over the workspace, which stays
 * mounted underneath laying the book out, so the two waits read as one.
 *
 * Past 10 seconds it says it's still going, so a long wait (a first open of a
 * 700-recipe book lays every page out, about 20 s on a laptop) doesn't look
 * stuck. `since` is when the page started waiting, shared by both screens, so
 * the count doesn't restart when one hands over to the other.
 */
export function PrintLoadingScreen({
  label,
  slowLabel,
  since,
  over = false,
}: {
  label: string;
  slowLabel: string;
  since: number;
  over?: boolean;
}) {
  const [slow, setSlow] = useState(() => Date.now() - since >= STILL_LOADING_AFTER_MS);
  useEffect(() => {
    if (slow) return;
    const timer = window.setTimeout(() => setSlow(true), Math.max(0, since + STILL_LOADING_AFTER_MS - Date.now()));
    return () => window.clearTimeout(timer);
  }, [slow, since]);
  return (
    <div className={`h-full flex flex-col${over ? " recipe-print-opening" : ""}`}>
      <SiteHeader sticky chrome />
      <RecipeLoadingState className="flex-1" label={slow ? slowLabel : label} />
    </div>
  );
}
