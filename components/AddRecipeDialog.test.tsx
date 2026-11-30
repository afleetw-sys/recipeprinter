// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddRecipeDialog } from "@/components/AddRecipeDialog";
import type { ImportTab } from "@/types/recipe";

afterEach(cleanup);

describe("The Add dialog's button with nothing to add", () => {
  // Pressing it with an empty link box, an empty paste box or no recipe app
  // picked closed the dialog as though something had gone in (2026-11-29).
  // Only the photo tab said so. Every source refuses an empty add the same way:
  // the dialog stays open, with a reason on screen, and nothing is added.
  it("says what's missing and stays open, on every source", async () => {
    const sources: ImportTab[] = ["url", "text", "image", "apps"];
    for (const source of sources) {
      const onClose = vi.fn();
      const added = vi.fn();
      render(
        <AddRecipeDialog
          open
          onClose={onClose}
          items={[]}
          onAddUrl={added}
          onAddImageFiles={added}
          onAddText={added}
          onAddReadyRecipes={() => {
            added();
            return 0;
          }}
          lastSource={source}
          onSourceUsed={() => {}}
        />,
      );
      const button = document.querySelector<HTMLButtonElement>(".recipe-add-dialog__footer button")!;
      await act(async () => {
        fireEvent.click(button);
      });
      expect(onClose, source).not.toHaveBeenCalled();
      expect(added, source).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert"), source).not.toBeNull();
      cleanup();
    }

    // A chapter's "Add existing": nothing ticked is refused the same way.
    const onClose = vi.fn();
    const onMove = vi.fn();
    render(
      <AddRecipeDialog
        open
        onClose={onClose}
        items={[]}
        onAddUrl={() => {}}
        onAddImageFiles={() => {}}
        onAddText={() => {}}
        onAddReadyRecipes={() => 0}
        lastSource="url"
        onSourceUsed={() => {}}
        from="book"
        chapterTarget={{ options: [{ id: "s1", label: "Desserts" }], value: "s1", onChange: () => {} }}
        bookRecipes={{
          recipes: [
            {
              item: { id: "r1", method: "url", status: "ready", title: "Pie", addedAt: 0 } as never,
              chapterTitle: "",
              sectionId: "s0",
            },
          ],
          onMove,
        }}
      />,
    );
    fireEvent.click(document.querySelector<HTMLButtonElement>(".recipe-add-dialog__footer button")!);
    expect(onClose, "book").not.toHaveBeenCalled();
    expect(onMove, "book").not.toHaveBeenCalled();
    expect(screen.queryByRole("alert"), "book").not.toBeNull();
  });
});
