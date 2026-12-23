/**
 * Which source the Recipe apps panel opens on next. Its own module so /print
 * can set it without loading the panel: the panel is a lazy chunk that brings
 * the CookPilot picker and Firestore, and a static import of it put all of
 * that in /print's first load (+190 kB, 2026-12-11).
 */
export type RecipeAppsSourceId = "cookpilot" | "paprika" | "saved";

let next: RecipeAppsSourceId | null = null;

export function rememberedRecipeAppsSource(): RecipeAppsSourceId | null {
  return next;
}

export function rememberRecipeAppsSource(source: RecipeAppsSourceId | null): void {
  next = source;
}

const savedListeners = new Set<() => void>();

/** Hears `openSavedRecipesNext`, for a panel that is already open. */
export function onOpenSavedRecipes(listener: () => void): () => void {
  savedListeners.add(listener);
  return () => void savedListeners.delete(listener);
}

/** The next Recipe apps panel, or the one already open, goes to Your recipes:
    the way on for a cook out of imports, whose recipes are theirs to add
    again without one. */
export function openSavedRecipesNext(): void {
  next = "saved";
  savedListeners.forEach((listener) => listener());
}
