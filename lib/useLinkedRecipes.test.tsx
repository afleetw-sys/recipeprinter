// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueItem, Recipe } from "@/types/recipe";
import { linkAt } from "@/lib/linkedRecipes";
import { useLinkedRecipes } from "@/lib/useLinkedRecipes";

/* The page's end of an offer: it changes nothing until it's answered, and an
   answer given while a check is already out isn't asked again. */

const reconcile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/linkedRecipeStore", () => ({ reconcileLinkedRecipes: reconcile }));
vi.mock("@/lib/printProjects", () => ({
  loadPrintProjectSummaries: async () => [{ id: "book", title: "Family Cookbook", kind: "cookbook" }],
}));

const pie: Recipe = { title: "Pie", ingredients: [], instructions: [], servings: 4 };
const start: QueueItem[] = [
  { id: "c1", method: "url", source: "x", status: "ready", title: "Pie", recipe: pie, link: linkAt("book_b1", 1, pie), addedAt: 1 },
];
const offer = { updates: [], offers: [{ itemId: "c1", fields: { servings: 6 }, from: "book" }] };

function open() {
  return renderHook(() => {
    const [items, setItems] = useState(start);
    const linked = useLinkedRecipes({
      uid: "cook",
      savedProjectId: "cards",
      madeFromProjectId: "book",
      ready: true,
      items,
      getQueue: () => items,
      commitQueue: setItems,
    });
    return { items, ...linked };
  });
}

afterEach(cleanup);
beforeEach(() => reconcile.mockReset().mockResolvedValue(offer));

describe("useLinkedRecipes", () => {
  it.each([
    ["apply", 6],
    ["decline", 4],
  ] as const)("offers the change, and %s leaves servings at %i", async (answer, servings) => {
    const { result } = open();
    await waitFor(() => expect(result.current.offers).toHaveLength(1));
    await waitFor(() => expect(result.current.madeFrom).toEqual({ id: "book", name: "Family Cookbook" }));
    expect(result.current.items).toBe(start);

    // A check is out, holding the question, when the cook answers it.
    let land = (_: unknown) => {};
    reconcile.mockReturnValueOnce(new Promise((resolve) => (land = resolve)));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(reconcile).toHaveBeenCalledTimes(2));
    reconcile.mockResolvedValue({ updates: [], offers: [] });
    act(() => result.current[answer]());
    await act(async () => land(offer));

    await waitFor(() => expect(reconcile).toHaveBeenCalledTimes(3));
    expect(result.current.offers).toEqual([]);
    expect(result.current.items[0]!.recipe!.servings).toBe(servings);
  });
});
