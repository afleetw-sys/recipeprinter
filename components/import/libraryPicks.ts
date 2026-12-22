"use client";

import { createContext, useContext } from "react";
import type { ImportSummary } from "@/lib/importSummary";
import type { QueueItem } from "@/types/recipe";

/**
 * A recipe app's list (Paprika, CookPilot) whose ticks are someone else's
 * picks: the new cookbook's last step (components/CookbookWelcomeRecipes.tsx),
 * the way its RecipePrinter tile picks (Amelia, 2026-12-21). A tick only
 * picks, with no Add button after it; the picks are read from the app and go
 * into the book at Create cookbook. They live in the step, not the list, so
 * going back to Apps and into another app keeps them.
 */
export interface LibraryPick {
  summary: ImportSummary;
  /** Reads the recipe from its app, ready for the book. */
  read: () => Promise<QueueItem>;
}

export interface LibraryPicks {
  selectedIds: Set<string>;
  /** Picks (`on`) or drops these. */
  setPicked: (picks: LibraryPick[], on: boolean) => void;
}

export const LibraryPicksContext = createContext<LibraryPicks | null>(null);

export function useLibraryPicks(): LibraryPicks | null {
  return useContext(LibraryPicksContext);
}
