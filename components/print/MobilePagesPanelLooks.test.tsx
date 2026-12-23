// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import type { NavItem, PageSheet } from "@/lib/usePrintSheets";
import { COOKBOOK_PRESETS, presetCardDims } from "@/lib/cookbookPresets";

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
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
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
      pageLooks: {
        "cover:dedication": { elements: { body: { textSize: 0.7 } } },
      },
      sampleLines: true,
      photoScale: 0.8,
    };
    render(<MobilePagesPanel {...panelProps(looks)} />);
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

  // A cookbook's previews sat off to one side and lost their right edge: each
  // was drawn at the default book's size but scaled for a letter CARD, which
  // is a different size. Every format has to come out the format the book
  // is, filling its tile exactly, the way the deck draws it.
  it("draws a cookbook page in its own format, scaled to its tile", () => {
    // A phone's width: jsdom lays nothing out, so the grid would measure 0.
    const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(375);
    for (const preset of COOKBOOK_PRESETS) {
      drawn.length = 0;
      const { container, unmount } = render(
        <MobilePagesPanel
          {...panelProps({ cookbookMode: true, preset: preset.id })}
        />,
      );
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      const frame = container.querySelector<HTMLElement>(
        ".recipe-pages-view__frame",
      );
      const page = presetCardDims(preset);
      expect(drawn.length, preset.id).toBeGreaterThan(0);
      // The last draw: earlier ones came before the tile's width was measured.
      for (const thumb of drawn.slice(-1)) {
        expect(thumb.preset, preset.id).toBe(preset.id);
        // Drawn at this scale, the page exactly fills the tile inside its
        // 1px border, never running under it.
        expect(
          Math.abs(
            (thumb.scale as number) * page.h + 2 - parseFloat(frame!.style.height),
          ),
          preset.id,
        ).toBeLessThan(1);
      }
      unmount();
    }
    width.mockRestore();
  });
});

describe("phone Pages panel and Escape", () => {
  // Escape on the example cookbook dialog, opened from the Pages panel, also
  // closed the panel under it (2026-12-11). Any dialog over the panel takes
  // its own Escape; only an Escape nothing else handled closes the panel.
  it("closes on its own Escape, not on one a dialog over it handled", () => {
    const onClose = vi.fn();
    render(<MobilePagesPanel {...panelProps({ onClose })} />);
    const press = () => {
      act(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        vi.advanceTimersByTime(100);
      });
    };
    // A modal dialog (lib/useModalFocus) handles Escape on the document first.
    const dialog = (event: KeyboardEvent) => event.key === "Escape" && event.preventDefault();
    document.addEventListener("keydown", dialog);
    press();
    expect(onClose).not.toHaveBeenCalled();
    document.removeEventListener("keydown", dialog);
    press();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("dragging a recipe in Pages", () => {
  // On an iPad, a recipe dropped in the empty space after a chapter's last one
  // snapped back, twice in a row (2026-12-22 recording): only a drop on top
  // of another recipe counted. Space past the last recipe is the end of the
  // chapter, and a gap between two recipes is the spot between them.
  it("lands a drop in empty space where the space is", () => {
    // Five recipes, three to a row, 100x100 with 20 between: two end the
    // second row, and the third spot of that row is empty.
    const ids = ["r1", "r2", "r3", "r4", "r5"];
    const boxOf = (id: string) => {
      const at = ids.indexOf(id);
      return new DOMRect((at % 3) * 120, Math.floor(at / 3) * 120, 100, 100);
    };
    const rects = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const id = (this as HTMLElement).dataset?.dropRecipe;
      if (id) return boxOf(id);
      if (this.matches(".recipe-pages-view__group")) return new DOMRect(0, 0, 340, 250);
      return new DOMRect(0, 0, 340, 600);
    });
    const onReorderRecipe = vi.fn();
    const { container } = render(
      <MobilePagesPanel
        {...panelProps({
          cookbookMode: true,
          sections: [{ id: "all", title: "" }],
          sectionOfNav: () => "all",
          itemIdsForSection: () => ids,
          sheets: ids.map((id) => ({ id, slots: [{ kind: "recipe" }], backGroupNeeded: false })),
          navItems: ids.map((id, at) => ({ kind: "recipe", recipeId: id, sheetIndex: at, slotIndex: 0, label: id })),
          onReorderRecipe,
        })}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const tile = (id: string) => container.querySelector<HTMLElement>(`[data-drop-recipe="${id}"]`)!;
    const group = tile("r1").closest(".recipe-pages-view__group")!;
    const grid = tile("r1").closest("ol")!;
    const scroller = container.querySelector(".recipe-pages-view__scroll")!;
    const header = container.querySelector(".recipe-pages-view__head")!;
    const drag = (id: string, over: Element, x: number, y: number) => {
      onReorderRecipe.mockClear();
      document.elementFromPoint = () => over;
      const touch = (type: string, clientX: number, clientY: number) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, { touches: type === "touchend" ? [] : [{ clientX, clientY }] });
        act(() => {
          tile(id).dispatchEvent(event);
        });
      };
      const from = boxOf(id);
      touch("touchstart", from.x + 50, from.y + 50);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      touch("touchmove", x, y);
      touch("touchend", x, y);
      return onReorderRecipe.mock.calls;
    };

    // Past the last recipe: beside it, below its row, below the whole list.
    expect(drag("r1", grid, 290, 170), "beside the last").toEqual([["r1", "all", 4]]);
    expect(drag("r1", group, 30, 235), "below the last row").toEqual([["r1", "all", 4]]);
    expect(drag("r1", scroller, 30, 500), "below the list").toEqual([["r1", "all", 4]]);
    // Between r2 and r3: there, not at the end.
    expect(drag("r1", grid, 229, 50), "a gap between two").toEqual([["r1", "all", 1]]);
    // Already last, back on its own spot, or off the list: nothing moves.
    expect(drag("r5", grid, 290, 170), "the last one itself").toEqual([]);
    expect(drag("r4", tile("r4").closest("li")!, 50, 125), "its own spot").toEqual([]);
    expect(drag("r1", header, 30, 10), "off the list").toEqual([]);
    rects.mockRestore();
  });
});

function panelProps(extra: Record<string, unknown>) {
  const sheet = {
    id: "s1",
    slots: [{ kind: "recipe" }],
    backGroupNeeded: false,
  } as unknown as PageSheet;
  const nav = {
    kind: "recipe",
    recipeId: "r1",
    sheetIndex: 0,
    slotIndex: 0,
    label: "Soup",
  } as unknown as NavItem;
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
    ...extra,
  } as unknown as ComponentProps<typeof MobilePagesPanel>;
  return props;
}
