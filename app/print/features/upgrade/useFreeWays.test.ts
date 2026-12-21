// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import type { ProUpgradeCopy } from "@/lib/proUpgradeCopy";
import { useFreeWays } from "./useFreeWays";

// The page's stores, as far as these dialogs read them: an empty job.
vi.mock("@/app/print/state/stores", () => ({
  usePrintJobStore: () => ({ items: [] }),
  useChangeRecipeTipStore: () => ({ pressed: () => {} }),
  usePageDialogsStore: () => ({ setCookbookInsteadOpen: () => {} }),
}));
vi.mock("@/lib/analytics", () => ({ track: () => {} }));

/**
 * Which Studio dialogs also sell the open book once (lib/access/plans
 * downloadOffer "book_or_studio"), and what buying it there does: from
 * Download, buy and download; from a design tool, buy and stay on the book, so
 * the tool works next (Amelia, 2026-12-18: cooks who started a cookbook before
 * Studio, through January 31).
 */
const LOCK_COPY = { title: "lock" } as ProUpgradeCopy;

function ways(trigger: string, { bookOrStudio = true, startedThisBook = false } = {}) {
  const buyThisBook = vi.fn();
  const keepThisBook = vi.fn();
  const { result } = renderHook(() =>
    useFreeWays({
      changeRecipeRef: { current: () => {} },
      trigger,
      copyFor: () => LOCK_COPY,
      revertToFree: vi.fn(),
      setShowProUpgradeDialog: vi.fn(),
      swapRecipe: vi.fn(),
      tryAnotherImportWay: vi.fn(),
      printOneOnItsOwn: vi.fn(async () => {}),
      activeRecipeId: null,
      imageLimitFailedIdRef: { current: null },
      signedIn: true,
      jobSaved: true,
      cookbookMode: true,
      bookOrStudio,
      startedThisBook,
      bookPrice: "$19.99",
      buyThisBook,
      keepThisBook,
    }),
  );
  return { ...result.current, buyThisBook, keepThisBook };
}

describe("useFreeWays: buying the book once from a Studio dialog", () => {
  const TOOLS = [STUDIO_TRIGGERS.cover, STUDIO_TRIGGERS.chapters, STUDIO_TRIGGERS.layout];

  test("every design tool's dialog sells the book, and buying it stays on the book", () => {
    for (const trigger of TOOLS) {
      const { proUpgradeDialogCopy, takeFreeWay, buyThisBook, keepThisBook } = ways(trigger);
      expect(proUpgradeDialogCopy.bookOnce).toEqual({ price: "$19.99", until: "January 31" });
      expect(proUpgradeDialogCopy.freeWay?.kind).toBe("buy_book");
      takeFreeWay(proUpgradeDialogCopy.freeWay!);
      expect(keepThisBook).toHaveBeenCalledTimes(1);
      expect(buyThisBook).not.toHaveBeenCalled();
    }
  });

  test("Download's dialog sells the book, and buying it downloads", () => {
    const { proUpgradeDialogCopy, takeFreeWay, buyThisBook, keepThisBook } = ways(STUDIO_TRIGGERS.download);
    expect(proUpgradeDialogCopy.bookOnce).toEqual({ price: "$19.99", until: "January 31" });
    takeFreeWay(proUpgradeDialogCopy.freeWay!);
    expect(buyThisBook).toHaveBeenCalledTimes(1);
    expect(keepThisBook).not.toHaveBeenCalled();
  });

  test("a book that can't be bought once gets Studio's own dialog everywhere", () => {
    for (const trigger of [...TOOLS, STUDIO_TRIGGERS.download]) {
      expect(ways(trigger, { bookOrStudio: false }).proUpgradeDialogCopy).toBe(LOCK_COPY);
    }
  });

  test("Studio's general and large-book dialogs never sell the book", () => {
    for (const trigger of [STUDIO_TRIGGERS.general, STUDIO_TRIGGERS.largeBook]) {
      expect(ways(trigger).proUpgradeDialogCopy).toBe(LOCK_COPY);
    }
  });

  test("says which book was started before Studio: this one, or another", () => {
    const thisOne = ways(STUDIO_TRIGGERS.download, { startedThisBook: true }).proUpgradeDialogCopy.body;
    const another = ways(STUDIO_TRIGGERS.cover, { startedThisBook: false }).proUpgradeDialogCopy.body;
    expect(thisOne).not.toBe(another);
  });
});
