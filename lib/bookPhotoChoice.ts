import type { PhotoStyle } from "@/lib/project";

export interface RecipePhotoChoice<T extends string = PhotoStyle> {
  /** Where this recipe's photo goes: its own choice, or the book's. */
  mode: T;
  /** Whether the recipe has a photo yet. */
  hasPhoto: boolean;
}

/**
 * Which tile the book-wide Photos control shows as chosen: the one every recipe
 * uses, or none at all (null) when they differ. Picking a tile still sets every
 * recipe to it.
 *
 * Which recipes count differs by product. A cookbook recipe's layout (None /
 * In page / Full page) is chosen before it has a photo, so every recipe counts.
 * A recipe card's None / In card only shows or hides a photo, and isn't offered
 * until there is one, so only cards with a photo count.
 */
export function bookPhotoChoice<T extends string = PhotoStyle>(
  recipes: RecipePhotoChoice<T>[],
  bookDefault: T,
  cookbook: boolean,
): T | null {
  const counted = cookbook ? recipes : recipes.filter((recipe) => recipe.hasPhoto);
  if (counted.length === 0) return bookDefault;
  const first = counted[0].mode;
  return counted.every((recipe) => recipe.mode === first) ? first : null;
}
