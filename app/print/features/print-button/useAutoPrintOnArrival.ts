/**
 * Print, once, when the cook chose Print instead of Preview (`?print=1`): the
 * dialog opens by itself as soon as the deck can print. A workflow of the
 * print button (docs/print-architecture.md, `Workflows`), moved out of the
 * page unchanged and called where its effect always ran.
 */
import { useEffect, useRef } from "react";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import type { QueueItem } from "@/types/recipe";

export interface AutoPrintOnArrivalDeps {
  shouldPrint: boolean;
  arrivalPassPending: boolean;
  items: QueueItem[] | null;
  printLayoutReady: boolean;
  selectedPremiumTemplate: unknown;
  revenueCatUserId: string | null;
  cookbookMode: boolean | undefined;
  /** Not read: a change re-runs the check, as it always has. */
  template: string;
  customerInfo: CustomerInfo | null;
  handlePrintRef: { readonly current: (options: { deferred: boolean }) => unknown };
}

export function useAutoPrintOnArrival({
  shouldPrint,
  arrivalPassPending,
  items,
  printLayoutReady,
  selectedPremiumTemplate,
  revenueCatUserId,
  cookbookMode,
  template,
  customerInfo,
  handlePrintRef,
}: AutoPrintOnArrivalDeps) {
  const autoPrintAttemptedRef = useRef(false);
  useEffect(() => {
    if (
      shouldPrint &&
      !arrivalPassPending &&
      items &&
      items.length > 0 &&
      printLayoutReady &&
      (!selectedPremiumTemplate || revenueCatUserId) &&
      (!cookbookMode || revenueCatUserId) &&
      !autoPrintAttemptedRef.current
    ) {
      autoPrintAttemptedRef.current = true;
      const t = window.setTimeout(() => void handlePrintRef.current({ deferred: true }), 350);
      return () => window.clearTimeout(t);
    }
  }, [
    items,
    revenueCatUserId,
    selectedPremiumTemplate,
    shouldPrint,
    template,
    customerInfo,
    printLayoutReady,
    arrivalPassPending,
    cookbookMode,
    // A ref, the same object every render.
    handlePrintRef,
  ]);
}
