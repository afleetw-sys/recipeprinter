// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReplaceRun, replaceBlocker } from "@/components/print/ReplaceRun";

afterEach(cleanup);

describe("Organize's Replace button", () => {
  it("names what's missing, in the order the cook meets it", () => {
    expect(replaceBlocker({ searchQuery: " ", matchCount: 0, targetCount: 0 })).toBe("no-search");
    expect(replaceBlocker({ searchQuery: "salt", matchCount: 0, targetCount: 0 })).toBe("no-match");
    expect(replaceBlocker({ searchQuery: "salt", matchCount: 3, targetCount: 0 })).toBe("none-ticked");
    expect(replaceBlocker({ searchQuery: "salt", matchCount: 3, targetCount: 2 })).toBeNull();
  });

  it("stays pressable: a press with nothing to change explains, and only a real one replaces", () => {
    const cases = [
      { searchQuery: "", matchCount: 0, targetCount: 0, error: "no-search", focusesFind: true },
      { searchQuery: "salt", matchCount: 0, targetCount: 0, error: "no-match", focusesFind: true },
      { searchQuery: "salt", matchCount: 2, targetCount: 0, error: "none-ticked", focusesFind: false },
      { searchQuery: "salt", matchCount: 2, targetCount: 2, error: null, focusesFind: false },
    ];
    for (const { error, focusesFind, ...state } of cases) {
      const onRun = vi.fn();
      const onFocusFind = vi.fn();
      render(<ReplaceRun {...state} matchTotal={state.targetCount} removing={false} onRun={onRun} onFocusFind={onFocusFind} />);
      const button = screen.getByRole("button");
      expect(button).not.toHaveProperty("disabled", true);
      fireEvent.click(button);
      const shown = document.querySelector("[data-error]")?.getAttribute("data-error") ?? null;
      expect(shown, JSON.stringify(state)).toBe(error);
      expect(onRun).toHaveBeenCalledTimes(error ? 0 : 1);
      expect(onFocusFind).toHaveBeenCalledTimes(focusesFind ? 1 : 0);
      cleanup();
    }
  });

  it("drops the message once the search changes", () => {
    const props = { matchTotal: 0, removing: false, onRun: () => {}, onFocusFind: () => {} };
    const { rerender } = render(<ReplaceRun searchQuery="" matchCount={0} targetCount={0} {...props} />);
    fireEvent.click(screen.getByRole("button"));
    expect(document.querySelector("[data-error]")).not.toBeNull();
    rerender(<ReplaceRun searchQuery="s" matchCount={0} targetCount={0} {...props} />);
    expect(document.querySelector("[data-error]")).toBeNull();
  });
});
