// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TOAST_DURATION_MS, useToast } from "@/lib/useToast";

/* A toast's action (Undo, Upgrade) is part of the toast, set in the same call
 * as its message. It used to be held in separate page state and matched to
 * the toast by its words (`startsWith("Deleted ")`, `endsWith("part of
 * Pro.")`), so a copy edit would have silently lost Undo, and an action could
 * outlive or miss its message (A-12). */
describe("useToast: an action lives and dies with its message", () => {
  const action = (label: string) => ({ label, run: vi.fn() });

  it("shows the action with its message, keeps it through a tone change, and drops it with any other message", () => {
    const { result } = renderHook(() => useToast());
    const undo = action("Undo");
    act(() => result.current.showToast("Deleted 2 lines", undo));
    expect(result.current.toastAction).toBe(undo);
    act(() => result.current.setToastTone("info"));
    expect(result.current.toastAction).toBe(undo);

    for (const next of [
      () => result.current.showToast("Saved"),
      () => result.current.showErrorToast("Couldn't save"),
      () => result.current.setToastMessage("Something else"),
      () => result.current.setToastMessage("Deleted 2 lines"),
      () => result.current.clearToast(),
    ]) {
      act(() => result.current.showToast("Deleted 2 lines", undo));
      act(next);
      expect(result.current.toastAction).toBeNull();
    }
  });

  it("goes when the toast times out", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useToast());
    act(() => result.current.showErrorToast("Adding more than one recipe at a time is part of Pro.", action("Upgrade")));
    expect(result.current.toastTone).toBe("error");
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS + 1));
    expect(result.current.toastMessage).toBeNull();
    expect(result.current.toastAction).toBeNull();
    vi.useRealTimers();
  });
});
