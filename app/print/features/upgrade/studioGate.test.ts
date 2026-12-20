// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { accessFor, OWNS_NOTHING, type Ownership, type Place } from "@/lib/access/plans";
import { STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import { useStudioGate, type StudioTool } from "./studioGate";

/**
 * The print page's one Studio gate. The money rules: a new unbought book
 * opens the Studio dialog, while a bought book, a grandfathered book (made
 * before launch, D2) and a Studio member are never stopped.
 */
const TOOLS: StudioTool[] = ["cover", "chapters", "layout"];
const pro: Ownership = { plans: new Set(["pro"]), ownsTheme: () => false };
const studio: Ownership = { plans: new Set(["studio"]), ownsTheme: () => false };
const newBook: Place = { kind: "book", bought: false, grandfathered: false };
const oldBook: Place = { kind: "book", bought: false, grandfathered: true };
const boughtBook: Place = { kind: "book", bought: true };

function gate(owned: Ownership, place: Place, cookbookMode = true) {
  const openUpgrade = vi.fn();
  const { result } = renderHook(() => useStudioGate());
  result.current.bind({
    access: accessFor(owned, place),
    cookbookMode,
    openUpgrade,
    bookId: null,
    cookPilotUser: null,
    customerInfo: null,
    closeDialog: vi.fn(),
    showErrorToast: vi.fn(),
  });
  return { ask: result.current.ask, openUpgrade };
}

describe("useStudioGate", () => {
  test("a new unbought book opens Studio's dialog on that tool, for Free and Pro alike", () => {
    for (const owned of [OWNS_NOTHING, pro]) {
      for (const tool of TOOLS) {
        const { ask, openUpgrade } = gate(owned, newBook);
        expect(ask(tool)).toBe(false);
        expect(openUpgrade).toHaveBeenCalledWith(STUDIO_TRIGGERS[tool]);
      }
    }
  });

  test("nobody loses a book tool they had before launch", () => {
    const keeps: [Ownership, Place][] = [
      [OWNS_NOTHING, oldBook],
      [pro, oldBook],
      [OWNS_NOTHING, boughtBook],
      [pro, boughtBook],
      [studio, newBook],
      [studio, oldBook],
    ];
    for (const [owned, place] of keeps) {
      const { ask, openUpgrade } = gate(owned, place);
      for (const tool of TOOLS) expect(ask(tool)).toBe(true);
      expect(openUpgrade).not.toHaveBeenCalled();
    }
  });

  test("refuses every tool until the page has bound its access, and opens nothing", () => {
    const { result } = renderHook(() => useStudioGate());
    for (const tool of TOOLS) {
      expect(result.current.ask(tool)).toBe(false);
      expect(result.current.gate.has(tool)).toBe(false);
    }
  });

  test("recipe cards never ask", () => {
    const { ask } = gate(OWNS_NOTHING, newBook, false);
    for (const tool of TOOLS) expect(ask(tool)).toBe(true);
  });
});
