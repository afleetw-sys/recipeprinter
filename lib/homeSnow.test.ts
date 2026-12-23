import { describe, expect, it } from "vitest";
import { blowFlake, capGust, HOME_SNOW_ENDS_AT_MS, homeSnowLive, isStill, type Drift, type Gust } from "./homeSnow";

describe("homepage snow", () => {
  it("runs through December 28 in Eastern time and stops at midnight", () => {
    expect(new Date(HOME_SNOW_ENDS_AT_MS).toISOString()).toBe(new Date("2026-12-29T00:00:00-05:00").toISOString());
    expect(homeSnowLive(HOME_SNOW_ENDS_AT_MS - 1)).toBe(true);
    expect(homeSnowLive(HOME_SNOW_ENDS_AT_MS)).toBe(false);
  });

  it("blows flakes the way the mouse went, nearest most, and lets them settle", () => {
    const blow = (from: Drift, gust: Gust, distance: number, frames: number) => {
      let drift = from;
      for (let i = 0; i < frames; i++) drift = blowFlake(drift, gust, distance, 1 / 60, 30);
      return drift;
    };
    const rest = { x: 0, y: 0, vx: 0, vy: 0 };
    const near = blow(rest, { x: 1, y: -0.5 }, 20, 20);
    const far = blow(rest, { x: 1, y: -0.5 }, 300, 20);
    expect(near.x).toBeGreaterThan(far.x);
    expect(far.x).toBeGreaterThan(0);
    expect(near.y).toBeLessThan(0);
    expect(isStill(near)).toBe(false);
    expect(isStill(blow(near, { x: 0, y: 0 }, 20, 60 * 12))).toBe(true);
  });

  it("never stops a flake falling, whichever way the mouse goes", () => {
    const fall = 30;
    for (const y of [-2, 2]) {
      let drift: Drift = { x: 0, y: 0, vx: 0, vy: 0 };
      for (let i = 0; i < 60 * 8; i++) {
        drift = blowFlake(drift, { x: 0, y: i < 30 ? y : 0 }, 0, 1 / 60, fall);
        expect(fall + drift.vy).toBeGreaterThanOrEqual(fall * 0.7 - 1e-9);
      }
    }
  });

  it("caps a violent flick without changing its direction", () => {
    const gust = capGust({ x: -30, y: 40 });
    expect(Math.hypot(gust.x, gust.y)).toBeCloseTo(2);
    expect(gust.y / gust.x).toBeCloseTo(-40 / 30);
  });
});
