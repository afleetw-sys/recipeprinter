"use client";

import { authenticatedProManagementUrl } from "@/lib/recipePrinterPurchases";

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
  } else {
    window.location.href = url;
  }
  return "opened";
}
