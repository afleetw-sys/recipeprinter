// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookWordFields } from "@/components/print/RecipeDesignScope";

/* Words on every recipe (2026-12-21): the headings in the sidebar, every
 * other printed word a step away in the panel beside it. */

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
  it("shows the headings, and the other words only once More words is opened", () => {
    render(<BookWordFields headings={headings} words={[field("continued", "Continued"), field("servings", "Serves")]} />);
    expect(screen.getByRole("textbox", { name: "Steps" })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Serves" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "More words" }));
    expect(screen.getByRole("dialog", { name: "Words" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Serves" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close words" }));
    expect(screen.queryByRole("textbox", { name: "Serves" })).toBeNull();
  });

  it("marks More words while a word in it is changed or hidden", () => {
    const button = () => screen.getByRole("button", { name: "More words" });
    render(<BookWordFields headings={headings} words={[field("servings", "Serves")]} />);
    expect(button().classList.contains("is-on")).toBe(false);
    cleanup();
    render(<BookWordFields headings={headings} words={[field("servings", "Serves", { value: "Makes" })]} />);
    expect(button().classList.contains("is-on")).toBe(true);
    cleanup();
    render(<BookWordFields headings={headings} words={[field("continued", "Continued", { hidden: true })]} />);
    expect(button().classList.contains("is-on")).toBe(true);
  });

  it("hides and shows a word from its eye", () => {
    const serves = field("servings", "Serves");
    render(<BookWordFields headings={headings} words={[serves]} />);
    fireEvent.click(screen.getByRole("button", { name: "More words" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide Serves" }));
    expect(serves.onShownChange).toHaveBeenCalledWith(false);
  });
});
