"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { XIcon, ICON_SIZE } from "@/components/icons";
import { useFrontDoorUpgrade } from "@/components/FrontDoorUpgrade";
import { useStartCookbook } from "@/components/seo/CookbookStartButton";
import { track } from "@/lib/analytics";
import {
  BLACK_FRIDAY_COOKBOOK_PRICE,
  BLACK_FRIDAY_DISMISSED_ATTR,
  BLACK_FRIDAY_DISMISSED_KEY,
  BLACK_FRIDAY_PRO_ATTR,
  BLACK_FRIDAY_PRO_COOKBOOK_PRICE,
  BLACK_FRIDAY_PRO_MONTHLY_MONTHS,
  SALE_STANDING_KEY,
  saleInPageHtml,
  type SaleStanding,
} from "@/lib/blackFriday";
import { readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import { localStore, sessionStore } from "@/lib/storage";
import { importsKnownUnlimited, subscribeImportUsage } from "@/lib/importMeter";
import { useVisitorPrices } from "@/lib/visitorCurrency";

function applyStanding(standing: SaleStanding) {
  const root = document.documentElement;
  if (standing === "none") root.removeAttribute(BLACK_FRIDAY_PRO_ATTR);
  else root.setAttribute(BLACK_FRIDAY_PRO_ATTR, standing);
  localStore.set(SALE_STANDING_KEY, standing);
}

/** /print opens its own Pro dialog (its purchase updates the workspace), so the
 *  banner asks for it with this event rather than opening a second one. */
export const SALE_CLAIM_PRO_EVENT = "rp:sale-claim-pro";

/** Set on `<html>` by /print while an unbought cookbook is open. The banner
 *  then leads with Claim cookbook, which buys that book (by this event)
 *  instead of starting a new one, and Claim Pro steps back. */
export const SALE_OPEN_BOOK_ATTR = "data-sale-open-book";
export const SALE_CLAIM_COOKBOOK_EVENT = "rp:sale-claim-cookbook";

/** The banner's height on `<html>`, so /print, which fills exactly one screen,
 *  can leave room for it. 0 when it's hidden or dismissed. */
const SALE_BANNER_HEIGHT_VAR = "--rp-sale-banner-h";

/** Set once this visit has settled who's looking (see the check below). */
const STANDING_CHECKED_KEY = "rp.saleStandingChecked";

/** Hides the banner for good on this browser. Pressing either offer does it
 *  too (Amelia, 2026-11-24): they've seen it and acted on it. */
function dismissSaleBanner(via: "close" | "claim_pro" | "claim_cookbook") {
  localStore.set(BLACK_FRIDAY_DISMISSED_KEY, "1");
  document.documentElement.setAttribute(BLACK_FRIDAY_DISMISSED_ATTR, "");
  track("sale_banner_dismissed", { standing: currentStanding(), via });
}

function currentStanding(): SaleStanding {
  const value = document.documentElement.getAttribute(BLACK_FRIDAY_PRO_ATTR);
  return value === "member" || value === "new" || value === "excluded" ? value : "none";
}

/**
 * The sale bar above the header (lib/blackFriday.ts), dismissable. Always in
 * the server HTML and shown only by CSS: the layout's inline script marks
 * `<html>` during the sale, and with which version, before the page paints.
 *
 * Three versions, and "$9.99" is only ever in the member's: someone who isn't
 * Pro must never upgrade expecting a price going Pro now doesn't give.
 * - Not Pro, or signed out: Pro's intro price, then the $15.99 book, with
 *   "Claim Pro" and "Claim cookbook".
 * - Pro since before the sale: their $9.99 book.
 * - Went Pro during the sale: the $15.99 book.
 *
 * Which one is settled here for a browser that has been signed in, then
 * cached so the next page paints the right one straight away.
 */
export function SaleBanner() {
  const { label: price } = useVisitorPrices();
  const [openUpgrade, upgradeDialog] = useFrontDoorUpgrade("sale_banner");
  const pathname = usePathname();
  const onPrint = pathname === "/print";
  // A recipe collection's page (`/c/{token}`) is for people sending a recipe
  // in: they never see a price or an offer there.
  const onCollection = pathname?.startsWith("/c/") ?? false;
  const bannerRef = useRef<HTMLDivElement>(null);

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
        if (root.style.getPropertyValue(SALE_BANNER_HEIGHT_VAR) !== next) {
          root.style.setProperty(SALE_BANNER_HEIGHT_VAR, next);
        }
      });
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(banner);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.style.removeProperty(SALE_BANNER_HEIGHT_VAR);
    };
    // Again when leaving a collection page, where the bar wasn't drawn.
  }, [onCollection]);

  function claimThisCookbook() {
    dismissSaleBanner("claim_cookbook");
    window.dispatchEvent(new Event(SALE_CLAIM_COOKBOOK_EVENT));
  }

  function claimPro() {
    dismissSaleBanner("claim_pro");
    if (onPrint) window.dispatchEvent(new Event(SALE_CLAIM_PRO_EVENT));
    else openUpgrade();
  }

  // Who's looking: settled once per visit, at idle, for a browser that has
  // been signed in (it loads Firebase and RevenueCat, which most pages don't),
  // and again the moment this browser learns the cook is Pro (signing in in a
  // popup, or buying), since the bar lives in the layout and never remounts.
  useEffect(() => {
    const root = document.documentElement;
    if (!root.hasAttribute("data-sale")) return;
    if (!readCookPilotWasSignedIn()) {
      applyStanding("none");
      return;
    }
    let alive = true;
    const check = () => {
      import("@/lib/cookbookDiscountCheck")
        .then(({ checkSaleStanding }) => checkSaleStanding())
        .then((standing) => {
          if (!alive) return;
          applyStanding(standing);
          sessionStore.set(STANDING_CHECKED_KEY, "1");
        })
        .catch((error) => {
          console.warn("RecipePrinter: could not check the sale price", error);
          // Waiting on a check that failed: show the version for everyone
          // rather than nothing.
          if (alive && root.getAttribute(BLACK_FRIDAY_PRO_ATTR) === "pending") {
            root.removeAttribute(BLACK_FRIDAY_PRO_ATTR);
          }
        });
    };
    let cancelIdle = () => {};
    if (!sessionStore.get(STANDING_CHECKED_KEY) || root.getAttribute(BLACK_FRIDAY_PRO_ATTR) === "pending") {
      if ("requestIdleCallback" in window) {
        const handle = window.requestIdleCallback(check, { timeout: 3000 });
        cancelIdle = () => window.cancelIdleCallback(handle);
      } else {
        const timer = setTimeout(check, 1500);
        cancelIdle = () => clearTimeout(timer);
      }
    }
    let knownPro = importsKnownUnlimited();
    const stopListening = subscribeImportUsage(() => {
      const nowPro = importsKnownUnlimited();
      if (nowPro && !knownPro) check();
      knownPro = nowPro;
    });
    return () => {
      alive = false;
      cancelIdle();
      stopListening();
    };
  }, []);

  // Not in the HTML at all once the sale is over (lib/blackFriday.ts).
  if (!saleInPageHtml()) return null;
  if (onCollection) return null;

  return (
    <>
      <div ref={bannerRef} role="region" aria-label="Sale" className="rp-sale-banner no-print">
        <div className="rp-sale-banner__inner">
          <p className="rp-sale-banner__text">
            {/* Both offers, Pro first (Amelia, 2026-11-24): most people buy Pro,
                not a book. */}
            {/* "Ends tonight" on the sale's last day, Sunday (Amelia,
                2026-11-28). The inline script picks the line before paint
                (`data-bf-last-day`), so nobody sees "until Sunday" on Sunday. */}
            <span className="rp-sale-banner__all">
              <span className="rp-sale-before-last-day">This week only</span>
              <span className="rp-sale-last-day">Ends tonight</span>: Pro is 50% off for{" "}
              {BLACK_FRIDAY_PRO_MONTHLY_MONTHS} months, and cookbooks are {price(BLACK_FRIDAY_COOKBOOK_PRICE)}.
            </span>
            <span className="rp-sale-banner__member">
              Just for Pro members: every cookbook is {price(BLACK_FRIDAY_PRO_COOKBOOK_PRICE)}{" "}
              <span className="rp-sale-before-last-day">until Sunday</span>
              <span className="rp-sale-last-day">until tonight</span>.
            </span>
            <span className="rp-sale-banner__new">
              Cookbooks are {price(BLACK_FRIDAY_COOKBOOK_PRICE)}{" "}
              <span className="rp-sale-before-last-day">until Sunday</span>
              <span className="rp-sale-last-day">until tonight</span>.
            </span>
          </p>
          <div className="rp-sale-banner__actions">
            {/* Inside an unbought cookbook on /print it leads and buys that
                book (Amelia, 2026-11-28). Shown by CSS once /print marks
                <html> with SALE_OPEN_BOOK_ATTR, for members too: it's their
                price as well. */}
            {onPrint && (
              <button
                type="button"
                className="rp-sale-btn rp-sale-btn--pro rp-sale-banner__this-book"
                onClick={claimThisCookbook}
              >
                Claim cookbook
              </button>
            )}
            <button
              type="button"
              className="rp-sale-btn rp-sale-btn--pro rp-sale-banner__for-all rp-sale-banner__claim-pro"
              onClick={claimPro}
            >
              Claim Pro
            </button>
            {/* Not on /print: a new book there would put away the one that's open. */}
            {!onPrint && <SaleCookbookButton />}
          </div>
        </div>
        <button type="button" className="rp-sale-banner__close" aria-label="Dismiss sale banner" onClick={() => dismissSaleBanner("close")}>
          <XIcon size={ICON_SIZE.md} />
        </button>
      </div>
      {/* Outside the bar: pressing Claim Pro hides the bar, not the dialog. */}
      {upgradeDialog}
    </>
  );
}

/** Opens a new cookbook. "Claim cookbook" for someone not on Pro, "Start a
 *  cookbook" for a member, whose price is already theirs. */
function SaleCookbookButton() {
  const { opening, start } = useStartCookbook();
  return (
    <button
      type="button"
      className="rp-sale-btn rp-sale-btn--book"
      aria-busy={opening || undefined}
      onClick={() => {
        dismissSaleBanner("claim_cookbook");
        start();
      }}
    >
      <span className="rp-sale-banner__for-all">Claim cookbook</span>
      <span className="rp-sale-banner__for-pro">Start a cookbook</span>
    </button>
  );
}
