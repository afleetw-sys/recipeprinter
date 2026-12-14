"use client";

import { track } from "@/lib/analytics";

/**
 * How long customers really wait on /print, from their own devices
 * (docs/perf-audit-2026-12). Two events a visit, nothing per interaction:
 *
 * - `book_ready`: the book's first full layout, timed from when the page had
 *   the book to lay out. The wait that grows with a book's size.
 * - `book_session_performance`, once as the page is left: how many times the
 *   book was laid out again (a theme, text size or photo change), the slowest
 *   of those, and where the browser can say, the slowest interaction and the
 *   main-thread time lost to long tasks.
 *
 * Measurement only. Nothing here changes what the page does, and each piece
 * is skipped where a browser doesn't offer it.
 */

type Session = {
  recipes: number;
  cookbook: boolean;
  bookSince: number | null;
  readySent: boolean;
  relayoutSince: number | null;
  relayouts: number;
  slowestRelayoutMs: number;
  worstInteractionMs: number | null;
  slowInteractions: number;
  longTaskMs: number | null;
  /** Account saves that landed, and that failed (`project_save_failed` says
      why), so a failure count has the saves it is out of. */
  saves: number;
  saveFailures: number;
  started: number;
  /** Already summarized since the page was last in view. */
  sent: boolean;
};

let session: Session | null = null;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Time the page has been on screen. Every wait reported here is read off this
 * clock, which stands still while the page is hidden: a phone customer who
 * leaves for the photo picker mid-layout isn't waiting while they're away, and
 * counting it turned one-card re-layouts into minutes.
 */
let hiddenMs = 0;
let hiddenSince: number | null = null;

function onScreenNow(): number {
  return now() - hiddenMs - (hiddenSince !== null ? now() - hiddenSince : 0);
}

function noteVisibility(hidden: boolean): void {
  if (hidden) {
    hiddenSince ??= now();
  } else if (hiddenSince !== null) {
    hiddenMs += now() - hiddenSince;
    hiddenSince = null;
  }
}

function start(): Session {
  const s: Session = {
    recipes: 0,
    cookbook: false,
    bookSince: null,
    readySent: false,
    relayoutSince: null,
    relayouts: 0,
    slowestRelayoutMs: 0,
    worstInteractionMs: null,
    slowInteractions: 0,
    longTaskMs: null,
    saves: 0,
    saveFailures: 0,
    started: onScreenNow(),
    sent: false,
  };
  if (typeof window === "undefined") return s;
  noteVisibility(document.visibilityState === "hidden");
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { interactionId?: number }>) {
        if (!entry.interactionId) continue;
        s.worstInteractionMs = Math.max(s.worstInteractionMs ?? 0, Math.round(entry.duration));
        if (entry.duration >= 500) s.slowInteractions += 1;
      }
    }).observe({ type: "event", durationThreshold: 40, buffered: true } as PerformanceObserverInit);
  } catch {
    // Not offered (older Safari): left out of the event.
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) s.longTaskMs = (s.longTaskMs ?? 0) + entry.duration;
    }).observe({ type: "longtask", buffered: true });
  } catch {
    // Safari and Firefox don't report long tasks.
  }
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flush();
      noteVisibility(true);
    } else {
      noteVisibility(false);
      s.sent = false;
    }
  });
  return s;
}

function flush(): void {
  const s = session;
  if (!s || s.sent || s.recipes === 0 || !s.readySent) return;
  s.sent = true;
  track("book_session_performance", {
    recipes: s.recipes,
    cookbook: s.cookbook,
    relayouts: s.relayouts,
    slowestRelayoutMs: Math.round(s.slowestRelayoutMs),
    ...(s.worstInteractionMs !== null ? { worstInteractionMs: s.worstInteractionMs, slowInteractions: s.slowInteractions } : {}),
    ...(s.longTaskMs !== null ? { longTaskMs: Math.round(s.longTaskMs) } : {}),
    minutes: Math.round((onScreenNow() - s.started) / 6000) / 10,
    saves: s.saves,
    saveFailures: s.saveFailures,
  });
  // One summary per stretch of the page being looked at; a cook who comes
  // back to the tab starts a new one.
  s.relayouts = 0;
  s.slowestRelayoutMs = 0;
  s.worstInteractionMs = s.worstInteractionMs === null ? null : 0;
  s.slowInteractions = 0;
  s.longTaskMs = s.longTaskMs === null ? null : 0;
  s.saves = 0;
  s.saveFailures = 0;
  s.started = onScreenNow();
}

/** An account save landed (`ok`) or failed. Counted into the next
    `book_session_performance`; nothing is sent per save. */
export function noteBookSave(ok: boolean): void {
  if (typeof window === "undefined") return;
  session ??= start();
  if (ok) session.saves += 1;
  else session.saveFailures += 1;
}

/**
 * Called whenever the page's layout state changes: whether every recipe is
 * measured (`ready`), how many recipes the book has, and whether it's a
 * cookbook.
 */
export function noteBookLayout(ready: boolean, recipes: number, cookbook: boolean): void {
  if (typeof window === "undefined") return;
  // The cook's page only: not /export (the PDF renderer) or the layout harness.
  const path = window.location.pathname;
  if (!path.startsWith("/print") || path.startsWith("/print/harness") || path.startsWith("/print-")) return;
  session ??= start();
  const s = session;
  s.recipes = recipes;
  s.cookbook = cookbook;
  if (recipes === 0) return;
  const t = onScreenNow();
  s.bookSince ??= t;
  if (!s.readySent) {
    if (!ready) return;
    s.readySent = true;
    track("book_ready", { ms: Math.round(t - s.bookSince), recipes, cookbook });
    return;
  }
  if (!ready) {
    s.relayoutSince ??= t;
    return;
  }
  if (s.relayoutSince !== null) {
    s.relayouts += 1;
    s.slowestRelayoutMs = Math.max(s.slowestRelayoutMs, t - s.relayoutSince);
    s.relayoutSince = null;
  }
}
