/**
 * The gift strip above the header (components/GiftBanner.tsx), Christmas 2026
 * (Amelia, 2026-12-03). For returning visitors only, until Christmas, never
 * on a gift page, never again once closed or once this browser buys a gift.
 *
 * Shown by CSS from attributes this file's inline script puts on `<html>`
 * before the page paints, so it never flashes in or out. The black Friday
 * banner worked the same way (lib/blackFriday.ts). The attribute says this
 * browser should see it; which pages draw it is `giftBannerOffPath`, decided
 * by the component on every page, so landing on one of those pages first
 * doesn't keep it off the rest of the visit.
 *
 * "Returning" is per browser: this browser was here on an earlier day. The
 * first time the script runs it can't have recorded an earlier day yet, so a
 * browser that already holds our own storage from before this shipped counts
 * as returning straight away, rather than everyone waiting a day.
 */

/** End exclusive. It was to run until Christmas Day; Amelia ended it early for
 *  everyone on 2026-12-20, so it is midnight Eastern at the start of that day. */
export const GIFT_BANNER_ENDS_AT_MS = Date.UTC(2026, 11, 20, 5, 0, 0);

/** The local day (YYYY-MM-DD) this browser was first seen, or "before" for a
 *  browser that was here before the banner shipped. */
export const FIRST_VISIT_DAY_KEY = "rp.firstVisitDay";
/** Closed with the × or by pressing its button. */
export const GIFT_BANNER_DISMISSED_KEY = "rp.giftBanner.dismissed";
/** `gift_banner_shown` has been sent from this browser (it's sent once). */
export const GIFT_BANNER_SEEN_KEY = "rp.giftBanner.seen";
/** This browser bought a gift (components/gift/GiftPage.tsx). */
export const GIFT_BOUGHT_KEY = "rp.giftBought";

/** On `<html>` while this browser should see the strip. */
export const GIFT_BANNER_ATTR = "data-gift-banner";

/**
 * While the strip shows, iPhone Safari before 26 colours the band behind the
 * clock to match it from a theme-color, which this script adds first in
 * `<head>` (Safari uses the first one, so it beats /print's white). Recorded
 * in the iOS 18 simulator, 2026-12-07: it doesn't read a fixed bar this pale,
 * and shows its own grey for a near-white body colour. Safari 26 ignores
 * theme-color and reads a fixed line instead (globals.css). The strip's colour
 * (globals.css, 13% accent on white), as a literal for the meta. GiftBanner
 * takes it away on the pages that never draw the strip.
 */
export const GIFT_BANNER_THEME_COLOR = "#e7ecf4";
export const GIFT_BANNER_THEME_META_ID = "rp-gift-banner-theme";

/**
 * The pages that never draw the strip, though it's on every other page
 * (Amelia, 2026-12-03): the gift pages themselves, where it would only point
 * at the page you're on, and the pages that must stay bare: /export, which
 * the PDF renderer lays a book out on, /print-cards, a hand-off on the way to
 * /print, and our own print probes and layout harness. Also /c, where someone
 * sends a recipe to another person's cookbook (Collect recipes): they never
 * see an offer there.
 */
export function giftBannerOffPath(pathname: string): boolean {
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  return (
    under("/gift") ||
    under("/redeem") ||
    under("/export") ||
    under("/print-cards") ||
    under("/print-check") ||
    under("/print/harness") ||
    under("/c")
  );
}

/** Local preview only: shows the strip on a dev server for anyone. A deployed
 *  build never sets it. */
const PREVIEW = process.env.NEXT_PUBLIC_GIFT_BANNER_PREVIEW === "1";

/** Runs in `<head>` before the page paints. */
export function giftBannerInlineScript(): string {
  return `(function(){try{var d=document.documentElement;if(Date.now()>=${GIFT_BANNER_ENDS_AT_MS})return;var l=window.localStorage,t=new Date(),day=t.getFullYear()+"-"+(t.getMonth()+1)+"-"+t.getDate(),f=l.getItem(${JSON.stringify(FIRST_VISIT_DAY_KEY)});if(!f){f=day;for(var i=0;i<l.length;i++){var k=l.key(i)||"";if(k.indexOf("recipeprinter:")===0||k.indexOf("ph_")===0||k.indexOf("rp.")===0||k.indexOf("rp-")===0){f="before";break}}l.setItem(${JSON.stringify(FIRST_VISIT_DAY_KEY)},f)}if(!${PREVIEW ? "true" : "false"}&&f===day)return;if(l.getItem(${JSON.stringify(GIFT_BANNER_DISMISSED_KEY)})||l.getItem(${JSON.stringify(GIFT_BOUGHT_KEY)}))return;d.setAttribute(${JSON.stringify(GIFT_BANNER_ATTR)},"");var m=document.createElement("meta");m.name="theme-color";m.content=${JSON.stringify(GIFT_BANNER_THEME_COLOR)};m.id=${JSON.stringify(GIFT_BANNER_THEME_META_ID)};document.head.insertBefore(m,document.head.firstChild)}catch(e){}})();`;
}
