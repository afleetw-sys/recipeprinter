"use client";

import { createContext, useContext } from "react";

/**
 * "Collect recipes" among Add recipes' sources (RecipeAppsPanel): present only
 * in a cookbook on /print, where the page can open it
 * (app/print/features/collect). Elsewhere there is no context and no tile.
 */
export interface CollectRecipesEntry {
  open: () => void;
  /** Sent recipes waiting for a decision. */
  waitingCount: number;
}

export const CollectRecipesContext = createContext<CollectRecipesEntry | null>(null);

export function useCollectRecipesEntry(): CollectRecipesEntry | null {
  return useContext(CollectRecipesContext);
}
