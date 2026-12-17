import { describe, expect, test } from "vitest";
import { chosenIds, milestonesCrossed, setAllUnticked, toggleUnticked, welcomeRecipeStep } from "@/lib/welcomeRecipes";

describe("welcomeRecipeStep", () => {
  test("waits for sign-in, then for the whole list", () => {
    // Before sign-in settles a signed-in cook reads as having nothing.
    expect(welcomeRecipeStep({ authReady: false, settled: true, failed: false, savedCount: 0 })).toBe("loading");
    expect(welcomeRecipeStep({ authReady: true, settled: false, failed: false, savedCount: 3 })).toBe("loading");
  });
  test("saved recipes are chosen from; none means importing", () => {
    expect(welcomeRecipeStep({ authReady: true, settled: true, failed: false, savedCount: 1 })).toBe("pick");
    expect(welcomeRecipeStep({ authReady: true, settled: true, failed: false, savedCount: 0 })).toBe("import");
  });
  test("a list that failed to load offers importing", () => {
    expect(welcomeRecipeStep({ authReady: true, settled: false, failed: true, savedCount: 0 })).toBe("import");
  });
});

describe("choosing saved recipes", () => {
  const ids = ["a", "b", "c", "d"];
  test("everything starts chosen, a late arrival too, never one already in the book", () => {
    expect(chosenIds(ids, new Set(), new Set(["d"]))).toEqual(["a", "b", "c"]);
    expect(chosenIds([...ids, "e"], new Set(["b"]), new Set())).toEqual(["a", "c", "d", "e"]);
  });
  test("one tick toggles one recipe", () => {
    const off = toggleUnticked(new Set(), "b");
    expect(chosenIds(ids, off, new Set())).toEqual(["a", "c", "d"]);
    expect(chosenIds(ids, toggleUnticked(off, "b"), new Set())).toEqual(ids);
  });
  test("Select all and Clear work on what is on screen, and leave the rest and the book's own", () => {
    const visible = ["a", "b"];
    const cleared = setAllUnticked(new Set(), visible, new Set(), true);
    expect(chosenIds(ids, cleared, new Set())).toEqual(["c", "d"]);
    expect(chosenIds(ids, setAllUnticked(cleared, visible, new Set(), false), new Set())).toEqual(ids);
    // A recipe already in the book is never ticked or unticked by it.
    expect(setAllUnticked(new Set(), visible, new Set(["a"]), true)).toEqual(new Set(["b"]));
  });
});

describe("milestonesCrossed", () => {
  test("each size counts once, on the way up", () => {
    expect(milestonesCrossed(0, 1)).toEqual([1]);
    expect(milestonesCrossed(0, 12)).toEqual([1, 5, 10]);
    expect(milestonesCrossed(4, 9)).toEqual([5]);
    expect(milestonesCrossed(10, 11)).toEqual([]);
    expect(milestonesCrossed(6, 3)).toEqual([]);
  });
});
