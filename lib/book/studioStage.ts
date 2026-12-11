/**
 * A cookbook's two stages (Amelia, 2026-12-11). Without Studio a book is its
 * recipes, laid out as cookbook pages: the book's own pages (cover,
 * dedication, contents, back cover) and the tools that make chapters, blank
 * pages and full-page photos stay out of sight, so nothing on screen is a
 * thing they can't use. Studio opens the designer in the same editor, on the
 * same recipes.
 *
 * A book that already has the designer's work keeps it on show whatever the
 * plan: one a Studio member opened (`designedWithStudio`), or one holding
 * chapters, blank pages or full-page photos, which only the designer makes.
 * Books with the designer for free (bought, or made before Studio) never
 * reach here: `canDesign` is true for them.
 *
 * Pure: no React, Firebase or browser APIs.
 */
import type { ProjectMeta } from "@/lib/project";
import { isBookPage } from "@/lib/bookPages";
import type { QueueItem } from "@/types/recipe";

type BookMeta = Pick<ProjectMeta, "designedWithStudio" | "photoStyle" | "sections" | "itemPlacements">;

/** Whether the book holds work only the designer makes. */
export function bookDesigned(meta: BookMeta, items: readonly Pick<QueueItem, "pageKind">[] | null | undefined): boolean {
  if (meta.designedWithStudio || meta.photoStyle === "full") return true;
  if (meta.sections.some((section) => section.title?.trim())) return true;
  if (Object.values(meta.itemPlacements ?? {}).some((placement) => placement?.pageLayout === "image-spread")) return true;
  return (items ?? []).some((item) => isBookPage(item));
}

/** Whether a book shows its recipes alone, without the designer. */
export function preparingRecipes({ cookbookMode, canDesign, designed }: { cookbookMode: boolean; canDesign: boolean; designed: boolean }): boolean {
  return cookbookMode && !canDesign && !designed;
}
