// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookWordFields } from "@/components/print/RecipeDesignScope";

/* Words on every recipe (2026-12-21): the headings always, every other
 * printed word expanded under them from the button at the title's end. */

afterEach(cleanup);

const field = (kind: string, label: string, extra: { value?: string; hidden?: boolean } = {}) => ({
  kind: kind as never,
  label,
  value: extra.value ?? "",
  placeholder: label,
  hidden: extra.hidden ?? false,
  onCommit: vi.fn(),
  onShownChange: vi.fn(),
});

const headings = [field("ingredientsHeading", "Ingredients"), field("stepsHeading", "Steps"), field("notesHeading", "Notes")];

describe("Words on every recipe", () => {
  it("shows the headings, and expands to every word in place", () => {
    render(<BookWordFields headings={headings} words={[field("continued", "Continued"), field("servings", "Serves")]} />);
    const button = screen.getByRole("button", { name: "Every word" });
    expect(screen.getByRole("textbox", { name: "Steps" })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Serves" })).toBeNull();
    expect(button.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Serves" })).toBeTruthy();
    expect(button.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(button);
    expect(screen.queryByRole("textbox", { name: "Serves" })).toBeNull();
  });

  it("opens expanded, button on, while a word beyond the headings is changed or hidden", () => {
    const shown = () => screen.queryByRole("textbox", { name: /Serves|Continued/ }) !== null;
    const on = () => screen.getByRole("button", { name: "Every word" }).classList.contains("is-on");
    render(<BookWordFields headings={headings} words={[field("servings", "Serves")]} />);
    expect([shown(), on()]).toEqual([false, false]);
    cleanup();
    render(<BookWordFields headings={headings} words={[field("servings", "Serves", { value: "Makes" })]} />);
    expect([shown(), on()]).toEqual([true, true]);
    cleanup();
    render(<BookWordFields headings={headings} words={[field("continued", "Continued", { hidden: true })]} />);
    expect([shown(), on()]).toEqual([true, true]);
  });

  it("hides and shows a word from its eye", () => {
    const serves = field("servings", "Serves");
    render(<BookWordFields headings={headings} words={[serves]} />);
    fireEvent.click(screen.getByRole("button", { name: "Every word" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide Serves" }));
    expect(serves.onShownChange).toHaveBeenCalledWith(false);
  });
});
