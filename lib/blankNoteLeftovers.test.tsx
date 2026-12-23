// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { QUEUE_STORAGE_KEY, readQueue, useQueue } from "@/lib/queue";
import type { QueueItem } from "@/types/recipe";

/**
 * "+ Notes" stores a blank note while its line is open. In a cookbook the deck
 * used to move away and leave it behind (Amelia, 2026-12-23), and the page
 * holds a line of room for a blank note, so a full card gained an empty side.
 *
 * The rule: a blank note never survives being read back, from this tab or from
 * a saved project, and a written one is untouched.
 */
const NOTES = ["", "  ", "Keeps for three days.", undefined];
const items = NOTES.map(
  (note, i) =>
    ({
      id: `r${i}`,
      method: "manual",
      source: "test",
      status: "ready",
      title: `Dish ${i}`,
      addedAt: 0,
      recipe: { title: `Dish ${i}`, note, ingredients: [{ raw: "1 egg" }], instructions: [{ step: 1, text: "Boil." }] },
    }) as QueueItem,
);
const EXPECTED = [undefined, undefined, "Keeps for three days.", undefined];
const notesOf = (queue: QueueItem[]) => queue.map((item) => item.recipe?.note);

describe("a blank note left behind", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("is gone when the tab's recipes are read back", () => {
    sessionStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
    expect(notesOf(readQueue())).toEqual(EXPECTED);
  });

  it("is gone when a saved project is opened", () => {
    const { result } = renderHook(() => useQueue());
    act(() => result.current.replaceAll(items));
    expect(notesOf(result.current.items)).toEqual(EXPECTED);
  });
});
