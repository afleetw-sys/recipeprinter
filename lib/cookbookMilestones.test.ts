import { describe, expect, test } from "vitest";
import { milestonesCrossed } from "@/lib/cookbookMilestones";

describe("milestonesCrossed", () => {
  test("each size counts once, on the way up", () => {
    expect(milestonesCrossed(0, 1)).toEqual([1]);
    expect(milestonesCrossed(0, 12)).toEqual([1, 5, 10]);
    expect(milestonesCrossed(4, 9)).toEqual([5]);
    expect(milestonesCrossed(10, 11)).toEqual([]);
    expect(milestonesCrossed(6, 3)).toEqual([]);
  });
});
