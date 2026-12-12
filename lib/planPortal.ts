"use client";

import { announceProChanged } from "@/lib/proWelcome";
import { authenticatedProManagementUrl } from "@/lib/recipePrinterPurchases";

/** How long after opening the portal a return to this page still reads the plan again. */
const WATCH_MS = 30 * 60_000;
/** Reads after each return: RevenueCat hears of a change from Stripe some
 *  seconds after the portal shows it done, so the first read can be early. */
const FOLLOW_UP_READS_MS = [4_000, 12_000, 30_000];

let watchUntilMs = 0;
let followUps: number[] = [];
let listening = false;

function onReturn() {
  if (document.visibilityState !== "visible") return;
  if (Date.now() > watchUntilMs) {
    document.removeEventListener("visibilitychange", onReturn);
    listening = false;
    return;
  }
  followUps.forEach((timer) => window.clearTimeout(timer));
  announceProChanged();
  followUps = FOLLOW_UP_READS_MS.map((delay) => window.setTimeout(announceProChanged, delay));
}

/**
 * The plan is changed in the portal's own tab, where this page can't see it.
 * Every page holding a plan already reads it again on `announceProChanged`, so
 * a return to this tab announces one (and a few more while RevenueCat catches
 * up): Pro to Studio, a cancel or a new period shows without a reload.
 */
function watchForPlanChange() {
  watchUntilMs = Date.now() + WATCH_MS;
  if (listening) return;
  listening = true;
  document.addEventListener("visibilitychange", onReturn);
}

/**
 * Opens RevenueCat's customer portal for this account's subscription, where a
 * plan is changed, renewed or cancelled: Settings' Manage billing, and a paying
 * Pro member's "Switch to Studio" (a product change through the portal, which
 * the 2026-12-10 sandbox exercised; RevenueCat's in-checkout product change is
 * still beta, decision D17).
 *
 * RevenueCat's own `managementURL` asks for an email and mails a sign-in link;
 * the server hands back one that skips that (app/api/pro/manage). Call it from
 * inside the click: the tab is opened before anything is awaited, because
 * Safari blocks one opened after.
 */
export async function openPlanPortal({
  getIdToken,
  fallbackUrl,
}: {
  getIdToken: () => Promise<string | null>;
  /** RevenueCat's own management link, used when the server's can't be had. */
  fallbackUrl: string | null;
}): Promise<"opened" | "no-subscription" | "failed"> {
  const tab = window.open("", "_blank");
  const idToken = await getIdToken().catch(() => null);
  const link = idToken ? await authenticatedProManagementUrl(idToken) : ({ kind: "unknown" } as const);
  if (link.kind === "no-subscription") {
    tab?.close();
    return "no-subscription";
  }
  const url = link.kind === "url" ? link.url : fallbackUrl;
  if (!url) {
    tab?.close();
    return "failed";
  }
  if (tab) {
    tab.opener = null;
    tab.location.href = url;
    watchForPlanChange();
  } else {
    window.location.href = url;
  }
  return "opened";
}
