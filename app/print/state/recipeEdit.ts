"use client";

/**
 * Editing a recipe on the print page: the recipe itself, then whatever the
 * edit reveals on that recipe (a photo or link it adds shows; the photo it
 * replaces stays pickable). The rule is `writesForRecipeEdit` in
 * lib/book/recipeEdit.ts. Used by the inline editor and the photo controls.
 * No effects.
 */
import { useCallback } from "react";
import type { PhotoStyle } from "@/lib/project";
import { writesForRecipeEdit, type PlacementWrite } from "@/lib/book/recipeEdit";
import type { Recipe } from "@/types/recipe";
import { useBookSettingsStore, usePrintJobStore, useProjectMetaStore, useQueueStore } from "./stores";

/** Applies placement writes for one recipe through project meta. */
export function applyPlacementWrites(
  projectMeta: Pick<ReturnType<typeof useProjectMetaStore>, "setItemPlacement" | "setItemPhotoMode">,
  id: string,
  writes: PlacementWrite[],
) {
  for (const write of writes) {
    if (write.kind === "placement") projectMeta.setItemPlacement(id, write.patch);
    else projectMeta.setItemPhotoMode(id, write.mode);
  }
}

export function useRecipeEdit({
  cookbookMode,
  photoStyle,
  photoModeFor,
}: {
  cookbookMode: boolean;
  photoStyle: PhotoStyle;
  photoModeFor: (recipeId: string) => PhotoStyle;
}) {
  const { updateRecipe } = useQueueStore();
  const { items } = usePrintJobStore();
  const { meta, setItemPlacement, setItemPhotoMode } = useProjectMetaStore();
  const { showPhoto, showSourceUrl } = useBookSettingsStore();
  const itemPlacements = meta.itemPlacements;
  return useCallback(
    (id: string, next: Recipe) => {
      const previous = items?.find((item) => item.id === id)?.recipe;
      updateRecipe(id, next);
      const writes = writesForRecipeEdit({
        previous,
        next,
        placement: itemPlacements?.[id],
        cookbookMode,
        bookShowPhoto: showPhoto,
        bookShowSourceUrl: showSourceUrl,
        photoMode: photoModeFor(id),
        photoStyle,
      });
      applyPlacementWrites({ setItemPlacement, setItemPhotoMode }, id, writes);
    },
    [items, itemPlacements, cookbookMode, showPhoto, showSourceUrl, photoModeFor, photoStyle, updateRecipe, setItemPlacement, setItemPhotoMode],
  );
}
