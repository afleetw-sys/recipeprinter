import { historyAfterReplacing, photoModeForNewPhoto } from "@/lib/bookPhotos";
import { recipeLinkOn } from "@/lib/recipeLink";
import type { PhotoStyle } from "@/lib/project";
import type { Recipe, RecipePagePlacement } from "@/types/recipe";

/** One write to a recipe's placement that an edit or a new photo calls for. */
export type PlacementWrite =
  | { kind: "placement"; patch: RecipePagePlacement }
  | { kind: "photoMode"; mode: PhotoStyle };

/**
 * A photo just landed on a recipe showing none. It takes the book's Photos
 * (see `photoModeForNewPhoto`): following the book when that is where it ends
 * up, so a later book-wide change still moves it, and the layout half only, so
 * the photo it holds stays.
 */
export function newPhotoWrite(photoStyle: PhotoStyle): PlacementWrite {
  const mode = photoModeForNewPhoto(photoStyle);
  return mode === photoStyle
    ? { kind: "placement", patch: { pageLayout: undefined, showPhoto: undefined } }
    : { kind: "photoMode", mode };
}

/**
 * What editing one recipe writes beyond the recipe itself, in order. Adding
 * something to one recipe is choosing to SHOW it on that recipe.
 *
 * - The photo being replaced is kept so it stays pickable: the picker's
 *   candidates for a recipe are `[recipe.image]`, so the imported photo left
 *   the dialog the moment it was replaced. Only the photo the recipe arrived
 *   with; a photo the cook chose and is now replacing is changed, not piled up.
 * - A link typed into one recipe shows on it even with the book-wide "Recipe
 *   link" off (it starts off, so a link typed before anyone found the setting
 *   was stored and hidden). This recipe's own override, never the book's.
 *   Cookbook only: a recipe card has no per-recipe placement.
 * - A new photo shows. In a cookbook only when the recipe shows NO photo: one
 *   set to a full-page spread made a more specific choice, and replacing its
 *   picture must not demote it to an in-card thumbnail. On cards, with
 *   "Include recipe photo" off or this card switched off, it turns on just this
 *   card, not every card in the set.
 *
 * `placement` is the recipe's placement before the edit; `photoMode` is the
 * photo it shows now.
 */
export function writesForRecipeEdit({
  previous,
  next,
  placement,
  cookbookMode,
  bookShowPhoto,
  bookShowSourceUrl,
  photoMode,
  photoStyle,
}: {
  previous: Recipe | undefined;
  next: Recipe;
  placement: RecipePagePlacement | undefined;
  cookbookMode: boolean;
  bookShowPhoto: boolean;
  bookShowSourceUrl: boolean;
  photoMode: PhotoStyle;
  photoStyle: PhotoStyle;
}): PlacementWrite[] {
  const writes: PlacementWrite[] = [];
  if (previous?.image && previous.image !== next.image) {
    const kept = placement?.photoHistory ?? [];
    const history = historyAfterReplacing(previous, kept);
    if (history && (kept.length !== 1 || kept[0] !== history[0])) {
      writes.push({ kind: "placement", patch: { photoHistory: history } });
    }
  }
  if (
    cookbookMode &&
    next.sourceUrl &&
    next.sourceUrl !== previous?.sourceUrl &&
    !recipeLinkOn(bookShowSourceUrl, true, placement)
  ) {
    writes.push({ kind: "placement", patch: { showSourceUrl: true } });
  }
  if (!next.image || next.image === previous?.image) return writes;
  if (cookbookMode) {
    if (photoMode === "none") writes.push(newPhotoWrite(photoStyle));
    return writes;
  }
  if (!(placement?.showPhoto ?? bookShowPhoto)) {
    writes.push({ kind: "placement", patch: { showPhoto: true } });
  }
  return writes;
}
