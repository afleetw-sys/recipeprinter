/**
 * The photo rows the print page's pickers offer, and the cover-like pages'
 * names and placements. Moved out of app/print/page.tsx unchanged (A-3).
 */
import { coverPhotoPlacement } from "@/lib/bookTheme";
import type { CoverConfig } from "@/types/recipe";

/** Where a cover-like page's photo goes (CoverConfig.photoPlacement): behind
    the words, in the page under them, or no photo at all. The front cover,
    back cover and dedication all offer it (`coverSidePlacement`). None stands in for the
    picker's None tile, and comes first in every photo row, as in the
    recipe Photos sheet (Amelia, 2026-12-16). Not "Full page": in a book that means a photo on a page
    of its own, and a cover's background photo is the title's backdrop. */
export const COVER_PHOTO_PLACEMENTS = [
  { id: "none", label: "None" },
  { id: "background", label: "Background" },
  { id: "card", label: "In page" },
];
/** The same row on a chapter's pages and a page of the cook's own, each with
    the placements that page has. None hides the photos and keeps them
    (lib/photoChoices). */
export const CHAPTER_PHOTO_LAYOUTS = [
  { id: "none", label: "None" },
  { id: "background", label: "Background" },
  { id: "card", label: "In page" },
];
export const CHAPTER_PAGE_LAYOUTS = [
  { id: "none", label: "None" },
  { id: "full", label: "Full page" },
];

/** Where this cover-like page's photo sits. The front cover follows the
    book's default (lib/bookTheme); the back cover and dedication always drew
    theirs behind the words, so one made before keeps that. */
export function coverSidePlacement(
  side: "front" | "back" | "dedication",
  cover: CoverConfig,
  quietTheme: boolean,
): "card" | "background" {
  return side === "front" ? coverPhotoPlacement(cover, quietTheme) : (cover.photoPlacement ?? "background");
}

/** A cover-like page's name, as the rail shows it. */
export function coverName(side: "front" | "back" | "dedication"): string {
  return side === "front" ? "Front cover" : side === "back" ? "Back cover" : "Dedication";
}
