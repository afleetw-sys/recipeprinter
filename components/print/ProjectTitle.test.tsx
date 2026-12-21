// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ProjectTitle } from "@/components/print/ProjectTitle";
import { PrintMoreMenu } from "@/components/print/PrintMoreMenu";

/**
 * The project's name, renamed in place (Amelia, 2026-12-19): in the desktop
 * /print top bar, and as the first row of the phone's "⋯" (2026-12-20). One
 * click or tap starts renaming in both; each way out of renaming.
 */
afterEach(cleanup);

const NAME = "Grandma's Recipes";
function open(menuItem = false) {
  const onRename = vi.fn();
  render(<ProjectTitle name={NAME} onRename={onRename} menuItem={menuItem} />);
  return { onRename, title: screen.getByRole(menuItem ? "menuitem" : "button", { name: new RegExp(NAME) }) };
}
const field = () => screen.getByRole("textbox", { name: "Project name" }) as HTMLInputElement;

describe("ProjectTitle", () => {
  test("one click starts renaming, in the bar and as a menu row", () => {
    for (const menuItem of [false, true]) {
      const { title } = open(menuItem);
      fireEvent.click(title);
      expect(field().value).toBe(NAME);
      cleanup();
    }
  });

  test("Enter and clicking away keep the new name, trimmed", () => {
    for (const leave of ["enter", "blur"] as const) {
      const { onRename, title } = open();
      fireEvent.click(title);
      fireEvent.change(field(), { target: { value: "  Family Favorites " } });
      if (leave === "enter") fireEvent.keyDown(field(), { key: "Enter" });
      else fireEvent.blur(field());
      // jsdom: Enter's blur() doesn't fire blur on a node that never had focus.
      if (screen.queryByRole("textbox")) fireEvent.blur(field());
      expect(onRename).toHaveBeenCalledTimes(1);
      expect(onRename).toHaveBeenCalledWith("Family Favorites");
      expect(screen.queryByRole("textbox")).toBeNull();
      cleanup();
    }
  });

  test("Escape, an empty name or the same name changes nothing", () => {
    for (const typed of [{ value: "New name", key: "Escape" }, { value: "   " }, { value: `${NAME} ` }]) {
      const { onRename, title } = open();
      fireEvent.click(title);
      fireEvent.change(field(), { target: { value: typed.value } });
      if (typed.key) fireEvent.keyDown(field(), { key: typed.key });
      if (screen.queryByRole("textbox")) fireEvent.blur(field());
      expect(onRename).not.toHaveBeenCalled();
      expect(screen.queryByRole("textbox")).toBeNull();
      cleanup();
    }
  });
});

describe("the phone's ⋯", () => {
  function openMenu() {
    const onRename = vi.fn();
    render(
      <PrintMoreMenu
        size="compact"
        save={{ state: "saved", onSave: vi.fn(), signedIn: true, savedAt: null, name: NAME, onRename }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    return onRename;
  }

  test("the project's name is the first row, and one tap renames it", () => {
    const onRename = openMenu();
    const rows = screen.getAllByRole("menuitem");
    expect(rows[0].textContent).toBe(NAME);
    fireEvent.click(rows[0]);
    fireEvent.change(field(), { target: { value: "Family Favorites" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    if (screen.queryByRole("textbox")) fireEvent.blur(field());
    expect(onRename).toHaveBeenCalledWith("Family Favorites");
  });

  test("the menu closing around the field keeps the name, unless it was Escape", () => {
    for (const how of ["tap outside", "Escape"] as const) {
      const onRename = openMenu();
      fireEvent.click(screen.getAllByRole("menuitem")[0]);
      fireEvent.change(field(), { target: { value: "Family Favorites" } });
      // Both close the menu from window listeners (useMenuDismiss), with no
      // blur on the field.
      if (how === "Escape") fireEvent.keyDown(field(), { key: "Escape" });
      else fireEvent.pointerDown(document.body);
      expect(screen.queryByRole("menu")).toBeNull();
      if (how === "Escape") expect(onRename).not.toHaveBeenCalled();
      else expect(onRename).toHaveBeenCalledWith("Family Favorites");
      cleanup();
    }
  });
});
