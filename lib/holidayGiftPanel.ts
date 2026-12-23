/**
 * The homepage's cookbook panel (components/HolidayCookbookBanner.tsx), Christmas
 * 2026 (Amelia, 2026-12-19): it leads with the gift, since a book started this
 * close to Christmas may not be printed in time and a gift card can be printed
 * or sent the same day.
 *
 * The whole panel leaves the homepage by itself when Christmas Day ends (Amelia,
 * 2026-12-22). It is hidden unless `<html>` is marked, and the inline script
 * below marks it before paint only while the panel is on, so a page built before
 * Christmas and served after it doesn't show it. Same pattern as
 * lib/giftBanner.ts.
 */

/** Midnight Eastern as Christmas Day 2026 turns into Dec 26, end exclusive: a
 *  gift card printed on Christmas morning still counts. */
export const HOLIDAY_GIFT_PANEL_ENDS_AT_MS = Date.UTC(2026, 11, 26, 5, 0, 0);

/** On `<html>` while the panel shows. */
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
