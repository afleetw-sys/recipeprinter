/**
 * The gift strip above the header (components/GiftBanner.tsx), Christmas 2026
 * (Amelia, 2026-12-03). For returning visitors only, until Christmas, never
 * on a gift page, never again once closed or once this browser buys a gift.
 *
 * Shown by CSS from attributes this file's inline script puts on `<html>`
 * before the page paints, so it never flashes in or out. The black Friday
 * banner worked the same way (lib/blackFriday.ts).
 *
 * "Returning" is per browser: this browser was here on an earlier day. The
 * first time the script runs it can't have recorded an earlier day yet, so a
 * browser that already holds our own storage from before this shipped counts
 * as returning straight away, rather than everyone waiting a day.
 */

/** Midnight Eastern as Dec 24 2026 turns into Christmas Day, end exclusive. */
export const GIFT_BANNER_ENDS_AT_MS = Date.UTC(2026, 11, 25, 5, 0, 0);

/** The local day (YYYY-MM-DD) this browser was first seen, or "before" for a
 *  browser that was here before the banner shipped. */
export const FIRST_VISIT_DAY_KEY = "rp.firstVisitDay";
/** Closed with the × or by pressing its button. */
export const GIFT_BANNER_DISMISSED_KEY = "rp.giftBanner.dismissed";
/** `gift_banner_shown` has been sent from this browser (it's sent once). */
export const GIFT_BANNER_SEEN_KEY = "rp.giftBanner.seen";
/** This browser bought a gift (components/gift/GiftPage.tsx). */
export const GIFT_BOUGHT_KEY = "rp.giftBought";

/** On `<html>` while the strip should show. */
export const GIFT_BANNER_ATTR = "data-gift-banner";

/** The gift pages themselves, where the strip would only point at the page you're on. */
export function isGiftPath(pathname: string): boolean {
  return pathname === "/gift" || pathname === "/redeem" || pathname.startsWith("/redeem/");
}

/** Local preview only: shows the strip on a dev server for anyone. A deployed
 *  build never sets it. */
const PREVIEW = process.env.NEXT_PUBLIC_GIFT_BANNER_PREVIEW === "1";

/** Runs in `<head>` before the page paints. */
export function giftBannerInlineScript(): string {
  return `(function(){try{var d=document.documentElement;if(Date.now()>=${GIFT_BANNER_ENDS_AT_MS})return;var l=window.localStorage,t=new Date(),day=t.getFullYear()+"-"+(t.getMonth()+1)+"-"+t.getDate(),f=l.getItem(${JSON.stringify(FIRST_VISIT_DAY_KEY)});if(!f){f=day;for(var i=0;i<l.length;i++){var k=l.key(i)||"";if(k.indexOf("recipeprinter:")===0||k.indexOf("ph_")===0||k.indexOf("rp.")===0||k.indexOf("rp-")===0){f="before";break}}l.setItem(${JSON.stringify(FIRST_VISIT_DAY_KEY)},f)}var p=location.pathname;if(!${PREVIEW ? "true" : "false"}&&f===day)return;if(l.getItem(${JSON.stringify(GIFT_BANNER_DISMISSED_KEY)})||l.getItem(${JSON.stringify(GIFT_BOUGHT_KEY)}))return;if(p==="/gift"||p==="/redeem"||p.indexOf("/redeem/")===0)return;d.setAttribute(${JSON.stringify(GIFT_BANNER_ATTR)},"")}catch(e){}})();`;
}
