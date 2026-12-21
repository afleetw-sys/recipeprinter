"use client";

import { isBlackFridayLive } from "@/lib/blackFriday";
import { useRef, useState } from "react";
import type { User } from "firebase/auth";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { track, truncateReason } from "@/lib/analytics";
import { friendlyPurchaseSetupError } from "@/lib/friendlyErrors";
import {
  currentAccountUser,
  AlreadySubscribedError,
  hasPaidProSubscription,
  ownershipFromCustomerInfo,
  loadStripeEarly,
  purchaseRecipePrinterPro,
  purchaseRecipePrinterStudio,
  purchaseRecipePrinterStudioAddon,
  studioAddonStatusOf,
} from "@/lib/recipePrinterPurchases";
import { forgetDiscountCode, rememberedDiscountCode } from "@/lib/discountCode";
import { announceProWelcome } from "@/lib/proWelcome";
import type { ProBillingCycle } from "@/lib/proProduct";
import { holdsPlan, type PlanId } from "@/lib/access/plans";

interface UseProPurchaseOptions {
  /** Links the account to RevenueCat before checkout when the page's own link
      hasn't landed (`usePremiumTemplatePurchase`'s `linkAccountCustomer`),
      returning its fresh purchases, or null when nothing needed linking.
      Omitted where the account's uid is already the only identity in play. */
  linkCustomer?: (uid: string) => Promise<CustomerInfo | null>;
  customerInfo: CustomerInfo | null;
  /** Pushes the fresh `CustomerInfo` a purchase returns into the shared state
      `usePremiumTemplatePurchase` owns, so every other gate (theme lock, card
      size lock) sees the new Pro entitlement immediately. */
  setCustomerInfo: (info: CustomerInfo) => void;
  /** A successful purchase call is itself a live, successful RevenueCat
      verification — mark it as such the same way `usePremiumTemplatePurchase`
      does internally, so a fallback to the Firestore mirror never lingers
      past the moment a fresh purchase just proved the live SDK works. */
  markCustomerInfoVerified: () => void;
  cookPilotUser: User | null;
  showToast: (message: string) => void;
  /** For a failure the cook needs to notice; falls back to `showToast`. */
  showErrorToast?: (message: string) => void;
  clearToast: () => void;
  onFreshPurchase: () => void;
}

/**
 * How a purchase attempt concluded, so the caller can decide what to do next
 * without re-deriving it from a boolean. "purchased" and "already-active"
 * both mean "Pro is active now, proceed"; "cancelled" and "failed" both mean
 * "show what happened and go back to the editor" — a canceled checkout must
 * not strand the cook in a modal with no way forward.
 */
/** "switch-plan": a paying Pro member chose Studio. Checkout never opens for
    them (it would start a second subscription, decision D16); their plan is
    changed in the customer portal (lib/planPortal.ts). */
export type ProPurchaseOutcome = "purchased" | "already-active" | "cancelled" | "failed" | "switch-plan";

/** Which plan a checkout is for. Analytics keeps `product: "pro"` for Pro and
    says `"studio"` for Studio, so saved Pro funnels read as before. */
export type PlanChoice = Exclude<PlanId, "free"> | "studio_addon";

/**
 * Owns the RecipePrinter Pro subscription purchase. Mirrors
 * `useCookbookPurchase`'s "buy → hand control back to caller" shape rather
 * than `usePremiumTemplatePurchase`'s "buy → print directly" one, since Pro
 * (like cookbook, unlike a single template) can be the second of two gates
 * still standing after it clears (a locked card size AND a locked cookbook,
 * say) — the caller re-runs its own gate check rather than this hook
 * assuming printing is now unconditionally safe.
 */
