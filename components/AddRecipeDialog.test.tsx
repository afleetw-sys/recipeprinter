// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddRecipeDialog } from "@/components/AddRecipeDialog";
import { setPaprikaLibrary } from "@/lib/paprikaLibrary";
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

describe("A recipe-app refusal", () => {
  // Add with nothing ticked said so after the whole library, at the bottom of
  // the scroll, so a cook scrolled up the Paprika list saw Add do nothing
  // (2026-12-06). The reason belongs beside the button that refused, in the
  // footer that never scrolls: with no app open, and with a library open.
  it("shows in the footer above the Add button", async () => {
    const libraries = [
      null,
      {
        fileName: "Export.paprikarecipes",
        skipped: 0,
        entries: ["a", "b"].map((id) => ({
          id,
          queueId: `paprika:${id}`,
          recipe: { title: `Recipe ${id}`, ingredients: ["1 egg"], instructions: ["Cook"] } as never,
        })),
      },
    ];
    for (const library of libraries) {
      setPaprikaLibrary(library);
      render(
        <AddRecipeDialog
          open
          onClose={() => {}}
          items={[]}
          onAddUrl={() => {}}
          onAddImageFiles={() => {}}
          onAddText={() => {}}
          onAddReadyRecipes={() => 0}
          lastSource="apps"
          primarySource={library ? "paprika" : undefined}
          onSourceUsed={() => {}}
        />,
      );
      const footer = document.querySelector<HTMLElement>(".recipe-add-dialog__footer")!;
      await act(async () => {
        fireEvent.click(footer.querySelector("button")!);
      });
      const label = library ? "library open" : "no app open";
      const alerts = screen.getAllByRole("alert");
      expect(alerts, label).toHaveLength(1);
      expect(footer.contains(alerts[0]!), label).toBe(true);
      cleanup();
    }
    setPaprikaLibrary(null);
  });
});
