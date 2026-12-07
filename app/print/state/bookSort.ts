"use client";

/**
 * The book's sort on the print page (the `BookStore`'s content,
 * docs/print-architecture.md; roadmap Initiative 1, step 8). Moved out of the
 * page unchanged: the same "Sort by" switch, the same standing A–Z, the same
 * snapshot of the custom order. The rules are lib/book/sort.ts.
 */
import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { placingByHandChangesSort, switchSort } from "@/lib/book/sort";
import { asDerived } from "@/lib/editHistory";
import type { ProjectMeta, useProjectMeta } from "@/lib/project";
import { sectionOrderChanged, sortSectionsByTitle } from "@/lib/sectionSort";
import type { QueueItem, RailSortMode } from "@/types/recipe";

export function useBookSort(projectMeta: ReturnType<typeof useProjectMeta>, items: QueueItem[] | null) {
  const railSortMode: RailSortMode = projectMeta.meta.railSortMode ?? "custom";
  const [customOrderUndo, setCustomOrderUndo] = useState<ProjectMeta["sections"] | null>(null);

  function recipeTitleForId(itemId: string) {
    const item = items?.find((entry) => entry.id === itemId);
    return (item?.recipe?.title || item?.title || "").trim();
  }

  function applyRailSort(mode: RailSortMode) {
    const change = switchSort(railSortMode, mode, projectMeta.meta.sections, customOrderUndo, recipeTitleForId);
    if (!change) return;
    setCustomOrderUndo(change.customOrderUndo);
    if (change.structure) projectMeta.setSectionStructure(change.structure);
    projectMeta.setRailSortMode(change.mode);
    track("cookbook_sorted", { mode: change.mode });
  }

  /**
   * A–Z is a standing choice, not a one-off action.
   *
   * It used to sort once and stop, so every recipe added afterwards landed at
   * the end of its section and every retitled one stayed where it was — the
   * book quietly stopped being alphabetical while the control still read "A–Z",
   * and the only fix was to open the organizer and pick the same sort again.
   *
   * So while the mode is on, re-apply it whenever the recipes or their titles
   * change. Committing only a CHANGED order is what keeps this from looping:
   * `setSectionStructure` writes a new array every time, which would re-run
   * this effect forever if an already-sorted book still counted as a change.
   *
   * Dragging a recipe still ends it — `markCustomOrder` puts the mode back to
   * custom, and this stops running.
   */
  useEffect(() => {
    if (railSortMode !== "title") return;
    const sorted = sortSectionsByTitle(projectMeta.meta.sections, recipeTitleForId);
    if (!sectionOrderChanged(projectMeta.meta.sections, sorted)) return;
    // Follows from the edit that moved or renamed a recipe, and undoes with it.
    asDerived(() => projectMeta.setSectionStructure(sorted));
    // `recipeTitleForId` reads `items`, so that is the dependency that carries
    // a rename; it is redeclared each render and cannot be one itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [railSortMode, projectMeta.meta.sections, items]);

  /** A recipe dragged or moved by hand: the book is in custom order again. */
  function markCustomOrder() {
    if (!placingByHandChangesSort(railSortMode, customOrderUndo)) return;
    projectMeta.setRailSortMode("custom");
    setCustomOrderUndo(null);
  }

  return { railSortMode, applyRailSort, markCustomOrder };
}
