"use client";

/**
 * The book's sort on the print page (the `BookStore`'s content,
 * docs/print-architecture.md; roadmap Initiative 1, step 8). Moved out of the
 * page unchanged: the same "Sort by" switch, the same standing A–Z, the same
 * snapshot of the custom order. The rules are lib/book/sort.ts.
 */
import { useCallback, useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { placingByHandChangesSort, switchSort } from "@/lib/book/sort";
import { asDerived } from "@/lib/editHistory";
import type { ProjectMeta, useProjectMeta } from "@/lib/project";
import { sectionOrderChanged, sortSectionsByTitle } from "@/lib/sectionSort";
import type { QueueItem, RailSortMode } from "@/types/recipe";

type ProjectMetaStore = ReturnType<typeof useProjectMeta>;

const titleLookup = (items: QueueItem[] | null) => (itemId: string) => {
  const item = items?.find((entry) => entry.id === itemId);
  return (item?.recipe?.title || item?.title || "").trim();
};

/**
 * The sort's state and actions (held in PrintStoresProvider). The standing
 * A–Z effect is `useBookSortLifecycle`, run with the other stores' effects.
 */
export function useBookSortState(projectMeta: ProjectMetaStore, items: QueueItem[] | null) {
  const railSortMode: RailSortMode = projectMeta.meta.railSortMode ?? "custom";
  const [customOrderUndo, setCustomOrderUndo] = useState<ProjectMeta["sections"] | null>(null);
  const { sections } = projectMeta.meta;
  const { setSectionStructure, setRailSortMode } = projectMeta;

  const applyRailSort = useCallback(
    (mode: RailSortMode) => {
      const change = switchSort(railSortMode, mode, sections, customOrderUndo, titleLookup(items));
      if (!change) return;
      setCustomOrderUndo(change.customOrderUndo);
      if (change.structure) setSectionStructure(change.structure);
      setRailSortMode(change.mode);
      track("cookbook_sorted", { mode: change.mode });
    },
    [railSortMode, sections, customOrderUndo, items, setSectionStructure, setRailSortMode],
  );

  /** A recipe dragged or moved by hand: the book is in custom order again. */
  const markCustomOrder = useCallback(() => {
    if (!placingByHandChangesSort(railSortMode, customOrderUndo)) return;
    setRailSortMode("custom");
    setCustomOrderUndo(null);
  }, [railSortMode, customOrderUndo, setRailSortMode]);

  return [{ railSortMode, applyRailSort, markCustomOrder }, { railSortMode, sections, items, setSectionStructure }] as const;
}

export function useBookSortLifecycle({ railSortMode, sections, items, setSectionStructure }: ReturnType<typeof useBookSortState>[1]) {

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
    const sorted = sortSectionsByTitle(sections, titleLookup(items));
    if (!sectionOrderChanged(sections, sorted)) return;
    // Follows from the edit that moved or renamed a recipe, and undoes with it.
    asDerived(() => setSectionStructure(sorted));
    // `items` carries a rename. Not `setSectionStructure`: the effect ran on
    // the sections, the mode and the recipes when it lived in the page, and
    // still does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [railSortMode, sections, items]);
}

