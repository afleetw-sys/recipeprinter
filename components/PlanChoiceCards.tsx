"use client";

import type { ReactNode } from "react";
import { SegmentedControl } from "@/components/Controls";
import { CheckIcon, ICON_SIZE } from "@/components/icons";
import { DEFAULT_PRO_CYCLE, PRO_PRICE_FALLBACKS, type ProBillingCycle } from "@/lib/proProduct";
import { PRO_BENEFITS } from "@/lib/proUpgradeCopy";
import { PLAN_TAGLINE, STUDIO_BENEFITS, STUDIO_CARD_REMINDER } from "@/lib/studioUpgradeCopy";
import type { PaidPlan } from "@/lib/upgradeOffer";
import { useVisitorPrices } from "@/lib/visitorCurrency";

const PLAN_NAME: Record<PaidPlan, string> = { pro: "Pro", studio: "Studio" };

/**
 * Pro and Studio as a pricing table (Amelia, 2026-12-10, after a reference
 * she liked): each plan its own card with its name, what it's for, its
 * price, its button near the top, then a rule and what it includes. Used by
 * the upgrade dialog whenever it offers both plans (lib/upgradeOffer.ts
 * "choice": the header's Upgrade, Settings, a limit both plans lift).
 *
 * One Annual / Monthly switch above both cards sets both prices (Amelia,
 * 2026-12-10). Studio, the plan that includes the other, carries the
 * stronger outline.
 */
export function PlanChoiceCards({
  plans,
  cycle,
  onCycle,
  onChoose,
  busy,
  studioExtra,
}: {
  plans: readonly PaidPlan[];
  /** The billing period both cards are priced on. */
  cycle: ProBillingCycle;
  onCycle: (cycle: ProBillingCycle) => void;
  onChoose: (plan: PaidPlan, cycle: ProBillingCycle) => void;
  busy: boolean;
  /** Under Studio's button: the free way to start a book. */
  studioExtra?: ReactNode;
}) {
  const prices = useVisitorPrices();
  const priceOf = (plan: PaidPlan) =>
    plan === "studio"
      ? cycle === "annual"
        ? prices.studioAnnualPerMonth
        : prices.studioMonthly
      : cycle === "annual"
        ? prices.annualPerMonth
        : prices.label(PRO_PRICE_FALLBACKS.monthly).replace(/\s*\/\s*mo\.?$/i, "");
  const yearlyOf = (plan: PaidPlan) => (plan === "studio" ? prices.studioAnnualTotal : prices.annualTotal);

  return (
    <div className="flex flex-col gap-cp-4">
      <div className="flex justify-center">
        <SegmentedControl
          label="Billing plan"
          value={cycle}
          onChange={onCycle}
          options={
            DEFAULT_PRO_CYCLE === "annual"
              ? [
                  { id: "annual", label: "Annual" },
                  { id: "monthly", label: "Monthly" },
                ]
              : [
                  { id: "monthly", label: "Monthly" },
                  { id: "annual", label: "Annual" },
                ]
          }
        />
      </div>
      <div className="plan-choice">
        {plans.map((plan) => {
          const benefits = plan === "studio" ? STUDIO_BENEFITS : PRO_BENEFITS;
          return (
            <section
              key={plan}
              className={`plan-choice__card${plan === "studio" ? " plan-choice__card--top" : ""}`}
              aria-labelledby={`plan-choice-${plan}`}
            >
              <h3 id={`plan-choice-${plan}`} className="plan-choice__name">
                {PLAN_NAME[plan]}
              </h3>
              <p className="plan-choice__tagline">{PLAN_TAGLINE[plan]}</p>
              <p className="plan-choice__price">
                {priceOf(plan)} <span className="plan-choice__per">/ month</span>
              </p>
              <p className="plan-choice__billing">
                {cycle === "annual" ? `Billed yearly at ${yearlyOf(plan)}` : "Billed monthly"}
              </p>
              <button
                type="button"
                className="btn btn-primary w-full"
                disabled={busy}
                onClick={() => onChoose(plan, cycle)}
              >
                Get {PLAN_NAME[plan]}
              </button>
              {/* Monthly Studio's promise, where the choice is made. */}
              {plan === "studio" && cycle === "monthly" && <p className="plan-choice__promise">{STUDIO_CARD_REMINDER}</p>}
              {plan === "studio" && studioExtra && <p className="plan-choice__promise">{studioExtra}</p>}
              <hr className="plan-choice__rule" />
              <ul className="plan-choice__list">
                {benefits.map((line) => (
                  <li key={line}>
                    <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
                    {line}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
