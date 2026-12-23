// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrintAsCardsDialog } from "@/components/print/PrintAsCardsDialog";
import type { QueueItem, Recipe } from "@/types/recipe";

/* What "Print as recipe cards" opens with: every recipe in the book, unless it
   was opened on recipes chosen in the rail (Amelia, 2026-12-23). */

const recipes = ["a", "b", "c"].map((id) => ({
  item: { id, method: "url", source: "x", status: "ready", title: id, recipe: { title: id, ingredients: [], instructions: [] } as Recipe, addedAt: 1 } as QueueItem,
  chapterTitle: "",
}));

afterEach(cleanup);

describe("Print as recipe cards", () => {
  it.each([
    ["everything", [], ["a", "b", "c"]],
    ["the recipes chosen in the rail", ["b"], ["b"]],
  ])("opens with %s ticked", async (_name, initialIds, printed) => {
    const onPrint = vi.fn(async () => {});
    const dialog = (open: boolean) => (
      <PrintAsCardsDialog open={open} onClose={() => {}} recipes={recipes} initialIds={initialIds} onPrint={onPrint} />
    );
    const { rerender } = render(dialog(false));
    rerender(dialog(true));
    fireEvent.click(screen.getByRole("button", { name: /^Print .*card/ }));
    await waitFor(() => expect(onPrint).toHaveBeenCalledWith(printed));
  });
});
