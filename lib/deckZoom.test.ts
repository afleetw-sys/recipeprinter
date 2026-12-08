import { describe, expect, it } from "vitest";
import {
  TEXT_BAR_MAX_SCALE,
  TOUCH_ZOOM_RANGE,
  pageOverflowsDeck,
  textBarScale,
  zoomFromPinch,
  zoomFromWheel,
} from "./deckZoom";

const RANGE = { min: 0.25, max: 4 };

describe("zoomFromWheel", () => {
  it("pinching open zooms in, pinching closed zooms out", () => {
    expect(zoomFromWheel(1, -10, RANGE)).toBeGreaterThan(1);
    expect(zoomFromWheel(1, 10, RANGE)).toBeLessThan(1);
  });

  it("moves by the same proportion at every zoom level", () => {
    const lo = zoomFromWheel(0.5, -10, RANGE) / 0.5;
    const hi = zoomFromWheel(2, -10, RANGE) / 2;
    expect(lo).toBeCloseTo(hi, 10);
  });

  it("is continuous: two nearby deltas give two different values", () => {
    // The old code rounded to whole percents, so deltas this close collapsed
    // onto the same zoom and the gesture felt stepped.
    const a = zoomFromWheel(1, -1, RANGE);
    const b = zoomFromWheel(1, -1.4, RANGE);
    expect(a).not.toBe(b);
    expect(Math.abs(a - b)).toBeLessThan(0.01);
  });

  it("does not round to whole percents", () => {
    const z = zoomFromWheel(1, -1, RANGE);
    expect(z * 100).not.toBe(Math.round(z * 100));
  });

  it("clamps to the range at both ends", () => {
    expect(zoomFromWheel(3.9, -1000, RANGE)).toBe(RANGE.max);
    expect(zoomFromWheel(0.3, 1000, RANGE)).toBe(RANGE.min);
  });

  it("leaves the zoom alone when a delta would send it non-finite", () => {
    expect(zoomFromWheel(1, -Infinity, RANGE)).toBe(1);
    expect(zoomFromWheel(1, Number.NaN, RANGE)).toBe(1);
  });

  it("accumulates to the same place whether the fingers moved in one push or several", () => {
    const once = zoomFromWheel(1, -30, RANGE);
    let step = 1;
    for (let i = 0; i < 30; i++) step = zoomFromWheel(step, -1, RANGE);
    expect(step).toBeCloseTo(once, 10);
  });
});

describe("textBarScale", () => {
  it("leaves the bar exactly as it is at fit", () => {
    expect(textBarScale(1)).toBe(1);
  });

  it("gains a little at every step, so it is never receding", () => {
    const steps = [1.25, 1.5, 1.75, 2].map(textBarScale);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
  });

  it("grows far more slowly than the card, so it never becomes a slab over the recipe", () => {
    expect(textBarScale(2)).toBeLessThan(1.5);
  });

  it("stops growing at its cap, however far the deck zooms", () => {
    expect(textBarScale(10)).toBe(TEXT_BAR_MAX_SCALE);
    expect(textBarScale(100)).toBe(TEXT_BAR_MAX_SCALE);
  });

  it("never shrinks below the size it is at fit", () => {
    expect(textBarScale(0.5)).toBe(1);
    expect(textBarScale(0.75)).toBe(1);
  });

  it("holds still for a zoom that is not a number", () => {
    expect(textBarScale(Number.NaN)).toBe(1);
    expect(textBarScale(Infinity)).toBe(1);
  });
});

describe("zoomFromPinch", () => {
  it("fingers moving apart zoom in, together zoom out", () => {
    expect(zoomFromPinch(1, 100, 200, TOUCH_ZOOM_RANGE)).toBeCloseTo(2, 10);
    expect(zoomFromPinch(2, 100, 50, TOUCH_ZOOM_RANGE)).toBeCloseTo(1, 10);
  });

  it("returns to where it started when the fingers do", () => {
    expect(zoomFromPinch(1.7, 120, 120, TOUCH_ZOOM_RANGE)).toBeCloseTo(1.7, 10);
  });

  it("stays inside the range", () => {
    expect(zoomFromPinch(1, 100, 10_000, TOUCH_ZOOM_RANGE)).toBe(TOUCH_ZOOM_RANGE.max);
    expect(zoomFromPinch(1, 100, 1, TOUCH_ZOOM_RANGE)).toBe(TOUCH_ZOOM_RANGE.min);
  });

  it("leaves the zoom alone for a degenerate start or a non-finite distance", () => {
    expect(zoomFromPinch(1.5, 0, 100, TOUCH_ZOOM_RANGE)).toBe(1.5);
    expect(zoomFromPinch(1.5, 100, Number.NaN, TOUCH_ZOOM_RANGE)).toBe(1.5);
  });
});

/**
 * Pinch-zoomed until the page was a few pixels wider than the room for it, a
 * phone's deck switched free scroll on and off every frame for as long as it
 * sat there: 5,286 "ResizeObserver loop" errors in 90 seconds in one recording
 * (Google app on an iPhone, 2026-12-08). Leaving free scroll was judged against
 * a looser line than entering it, so a page between the two lines left as soon
 * as it arrived and came straight back.
 *
 * The rule: one line, the same both ways. Every page size across the boundary,
 * on both axes, gets one answer, and an exact fit (100%) is never free scroll.
 */
describe("pageOverflowsDeck", () => {
  it("is free scroll exactly when the page is past the room, on either axis", () => {
    const room = { width: 366, height: 432 };
    for (const axis of ["width", "height"] as const) {
      for (let delta = -40; delta <= 40; delta += 0.25) {
        const page = { width: room.width - 100, height: room.height - 100 };
        page[axis] = room[axis] + delta;
        expect(pageOverflowsDeck(page, room), `${axis} ${delta}px over`).toBe(delta > 1);
      }
    }
  });
});
