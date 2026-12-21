// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { selectionRect } from "@/lib/lineSelection";

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  window.getSelection()?.removeAllRanges();
});

describe("selectionRect", () => {
  /**
   * The card keeps a hidden copy of its lines 9999px off screen to measure
   * columns against (`.recipe-card__section-groups--probe`), between the
   * ingredients and the steps. A drag from the steps up into the ingredients
   * takes it in, and the range's box then stretched thousands of pixels off
   * screen, so the selected-lines bar was pinned to the window's left edge,
   * over the page rail, far from the lines (found 2026-12-21).
   */
  test("anchors to the selected lines on the card, not to anything off it the range runs through", () => {
    document.body.innerHTML = `
      <article class="recipe-card">
        <p id="first">2 cups shredded chicken</p>
        <div class="probe"><p>hidden copy</p></div>
        <p id="last">Drizzle with ranch and enjoy!</p>
      </article>`;
    const card = document.querySelector(".recipe-card")!;
    vi.spyOn(card, "getBoundingClientRect").mockReturnValue(rect(480, 150, 520, 680));

    const range = document.createRange();
    range.setStart(document.getElementById("first")!.firstChild!, 0);
    range.setEnd(document.getElementById("last")!.firstChild!, 10);
    window.getSelection()!.addRange(range);

    const onCard = [rect(520, 260, 400, 12), rect(740, 400, 160, 12)];
    const offScreen = [rect(-5109, 128, 185, 68), rect(-5100, 128, 66, 9)];
    // Every way the range can be measured sees the probe, as a browser's does.
    // jsdom has no layout, so the range's measurements are given here.
    Object.assign(range, {
      getClientRects: () => [...onCard, ...offScreen] as unknown as DOMRectList,
      getBoundingClientRect: () => rect(-5109, 128, 6029, 284),
    });

    const anchor = selectionRect();
    expect(anchor).not.toBeNull();
    expect(anchor!.left).toBe(520);
    expect(anchor!.top).toBe(260);
    expect(anchor!.right).toBe(920);
    expect(anchor!.bottom).toBe(412);
  });

  test("no selection, no anchor", () => {
    expect(selectionRect()).toBeNull();
  });
});
