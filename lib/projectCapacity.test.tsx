// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { flushQueueWrites, useQueue } from "@/lib/queue";
import { PROJECT_CAPACITY_BYTES, projectItemBytes } from "@/lib/projectCapacity";
import { contentLimitBytes } from "@/lib/projectContentParts";
import type { QueueItem } from "@/types/recipe";

/**
 * A project stops taking recipes before its saved copy outgrows one Firestore
 * document (lib/projectCapacity.ts), whichever way they come in, and never
 * loses one it already has. Parsers are mocks: never a live import.
 */

const { parseUrlAll, parseImages, parseText, callCookPilotParser, track } = vi.hoisted(() => ({
  parseUrlAll: vi.fn(),
  parseImages: vi.fn(),
  parseText: vi.fn(),
  callCookPilotParser: vi.fn(),
  track: vi.fn(),
}));

vi.mock("@/lib/parser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/parser")>()),
  parseUrlAll,
  parseImages,
  parseText,
  callCookPilotParser,
}));
vi.mock("@/lib/analytics", () => ({ track, truncateReason: (e: unknown) => String(e) }));
vi.mock("@/lib/failedImportCapture", () => ({
  captureFailedImportImages: vi.fn(() => null),
  recordFailedImport: vi.fn(async () => undefined),
}));
vi.mock("@/lib/importCorrections", () => ({ noteImported: vi.fn(), noteRecipeEdited: vi.fn() }));
vi.mock("@/lib/importPreviews", () => ({ setImportPreview: vi.fn(), releaseImportPreview: vi.fn() }));

/** A recipe of about 50 KB once saved: a long family recipe with its notes. */
function bigRecipe(title: string) {
  return { title, ingredients: [{ raw: "2 beets" }], instructions: [{ text: `Simmer. ${"x".repeat(50_000)}` }] };
}

function readyItem(index: number): QueueItem {
  return { id: `r${index}`, method: "paprika", source: "Paprika", status: "ready", title: `Recipe ${index}`, recipe: bigRecipe(`Recipe ${index}`), addedAt: index } as QueueItem;
}

const onProjectFull = vi.fn();

beforeEach(() => {
  parseUrlAll.mockResolvedValue([bigRecipe("Borscht")]);
  parseImages.mockResolvedValue([bigRecipe("Borscht")]);
  parseText.mockResolvedValue(bigRecipe("Borscht"));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  flushQueueWrites();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

test("a project stops taking recipes at its capacity, every way they come in, and keeps every recipe it has", async () => {
  const { result } = renderHook(() => useQueue());
  act(() => result.current.configureImportGates({ singleRecipeOnly: false, cookbookMode: true, bookBought: true, onProjectFull }));

  // A library or Paprika batch keeps the recipes that fit, in order.
  const batch = Array.from({ length: 70 }, (_, index) => readyItem(index));
  let landed = 0;
  await act(async () => {
    landed = await result.current.addReadyRecipes(batch);
  });
  expect(landed).toBeGreaterThan(0);
  expect(landed).toBeLessThan(batch.length);
  expect(result.current.items.map((item) => item.id)).toEqual(batch.slice(0, landed).map((item) => item.id));
  expect(projectItemBytes(result.current.items)).toBeLessThanOrEqual(PROJECT_CAPACITY_BYTES);
  expect(onProjectFull).toHaveBeenLastCalledWith({ found: batch.length, kept: landed });

  // One import still lands while there's room, which can take it past the
  // line but nowhere near what a save can hold.
  act(() => result.current.addUrl("https://example.com/borscht"));
  await vi.waitFor(() => expect(result.current.items).toHaveLength(landed + 1));
  await vi.waitFor(() => expect(result.current.items.every((item) => item.status === "ready")).toBe(true));
  const full = result.current.items;
  expect(projectItemBytes(full)).toBeGreaterThanOrEqual(PROJECT_CAPACITY_BYTES);
  expect(projectItemBytes(full)).toBeLessThan(contentLimitBytes());

  // Full: every import is refused before it's parsed or metered, and a batch
  // adds nothing. What was there stays.
  const starts = [
    () => result.current.addUrl("https://example.com/shchi"),
    () => result.current.addImages(["data:image/png;base64,AAAA"], "Photo"),
    () => result.current.addText("Shchi\n1 cabbage\nSimmer."),
    () => result.current.addReadyRecipes([readyItem(99)]),
  ];
  for (const start of starts) {
    onProjectFull.mockClear();
    act(() => {
      start();
    });
    await vi.waitFor(() => expect(onProjectFull).toHaveBeenCalledWith({ found: 1, kept: 0 }));
    expect(result.current.items.map((item) => item.id)).toEqual(full.map((item) => item.id));
  }
  expect(parseUrlAll).toHaveBeenCalledTimes(1);
  expect(parseImages).not.toHaveBeenCalled();
  expect(parseText).not.toHaveBeenCalled();
  expect(callCookPilotParser).not.toHaveBeenCalled();
});
