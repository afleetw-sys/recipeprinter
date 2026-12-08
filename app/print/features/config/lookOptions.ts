/**
 * The Look tiles and photo rows each kind of page offers in the page
 * settings, and each page's own Delete label. Moved out of
 * app/print/page.tsx unchanged (A-3).
 */
import type { LookOption } from "@/components/print/PageSettings";
import type { NavItem } from "@/lib/usePrintSheets";

/** The Look tiles each kind of page offers (see `renderPageSettings`). */
// One photo or several is a choice made in the photo picker, not a separate
// look: a collage is a photo page with more photos in it.
export const COVER_LOOKS: LookOption[] = [
  { id: "typographic", label: "Just text", preview: "text" },
  { id: "photo", label: "Text on a photo", preview: "text-on-photo" },
  { id: "own-image", label: "Your own image", preview: "own-image" },
];
export const BOOK_PAGE_PHOTO_LAYOUTS = [
  { id: "background", label: "Background" },
  { id: "none", label: "None" },
];
export const CHAPTER_LOOKS: LookOption[] = [
  { id: "none", label: "Just text", preview: "text" },
  { id: "photo", label: "With a photo", preview: "text-with-photo" },
];
export const RECIPE_LOOKS: LookOption[] = [
  { id: "none", label: "None", preview: "recipe-none" },
  { id: "card", label: "Next to title", preview: "recipe-in-page" },
  { id: "above", label: "Above recipe", preview: "recipe-above" },
  { id: "full", label: "Full page", preview: "recipe-full-page" },
];

/** The page's own Delete, named for what goes, as its toolbar button is. */
export function removeLabelFor(page: NavItem): string {
  switch (page.kind) {
    case "recipe":
      return "Delete recipe";
    case "divider":
      return "Delete chapter";
    case "image":
    case "section-photo":
      return "Remove photo page";
    case "blank":
      return "Delete page";
    case "toc":
      return "Remove contents";
    case "cover":
      return page.recipeId === "cover-back"
        ? "Remove back cover"
        : page.recipeId === "cover-dedication"
          ? "Remove dedication"
          : "Remove cover";
  }
}
