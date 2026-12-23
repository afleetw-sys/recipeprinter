// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddRecipeDialog } from "@/components/AddRecipeDialog";

afterEach(cleanup);

describe("The Add dialog's chapter choice", () => {
  // It is the book's one Move menu (ChapterSelect → MoveToSectionMenu), the
  // same list the toolbar's Move button and a recipe's Chapter field open:
  // the other chapters, then "Add chapter". It used to be a generic select
  // that listed every chapter and could not make one.
  function renderDialog(chapterTarget: Parameters<typeof AddRecipeDialog>[0]["chapterTarget"]) {
    render(
      <AddRecipeDialog
        open
        onClose={() => {}}
        items={[]}
        onAddUrl={() => {}}
        onAddImageFiles={() => {}}
        onAddText={() => {}}
        onAddReadyRecipes={() => 0}
        lastSource="url"
        onSourceUsed={() => {}}
        chapterTarget={chapterTarget}
      />,
    );
  }

  it("opens the Move menu: other chapters change the target, Add chapter makes one", () => {
    const onChange = vi.fn();
    const onNewChapter = vi.fn();
    renderDialog({
      options: [
        { id: "none", label: "No chapter" },
        { id: "s1", label: "Desserts" },
        { id: "s2", label: "Mains" },
      ],
      value: "s1",
      onChange,
      onNewChapter,
    });
    expect(screen.getByRole("dialog").querySelector("select")).toBeNull();

    const trigger = screen.getByRole("button", { name: /Adding to/ });
    expect(trigger.textContent).toContain("Desserts");
    expect(trigger.querySelector("svg")).not.toBeNull();

    fireEvent.click(trigger);
    const menu = screen.getByRole("menu");
    expect(menu.classList.contains("move-to-section-menu")).toBe(true);
    const rows = screen.getAllByRole("menuitem").map((row) => row.textContent?.trim());
    expect(rows.slice(0, 2)).toEqual(["No chapter", "Mains"]);
    expect(rows[2]).toContain("Add chapter");

    fireEvent.click(screen.getAllByRole("menuitem")[1]);
    expect(onChange).toHaveBeenCalledWith("s2");

    fireEvent.click(trigger);
    fireEvent.click(screen.getAllByRole("menuitem")[2]);
    expect(onNewChapter).toHaveBeenCalledTimes(1);
  });

  it("offers no Add chapter when the book can't make one here", () => {
    renderDialog({ options: [{ id: "s1", label: "Desserts" }], value: "s1", onChange: () => {} });
    fireEvent.click(screen.getByRole("button", { name: /Adding to/ }));
    expect(screen.queryAllByRole("menuitem").some((row) => row.textContent?.includes("Add chapter"))).toBe(false);
  });
});
