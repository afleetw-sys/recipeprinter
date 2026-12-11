// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { accessFor, OWNS_NOTHING, type Ownership, type Place } from "@/lib/access/plans";
import { STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import { useStudioGate, type StudioTool } from "./studioGate";

/**
 * The print page's one Studio gate. The money rules: with the flag off every
 * book tool works exactly as before launch; once live a new unbought book
 * opens the Studio dialog instead, while a bought book, a grandfathered book
 * (made before launch, D2) and a Studio member are never stopped.
 */
const TOOLS: StudioTool[] = ["cover", "chapters", "layout"];
const pro: Ownership = { plans: new Set(["pro"]), ownsTheme: () => false };
const studio: Ownership = { plans: new Set(["studio"]), ownsTheme: () => false };
const newBook: Place = { kind: "book", bought: false, grandfathered: false };
const oldBook: Place = { kind: "book", bought: false, grandfathered: true };
const boughtBook: Place = { kind: "book", bought: true };

function gate(owned: Ownership, place: Place, studioLive: boolean, cookbookMode = true) {
  const openUpgrade = vi.fn();
  const { result } = renderHook(() => useStudioGate());
  result.current.bind({
    access: accessFor(owned, place, studioLive),
    cookbookMode,
    openUpgrade,
    bookId: null,
    book: { designed: true, marked: true, mark: vi.fn() },
    cookPilotUser: null,
    customerInfo: null,
    closeDialog: vi.fn(),
    showErrorToast: vi.fn(),
  });
  return { ask: result.current.ask, openUpgrade };
}

describe("useStudioGate", () => {
  test("with Studio not live, every book tool is allowed for everyone, in every book", () => {
    for (const owned of [OWNS_NOTHING, pro, studio]) {
      for (const place of [newBook, oldBook, boughtBook]) {
        const { ask, openUpgrade } = gate(owned, place, false);
        for (const tool of TOOLS) expect(ask(tool)).toBe(true);
        expect(openUpgrade).not.toHaveBeenCalled();
      }
    }
  });

  test("live: a new unbought book opens Studio's dialog on that tool, for Free and Pro alike", () => {
    for (const owned of [OWNS_NOTHING, pro]) {
      for (const tool of TOOLS) {
        const { ask, openUpgrade } = gate(owned, newBook, true);
        expect(ask(tool)).toBe(false);
        expect(openUpgrade).toHaveBeenCalledWith(STUDIO_TRIGGERS[tool]);
      }
    }
  });

  test("live: nobody loses a book tool they had before launch", () => {
    const keeps: [Ownership, Place][] = [
      [OWNS_NOTHING, oldBook],
      [pro, oldBook],
      [OWNS_NOTHING, boughtBook],
      [pro, boughtBook],
      [studio, newBook],
      [studio, oldBook],
    ];
    for (const [owned, place] of keeps) {
      const { ask, openUpgrade } = gate(owned, place, true);
      for (const tool of TOOLS) expect(ask(tool)).toBe(true);
      expect(openUpgrade).not.toHaveBeenCalled();
    }
  });

  test("recipe cards never ask", () => {
    const { ask } = gate(OWNS_NOTHING, newBook, true, false);
    for (const tool of TOOLS) expect(ask(tool)).toBe(true);
  });
});