export function useProPurchase({
  linkCustomer,
  customerInfo,
  setCustomerInfo,
  markCustomerInfoVerified,
  cookPilotUser,
  showToast,
  showErrorToast = showToast,
  clearToast,
  onFreshPurchase,
}: UseProPurchaseOptions) {
  const [proBusy, setProBusy] = useState(false);
  // `proBusy` is state, so two calls in the same tick both read it as false.
  // Signing in inside the upgrade dialog on /print does exactly that (the
  // dialog's onChoose and the page's resume-after-sign-in effect), and
  // RevenueCat refuses the second checkout with "another request in flight"
  // (backend 7638), which Stripe shows as "Something went wrong" over the
  // real one. The ref sees the first call immediately.
  const checkoutOpenRef = useRef(false);

  /** Buys Pro, then hands control back to `onSettled` with the outcome —
   *  called for every ending (success, cancel, or failure), never just the
   *  happy path, so a caller can always close its dialog and return to the
   *  editor rather than leaving a canceled checkout stranded on screen.
   *  Checks the already-loaded entitlement first so choosing Pro twice in
   *  one session — or clicking through a stale dialog — can't start a second
   *  checkout for a subscription the customer already holds. */
  async function purchaseProAndContinue(
    cycle: ProBillingCycle,
    onSettled: (outcome: ProPurchaseOutcome) => void,
    /** Skip the already-active check. Only for a cook whose Pro comes from
     *  something with no subscription behind it (a promotional grant), which
     *  the server has confirmed — there is nothing to double-charge against. */
    {
      allowWhileActive = false,
      plan = "pro",
      trigger,
    }: {
      allowWhileActive?: boolean;
      plan?: PlanChoice;
      /** The upgrade door it was bought from (`paywall_viewed`'s trigger), on
          every purchase event, so a sale can be credited to the paywall that
          made it (import packs, docs/import-packs.md). */
      trigger?: string;
    } = {},
  ) {
    // The add-on is Studio on top of Pro Annual (lib/studioAddon.ts): held
    // once Studio is, and only ever sold to an account that may add it.
    const planId: PlanId = plan === "studio_addon" ? "studio" : plan;
    const holds = (info: CustomerInfo | null) => holdsPlan(ownershipFromCustomerInfo(info), planId);
    if (plan === "studio_addon" && !holds(customerInfo) && studioAddonStatusOf(customerInfo) !== "eligible") {
      onSettled("failed");
      return;
    }
    if (!allowWhileActive && holds(customerInfo)) {
      onSettled("already-active");
      return;
    }
    if (plan === "studio" && hasPaidProSubscription(customerInfo)) {
      onSettled("switch-plan");
      return;
    }

    // Already checking out: drop this request without settling it. The open
    // checkout settles for both, and settling twice would resume a print twice.
    if (checkoutOpenRef.current) return;
    checkoutOpenRef.current = true;

    setProBusy(true);
    clearToast();
    // Monthly during the sale is the intro-priced product (lib/blackFriday.ts).
    const sale =
      plan === "pro" && cycle === "monthly" && isBlackFridayLive() ? { discount: "black_friday" as const } : {};
    const door = trigger ? { trigger } : {};
    // Bought as the account's uid, linked first, never whatever id the page
    // held: nothing while sign-in's link was still out (or for good once it
    // failed), or the guest id when checkout fires straight after signing in
    // from the plan dialog, whose render hasn't seen the account yet.
    let customerId: string | undefined;
    try {
      const account = cookPilotUser ?? (await currentAccountUser());
      // Every caller signs the cook in before offering checkout.
      if (!account) {
        onSettled("failed");
        return;
      }
      customerId = account.uid;
      // Stripe.js downloads while the account is linked, not after: it doesn't
      // depend on who is buying (lib/checkoutLoad.test.ts).
      loadStripeEarly();
      const linkedInfo = linkCustomer ? await linkCustomer(customerId) : null;
      if (!allowWhileActive && holds(linkedInfo)) {
        onSettled("already-active");
        return;
      }
      if (plan === "studio" && hasPaidProSubscription(linkedInfo)) {
        onSettled("switch-plan");
        return;
      }
      track("purchase_started", { product: plan, cycle, customerId, ...sale, ...door });
      const result =
        plan === "studio"
          ? await purchaseRecipePrinterStudio({ userId: customerId, email: account.email, cycle, discountCode: rememberedDiscountCode() })
          : plan === "studio_addon"
            ? await purchaseRecipePrinterStudioAddon({ userId: customerId, email: account.email })
            : await purchaseRecipePrinterPro({ userId: customerId, email: account.email, cycle });
      setCustomerInfo(result.customerInfo);
      markCustomerInfoVerified();

      if (result.cancelled) {
        track("purchase_cancelled", { product: plan, cycle, customerId, ...sale, ...door });
        onSettled("cancelled");
        return;
      }

      track("purchase_completed", {
        product: plan,
        cycle,
        customerId,
        ...sale, ...door,
      });

      if (!holds(result.customerInfo)) {
        showErrorToast(
          plan !== "pro"
            ? "Your purchase went through, but Studio isn't ready yet. Wait a moment, then try again."
            : "Your purchase went through, but Pro isn't ready yet. Wait a moment, then try again.",
        );
        onSettled("failed");
        return;
      }

      // A link's code is spent once it's been used at checkout.
      if ("discountCode" in result && result.discountCode) forgetDiscountCode();
      onFreshPurchase();
      announceProWelcome({ plan: plan === "pro" ? "pro" : "studio" });
      onSettled("purchased");
    } catch (error) {
      // Checkout's own fresh read found the plan already paid for.
      if (error instanceof AlreadySubscribedError) {
        onSettled(error.outcome);
        return;
      }
      // See the same catch in usePremiumTemplatePurchase/useCookbookPurchase:
      // a charge that clears upstream and then throws here would otherwise
      // leave no event at all.
      track("purchase_failed", {
        product: plan,
        cycle,
        reason: truncateReason(error),
        customerId,
        ...sale, ...door,
      });
      showErrorToast(friendlyPurchaseSetupError(error));
      onSettled("failed");
    } finally {
      checkoutOpenRef.current = false;
      setProBusy(false);
    }
  }

  return { proBusy, purchaseProAndContinue };
}
