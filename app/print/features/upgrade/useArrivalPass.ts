/**
 * A paid hand-off's print pass, and the account's import and branding status
 * mirrored for the queue and the deck (A-3, out of the print page). Called where
 * its three effects ran in the page, in the same order.
 */
import { Ownership, plansInclude } from "@/lib/access/plans";
import { useEffect, useRef } from "react";
import { useBookSettingsStore } from "@/app/print/state/stores";
import { printIsNative } from "@/lib/browserApp";
import { requestPrintPass } from "@/lib/printHandoff";
import { clearImportsUnlimited, markImportsUnlimited } from "@/lib/importMeter";
import { isIOSPrinter } from "@/lib/printGesture";
import { CustomerInfoLoadStatus, EffectiveCustomerInfo } from "@/lib/proAccessFallback";
import { User } from "firebase/auth";
import { promoCreditOfferedTo } from "@/lib/promoCredit";

export interface ArrivalPassDeps {
  effectiveCustomerInfo: EffectiveCustomerInfo;
  revenueCatUserId: string | null;
  cookPilotUser: User | null;
  owned: Ownership;
  customerInfoStatus: CustomerInfoLoadStatus;
}

export function useArrivalPass({ effectiveCustomerInfo, revenueCatUserId, cookPilotUser, owned, customerInfoStatus }: ArrivalPassDeps) {
  const { setBrandHidden, setPromoCreditOffered } = useBookSettingsStore();
  /**
   * A subscriber's print pass, fetched ahead of the tap for the same
   * reason as the photos, and renewed well inside its 30-minute life.
   */
  const handoffPassRef = useRef<string | null>(null);
  const handoffHasPaid = Object.keys(effectiveCustomerInfo.customerInfo?.entitlements.active ?? {}).length > 0;
  useEffect(() => {
    if (!handoffHasPaid || !isIOSPrinter() || printIsNative()) {
      handoffPassRef.current = null;
      return;
    }
    let cancelled = false;
    const renew = () =>
      void requestPrintPass(revenueCatUserId).then((pass) => {
        if (!cancelled) handoffPassRef.current = pass;
      });
    renew();
    const timer = window.setInterval(renew, 20 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [cookPilotUser, revenueCatUserId, handoffHasPaid]);
  const importsUnlimited = plansInclude(owned, "unlimited_imports");
  const brandless = plansInclude(owned, "no_branding");
  // The moment this page knows the cook is Pro (a purchase just finished, or
  // their entitlement loaded), the free-import count stops applying: clear it
  // so no banner, ring or paywall goes on treating them as out of imports.
  useEffect(() => {
    if (importsUnlimited) markImportsUnlimited();
    // The purchase SDK has answered, and the answer is "not Pro": the one
    // place that can switch "unlimited" back off (an expired subscription).
    else if (customerInfoStatus === "ok") clearImportsUnlimited();
  }, [importsUnlimited, customerInfoStatus]);
  useEffect(() => {
    setBrandHidden(brandless);
  }, [brandless, setBrandHidden]);
  const promoOffered = promoCreditOfferedTo(cookPilotUser?.email);
  useEffect(() => {
    setPromoCreditOffered(promoOffered);
  }, [promoOffered, setPromoCreditOffered]);

  return { importsUnlimited, handoffPassRef };
}
