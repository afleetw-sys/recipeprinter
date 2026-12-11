"use client";

import { useState } from "react";
import { AccountImportAllowanceUsage } from "@/components/AccountImportAllowanceUsage";
import { SegmentedControl } from "@/components/Controls";
import { PlanPicker, PlanSwap } from "@/components/PlanPicker";
import { CheckIcon, CrownIcon, ICON_SIZE } from "@/components/icons";
import { track } from "@/lib/analytics";
import { DEFAULT_PRO_CYCLE, PRO_MONTHLY_PRICE_FALLBACK, type ProBillingCycle } from "@/lib/proProduct";
import { BASIC_BENEFITS, FREE_IMPORTS_BENEFIT, PRO_BENEFITS, PRO_DIALOG_BENEFITS } from "@/lib/proUpgradeCopy";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { BLACK_FRIDAY_PRO_MONTHLY_MONTHS, BLACK_FRIDAY_PRO_MONTHLY_PRICE, proCycleToOpenOn } from "@/lib/blackFriday";
import { useSaleLive } from "@/lib/useSaleLive";
import { STUDIO_LIVE, STUDIO_MONTHLY_PROMISE } from "@/lib/studioProduct";
import { STUDIO_ADDS, STUDIO_BENEFITS } from "@/lib/studioUpgradeCopy";
import type { PaidPlan } from "@/lib/upgradeOffer";

const CYCLE_OPTIONS = (first: ProBillingCycle) =>
  first === "annual"
    ? [
        { id: "annual" as const, label: "Yearly" },
        { id: "monthly" as const, label: "Monthly" },
      ]
    : [
        { id: "monthly" as const, label: "Monthly" },
        { id: "annual" as const, label: "Yearly" },
      ];

function PlanBenefits({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-cp-2">
      {lines.map((benefit) => (
        <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink">
          <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
          {benefit}
        </li>
      ))}
    </ul>
  );
}

/**
 * Free beside Pro, for someone on the free plan: Settings' Plan section,
 * signed in (`AccountProStatus`) or not (app/account/page.tsx), so the two
 * can't disagree about what Pro includes or costs. What Upgrade does is the
 * caller's: checkout for an account, sign-in first for a visitor.
 */
