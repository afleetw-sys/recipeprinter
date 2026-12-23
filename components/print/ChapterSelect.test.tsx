// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PageSettings } from "@/components/print/PageSettings";
import type { NavItem } from "@/lib/usePrintSheets";

afterEach(cleanup);

/**
 * A recipe's Chapter field moved onto ChapterSelect, the component the Add
 * dialog now shares. Pinned as it was: it names the recipe's chapter, opens
 * the Move menu headed by the recipe, lists the other chapters, moves on a
 * pick and makes a chapter from "Add chapter".
 */
test("a recipe's Chapter field opens the Move menu and moves or makes a chapter", () => {
  const onMove = vi.fn();
  const onNewChapter = vi.fn();
  render(
    <PageSettings
      page={{ kind: "recipe", recipeId: "r1" } as unknown as NavItem}
      name="Recipe"
      title="Guacamole"
      chapter={{
        currentId: "s1",
        currentTitle: "Dips",
        options: [
          { id: "s1", title: "Dips" },
          { id: "s2", title: "Mains" },
        ],
        onMove,
        onNewChapter,
      }}
    />,
  );

  const trigger = screen.getByRole("button", { name: /Chapter/ });
  expect(trigger.textContent).toContain("Dips");
  fireEvent.click(trigger);
  expect(screen.getByRole("menu").getAttribute("aria-label")).toContain("Guacamole");
  const rows = screen.getAllByRole("menuitem");
  expect(rows.map((row) => row.textContent?.trim())).toEqual(["Mains", "Add chapter"]);

  fireEvent.click(rows[0]);
  expect(onMove).toHaveBeenCalledWith("s2");

  fireEvent.click(trigger);
  fireEvent.click(screen.getAllByRole("menuitem")[1]);
  expect(onNewChapter).toHaveBeenCalledTimes(1);
});
