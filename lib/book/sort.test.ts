import { describe, expect, it } from "vitest";
import { placingByHandChangesSort, switchSort } from "@/lib/book/sort";
import { sortSectionsByTitle } from "@/lib/sectionSort";
import type { RailSortMode } from "@/types/recipe";

/* "Sort by" used to be written inline in the print page (applyRailSort and
 * markCustomOrder, before the BookStore). This pins that every switch leaves
 * the book, the mode and the saved custom order exactly as that code did: a
 * switch back to custom that lost the snapshot would leave someone's book
 * alphabetized for good. */

type Section = { id: string; itemIds: string[] };
const TITLES: Record<string, string> = { a: "Zucchini bread", b: "apple pie", c: "Recipe 10", d: "Recipe 9" };
const titleFor = (id: string) => TITLES[id] ?? "";
const custom: Section[] = [
  { id: "s1", itemIds: ["a", "b"] },
  { id: "s2", itemIds: ["c", "d"] },
];

/** The page's inline code on 2026-12-07, written out as it was. */
function before(from: RailSortMode, to: RailSortMode, sections: Section[], undo: Section[] | null) {
  const out = { mode: from, structure: null as Section[] | null, undo, changed: false };
  if (to === from) return out;
  out.changed = true;
  if (to === "title") {
    out.undo = structuredClone(sections);
    out.structure = sortSectionsByTitle(sections, titleFor);
    out.mode = "title";
    return out;
  }
  if (undo) out.structure = undo;
  out.undo = null;
  out.mode = "custom";
  return out;
}

describe("the book's sort", () => {
  it("every switch leaves the book, mode and saved custom order as the page did, and A–Z then custom restores the hand order", () => {
    const sorted = sortSectionsByTitle(custom, titleFor);
    const cases: [RailSortMode, RailSortMode, Section[], Section[] | null][] = [
      ["custom", "title", custom, null],
      ["title", "custom", sorted, custom],
      // Reopened while A–Z: nothing to restore, the A–Z order stays.
      ["title", "custom", sorted, null],
      ["custom", "custom", custom, null],
      ["title", "title", sorted, custom],
    ];
    for (const [from, to, sections, undo] of cases) {
      const was = before(from, to, sections, undo);
      const now = switchSort(from, to, sections, undo, titleFor);
      const label = `${from} -> ${to}, snapshot ${undo ? "kept" : "none"}`;
      if (!was.changed) {
        expect(now, label).toBeNull();
        continue;
      }
      expect(now, label).toEqual({ mode: was.mode, structure: was.structure, customOrderUndo: was.undo });
    }

    const toTitle = switchSort("custom", "title", custom, null, titleFor)!;
    expect(toTitle.structure!.map((s) => s.itemIds)).toEqual([["b", "a"], ["d", "c"]]);
    const back = switchSort("title", "custom", toTitle.structure!, toTitle.customOrderUndo, titleFor)!;
    expect(back.structure).toEqual(custom);
  });

  it("placing a recipe by hand changes the sort only when A–Z is on or a snapshot is held", () => {
    for (const mode of ["custom", "title"] as const) {
      for (const undo of [null, custom]) {
        // The page: `if (railSortMode === "custom" && !customOrderUndo) return;`
        expect(placingByHandChangesSort(mode, undo), `${mode} ${undo ? "snapshot" : "none"}`).toBe(!(mode === "custom" && !undo));
      }
    }
  });
});
