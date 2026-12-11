"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { CheckIcon, ClockIcon, CrownIcon, ICON_SIZE } from "@/components/icons";
import { Badge } from "@/components/Controls";
import { hasPartnerEntitlement } from "@/lib/partner";
import { usePartnerMenuRow } from "@/lib/partnerMenu";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import { BASIC_BENEFITS, PRO_BENEFITS } from "@/lib/proUpgradeCopy";
import { STUDIO_BENEFITS } from "@/lib/studioUpgradeCopy";
import { STUDIO_LIVE, STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";
import { FreePlanCards } from "@/components/FreePlanCards";
import { FreePlanSummary, PlanHeading } from "@/components/AccountPlanCard";
import { PLAN_TAGLINE } from "@/lib/studioUpgradeCopy";
import { isGeneralUpgradeTrigger, upgradeOfferFor } from "@/lib/upgradeOffer";
import { planOf } from "@/lib/access/plans";
import { AccountCookbookPurchases } from "@/components/AccountCookbookPurchases";
import { AccountGiftPurchases } from "@/components/AccountGiftPurchases";
import { AccountAvailableGifts } from "@/components/AccountAvailableGifts";
import { track } from "@/lib/analytics";
import {
  hasProEntitlement,
  loadRecipePrinterCustomerInfo,
  proManagementUrl,
  proPaidPrice,
  ownershipFromCustomerInfo,
  proSubscriptionDetails,
} from "@/lib/recipePrinterPurchases";
import { useProPurchase } from "@/lib/useProPurchase";
import { openPlanPortal } from "@/lib/planPortal";
import { PRO_CHANGED_EVENT } from "@/lib/proWelcome";
import { resolveEffectiveCustomerInfo, type CustomerInfoLoadStatus } from "@/lib/proAccessFallback";
import { loadRecipePrinterUserProfile, type RecipePrinterMirroredEntitlement } from "@/lib/recipePrinterUserProfile";
import { PRO_PRICE_FALLBACKS } from "@/lib/proProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { clearImportsUnlimited, markImportsUnlimited } from "@/lib/importMeter";


function formatDate(ms: number | null): string | null {
  if (ms === null) return null;
  return new Date(ms).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * RecipePrinter Plan status/management — lifted out of the old `AccountMenu`
 * dropdown onto `/account`, which is always its "open" state now that it's a
 * page section rather than a popover: every load-on-open gate that dropdown
 * had (`if (!open || !uid) return`) is just `if (!uid) return` here.
 *
 * Sign out lives on its own, directly in app/account/page.tsx — it isn't
 * part of your plan, it's part of your session, and grouping it under "Plan"
 * read as if ending your session were a billing action.
 */
export function AccountProStatus({ user }: { user: User }) {
  const uid = user.uid;
  const [proCustomerInfo, setProCustomerInfo] = useState<CustomerInfo | null>(null);
  const [proInfoStatus, setProInfoStatus] = useState<CustomerInfoLoadStatus>("idle");
  const [proInfoLastVerifiedAtMs, setProInfoLastVerifiedAtMs] = useState<number | null>(null);
  const [proMirroredEntitlements, setProMirroredEntitlements] =
    useState<Record<string, RecipePrinterMirroredEntitlement> | null>(null);
  const [proMirrorSyncedAtMs, setProMirrorSyncedAtMs] = useState<number | null>(null);
  const [proInfoLoading, setProInfoLoading] = useState(false);
  const [proMessage, setProMessage] = useState<string | null>(null);
  const { label: price, format: formatPaid, currency, free } = useVisitorPrices();

  const refreshProCustomerInfo = useCallback(async () => {
    const [liveResult, mirrorResult] = await Promise.allSettled([
      loadRecipePrinterCustomerInfo(uid),
      loadRecipePrinterUserProfile(uid),
    ]);
    if (liveResult.status === "fulfilled") {
      setProCustomerInfo(liveResult.value);
      setProInfoStatus("ok");
      setProInfoLastVerifiedAtMs(Date.now());
    } else {
      console.warn("RecipePrinter: could not load live Pro status", liveResult.reason);
      setProInfoStatus("error");
    }
    if (mirrorResult.status === "fulfilled") {
      setProMirroredEntitlements(mirrorResult.value.mirroredEntitlements);
      setProMirrorSyncedAtMs(mirrorResult.value.syncedAtMs);
    } else {
      console.warn("RecipePrinter: could not load Pro status mirror", mirrorResult.reason);
    }
  }, [uid]);

  useEffect(() => {
    setProInfoLoading(true);
    void refreshProCustomerInfo().finally(() => setProInfoLoading(false));
  }, [refreshProCustomerInfo]);

  // `managementURL` opens RevenueCat's billing portal in a new tab, so there
  // is no in-app navigation to hook when the cook comes back from canceling
  // or changing plans. Refetch on refocus so the "active until {date}" line
  // updates without a manual reload.
  useEffect(() => {
    function onFocus() {
      void refreshProCustomerInfo();
    }
    window.addEventListener("focus", onFocus);
    // And when Pro changes while this page is open.
    window.addEventListener(PRO_CHANGED_EVENT, onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(PRO_CHANGED_EVENT, onFocus);
    };
  }, [refreshProCustomerInfo]);

  const effectiveProInfo = useMemo(
    () =>
      resolveEffectiveCustomerInfo({
        liveCustomerInfo: proCustomerInfo,
        liveStatus: proInfoStatus,
        liveLastVerifiedAtMs: proInfoLastVerifiedAtMs,
        mirroredEntitlements: proMirroredEntitlements,
        mirrorSyncedAtMs: proMirrorSyncedAtMs,
        nowMs: Date.now(),
      }),
    [proCustomerInfo, proInfoStatus, proInfoLastVerifiedAtMs, proMirroredEntitlements, proMirrorSyncedAtMs],
  );
  const proDetails = proSubscriptionDetails(effectiveProInfo.customerInfo);
  const planName = proDetails.plan === "studio" ? "Studio" : "Pro";
  // The free-import count follows the plan this page knows, by the rule
  // /print has: Pro switches it off, and a live answer of "not Pro" (an ended
  // subscription) switches it back on. Without it a Pro member on a phone
  // that hadn't opened /print was shown "10 free recipe imports" in the
  // account menu. A failed read changes nothing.
  const hasPro = hasProEntitlement(effectiveProInfo.customerInfo);
  // Free cookbooks (the `partner` entitlement) come with partner and gift invites alike; only a
  // real partner gets the badge, by the same flag as their Partner menu row.
  const isPartner = hasPartnerEntitlement(effectiveProInfo.customerInfo);
  const isRealPartner = usePartnerMenuRow(uid, true);
  useEffect(() => {
    if (hasPro) markImportsUnlimited();
    else if (proInfoStatus === "ok") clearImportsUnlimited();
  }, [hasPro, proInfoStatus]);
  // Pro granted for good (or for years, like an early buyer's lifetime grant)
  // has nothing to say about ending and nothing to resubscribe to. It shows as
  // plain Pro: no end date, no Resubscribe. Within a year, a non-renewing Pro
  // still says when it ends.
  const proEndsFarOff =
    !proDetails.willRenew &&
    (proDetails.expiresAtMs === null || proDetails.expiresAtMs - Date.now() > 365 * 24 * 60 * 60 * 1000);
  const paidPrice = proPaidPrice(effectiveProInfo.customerInfo);
  const proManagementLink = proManagementUrl(effectiveProInfo.customerInfo);
  const [openingPortal, setOpeningPortal] = useState(false);
  /** Resubscribing from Pro with no subscription behind it: pick a cycle. */
  const [showProUpgradeDialog, setShowProUpgradeDialog] = useState(false);

  /**
   * Straight into the billing portal, already signed in.
   *
   * RevenueCat's own `managementURL` asks for an email and mails a sign-in
   * link; the server can hand back one that skips that (app/api/pro/manage).
   * The tab is opened HERE, inside the click, and pointed at the link once it
   * arrives: opened after the `await`, Safari would block it as a popup.
   */
  async function openBillingPortal(onNoSubscription?: () => void) {
    setOpeningPortal(true);
    try {
      const opened = await openPlanPortal({ getIdToken: () => user.getIdToken(), fallbackUrl: proManagementLink });
      if (opened === "no-subscription" && onNoSubscription) {
        onNoSubscription();
        return;
      }
      if (opened !== "opened") {
        setProMessage("Couldn't open billing right now. Please try again in a moment.");
      }
    } finally {
      setOpeningPortal(false);
    }
  }

  const { proBusy, purchaseProAndContinue } = useProPurchase({
    customerInfo: effectiveProInfo.customerInfo,
    setCustomerInfo: setProCustomerInfo,
    markCustomerInfoVerified: () => {
      setProInfoStatus("ok");
      setProInfoLastVerifiedAtMs(Date.now());
    },
    cookPilotUser: user,
    showToast: setProMessage,
    clearToast: () => setProMessage(null),
    // No print/export action to return to from here — this is a standing
    // status surface, not something a purchase resumes into.
    onFreshPurchase: () => undefined,
  });

  // With Studio live (Amelia, 2026-12-10): one card for the plan you're on,
  // and the upgrade dialog for anything new.
  const [dialog, setDialog] = useState<"upgrade" | "resubscribe" | null>(null);
  const currentPlan = planOf(ownershipFromCustomerInfo(effectiveProInfo.customerInfo));
  const upgradeOffer = upgradeOfferFor("account_menu", currentPlan);
  /** A subscription, rather than access given some other way (a gift, a
      promotion, an early buyer's lifetime grant), which has no billing. */
  const subscribed = proDetails.cycle !== null;
  const endsOn = formatDate(proDetails.expiresAtMs);

  function paidPlanCard() {
    const priceLine =
      paidPrice && proDetails.cycle
        ? `${formatPaid(paidPrice.amount, paidPrice.currency)}${proDetails.cycle === "annual" ? " a year" : " a month"}`
        : proDetails.cycle && currency === "USD"
          ? price((proDetails.plan === "studio" ? STUDIO_PRICE_FALLBACKS : PRO_PRICE_FALLBACKS)[proDetails.cycle])
              .replace(/\s*\/\s*(mo|month)\.?$/i, " a month")
              .replace(/\s*\/\s*(yr|year)$/i, " a year")
          : null;
    const cancelled = subscribed && !proDetails.willRenew && !proEndsFarOff;
    const granted = !subscribed && !proDetails.willRenew;
    return (
      <div className="flex flex-col gap-cp-3 rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
        <div className="flex items-start justify-between gap-cp-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
              <p className="text-cp-body font-extrabold text-ink">{planName}</p>
              <Badge tone="success">Your plan</Badge>
              {isRealPartner && <Badge>Partner</Badge>}
            </div>
            <p className="text-cp-small text-ink-soft">{PLAN_TAGLINE[proDetails.plan]}</p>
            {isPartner && <p className="mt-1 text-cp-small font-bold text-ink">Free cookbooks are included too.</p>}
          </div>
          {/* What they pay, never today's price list. */}
          {priceLine && (
            <div className="shrink-0 text-right">
              <p className="text-cp-body font-bold text-ink">{priceLine}</p>
              <p className="text-cp-small text-ink-soft">{proDetails.cycle === "annual" ? "Billed yearly" : "Billed monthly"}</p>
            </div>
          )}
        </div>

        {/* When it renews or ends, for whichever way they have it. */}
        {cancelled ? (
          <div className="flex items-start gap-cp-2 rounded-lg border border-[var(--cp-premium-bright)] px-cp-3 py-cp-2">
            <ClockIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0 text-[var(--cp-premium)]" />
            <div>
              <p className="text-cp-small font-bold text-ink">Ends {endsOn ?? "at the end of your paid period"}</p>
              <p className="text-cp-small text-ink-soft">
                Your subscription is cancelled. Resubscribe before then to keep {planName}.
              </p>
            </div>
          </div>
        ) : proDetails.willRenew ? (
          <p className="text-cp-small text-ink">
            <span className="font-bold">Renews {endsOn ?? "soon"}</span>
          </p>
        ) : granted && proDetails.expiresAtMs === null ? (
          <p className="text-cp-small text-ink">
            <span className="font-bold">Lifetime access.</span> Nothing renews and you&rsquo;re never charged.
          </p>
        ) : granted ? (
          <p className="text-cp-small text-ink">
            <span className="font-bold">Included until {endsOn}.</span>{" "}
            {proEndsFarOff
              ? "Nothing renews and you're never charged."
              : `It's not a subscription, so nothing renews. Subscribe any time to keep ${planName} after that.`}
          </p>
        ) : null}

        {/* The actions for that situation. Changing plan, billing and
            cancelling all happen in the billing portal, where the change is
            confirmed; an upgrade is the upgrade dialog. */}
        <div className="flex flex-wrap gap-cp-2">
          {proDetails.willRenew && subscribed ? (
            <>
              {proDetails.plan === "pro" ? (
                <button
                  type="button"
                  className="btn btn-primary btn-compact"
                  disabled={openingPortal || proBusy}
                  onClick={() => {
                    track("paywall_viewed", { trigger: "account_menu" });
                    setDialog("upgrade");
                  }}
                >
                  Upgrade to Studio
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  disabled={openingPortal}
                  onClick={() => {
                    track("manage_subscription_clicked", { intent: "change_plan" });
                    void openBillingPortal();
                  }}
                >
                  Switch to Pro
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                disabled={openingPortal}
                onClick={() => {
                  track("manage_subscription_clicked", {});
                  void openBillingPortal();
                }}
              >
                Manage billing
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-compact"
                disabled={openingPortal}
                onClick={() => {
                  track("manage_subscription_clicked", { intent: "cancel" });
                  void openBillingPortal();
                }}
              >
                Cancel subscription
              </button>
            </>
          ) : cancelled ? (
            <button
              type="button"
              className="btn btn-primary btn-compact"
              disabled={openingPortal || proBusy}
              onClick={() => {
                track("resubscribe_clicked", {});
                void openBillingPortal(() => setDialog("resubscribe"));
              }}
            >
              {openingPortal || proBusy ? "Opening…" : "Resubscribe"}
            </button>
          ) : granted ? (
            <>
              {!proEndsFarOff && (
                <button
                  type="button"
                  className="btn btn-primary btn-compact"
                  disabled={proBusy}
                  onClick={() => {
                    track("resubscribe_clicked", {});
                    setDialog("resubscribe");
                  }}
                >
                  Subscribe to {planName}
                </button>
              )}
              {proDetails.plan === "pro" && (
                <button
                  type="button"
                  className={`btn btn-compact ${proEndsFarOff ? "btn-primary" : "btn-secondary"}`}
                  disabled={proBusy}
                  onClick={() => {
                    track("paywall_viewed", { trigger: "account_menu" });
                    setDialog("upgrade");
                  }}
                >
                  Upgrade to Studio
                </button>
              )}
            </>
          ) : null}
        </div>
        {proDetails.willRenew && subscribed && (
          <p className="text-cp-small text-ink-soft">
            {openingPortal
              ? "Opening your billing page…"
              : `If you cancel, you keep ${planName} until ${endsOn ?? "the end of the period you've paid for"}, and your books and cards stay saved.`}
          </p>
        )}
      </div>
    );
  }

  return (
    <section id="plan" className="mb-cp-6 scroll-mt-24 sm:mb-cp-7">
      <div>
        {/* On the page, not in a card: each plan is its own card below it,
            rather than cards inside a card. */}
        {/* Purchases: the plan, then the cookbooks bought. People came here
            looking for their cookbooks (Amelia, 2026-11-30). */}
        <h2 className="mb-cp-3 text-cp-h2 font-extrabold text-ink">Purchases</h2>
        {STUDIO_LIVE ? <PlanHeading /> : <h3 className="mb-cp-2 text-cp-body font-extrabold text-ink">Plan</h3>}
        {proInfoLoading ? (
          <p className="rounded-xl border border-line bg-card p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">Loading…</p>
        ) : effectiveProInfo.source === "none" && effectiveProInfo.stale ? (
          // A real RevenueCat/network failure with nothing to fall back on —
          // distinct from "Free plan" on purpose, so a temporary outage never
          // reads as having lost a subscription.
          <div className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
            <p className="text-cp-small text-ink-soft">Couldn&rsquo;t load your subscription status.</p>
            <button
              type="button"
              className="btn btn-secondary btn-compact mt-cp-2 w-full sm:w-auto"
              onClick={() => void refreshProCustomerInfo()}
            >
              Retry
            </button>
          </div>
        ) : STUDIO_LIVE ? (
          proDetails.active ? (
            paidPlanCard()
          ) : (
            <FreePlanSummary
              busy={proBusy}
              onUpgrade={() => {
                track("paywall_viewed", { trigger: "account_menu" });
                setDialog("upgrade");
              }}
            />
          )
        ) : proDetails.active ? (
          <div>

            {/* Same two cards a not-yet-subscriber sees, kept on purpose —
                the benefit lists are still the reminder of what this plan is
                worth, not just a receipt. The Pro card gets a low-opacity
                tint so the active plan is the one your eye lands on, and it's
                now the only place a subscription action lives: renewal date
                and price sit right there, and the one button links straight
                out to actually manage or cancel it — no "Downgrade" button of
                ours that just opens a page where you press cancel again.
                Free goes back to being a plain comparison card with nothing
                to click, since there's no action to start from that side
                while you're on Pro. */}
            <div className="grid gap-cp-3 sm:grid-cols-2">
              {/* On a phone the cards stack, and the Free one, read first, looked
                  like the plan you're on ("10 free recipe imports"). There it's
                  left out: a Pro member's plan is the one card. Side by side
                  from 640px up, where the comparison reads as one. */}
              <div className="hidden h-full flex-col rounded-xl border border-line bg-card p-cp-5 sm:flex">
                <h3 className="text-cp-body font-extrabold text-ink">Free</h3>
                <p className="mt-1 text-cp-body font-bold text-ink-soft">{free}</p>
                <ul className="mt-cp-2 flex flex-1 flex-col gap-cp-1">
                  {BASIC_BENEFITS.map((benefit) => (
                    <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink-soft">
                      <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
                      {benefit}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex h-full flex-col rounded-xl border border-line bg-[color-mix(in_srgb,var(--cp-premium-soft)_30%,var(--cp-card))] p-cp-4 sm:p-cp-5">
                <div className="flex items-center gap-2">
                  <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
                  <h3 className="text-cp-body font-extrabold text-ink">{planName}</h3>
                  <Badge tone="success">Your plan</Badge>
                  {isRealPartner && <Badge>Partner</Badge>}
                </div>
                {isPartner && (
                  <p className="mt-1 text-cp-small font-bold text-ink">
                    Free cookbooks are included too.
                  </p>
                )}
                {/* What they pay, not today's price list. When RevenueCat
                    does not say, the dollar price is only a safe guess for
                    someone still quoted in dollars; with neither, no line
                    (the badge above already says it's theirs). */}
                {(paidPrice && proDetails.cycle) || (proDetails.cycle && currency === "USD") ? (
                  <p className="mt-1 text-cp-body font-bold text-ink-soft">
                    {paidPrice && proDetails.cycle
                      ? `${formatPaid(paidPrice.amount, paidPrice.currency)}${proDetails.cycle === "annual" ? "/yr" : "/mo"}`
                      : price((proDetails.plan === "studio" ? STUDIO_PRICE_FALLBACKS : PRO_PRICE_FALLBACKS)[proDetails.cycle!])}
                  </p>
                ) : null}
                {proEndsFarOff ? null : proDetails.willRenew ? (
                  <p className="mt-1 text-cp-small font-bold text-ink">
                    Renews {formatDate(proDetails.expiresAtMs) ?? "soon"}
                  </p>
                ) : (
                  // Its own bordered notice rather than one more line in the
                  // card: Pro ending is the one thing here that needs noticing.
                  <div className="mt-cp-2 flex items-start gap-cp-2 rounded-lg border border-[var(--cp-premium-bright)] bg-[var(--cp-card)] px-cp-3 py-cp-2">
                    <ClockIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0 text-[var(--cp-premium)]" />
                    <div>
                      <p className="text-cp-small font-bold text-ink">
                        Ends {formatDate(proDetails.expiresAtMs) ?? "at the end of your paid period"}
                      </p>
                      <p className="text-cp-small text-ink-soft">
                        You can pick {planName} back up any time before then.
                      </p>
                    </div>
                  </div>
                )}
                <ul className="mt-cp-2 flex flex-1 flex-col gap-cp-1">
                  <li className="flex items-start gap-cp-2 text-cp-small font-semibold text-ink">
                    <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
                    Everything in Free
                  </li>
                  {(proDetails.plan === "studio" ? STUDIO_BENEFITS : PRO_BENEFITS).map((benefit) => (
                    <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink-soft">
                      <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
                      <div className="min-w-0 flex-1">{benefit}</div>
                    </li>
                  ))}
                </ul>

                {proEndsFarOff ? null : proDetails.willRenew && STUDIO_LIVE ? (
                  // With Studio live, changing plan and cancelling are each
                  // their own plain button, so nobody hunts for how to stop
                  // ("Subscribing with confidence" in the pricing plan). Both
                  // open the billing portal, where the change is confirmed.
                  <>
                    <div className="mt-cp-3 grid grid-cols-1 gap-cp-2 sm:grid-cols-2">
                      <button
                        type="button"
                        className="btn btn-secondary btn-compact w-full"
                        disabled={openingPortal}
                        onClick={() => {
                          track("manage_subscription_clicked", { intent: "change_plan" });
                          void openBillingPortal();
                        }}
                      >
                        {proDetails.plan === "studio" ? "Switch to Pro" : "Change plan"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-compact w-full"
                        disabled={openingPortal}
                        onClick={() => {
                          track("manage_subscription_clicked", { intent: "cancel" });
                          void openBillingPortal();
                        }}
                      >
                        Cancel subscription
                      </button>
                    </div>
                    <p className="mt-cp-2 text-cp-small text-ink-soft">
                      {openingPortal
                        ? "Opening your billing page…"
                        : `Your books and cards stay saved whichever you choose. If you cancel, ${planName} stays on until ${formatDate(proDetails.expiresAtMs) ?? "the end of the period you've paid for"}.`}
                    </p>
                  </>
                ) : proDetails.willRenew ? (
                  // Opens RevenueCat's own hosted billing portal, where
                  // canceling actually happens — there's no separate
                  // "Downgrade" step of ours in front of it anymore.
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact mt-cp-3 w-full"
                    disabled={openingPortal}
                    onClick={() => {
                      track("manage_subscription_clicked", {});
                      void openBillingPortal();
                    }}
                  >
                    {openingPortal ? "Opening…" : "Manage subscription"}
                  </button>
                ) : (
                  // Canceled, but Pro is still running. A canceled web
                  // subscription is resumed in RevenueCat's billing portal
                  // (renewal back on, access never lapses). Pro with no
                  // subscription behind it — a promotional grant — has no
                  // portal, so it goes straight to checkout instead; the
                  // server has confirmed there is nothing to double-charge.
                  // This used to always start a checkout, which
                  // `useProPurchase` refuses while Pro is active, so the
                  // button did nothing at all.
                  <button
                    type="button"
                    className="btn btn-primary btn-compact mt-cp-3 w-full"
                    disabled={openingPortal || proBusy}
                    onClick={() => {
                      track("resubscribe_clicked", {});
                      void openBillingPortal(() => setShowProUpgradeDialog(true));
                    }}
                  >
                    {openingPortal || proBusy ? "Opening…" : "Resubscribe"}
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          // A flat "Free plan" line with nothing under it answered the
          // status question honestly but sold nothing — the one place in the
          // app that should make the case for Pro to someone who hasn't
          // bought it yet was the quietest screen about it. Side by side so
          // the difference is what's on the Pro card, not a claim to take on
          // faith; the Pro list opens with "Everything in Free" rather than
          // repeating the same three lines, and then the real benefit list
          // `ProUpgradeDialog` itself leads with, so this and the dialog it
          // opens never disagree about what Pro includes.
          <FreePlanCards
            busy={proBusy}
            onUpgrade={(cycle, plan) => {
              track("paywall_viewed", { trigger: "account_menu" });
              track("pro_continue_clicked", { cycle, plan });
              void purchaseProAndContinue(cycle, () => undefined, { plan });
            }}
          />
        )}
        {proMessage && <p className="mt-1 text-cp-small text-ink-soft">{proMessage}</p>}
        <AccountAvailableGifts uid={uid} />
        <AccountCookbookPurchases uid={uid} onlyIfBought={isPartner || STUDIO_LIVE} />
        <AccountGiftPurchases uid={uid} />
      </div>

      {STUDIO_LIVE && dialog && (dialog === "resubscribe" || upgradeOffer) && (
        // The upgrade dialog every other door opens: both plans for Free,
        // Studio for Pro (its switch made in the billing portal, D16), or
        // the plan you had, to subscribe to again.
        <ProUpgradeDialog
          busy={proBusy}
          cookPilotUser={user}
          onClose={() => setDialog(null)}
          offer={
            dialog === "resubscribe"
              ? { plans: [proDetails.plan], start: proDetails.plan, layout: "single" }
              : upgradeOffer!
          }
          general={dialog === "upgrade" && isGeneralUpgradeTrigger("account_menu")}
          onSwitchPlan={
            dialog === "upgrade" && proDetails.active && proDetails.cycle && proDetails.willRenew
              ? () => {
                  setDialog(null);
                  track("manage_subscription_clicked", { intent: "change_plan" });
                  void openBillingPortal();
                }
              : undefined
          }
          onChoose={(cycle, plan) => {
            track("pro_continue_clicked", { cycle, plan });
            void purchaseProAndContinue(
              cycle,
              (outcome) => {
                if (outcome === "switch-plan") {
                  void openBillingPortal();
                }
                setDialog(null);
              },
              { plan, allowWhileActive: dialog === "resubscribe" },
            );
          }}
        />
      )}
      {!STUDIO_LIVE && showProUpgradeDialog && (
        <ProUpgradeDialog
          busy={proBusy}
          cookPilotUser={user}
          onClose={() => setShowProUpgradeDialog(false)}
          onChoose={(cycle) =>
            void purchaseProAndContinue(cycle, () => setShowProUpgradeDialog(false), {
              allowWhileActive: true,
            })
          }
        />
      )}
    </section>
  );
}
