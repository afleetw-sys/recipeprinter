"use client";

import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import { IconButton } from "@/components/Controls";
import { ICON_SIZE, SnowflakeIcon } from "@/components/icons";
import {
  blowFlake,
  capGust,
  homeSnowState,
  isStill,
  setHomeSnow,
  subscribeHomeSnow,
  type Drift,
  type Gust,
  type HomeSnowState,
} from "@/lib/homeSnow";

const FLAKE_COUNT = 36;

/** An even spread from 0 to 1, for how the flakes sit across the page. */
const spread = (i: number, step: number) => ((i + 1) * step) % 1;

/**
 * A random-looking number from 0 to 1, the same on every visit. Heights and
 * speeds use this, not `spread`: evenly stepped ones fall in step and the
 * flakes line up in rows. Seeds 19 and 11 were the least lined-up of 1,560
 * pairs over ten minutes of falling.
 */
const random = (i: number, seed: number) => {
  const v = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * One snowflake as an SVG path in a 24-unit box: six arms, each with one pair
 * of little branches, and optionally a hexagon round the middle. No more detail
 * than that: at this size anything finer fills in and looks like a blob, and
 * bare arms look like an asterisk.
 */
function flakePath({ branchAt, branch, hexagon = 0 }: { branchAt: number; branch: number; hexagon?: number }): string {
  let d = "";
  for (let arm = 0; arm < 6; arm++) {
    const point = (out: number, side: number, turn = (arm * Math.PI) / 3) => {
      const x = 12 + out * Math.sin(turn) + side * Math.cos(turn);
      const y = 12 - out * Math.cos(turn) + side * Math.sin(turn);
      return `${x.toFixed(1)} ${y.toFixed(1)}`;
    };
    d += `M${point(hexagon, 0)}L${point(11.5, 0)}`;
    d += `M${point(branchAt + branch, -branch)}L${point(branchAt, 0)}L${point(branchAt + branch, branch)}`;
    if (hexagon) d += `M${point(hexagon, 0)}L${point(hexagon, 0, ((arm + 1) * Math.PI) / 3)}`;
  }
  return d;
}

const SHAPES = [
  flakePath({ branchAt: 7, branch: 2.8 }),
  flakePath({ branchAt: 5, branch: 3.2 }),
  flakePath({ branchAt: 8, branch: 2.4, hexagon: 4.5 }),
];

const FLAKES = Array.from({ length: FLAKE_COUNT }, (_, i) => {
  const near = random(i, 19);
  const fall = 38 - near * 20;
  return {
    left: `${(spread(i, 0.618) * 100).toFixed(1)}%`,
    "--size": `${(11 + near * 5).toFixed(1)}px`,
    "--fade": (0.35 + near * 0.25).toFixed(2),
    "--fall": `${fall.toFixed(1)}s`,
    // Negative, so the snow is already falling when it fades in.
    "--delay": `${(-random(i, 11) * fall).toFixed(1)}s`,
    "--sway": `${(8 + spread(i, 0.3247) * 16).toFixed(0)}px`,
    "--tilt": `${(spread(i, 0.8191) * 60).toFixed(0)}deg`,
    "--sway-time": `${(5 + spread(i, 0.5698) * 4).toFixed(1)}s`,
  } as CSSProperties;
});

/** Moving the mouse blows the flakes near it. Runs only while something is
 *  still drifting, so a still mouse costs nothing. Returns the clean-up. */
function followMouseWind(flakes: HTMLElement[]): () => void {
  const drifts: Drift[] = flakes.map(() => ({ x: 0, y: 0, vx: 0, vy: 0 }));
  const fallSeconds = flakes.map((flake) => parseFloat(flake.style.getPropertyValue("--fall")));
  let gust: Gust = { x: 0, y: 0 };
  let mouse = { x: 0, y: 0, at: -Infinity };
  let frame = 0;
  let last = 0;

  const tick = (now: number) => {
    const seconds = Math.min(Math.max(now - last, 0), 50) / 1000;
    last = now;
    // Every position is read before anything is moved, so layout runs once.
    const boxes = flakes.map((flake) => flake.firstElementChild!.getBoundingClientRect());
    let moving = Math.hypot(gust.x, gust.y) > 0.01;
    flakes.forEach((flake, i) => {
      const box = boxes[i];
      const distance = Math.hypot(box.x + box.width / 2 - mouse.x, box.y + box.height / 2 - mouse.y);
      drifts[i] = blowFlake(drifts[i], gust, distance, seconds, window.innerHeight / fallSeconds[i]);
      if (!isStill(drifts[i])) moving = true;
      flake.style.transform = `translate(${drifts[i].x.toFixed(1)}px, ${drifts[i].y.toFixed(1)}px)`;
    });
    const fade = Math.exp(-seconds / 0.25);
    gust = { x: gust.x * fade, y: gust.y * fade };
    frame = moving ? requestAnimationFrame(tick) : 0;
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    const elapsed = event.timeStamp - mouse.at;
    // After a pause (or coming back into the window) the jump isn't a gust.
    if (elapsed > 0 && elapsed < 100) {
      const speed = capGust({ x: (event.clientX - mouse.x) / elapsed, y: (event.clientY - mouse.y) / elapsed });
      gust = { x: gust.x * 0.7 + speed.x * 0.3, y: gust.y * 0.7 + speed.y * 0.3 };
    }
    mouse = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  return () => {
    window.removeEventListener("pointermove", onMove);
    cancelAnimationFrame(frame);
  };
}

/**
 * Snow falls behind a clear header until the page's content reaches it, then
 * the header is solid again so nothing shows through (`data-snow-clear-header`
 * in globals.css). Returns the clean-up.
 */
function clearHeaderAtTop(): () => void {
  const root = document.documentElement;
  const header = document.querySelector(".rp-site-header");
  const content = document.getElementById("rp-main");
  const update = () => {
    if (!header || !content) return;
    const clear = content.getBoundingClientRect().top >= header.getBoundingClientRect().bottom - 8;
    root.toggleAttribute("data-snow-clear-header", clear);
  };
  update();
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  return () => {
    window.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    root.removeAttribute("data-snow-clear-header");
  };
}

const serverState = (): HomeSnowState => "unavailable";
const useHomeSnow = () => useSyncExternalStore(subscribeHomeSnow, homeSnowState, serverState);

/** The header's button for the snow, beside the account. Gone when there is no
 *  snow to turn on (`HomeSnowState`). */
export function HomeSnowToggle() {
  const state = useHomeSnow();
  if (state === "unavailable") return null;
  const on = state === "on";
  const label = on ? "Turn off the snow" : "Turn on the snow";
  return (
    <IconButton
      // Softer than the account beside it: a snowflake has so many lines that
      // in the same ink it reads as the darker of the two.
      className="rp-snow-toggle h-8 w-8 bg-transparent text-ink-soft"
      aria-label={label}
      title={label}
      onClick={() => setHomeSnow(!on)}
    >
      <SnowflakeIcon size={ICON_SIZE.md} off={!on} />
    </IconButton>
  );
}

/**
 * A few small snowflakes drifting down behind the homepage, never over its words or
 * buttons (`.rp-home-snow` in globals.css). Decided in the browser, not the
 * page's HTML, so a page built before the end date still stops on time.
 */
export function HomeSnow() {
  const snowing = useHomeSnow() === "on";
  const snow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!snowing || !snow.current) return;
    const stopWind = followMouseWind(Array.from(snow.current.children) as HTMLElement[]);
    const stopHeader = clearHeaderAtTop();
    return () => {
      stopWind();
      stopHeader();
    };
  }, [snowing]);
  if (!snowing) return null;
  return (
    <div ref={snow} className="rp-home-snow no-print" aria-hidden>
      {FLAKES.map((style, i) => (
        <span key={i} style={style}>
          <i>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
              <path d={SHAPES[i % SHAPES.length]} />
            </svg>
          </i>
        </span>
      ))}
    </div>
  );
}
