import { track, type EventProps } from "@/lib/analytics";
import { localStore } from "@/lib/storage";

/**
 * Whether this person has just been shown an upgrade prompt, so the one before
 * a print ("Have more recipes to print?", lib/postPrintDialog.ts) isn't put on
 * top of it: someone who met a paywall and went on to print free has answered
 * already (Amelia, 2026-12-23).
 *
 * Every paywall counts itself with `paywallViewed`, never `track` directly
 * (lib/paywallSeen.test.ts checks), so a new one is remembered too.
 *
 * Per browser, in localStorage: signing in on a phone reloads the page, and a
 * second print on iPhone can open a new tab, so neither the page nor the tab
 * lasts long enough. Stored as the time it was last shown, in milliseconds;
 * new on 2026-12-23 with no older form, and anything unreadable is "not seen".
 */
export const PAYWALL_SEEN_KEY = "recipeprinter:paywall-seen-at:v1";
export const PAYWALL_SEEN_DAYS = 30;

/**
 * Which upgrade design a dialog event came from, so a release can be read
 * against the ones before it (scripts/upgrade-release-report.mjs). Change it
 * whenever the dialogs' plans, prices, periods or free ways change how they're
 * offered. Not sent before "pro_first", the 2026-12-24 return to Pro first.
 */
export const UPGRADE_DESIGN = "pro_first";

const WINDOW_MS = PAYWALL_SEEN_DAYS * 24 * 60 * 60 * 1000;

/** For a browser that blocks site data: at least this page remembers. */
let seenAtThisPage: number | null = null;

/** An upgrade prompt is on screen: counts it, and remembers it. */
export function paywallViewed(props: Omit<EventProps["paywall_viewed"], "design">, now: number = Date.now()): void {
  track("paywall_viewed", { ...props, design: UPGRADE_DESIGN });
  seenAtThisPage = now;
  localStore.set(PAYWALL_SEEN_KEY, String(now));
}

export function paywallSeenRecently(now: number = Date.now()): boolean {
  return [seenAtThisPage, Number(localStore.get(PAYWALL_SEEN_KEY) || NaN)].some(
    // Either side of now, so a clock put right by a little still counts.
    (at) => at !== null && Math.abs(now - at) < WINDOW_MS,
  );
}

export function resetPaywallSeenForTest(): void {
  seenAtThisPage = null;
}
