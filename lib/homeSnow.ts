/**
 * The homepage's light snowfall (components/HomeSnow.tsx), Christmas 2026
 * (Amelia, 2026-12-22: "for the next week or so"). It ends by itself.
 */

/** Midnight Eastern as Dec 28, 2026 turns into Dec 29, end exclusive. */
export const HOME_SNOW_ENDS_AT_MS = Date.UTC(2026, 11, 29, 5, 0, 0);

export function homeSnowLive(nowMs: number = Date.now()): boolean {
  return nowMs < HOME_SNOW_ENDS_AT_MS;
}

/** How far the wind has carried a flake off its path (px), and how fast (px/s). */
export type Drift = { x: number; y: number; vx: number; vy: number };

/** Mouse speed in px/ms, already capped by `capGust`. */
export type Gust = { x: number; y: number };

const WIND_REACH_PX = 260;
const WIND_PUSH = 420;
/** Pull back to the flake's own path, and the drag that stops it overshooting. */
const PULL = 1.5;
const DRAG = 2.5;
const MAX_GUST = 2;

export function capGust({ x, y }: Gust): Gust {
  const speed = Math.hypot(x, y);
  return speed > MAX_GUST ? { x: (x / speed) * MAX_GUST, y: (y / speed) * MAX_GUST } : { x, y };
}

/** The most of its fall the wind may take away. A gust upwards, or the easing
 *  back after a push down, slows a flake but never stops or lifts it. */
const MAX_LIFT = 0.3;

/** One frame of wind: strongest beside the mouse, then the flake eases back.
 *  `fallPxPerSecond` is how fast the flake is falling by itself. */
export function blowFlake(d: Drift, gust: Gust, distancePx: number, seconds: number, fallPxPerSecond: number): Drift {
  const push = WIND_PUSH * Math.exp(-((distancePx / WIND_REACH_PX) ** 2));
  const vx = d.vx + (gust.x * push - PULL * d.x - DRAG * d.vx) * seconds;
  const vy = Math.max(
    d.vy + (gust.y * push - PULL * d.y - DRAG * d.vy) * seconds,
    -MAX_LIFT * fallPxPerSecond,
  );
  return { x: d.x + vx * seconds, y: d.y + vy * seconds, vx, vy };
}

export function isStill(d: Drift): boolean {
  return Math.abs(d.x) + Math.abs(d.y) < 0.2 && Math.abs(d.vx) + Math.abs(d.vy) < 0.5;
}

/**
 * Whether it is snowing, shared by the snow and the header's button for it.
 * "unavailable" is before the page is live in the browser, after the end date,
 * and for anyone who asks their device for less motion: no snow, no button.
 */
export type HomeSnowState = "on" | "off" | "unavailable";

/** Kept only while turned off. */
export const HOME_SNOW_OFF_KEY = "rp-home-snow-off";

const listeners = new Set<() => void>();
/** Holds the choice for this visit where storage is blocked. */
let chosen: boolean | null = null;

export function homeSnowState(): HomeSnowState {
  if (!homeSnowLive()) return "unavailable";
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "unavailable";
  if (chosen === null) {
    try {
      chosen = window.localStorage.getItem(HOME_SNOW_OFF_KEY) === null;
    } catch {
      chosen = true;
    }
  }
  return chosen ? "on" : "off";
}

export function setHomeSnow(on: boolean): void {
  chosen = on;
  try {
    if (on) window.localStorage.removeItem(HOME_SNOW_OFF_KEY);
    else window.localStorage.setItem(HOME_SNOW_OFF_KEY, "1");
  } catch {
    // Storage is blocked: the choice lasts until the page is left.
  }
  listeners.forEach((listener) => listener());
}

export function subscribeHomeSnow(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
