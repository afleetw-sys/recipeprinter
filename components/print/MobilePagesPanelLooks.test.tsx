// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import type { NavItem, PageSheet } from "@/lib/usePrintSheets";

// Each thumbnail's props, as the page renderer receives them.
const drawn: Array<Record<string, unknown>> = [];
vi.mock("@/components/print/ScaledPage", () => ({
  ScaledPage: (props: Record<string, unknown>) => {
    drawn.push(props);
    return null;
  },
}));

import { MobilePagesPanel } from "@/components/print/MobilePagesPanel";

beforeEach(() => {
  drawn.length = 0;
  vi.useFakeTimers();
  window.matchMedia ??= ((query: string) =>
    ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("phone Pages thumbnails", () => {
  // A dedication's text made smaller still showed at full size in the phone's
  // Pages view: its thumbnails were drawn without the book's own sizes, so
  // they didn't look like the pages. Every look the deck draws a page with
  // has to reach the thumbnail too, not only the one that was reported.
  it("draws each page with the same looks the deck uses", () => {
    const looks = {
      pageLooks: { "cover:dedication": { elements: { body: { textSize: 0.7 } } } },
      sampleLines: true,
      photoScale: 0.8,
    };
    const sheet = { id: "s1", slots: [{ kind: "recipe" }], backGroupNeeded: false } as unknown as PageSheet;
    const nav = { kind: "recipe", recipeId: "r1", sheetIndex: 0, slotIndex: 0, label: "Soup" } as unknown as NavItem;
    const noop = () => {};
    const props = {
      open: true,
      onClose: noop,
      navItems: [nav],
      sheets: [sheet],
      sections: [],
      currentNavIndex: 0,
      onGoToPage: noop,
      cardSize: "letter",
      previewCardSize: "letter",
      template: "classic",
      fontScale: 1,
      doubleSided: false,
      showDescription: true,
      cookbookMode: false,
      missingBookPages: [],
      onAddBookPage: noop,
      sectionOfNav: () => null,
      itemIdsForSection: () => [],
      onRenameChapter: noop,
      onMoveRecipes: noop,
      onNewChapterFrom: noop,
      onDeleteRecipes: noop,
      onReorderRecipe: noop,
      onAddChapter: noop,
      onAddBlankPage: noop,
      onAddToChapter: noop,
      onAddRecipe: noop,
      onReorderChapter: noop,
      onDeleteChapter: noop,
      ...looks,
    } as unknown as ComponentProps<typeof MobilePagesPanel>;

    render(<MobilePagesPanel {...props} />);
    // Thumbnails draw once the sheet has finished opening.
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(drawn.length).toBeGreaterThan(0);
    for (const thumb of drawn) {
      for (const [look, value] of Object.entries(looks)) {
        expect(thumb[look], look).toEqual(value);
      }
    }
  });
});
