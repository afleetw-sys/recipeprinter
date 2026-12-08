"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Whether an element is near enough to its scroll container's view to draw.
 *
 * True once the element comes within `showMargin` of the view, false again only
 * once it is beyond `hideMargin`. The gap between the two is the hysteresis: a
 * thumbnail sitting near the edge doesn't mount and unmount as the scroll
 * wobbles, and one scrolled back toward is drawn well before it is seen, the
 * same distance ahead as the first time.
 *
 * Page thumbnails use it (the desktop rail, the phone's Pages view). They used
 * to latch on once seen and never let go, so a scroll through a long book left
 * every page's miniature in the DOM and every later theme change restyled them
 * all (docs/perf-audit-2026-12).
 *
 * `enabled: false` holds the current answer without observing (the Pages view
 * waits for its opening animation before drawing anything).
 */
export function useNearViewport(
  ref: RefObject<Element | null>,
  /** The scroll container, or a ref to it (read when observing starts, so a
      ref filled in after the first render still counts). */
  root: RefObject<Element | null> | Element | null | undefined,
  { showMargin, hideMargin, enabled = true }: { showMargin: string; hideMargin: string; enabled?: boolean },
): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const rootEl = root && "current" in root ? root.current : (root ?? null);
    const options = (rootMargin: string) => ({ root: rootEl, rootMargin });
    const show = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setNear(true);
    }, options(showMargin));
    const hide = new IntersectionObserver((entries) => {
      if (entries.length > 0 && entries.every((entry) => !entry.isIntersecting)) setNear(false);
    }, options(hideMargin));
    show.observe(el);
    hide.observe(el);
    return () => {
      show.disconnect();
      hide.disconnect();
    };
  }, [ref, root, showMargin, hideMargin, enabled]);
  return near;
}
