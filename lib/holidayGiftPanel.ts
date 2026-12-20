/**
 * The homepage cookbook panel's holiday look (components/HolidayCookbookBanner.tsx),
 * Christmas 2026 (Amelia, 2026-12-19): a pine panel that leads with the gift,
 * since a book started this close to Christmas may not be printed in time and a
 * gift card can be printed or sent the same day.
 *
 * It ends by itself. The holiday copy is in the page HTML only from builds made
 * before the end, and the inline script below marks `<html>` before paint only
 * while it is still on, so a page built before Christmas and served after it
 * shows the everyday panel without a flash. Same pattern as lib/giftBanner.ts.
 */

/** Midnight Eastern as Christmas Day 2026 turns into Dec 26, end exclusive: a
 *  gift card printed on Christmas morning still counts. */
export const HOLIDAY_GIFT_PANEL_ENDS_AT_MS = Date.UTC(2026, 11, 26, 5, 0, 0);

/** On `<html>` while the holiday look is on. */
export const HOLIDAY_GIFT_PANEL_ATTR = "data-holiday-gift";

export function holidayGiftPanelLive(nowMs: number = Date.now()): boolean {
  return nowMs < HOLIDAY_GIFT_PANEL_ENDS_AT_MS;
}

/** Runs in `<head>` before the page paints. Empty once it's over, so the
 *  layout leaves the script out. */
export function holidayGiftPanelInlineScript(nowMs: number = Date.now()): string {
  if (!holidayGiftPanelLive(nowMs)) return "";
  return `(function(){try{if(Date.now()<${HOLIDAY_GIFT_PANEL_ENDS_AT_MS})document.documentElement.setAttribute(${JSON.stringify(HOLIDAY_GIFT_PANEL_ATTR)},"")}catch(e){}})();`;
}
