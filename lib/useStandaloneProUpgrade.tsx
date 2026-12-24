"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { useCookPilotAuth } from "@/components/CookPilotAuth";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import type { ProDialogImage } from "@/lib/proUpgradeCopy";
import { paywallViewed } from "@/lib/paywallSeen";
import {
  forgetProUpgradeIntent,
  rememberProUpgradeIntent,
  takeProUpgradeIntent,
} from "@/lib/proUpgradeIntent";
import type { ProBillingCycle } from "@/lib/proProduct";
import { loadRecipePrinterCustomerInfo, ownershipFromCustomerInfo } from "@/lib/recipePrinterPurchases";
import { planOf } from "@/lib/access/plans";
import { STUDIO_TRIGGERS, studioUpgradeCopy } from "@/lib/studioUpgradeCopy";
import { isGeneralUpgradeTrigger, paywallOffer, upgradeOfferFor, type PaidPlan } from "@/lib/upgradeOffer";
import { useProPurchase } from "@/lib/useProPurchase";
import { forgetImportPackIntent, useImportPackPurchase } from "@/lib/useImportPackPurchase";
import { offersImportPack } from "@/lib/importPackProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";

/**
 * The Pro upgrade dialog for a page that has no editor of its own — the home
 * page's Recipe apps picker, and the SEO captures. `/print` owns the same
 * dialog inside its page component, wired to everything a print job knows
 * (which lock opened it, what to resume afterwards); this is the same dialog
 * and the same purchase flow with none of that, so choosing Pro from the
 * front door no longer sends anyone off to /account to find a different one.
 *
 * Sign-in is the one place this differs from a plain "choose then buy". A
 * signed-out cook picks a plan first, the dialog turns into sign-in, and
 * checkout must start for THAT plan once an account exists. The plan is
 * written down (`rememberProUpgradeIntent`) so it survives a phone's
 * sign-in redirect, and the effect below is the only thing that spends it,
 * whether the page was reloaded or not: the dialog's own `onChoose` fires a
 * beat before this hook has an account to buy for, so for a signed-out cook
 * it does nothing and leaves the intent to the effect.
 */