export function FreePlanCards({
  busy = false,
  onUpgrade,
}: {
  busy?: boolean;
  /** Checkout (or sign-in first) for the plan and cycle chosen. */
  onUpgrade: (cycle: ProBillingCycle, plan: PaidPlan) => void;
}) {
  /** Only changes which price the Pro card quotes before you've bought
      anything — `ProUpgradeDialog` still has its own cycle picker once
      you're actually choosing. */
  const [billingCycle, setBillingCycle] = useState<ProBillingCycle>(proCycleToOpenOn);
  const [plan, setPlan] = useState<PaidPlan>("pro");
  const saleLive = useSaleLive();
  const { label: price, annualSavingsPercent, annualPerMonth, annualTotal, free, studioMonthly, studioAnnualPerMonth, studioAnnualTotal } =
    useVisitorPrices();

  // With Studio live, the plan you're on, then the same plan picker as the
  // upgrade dialog (Amelia, 2026-12-10): one Yearly / Monthly switch over
  // both plans, a row each, the picked plan's list, one button and the
  // reassurance under it.
  if (STUDIO_LIVE) {
    const studio = plan === "studio";
    const onSale = !studio && saleLive && billingCycle === "monthly";
    return (
      <div className="flex flex-col gap-cp-3">
        <div className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
          <div className="flex flex-wrap items-baseline justify-between gap-cp-2">
            <h3 className="text-cp-body font-extrabold text-ink">Free</h3>
            <span className="text-cp-label font-semibold text-ink-soft">Your current plan</span>
          </div>
          <ul className="mt-cp-2 flex flex-col gap-cp-1">
            {BASIC_BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink-soft">
                <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
                <div className="min-w-0 flex-1">
                  {benefit}
                  {benefit === FREE_IMPORTS_BENEFIT && <AccountImportAllowanceUsage />}
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-cp-4 rounded-xl border border-line bg-card p-cp-4 sm:p-cp-6">
          <PlanPicker
            plans={["pro", "studio"]}
            selected={plan}
            onSelect={setPlan}
            cycle={billingCycle}
            onCycle={(cycle) => {
              setBillingCycle(cycle);
              track("pro_plan_selected", { cycle, plan });
            }}
            disabled={busy}
            priceFor={(row) =>
              row === "studio"
                ? {
                    amount: billingCycle === "annual" ? studioAnnualPerMonth : studioMonthly,
                    note: billingCycle === "annual" ? `Billed yearly at ${studioAnnualTotal}` : "Billed monthly",
                  }
                : billingCycle === "annual"
                  ? { amount: annualPerMonth, note: `Billed yearly at ${annualTotal}` }
                  : saleLive
                    ? {
                        amount: price(BLACK_FRIDAY_PRO_MONTHLY_PRICE).replace(/\s*\/\s*mo\.?$/i, ""),
                        was: price(PRO_MONTHLY_PRICE_FALLBACK).replace(/\s*\/\s*mo\.?$/i, ""),
                        note: `For your first ${BLACK_FRIDAY_PRO_MONTHLY_MONTHS} months`,
                      }
                    : { amount: price(PRO_MONTHLY_PRICE_FALLBACK).replace(/\s*\/\s*mo\.?$/i, ""), note: "Billed monthly" }
            }
          />
          <PlanSwap
            selected={plan}
            parts={{
              pro: <PlanBenefits lines={PRO_DIALOG_BENEFITS} />,
              studio: <PlanBenefits lines={STUDIO_ADDS} />,
            }}
          />
          <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => onUpgrade(billingCycle, plan)}>
            {busy ? "Opening checkout…" : onSale ? "Claim offer" : studio ? "Get Studio" : "Get Pro"}
          </button>
          <div className="plan-fine-print">
            <PlanSwap
              selected={plan}
              parts={{
                pro: (
                  <p className="text-center text-cp-label text-ink-soft">
                    {saleLive && billingCycle === "monthly"
                      ? `Then ${price(PRO_MONTHLY_PRICE_FALLBACK).replace(/\s*\/\s*mo\.?$/i, "")} a month. New members only. Cancel any time.`
                      : "Cancel any time."}
                  </p>
                ),
                studio: (
                  <p className="text-center text-cp-label text-ink-soft">
                    {billingCycle === "monthly" ? STUDIO_MONTHLY_PROMISE : "Cancel any time."}
                  </p>
                ),
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* One Annual / Monthly switch for Pro and Studio (Amelia, 2026-12-10). */}
      {STUDIO_LIVE && (
        <div className="mb-cp-3 flex justify-end">
          <SegmentedControl
            label="Billing cycle"
            className="segmented-control--compact"
            value={billingCycle}
            onChange={(cycle) => {
              setBillingCycle(cycle);
              track("pro_plan_selected", { cycle });
            }}
            options={CYCLE_OPTIONS(DEFAULT_PRO_CYCLE)}
          />
        </div>
      )}
      {/* Each plan its own card, side by side from 640px up, stacked on a
          phone with room between them. With Studio live, the plan you're on
          sits across the top and the two you could upgrade to side by side
          under it, Studio building on Pro. */}
      <div className={STUDIO_LIVE ? "grid gap-cp-3 sm:grid-cols-2 [&>:first-child]:sm:col-span-2" : "grid gap-cp-3 sm:grid-cols-2"}>
        {/* `h-full flex-col` on the card plus `flex-1` on the benefit
            list is what keeps both buttons on one baseline regardless
            of which list is longer — the grid already stretches both
            cards to the tallest one, this just decides where the slack
            inside each card goes. */}
        <div className="flex h-full flex-col rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
          <h3 className="text-cp-body font-extrabold text-ink">Free</h3>
          <p className="mt-1 text-cp-body font-bold text-ink-soft">{free}</p>
          <ul className="mt-cp-2 flex flex-1 flex-col gap-cp-1">
            {BASIC_BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink-soft">
                <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
                <div className="min-w-0 flex-1">
                  {benefit}
                  {/* The allowance's usage, under the line it counts
                      against, on the card for the plan you're on. */}
                  {benefit === FREE_IMPORTS_BENEFIT && <AccountImportAllowanceUsage />}
                </div>
              </li>
            ))}
          </ul>

          <button type="button" className="btn btn-primary btn-compact mt-cp-3 w-full" disabled>
            Your current plan
          </button>
        </div>
        <div className="flex h-full flex-col rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
          <div className="flex flex-wrap items-center justify-between gap-cp-2">
            <div className="flex items-center gap-2">
              <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
              <h3 className="text-cp-body font-extrabold text-ink">Pro</h3>
            </div>
            {!STUDIO_LIVE && (
            <SegmentedControl
              label="Billing cycle"
              className="segmented-control--compact"
              value={billingCycle}
              onChange={(cycle) => {
                setBillingCycle(cycle);
                track("pro_plan_selected", { cycle });
              }}
              // The default plan first (Amelia, 2026-11-16).
              options={
                DEFAULT_PRO_CYCLE === "annual"
                  ? [
                      { id: "annual", label: "Yearly" },
                      { id: "monthly", label: "Monthly" },
                    ]
                  : [
                      { id: "monthly", label: "Monthly" },
                      { id: "annual", label: "Yearly" },
                    ]
              }
            />
            )}
          </div>
          {billingCycle === "annual" ? (
            <p className="mt-1 text-cp-body font-bold text-ink-soft">
              {annualPerMonth}/mo <span className="pro-plan-card__note">· Save {annualSavingsPercent}%</span>
              <span className="block text-cp-label font-normal">Billed yearly at {annualTotal}</span>
            </p>
          ) : saleLive ? (
            // The sale's intro price (lib/blackFriday.ts).
            <p className="mt-1 text-cp-body font-bold text-ink-soft">
              <s className="font-semibold">
                <span className="sr-only">Was </span>
                {price(PRO_MONTHLY_PRICE_FALLBACK)}
              </s>{" "}
              <span className="sr-only">now </span>
              {price(BLACK_FRIDAY_PRO_MONTHLY_PRICE)}/mo
              <span className="block text-cp-label font-normal">
                50% off your first {BLACK_FRIDAY_PRO_MONTHLY_MONTHS} months, then {price(PRO_MONTHLY_PRICE_FALLBACK)}.
              </span>
            </p>
          ) : (
            <p className="mt-1 text-cp-body font-bold text-ink-soft">{price(PRO_MONTHLY_PRICE_FALLBACK)}</p>
          )}
          <ul className="mt-cp-2 flex flex-1 flex-col gap-cp-1">
            <li className="flex items-start gap-cp-2 text-cp-small font-semibold text-ink">
              <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
              Everything in Free
            </li>
            {PRO_BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink-soft">
                <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
                {benefit}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-primary btn-compact mt-cp-3 w-full"
            disabled={busy}
            onClick={() => onUpgrade(billingCycle, "pro")}
          >
            {busy ? "Opening checkout…" : saleLive && billingCycle === "monthly" ? "Claim offer" : STUDIO_LIVE ? "Get Pro" : "Upgrade"}
          </button>
        </div>
        {STUDIO_LIVE && (
          <div className="flex h-full flex-col rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
            <div className="flex flex-wrap items-center justify-between gap-cp-2">
              <div className="flex items-center gap-2">
                <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
                <h3 className="text-cp-body font-extrabold text-ink">Studio</h3>
              </div>
            </div>
            {billingCycle === "annual" ? (
              <p className="mt-1 text-cp-body font-bold text-ink-soft">
                {studioAnnualPerMonth}/mo
                <span className="block text-cp-label font-normal">Billed yearly at {studioAnnualTotal}</span>
              </p>
            ) : (
              <p className="mt-1 text-cp-body font-bold text-ink-soft">
                {studioMonthly}/mo
                <span className="block text-cp-label font-normal">{STUDIO_MONTHLY_PROMISE}</span>
              </p>
            )}
            <ul className="mt-cp-2 flex flex-1 flex-col gap-cp-1">
              {STUDIO_BENEFITS.map((benefit) => (
                <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink-soft">
                  <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
                  {benefit}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn btn-primary btn-compact mt-cp-3 w-full"
              disabled={busy}
              onClick={() => onUpgrade(billingCycle, "studio")}
            >
              {busy ? "Opening checkout…" : "Get Studio"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
