"use client";

/**
 * The `Access` store (docs/print-architecture.md): what the signed-in (or
 * handed-over) account owns, for every feature gate on the print page.
 *
 * It's a hook rather than a class with `subscribe` / `getSnapshot` because
 * every input already arrives through one: RevenueCat's live answer
 * (`usePremiumTemplatePurchase`), the server-verified Firestore mirror the
 * page's profile read keeps, and a hand-off's print pass. The one piece of
 * state it owns is that pass. The rules themselves are lib/access/plans.ts;
 * where the cook is working (cards, or a book bought or not) is applied with
 * `accessFor` once the page knows the book's unlock.
 */
import { useEffect, useMemo, useState } from "react";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { planOf, type Ownership } from "@/lib/access/plans";
import { arrivedPrintPass, verifyPrintPass, withPrintPass } from "@/lib/printHandoff";
import {
  resolveEffectiveCustomerInfo,
  type CustomerInfoLoadStatus,
  type EffectiveCustomerInfo,
} from "@/lib/proAccessFallback";
import { ownershipFromCustomerInfo } from "@/lib/recipePrinterPurchases";
import type { RecipePrinterMirroredEntitlement } from "@/lib/recipePrinterUserProfile";

export interface AccountAccessInputs {
  /** RevenueCat's live read, its status and when it last answered. */
  customerInfo: CustomerInfo | null;
  customerInfoStatus: CustomerInfoLoadStatus;
  customerInfoLastVerifiedAtMs: number | null;
  /** The last server-verified entitlements, used only when the live read failed
      (lib/proAccessFallback.ts). */
  mirroredEntitlements: Record<string, RecipePrinterMirroredEntitlement> | null;
  mirrorSyncedAtMs: number | null;
  /** This tab opened with a deck handed over from an app that can't print
      (lib/printHandoff). Its print pass, once the server vouches for it, is a
      subscriber's Pro here, with no account or RevenueCat identity. */
  arrivedByHandoff: boolean;
}

export interface AccountAccess {
  /** The live read when it answered, else the bounded mirror fallback, with
      a verified hand-off pass on top. Billing flows read this. */
  effectiveCustomerInfo: EffectiveCustomerInfo;
  /** What the account owns, for every feature gate (lib/access/plans.ts). */
  owned: Ownership;
  /** On any paid plan. */
  onPaidPlan: boolean;
  /** A hand-off's pass is still being checked, so "no Pro" isn't known yet. */
  arrivalPassPending: boolean;
}

export function useAccountAccess({
  customerInfo,
  customerInfoStatus,
  customerInfoLastVerifiedAtMs,
  mirroredEntitlements,
  mirrorSyncedAtMs,
  arrivedByHandoff,
}: AccountAccessInputs): AccountAccess {
  const [arrivalPass, setArrivalPass] = useState<CustomerInfo | null>(null);
  const [arrivalPassPending, setArrivalPassPending] = useState(() => arrivedByHandoff && arrivedPrintPass() !== null);
  useEffect(() => {
    const pass = arrivedByHandoff ? arrivedPrintPass() : null;
    if (!pass) return;
    void verifyPrintPass(pass).then((verified) => {
      setArrivalPass(verified);
      setArrivalPassPending(false);
    });
    // Read once, on arrival: the pass is the tab's, not the render's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const effectiveCustomerInfo = useMemo(() => {
    const resolved = resolveEffectiveCustomerInfo({
      liveCustomerInfo: customerInfo,
      liveStatus: customerInfoStatus,
      liveLastVerifiedAtMs: customerInfoLastVerifiedAtMs,
      mirroredEntitlements,
      mirrorSyncedAtMs,
      nowMs: Date.now(),
    });
    if (!arrivalPass) return resolved;
    return { ...resolved, customerInfo: withPrintPass(resolved.customerInfo, arrivalPass, Date.now()) };
  }, [customerInfo, customerInfoStatus, customerInfoLastVerifiedAtMs, mirroredEntitlements, mirrorSyncedAtMs, arrivalPass]);

  const owned = useMemo(() => ownershipFromCustomerInfo(effectiveCustomerInfo.customerInfo), [effectiveCustomerInfo.customerInfo]);

  return { effectiveCustomerInfo, owned, onPaidPlan: planOf(owned) !== "free", arrivalPassPending };
}
