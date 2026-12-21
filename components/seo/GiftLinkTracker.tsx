"use client";

import type { MouseEvent, ReactNode } from "react";
import { track } from "@/lib/analytics";

/** Where a gift is bought: /gift (and /gift/<code>), and the gift SEO page. */
function giftPath(href: string): string | null {
  let path: string;
  try {
    path = new URL(href, window.location.href).pathname;
  } catch {
    return null;
  }
  return path === "/gift" || path.startsWith("/gift/") || path.startsWith("/gift-for-") ? path : null;
}

/**
 * Logs `gift_entry_clicked` (from "seo_page") for any gift link on an SEO page:
 * the gift-card FAQ chips, the related links, the gift page's own button,
 * wherever the page data puts them. One listener around the page rather than
 * a client component per link, since most of those links are drawn by server
 * components. A plain block around the page, which lays out as if it weren't
 * here. Never `display: contents`: Next scrolls a new page to its top only
 * when the page's first element is off screen, and a box-less element always
 * measures as on screen, so every link between SEO pages kept the old page's
 * scroll position (e2e/seo-link-scroll-top.spec.ts).
 * The gift strip above the header logs its own clicks and sits outside this.
 */
export function GiftLinkTracker({ page, children }: { page: string; children: ReactNode }) {
  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    const link = (event.target as Element).closest?.("a[href]");
    const to = link && giftPath(link.getAttribute("href") ?? "");
    if (to) track("gift_entry_clicked", { from: "seo_page", page, to });
  }
  return (
    <div onClickCapture={onClickCapture}>
      {children}
    </div>
  );
}
