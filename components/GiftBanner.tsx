"use client";

import { STUDIO_LIVE } from "@/lib/studioProduct";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { XIcon, ICON_SIZE } from "@/components/icons";
import { GIFT_BANNER_ATTR, GIFT_BANNER_DISMISSED_KEY, GIFT_BANNER_SEEN_KEY, GIFT_BANNER_THEME_COLOR, GIFT_BANNER_THEME_META_ID, giftBannerOffPath } from "@/lib/giftBanner";
import { track } from "@/lib/analytics";
import { localStore } from "@/lib/storage";

/** The strip's height on `<html>`, so /print, which fills exactly one screen,
 *  can leave room for it. 0 when it's hidden. */
const GIFT_BANNER_HEIGHT_VAR = "--rp-gift-banner-h";

/** On `<html>` once the page has scrolled (see the effect below). */
const GIFT_BANNER_SCROLLED_ATTR = "data-gift-banner-scrolled";

/** Hides the strip for good on this browser. Pressing its button does it too:
 *  they've seen it and acted on it. */
function dismiss() {
  localStore.set(GIFT_BANNER_DISMISSED_KEY, "1");
  document.documentElement.removeAttribute(GIFT_BANNER_ATTR);
  // Hands the band behind the clock back to the page (Safari re-reads it).
  document.getElementById(GIFT_BANNER_THEME_META_ID)?.remove();
}

/**
 * The gift strip above the header (lib/giftBanner.ts), on every page for a
 * returning visitor until Christmas. Mounted once, in the root layout, and in
 * the server HTML of every page but the few that stay bare
 * (`giftBannerOffPath`); shown only by CSS, from the attribute the layout's
 * inline script sets before paint. One button, to /gift (Amelia, 2026-12-03).
 */
export function GiftBanner() {
  const pathname = usePathname() ?? "";
  const off = giftBannerOffPath(pathname);
  const bannerRef = useRef<HTMLDivElement>(null);

  // Again whenever it comes or goes: a visit can start on a page without it.
  useEffect(() => {
    const banner = bannerRef.current;
    if (!banner || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    // Only a real change is written, once a frame: every write restyles the
    // whole page, and /print re-measures its deck when it does.
    let frame = 0;
    const publish = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = `${banner.offsetHeight}px`;
        if (root.style.getPropertyValue(GIFT_BANNER_HEIGHT_VAR) !== next) {
          root.style.setProperty(GIFT_BANNER_HEIGHT_VAR, next);
        }
      });
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(banner);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.style.removeProperty(GIFT_BANNER_HEIGHT_VAR);
    };
  }, [off]);

  // The band behind the clock is the strip's blue only where the strip is
  // drawn: the inline script adds the theme-color on every page, before
  // React knows which ones stay bare.
  useEffect(() => {
    const meta = document.getElementById(GIFT_BANNER_THEME_META_ID);
    const wanted = !off && document.documentElement.hasAttribute(GIFT_BANNER_ATTR);
    if (!wanted) {
      meta?.remove();
    } else if (!meta) {
      const added = document.createElement("meta");
      added.name = "theme-color";
      added.content = GIFT_BANNER_THEME_COLOR;
      added.id = GIFT_BANNER_THEME_META_ID;
      document.head.insertBefore(added, document.head.firstChild);
    }
  }, [off]);

  // The line that colours Safari's band behind the clock (globals.css) stops
  // being fixed on the first scroll, so it leaves with the strip.
  useEffect(() => {
    const root = document.documentElement;
    const unfix = () => root.setAttribute(GIFT_BANNER_SCROLLED_ATTR, "");
    window.addEventListener("scroll", unfix, { once: true, passive: true });
    return () => {
      window.removeEventListener("scroll", unfix);
      root.removeAttribute(GIFT_BANNER_SCROLLED_ATTR);
    };
  }, []);

  // Seen: once per browser, so clicks and closes have something to be a share of.
  useEffect(() => {
    if (off || !document.documentElement.hasAttribute(GIFT_BANNER_ATTR)) return;
    if (localStore.get(GIFT_BANNER_SEEN_KEY)) return;
    localStore.set(GIFT_BANNER_SEEN_KEY, "1");
    track("gift_banner_shown", {});
  }, [off]);

  if (off) return null;

  return (
    <div ref={bannerRef} role="region" aria-label="Gift RecipePrinter" className="rp-gift-banner no-print">
      <span className="rp-gift-banner__edge" aria-hidden="true" />
      <div className="rp-gift-banner__inner">
        <p className="rp-gift-banner__text">
          <strong>Know someone who&rsquo;d love RecipePrinter?</strong> {STUDIO_LIVE ? "Give them cookbooks of their own or a year of recipe cards, paid once with nothing to renew." : "Gift a cookbook they can make or a year of Pro."}
        </p>
        <Link
          href="/gift"
          className="rp-gift-banner__btn"
          onClick={() => {
            track("gift_entry_clicked", { from: "top_banner" });
            dismiss();
          }}
        >
          Gift RecipePrinter
        </Link>
      </div>
      <button type="button" className="rp-gift-banner__close" aria-label="Dismiss gift banner" onClick={() => {
          track("gift_banner_dismissed", {});
          dismiss();
        }}>
        <XIcon size={ICON_SIZE.md} />
      </button>
    </div>
  );
}
