// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RenameProjectDialog } from "@/components/RenameProjectDialog";
import { ReasonQuestionDialog } from "@/components/ReasonQuestionDialog";

// docs/design-system.md, Disabled controls: a button whose form isn't filled
// in stays pressable, and the press shows what's missing instead of acting.
beforeAll(() => {
  window.matchMedia =
    window.matchMedia ||
    ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
});
afterEach(cleanup);

describe("buttons on an incomplete form stay pressable", () => {
  it("Rename project's Save asks for a name rather than saving a blank one", () => {
    const onSave = vi.fn();
    render(<RenameProjectDialog open name="" onCancel={() => {}} onSave={onSave} />);
    const save = screen.getByRole("button", { name: /save/i });
    expect(save).toHaveProperty("disabled", false);
    fireEvent.click(save);
    expect(document.querySelector('[data-error="blank"]')).not.toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    // Typing a name clears the message, and Save saves it.
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Grandma's cookies" } });
    expect(document.querySelector('[data-error="blank"]')).toBeNull();
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledWith("Grandma's cookies");
  });

  it("the Other reason's Send asks for the reason rather than sending nothing", () => {
    const onAnswer = vi.fn();
    render(
      <ReasonQuestionDialog title="Why not?" reasons={[{ reason: "price", label: "Price" }]} onAnswer={onAnswer} onClose={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Other" }));
    const send = screen.getByRole("button", { name: /send/i });
    expect(send).toHaveProperty("disabled", false);
    fireEvent.click(send);
    expect(document.querySelector('[data-error="blank"]')).not.toBeNull();
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Just browsing" } });
    fireEvent.click(send);
    expect(onAnswer).toHaveBeenCalledWith("other", "Just browsing");
  });
});
