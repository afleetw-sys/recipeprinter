"use client";

/**
 * Adding a chapter's photo page, from any control that offers it (the page's
 * "+" menu, the empty page beside the chapter, its settings): the page goes
 * in, and the deck goes to it. No effects.
 */
import { useCallback } from "react";
import { chapterPhotoPageId } from "@/lib/pendingDeckSlot";
import type { Section } from "@/types/recipe";
import { useDeckFocusStore, useProjectMetaStore } from "./stores";

export function useAddChapterPhotoPage() {
  const { setArtPhoto } = useProjectMetaStore();
  const { setPendingFocusNavId } = useDeckFocusStore();
  return useCallback(
    /** `ownImages`: the chapter's own recipe photos, to start the page with. */
    (section: Section, ownImages: readonly string[]) => {
      // Back with the photos it had, if it had some: removing the page only hid them.
      if (section.artGridImages?.length) setArtPhoto(section.id, "grid");
      else setArtPhoto(section.id, "photo", { photoUrl: section.artPhotoUrl ?? ownImages[0] });
      setPendingFocusNavId(chapterPhotoPageId(section.id));
    },
    [setArtPhoto, setPendingFocusNavId],
  );
}
