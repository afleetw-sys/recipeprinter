"use client";

import type { User } from "firebase/auth";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { openPlanPortal } from "@/lib/planPortal";
import { hasPaidProSubscription } from "@/lib/recipePrinterPurchases";

/**
 * "Switch to Studio" for a paying Pro member: their plan is changed in the
 * customer portal, never a second checkout (decisions D16, D17;
 * lib/planPortal.ts). Undefined for anyone else, who buys Studio at checkout.
 * Called from the click, so the portal's tab isn't blocked as a popup.
 */
export function planSwitch({
  cookPilotUser,
  customerInfo,
  closeDialog,
  showErrorToast,
}: {
  cookPilotUser: User | null;
  customerInfo: CustomerInfo | null;
  closeDialog: () => void;
  showErrorToast: (message: string) => void;
}): (() => void) | undefined {
  if (!cookPilotUser || !hasPaidProSubscription(customerInfo)) return undefined;
  return () => {
    void openPlanPortal({
      getIdToken: () => cookPilotUser.getIdToken(),
      fallbackUrl: customerInfo?.managementURL ?? null,
    }).then((opened) => {
      if (opened === "opened") closeDialog();
      else showErrorToast("Couldn't open your plan right now. Try again in a moment.");
    });
  };
}
