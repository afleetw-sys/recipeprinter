/**
 * Asking to delete a page (A-3, out of the print page): which page it is comes
 * from lib/pageDeletion, and this opens the matching confirm or removes a page
 * that needs none. No effects.
 */
import { Dispatch, SetStateAction, useCallback } from "react";
import type { useQueue } from "@/lib/queue";
import type { PhotoStyle, useProjectMeta } from "@/lib/project";
import { pageDeletionFor } from "@/lib/pageDeletion";
import { type NavItem } from "@/lib/usePrintSheets";
import { QueueItem, SlotPhotoMode } from "@/types/recipe";
import { PendingDelete } from "@/lib/book/deletion";

export interface PageDeletionDeps {
  items: QueueItem[] | null;
  setPendingDelete: Dispatch<SetStateAction<PendingDelete | null>>;
  setRecipePhotoMode: (recipeId: string, mode: PhotoStyle) => void;
  sectionTitleForId: (sectionId: string) => string;
  itemIdsForSection: (sectionId: string) => string[];
  setArtPhoto: (sectionId: string, mode: SlotPhotoMode, opts?: { photoUrl?: string; gridImages?: string[]; }) => void;
  setArtCaption: (sectionId: string, caption: string | undefined) => void;
  removeFromJob: (ids: Iterable<string>) => void;
  queue: ReturnType<typeof useQueue>;
  projectMeta: ReturnType<typeof useProjectMeta>;
}

export function usePageDeletion({ items, setPendingDelete, setRecipePhotoMode, sectionTitleForId, itemIdsForSection, setArtPhoto, setArtCaption, removeFromJob, queue, projectMeta }: PageDeletionDeps) {
  const requestDeleteNavItem = useCallback((navItem: NavItem) => {
    // Which page this is, decided in one tested place (lib/pageDeletion): a
    // kind not listed there used to fall through to "the front cover".
    const deletion = pageDeletionFor(navItem);
    switch (deletion.kind) {
      case "recipe": {
        const item = items?.find((candidate) => candidate.id === deletion.recipeId && candidate.recipe);
        setPendingDelete({
          kind: "recipe",
          id: deletion.recipeId,
          title: item?.recipe?.title || item?.title || "this recipe",
        });
        return;
      }
      case "recipe-photo-page":
        // The full-page photo goes; the photo itself stays, back in the recipe's
        // own page. Nothing is lost, so no confirm, like a chapter's photo page.
        setRecipePhotoMode(deletion.recipeId, "card");
        return;
      case "chapter":
        setPendingDelete({
          kind: "section",
          id: deletion.sectionId,
          title: sectionTitleForId(deletion.sectionId),
          recipeIds: itemIdsForSection(deletion.sectionId),
        });
        return;
      case "chapter-photo-page":
        // The facing page's OWN delete, not the chapter's: clearing it drops
        // the art (photo/collage/caption), which collapses the leaf away, like
        // picking "None" in its photo dialog. No confirm: re-added in a click.
        setArtPhoto(deletion.sectionId, "none");
        setArtCaption(deletion.sectionId, undefined);
        return;
      case "book-page": {
        // A blank or image page of the book's own: nothing to lose but the page.
        const id = deletion.pageId;
        removeFromJob([id]);
        queue.remove(id);
        return;
      }
      case "contents":
        // Generated from the book, so nothing of the cook's to lose: it goes
        // without a confirm and comes back whole from the rail's "Add".
        projectMeta.setTableOfContents(false);
        return;
      case "cover":
        setPendingDelete({
          kind: "cover",
          side: deletion.side,
          title: navItem.label || (deletion.side === "front" ? "cover" : "back cover"),
        });
        return;
    }
    // Every value it reads. `setRecipePhotoMode` reads the active recipe and
    // the book's photo style from its closure, so this must follow it: before
    // the stores moved into providers (A-3) `projectMeta` was a new object
    // every render and rebuilt this regardless, which hid that it was missing.
  }, [items, itemIdsForSection, sectionTitleForId, setArtPhoto, setArtCaption, projectMeta, setPendingDelete, setRecipePhotoMode, removeFromJob, queue]);

  return { requestDeleteNavItem };
}
