// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ProjectTitle } from "@/components/print/ProjectTitle";

/**
 * The project's name in the /print top bar, renamed in place (Amelia,
 * 2026-12-19): each way in, and each way out of editing.
 */
afterEach(cleanup);

function open(name = "Grandma's Recipes") {
  const onRename = vi.fn();
  render(<ProjectTitle name={name} onRename={onRename} />);
  return { onRename, title: screen.getByText(name) };
}
const field = () => screen.getByRole("textbox", { name: "Project name" }) as HTMLInputElement;

describe("ProjectTitle", () => {
  test("a double click, a double tap or Enter starts renaming; one click or one tap doesn't", () => {
    let { title } = open();
    fireEvent.click(title);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.doubleClick(title);
    expect(field().value).toBe("Grandma's Recipes");
    cleanup();

    ({ title } = open());
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(100_000);
    fireEvent.touchEnd(title);
    expect(screen.queryByRole("textbox")).toBeNull();
    // A second tap long after the first is another single tap.
    now.mockReturnValue(102_000);
    fireEvent.touchEnd(title);
    expect(screen.queryByRole("textbox")).toBeNull();
    now.mockReturnValue(102_200);
    fireEvent.touchEnd(title);
    expect(field()).toBeTruthy();
    now.mockRestore();
    cleanup();

    ({ title } = open());
    fireEvent.keyDown(title, { key: "Enter" });
    expect(field()).toBeTruthy();
  });

  test("Enter and clicking away keep the new name, trimmed", () => {
    for (const leave of ["enter", "blur"] as const) {
      const { onRename, title } = open();
      fireEvent.doubleClick(title);
      fireEvent.change(field(), { target: { value: "  Family Favorites " } });
      if (leave === "enter") fireEvent.keyDown(field(), { key: "Enter" });
      else fireEvent.blur(field());
      // jsdom: Enter's blur() doesn't fire blur on a node that never had focus.
      if (screen.queryByRole("textbox")) fireEvent.blur(field());
      expect(onRename).toHaveBeenCalledWith("Family Favorites");
      expect(screen.queryByRole("textbox")).toBeNull();
      cleanup();
    }
  });

  test("Escape, an empty name or the same name changes nothing", () => {
    for (const typed of [{ value: "New name", key: "Escape" }, { value: "   " }, { value: "Grandma's Recipes " }]) {
      const { onRename, title } = open();
      fireEvent.doubleClick(title);
      fireEvent.change(field(), { target: { value: typed.value } });
      if (typed.key) fireEvent.keyDown(field(), { key: typed.key });
      if (screen.queryByRole("textbox")) fireEvent.blur(field());
      expect(onRename).not.toHaveBeenCalled();
      expect(screen.queryByRole("textbox")).toBeNull();
      cleanup();
    }
  });
});
