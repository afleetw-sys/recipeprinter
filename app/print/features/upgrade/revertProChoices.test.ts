import { describe, expect, it, vi } from "vitest";
import { revertProChoices } from "@/app/print/features/upgrade/revertProChoices";
import type { ProjectMeta } from "@/lib/project";

/* "Go back to free" puts back a recipe's own layout off Auto, since that's
 * Pro the way the book's layout is (2026-12-21), and Undo puts it back. */
describe("revertProChoices: a recipe's own layout", () => {
  it("clears only own layouts off Auto, and Undo restores them", () => {
    const setItemPlacement = vi.fn();
    const showToast = vi.fn();
    revertProChoices({
      template: "document",
      cardSize: "letter",
      themeLooks: {},
      locks: { themeLocked: false, cardSizeLocked: false, fontScaleLocked: true },
      meta: { itemPlacements: { r1: { layout: "side" }, r2: { layout: "auto" }, r3: { showPhoto: true } } } as unknown as ProjectMeta,
      setElementStyle: vi.fn(),
      setItemPlacement,
      pickTemplate: vi.fn(),
      setCardSize: vi.fn(),
      setThemeLooks: vi.fn(),
      trigger: "print_button",
      close: vi.fn(),
      showToast,
    });
    expect(setItemPlacement.mock.calls).toEqual([["r1", { layout: undefined }]]);

    setItemPlacement.mockClear();
    showToast.mock.calls[0][1].run();
    expect(setItemPlacement.mock.calls).toEqual([["r1", { layout: "side" }]]);
  });

  it("leaves them when customizing isn't what's locked", () => {
    const setItemPlacement = vi.fn();
    revertProChoices({
      template: "heirloom",
      cardSize: "letter",
      themeLooks: {},
      locks: { themeLocked: true, cardSizeLocked: false, fontScaleLocked: false },
      meta: { itemPlacements: { r1: { layout: "stacked" } } } as unknown as ProjectMeta,
      setElementStyle: vi.fn(),
      setItemPlacement,
      pickTemplate: vi.fn(),
      setCardSize: vi.fn(),
      setThemeLooks: vi.fn(),
      trigger: "print_button",
      close: vi.fn(),
      showToast: vi.fn(),
    });
    expect(setItemPlacement).not.toHaveBeenCalled();
  });
});
