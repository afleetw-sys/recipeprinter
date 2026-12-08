import { describe, expect, it } from "vitest";
import { addTargetFrom, chapterEndTarget, planLanding, swapOutcome, type AddTarget, type Swap } from "@/lib/book/landing";

/* Where imported recipes land, and how a Swap ends, used to be written inline
 * in the print page's effects (before A-2). Each test pins the new rule to
 * that code, written out as it was on 2026-12-07, across the cases that had
 * bugs: a target chapter or none, a swap or none, the old recipe first in
 * the book or not. A recipe landing somewhere else, or a swap leaving the
 * old recipe behind, changes someone's book. */

/** The page's arrival effect, recording what it did. */
function before(
  newlyReady: string[],
  target: AddTarget,
  sections: Record<string, string[]>,
  swap: Swap | null,
  navRecipeIds: Array<string | undefined>,
) {
  const did: unknown[][] = [];
  if (newlyReady.length === 0) return did;
  did.push(["add", newlyReady]);
  if (target.sectionId && Object.keys(sections).includes(target.sectionId)) {
    const insertAt = target.index ?? sections[target.sectionId]!.length;
    newlyReady.forEach((id, offset) => did.push(["move", id, target.sectionId, insertAt + offset]));
  }
  const swappedIn = swap?.baseline ? newlyReady.find((id) => !swap.baseline!.has(id)) : undefined;
  let focus: string | null = null;
  if (swap && swappedIn) {
    const oldIndex = navRecipeIds.findIndex((id) => id === swap.oldId);
    did.push(["swap", swappedIn, swap.oldId, oldIndex > 0 ? (navRecipeIds[oldIndex - 1] ?? null) : null]);
    focus = swappedIn;
  }
  did.push(["focus", focus ?? newlyReady[0], focus !== null]);
  return did;
}

/** The same, through the plan. */
function after(
  newlyReady: string[],
  target: AddTarget,
  sections: Record<string, string[]>,
  swap: Swap | null,
  navRecipeIds: Array<string | undefined>,
) {
  const did: unknown[][] = [];
  const plan = planLanding({
    newlyReady,
    target,
    sectionIds: Object.keys(sections),
    sectionLength: (id) => sections[id]!.length,
    swap,
    navRecipeIds,
  });
  if (!plan) return did;
  did.push(["add", plan.add]);
  for (const move of plan.moves) did.push(["move", move.id, move.sectionId, move.index]);
  if (swap && plan.swappedIn) did.push(["swap", plan.swappedIn, swap.oldId, plan.afterRecipeIdWhileSwapping]);
  did.push(["focus", plan.focus, plan.swappedIn !== null]);
  return did;
}

describe("imported recipes landing in the book", () => {
  it("lands, places, swaps and focuses exactly as the page did", () => {
    const sections = { s1: ["a", "b", "c"], s2: ["d"] };
    const nav = [undefined, "a", "b", "c", undefined, "d"];
    const targets: AddTarget[] = [
      { sectionId: null, index: null, afterRecipeId: null },
      { sectionId: "s1", index: 1, afterRecipeId: "a" },
      { sectionId: "s2", index: null, afterRecipeId: "d" },
      { sectionId: "gone", index: 0, afterRecipeId: null },
    ];
    const swaps: Array<Swap | null> = [
      null,
      { oldId: "b", baseline: null },
      { oldId: "b", baseline: new Set(["a", "b", "c", "d"]) },
      { oldId: "a", baseline: new Set(["a", "b", "c", "d"]) },
      { oldId: "b", baseline: new Set(["a", "b", "c", "d", "n1", "n2"]) },
    ];
    for (const newlyReady of [[], ["n1"], ["n1", "n2"]]) {
      for (const target of targets) {
        for (const swap of swaps) {
          const label = JSON.stringify({ newlyReady, target, swap: swap && { ...swap, baseline: swap.baseline && Array.from(swap.baseline) } });
          expect(after(newlyReady, target, sections, swap, nav), label).toEqual(before(newlyReady, target, sections, swap, nav));
        }
      }
    }
  });

  it("aims at a found place, or none, and at a chapter's end the way the chapter picker did", () => {
    expect(addTargetFrom({ sectionId: "s1", index: 2, anchorId: "b" })).toEqual({ sectionId: "s1", index: 2, afterRecipeId: "b" });
    expect(addTargetFrom(null)).toEqual({ sectionId: null, index: 0, afterRecipeId: null });
    expect(addTargetFrom(null, "s1")).toEqual({ sectionId: "s1", index: 0, afterRecipeId: null });
    expect(chapterEndTarget({ id: "s1", title: "Soups", items: [{ id: "a" }, { id: "b" }] })).toEqual({ sectionId: "s1", index: 2, afterRecipeId: "b" });
    expect(chapterEndTarget({ id: "s1", title: "Soups", items: [] })).toEqual({ sectionId: "s1", index: 0, afterRecipeId: "s1" });
    expect(chapterEndTarget({ id: "s1", title: "  ", items: [] })).toEqual({ sectionId: "s1", index: 0, afterRecipeId: null });
  });
});

describe("how a swap ends", () => {
  /** The page's swap-over effect, as it decided. */
  function before(swap: Swap | null, queue: Array<{ id: string; status: string }>) {
    if (!swap?.baseline) return "none";
    const fresh = queue.filter((item) => !swap.baseline!.has(item.id));
    const oldGone = !queue.some((item) => item.id === swap.oldId);
    if (oldGone || fresh.length === 0) return "over";
    if (fresh.every((item) => item.status === "error")) return "failed";
    return "waiting";
  }

  it("decides exactly as the page did: not armed, nothing new, old recipe gone, all failed, still importing", () => {
    const baseline = new Set(["a", "b"]);
    const swaps: Array<Swap | null> = [null, { oldId: "a", baseline: null }, { oldId: "a", baseline }];
    const queues = [
      [{ id: "a", status: "ready" }, { id: "b", status: "ready" }],
      [{ id: "b", status: "ready" }, { id: "n", status: "parsing" }],
      [{ id: "a", status: "ready" }, { id: "n", status: "error" }],
      [{ id: "a", status: "ready" }, { id: "n", status: "error" }, { id: "m", status: "parsing" }],
      [{ id: "a", status: "ready" }, { id: "n", status: "parsing" }],
    ];
    for (const swap of swaps) for (const queue of queues) expect(swapOutcome(swap, queue)).toBe(before(swap, queue));
    expect(swapOutcome({ oldId: "a", baseline }, queues[2]!)).toBe("failed");
  });
});