export function useStandaloneProUpgrade(
  trigger: string,
  /** What the dialog says, when the trigger has its own wording. */
  copy?: {
    title?: string;
    context?: string;
    body?: string;
    benefits?: string[];
    ctaLabel?: string;
    images?: ProDialogImage[];
    listHeading?: string;
  },
  /** A plan chosen before this page loaded, still waiting on its sign-in:
      the dialog opens on the sign-in step for it (lib/proUpgradeIntent). */
  signInFor?: ProBillingCycle,
  /** The plan `signInFor` was chosen on. */
  signInPlan?: PaidPlan,
): {
  /** Opens the dialog, on a plan and period when the page already chose
      them (/pricing's Get Pro / Get Studio). */
  openProUpgrade: (choice?: { plan: PaidPlan; cycle: ProBillingCycle }) => void;
  /** Render this once, anywhere in the tree. */
  proUpgradeDialog: ReactNode;
  /** Something the cook should be told — a cancelled or failed checkout. */
  proMessage: string | null;
  /** True from the moment Pro is confirmed active in this session. */
  proJustActivated: boolean;
} {
  const { user } = useCookPilotAuth();
  const uid = user?.uid ?? null;
  const [open, setOpen] = useState(false);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  /** Whose customer info `customerInfo` is, so a purchase never starts against
      the previous account's answer (or before there is one). */
  const [customerInfoUid, setCustomerInfoUid] = useState<string | null>(null);
  const [pendingCycle, setPendingCycle] = useState<ProBillingCycle | null>(null);
  const [pendingPlan, setPendingPlan] = useState<PaidPlan>("pro");
  const [proMessage, setProMessage] = useState<string | null>(null);
  const [proJustActivated, setProJustActivated] = useState(false);

  // Out of free imports, a pack under Pro (docs/import-packs.md). Its notes go
  // where checkout's do, at the foot of the page.
  const closeDialog = useCallback(() => setOpen(false), []);
  const { importPack: packPrice } = useVisitorPrices();
  const importPack = useImportPackPurchase({
    user,
    trigger,
    price: packPrice,
    onDone: closeDialog,
    notify: setProMessage,
    notifyError: setProMessage,
  });

  const { proBusy, purchaseProAndContinue } = useProPurchase({
    customerInfo,
    setCustomerInfo,
    markCustomerInfoVerified: () => undefined,
    cookPilotUser: user,
    showToast: setProMessage,
    clearToast: () => setProMessage(null),
    onFreshPurchase: () => undefined,
  });

  // The entitlement read that `purchaseProAndContinue` checks first, so
  // choosing Pro on an account that already has it cannot start a second
  // checkout.
  useEffect(() => {
    if (!uid) {
      setCustomerInfo(null);
      setCustomerInfoUid(null);
      return;
    }
    let alive = true;
    loadRecipePrinterCustomerInfo(uid)
      .then((info) => {
        if (alive) setCustomerInfo(info);
      })
      .catch((error) => {
        console.warn("RecipePrinter: could not load Pro status", error);
      })
      .finally(() => {
        if (alive) setCustomerInfoUid(uid);
      });
    return () => {
      alive = false;
    };
  }, [uid]);

  // A plan chosen before signing in, spent once there is an account. Covers the
  // popup sign-in and, on a phone, the page coming back from the redirect.
  useEffect(() => {
    if (!uid) return;
    const intent = takeProUpgradeIntent();
    if (!intent) return;
    setPendingPlan(intent.plan ?? "pro");
    setPendingCycle(intent.cycle);
  }, [uid]);

  // Checkout, once there is an account AND its entitlement has been read. Runs
  // from an effect so it sees this render's `customerInfo`, not the one the
  // dialog's callback closed over.
  useEffect(() => {
    if (!pendingCycle || !uid || customerInfoUid !== uid) return;
    setPendingCycle(null);
    void purchaseProAndContinue(pendingCycle, (outcome) => {
      // A paying Pro member who chose Studio changes plan in Settings: this
      // page has no portal of its own to open from the click.
      if (outcome === "switch-plan") {
        setProMessage("You're on Pro. Switch to Studio from Settings, and you're refunded for the Pro time you haven't used.");
        setOpen(false);
        return;
      }
      setOpen(false);
      if (outcome === "purchased" || outcome === "already-active") setProJustActivated(true);
    }, { plan: pendingPlan, trigger });
    // `purchaseProAndContinue` is rebuilt every render; the values it reads are
    // this effect's own dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCycle, uid, customerInfoUid]);

  // Which plans this door offers (lib/upgradeOffer.ts), for the plan the
  // account is on once that's known; a visitor is on Free.
  const current = customerInfoUid === uid ? planOf(ownershipFromCustomerInfo(customerInfo)) : "free";
  const [choice, setChoice] = useState<{ plan: PaidPlan; cycle: ProBillingCycle } | null>(null);
  const openProUpgrade = useCallback((picked?: { plan: PaidPlan; cycle: ProBillingCycle }) => {
    setProMessage(null);
    // Nothing this door could sell them (a Pro member pressing Get Pro on
    // /pricing, a Studio member either button): say so, rather than a button
    // that does nothing.
    const sells =
      upgradeOfferFor(trigger, current) ?? ((picked?.plan ?? signInPlan) === "studio" ? upgradeOfferFor(STUDIO_TRIGGERS.general, current) : null);
    if (!sells && current !== "free") {
      setProMessage(current === "studio" ? "Studio is already on your account, with everything in Pro." : "Pro is already on your account.");
      return;
    }
    setChoice(picked ?? null);
    // Coming back to finish a sign-in is not another look at the paywall.
    // It opens on the plan the page picked, when this door sells it.
    const shown: { plans: readonly PaidPlan[]; start: PaidPlan } = sells ?? { plans: ["pro"], start: "pro" };
    const start = picked && shown.plans.includes(picked.plan) ? picked.plan : shown.start;
    if (!signInFor) {
      paywallViewed({
        trigger,
        ...paywallOffer({ plans: shown.plans, start }),
        ...(offersImportPack(trigger, shown.plans) ? { packOffered: true as const } : {}),
      });
    }
    setOpen(true);
  }, [trigger, signInFor, signInPlan, current]);
  // Studio chosen on a page whose own door offers a Pro member nothing:
  // Studio's general door, which offers them the switch.
  const doorOffer =
    upgradeOfferFor(trigger, current) ?? ((choice?.plan ?? signInPlan) === "studio" ? upgradeOfferFor(STUDIO_TRIGGERS.general, current) : null);
  // Opened on the plan the page chose, when this door sells it.
  const offer = doorOffer && choice && doorOffer.plans.includes(choice.plan) ? { ...doorOffer, start: choice.plan } : doorOffer;
  const proUpgradeDialog = open && offer ? (
    <ProUpgradeDialog
      busy={proBusy}
      cookPilotUser={user}
      {...(offer.start === "studio" && offer.layout !== "choice" ? studioUpgradeCopy(STUDIO_TRIGGERS.general) : copy)}
      signInFor={signInFor}
      signInPlan={signInPlan}
      onClose={() => {
        // Closing after picking a plan but before finishing sign-in must drop
        // the stored intent, or signing in later for something unrelated
        // would launch a checkout for a plan nobody committed to.
        forgetProUpgradeIntent();
        forgetImportPackIntent();
        setPendingCycle(null);
        setOpen(false);
      }}
      offer={offer}
      trigger={trigger}
      importPack={offersImportPack(trigger, offer.plans) ? importPack : undefined}
      initialCycle={choice?.cycle}
      general={isGeneralUpgradeTrigger(trigger)}
      onSignInRequired={(cycle, plan) => rememberProUpgradeIntent(trigger, cycle, plan)}
      onChoose={(cycle, plan) => {
        // Signed out, this is the dialog reporting a successful sign-in before
        // the account has reached this hook. The intent is already stored and
        // the effect above spends it when it does.
        if (!uid) return;
        setPendingPlan(plan);
        setPendingCycle(cycle);
      }}
    />
  ) : null;

  return { openProUpgrade, proUpgradeDialog, proMessage, proJustActivated };
}
