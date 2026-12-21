"use client";

import { useState } from "react";

/** Why Replace can't change anything yet, in the order the cook meets it. */
export type ReplaceBlocker = "no-search" | "no-match" | "none-ticked" | null;

export function replaceBlocker({
  searchQuery,
  matchCount,
  targetCount,
}: {
  searchQuery: string;
  /** Recipes the search finds. */
  matchCount: number;
  /** Of those, the ones still ticked that a replace can change. */
  targetCount: number;
}): ReplaceBlocker {
  if (targetCount > 0) return null;
  if (!searchQuery.trim()) return "no-search";
  if (matchCount === 0) return "no-match";
  return "none-ticked";
}

const BLOCKED: Record<Exclude<ReplaceBlocker, null>, string> = {
  "no-search": "Type what to find above first.",
  "no-match": "No recipes have that. Check the spelling above.",
  "none-ticked": "Tick a recipe to change it.",
};

/**
 * Organize's Replace button and the line under it. The button stays pressable
 * when there's nothing to change: a press says why and moves to the find box
 * when that's what's missing, instead of sitting disabled
 * (docs/design-system.md, Disabled controls).
 */
export function ReplaceRun({
  searchQuery,
  matchCount,
  targetCount,
  matchTotal,
  removing,
  onRun,
  onFocusFind,
}: {
  searchQuery: string;
  matchCount: number;
  targetCount: number;
  /** Matches across the ticked recipes. */
  matchTotal: number;
  /** The replacement is empty, so the button removes the words. */
  removing: boolean;
  onRun: () => void;
  onFocusFind: () => void;
}) {
  const blocker = replaceBlocker({ searchQuery, matchCount, targetCount });
  // The message answers the last press only: a new search or tick starts over.
  const pressKey = `${searchQuery}\u0000${matchCount}\u0000${targetCount}`;
  const [triedAt, setTriedAt] = useState<string | null>(null);
  const shownBlocker = triedAt === pressKey ? blocker : null;
  return (
    <>
      <button
        type="button"
        className="btn btn-primary btn-header recipe-organize-bar__replace-run"
        onClick={() => {
          if (!blocker) return onRun();
          setTriedAt(pressKey);
          if (blocker === "no-search" || blocker === "no-match") onFocusFind();
        }}
      >
        {targetCount === 0
          ? "Replace"
          : `${removing ? "Remove from" : "Replace in"} ${targetCount} ${targetCount === 1 ? "recipe" : "recipes"}`}
      </button>
      {shownBlocker ? (
        <p className="field-error recipe-organize-bar__replace-note" role="alert" data-error={shownBlocker}>
          {BLOCKED[shownBlocker]}
        </p>
      ) : (
        <p className="recipe-organize-bar__replace-note" aria-live="polite">
          {!searchQuery.trim()
            ? "Type what to find above. The recipes it's in show here, with each change."
            : matchCount === 0
              ? null
              : matchTotal === 1
                ? "1 match. Untick a recipe to leave it as it is."
                : `${matchTotal} matches. Untick a recipe to leave it as it is.`}
        </p>
      )}
    </>
  );
}
