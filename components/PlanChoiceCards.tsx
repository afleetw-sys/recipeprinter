"use client";

import { SegmentedControl } from "@/components/Controls";
import { CheckIcon, ICON_SIZE } from "@/components/icons";
import { DEFAULT_PRO_CYCLE, PRO_PRICE_FALLBACKS, type ProBillingCycle } from "@/lib/proProduct";
import { ADD_MORE_PRO_BENEFITS } from "@/lib/proUpgradeCopy";
import { PLAN_TAGLINE, STUDIO_CARD_BENEFITS, STUDIO_CARD_REMINDER } from "@/lib/studioUpgradeCopy";
import type { PaidPlan } from "@/lib/upgradeOffer";
import { DEFAULT_STUDIO_CYCLE } from "@/lib/studioProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";

const PLAN_NAME: Record<PaidPlan, string> = { pro: "Pro", studio: "Studio" };

/**
 * Pro and Studio as a pricing table (Amelia, 2026-12-10, after a reference
 * she liked): each plan its own card with its name, what it's for, its
 * price, its button near the top, then a rule and what it includes. Used by
 * the upgrade dialog whenever it offers both plans (lib/upgradeOffer.ts
 * "choice": the header's Upgrade, Settings, a limit both plans lift).
 *
 * Each card keeps its own billing period, Pro opening on annual and Studio on
 * monthly, so the periods are switched on the card, not once above both.
 * Studio, the plan that includes the other, carries the stronger outline.
 */
export function PlanChoiceCards({
  plans,
  cycles,
  onCycle,
  onChoose,
  busy,
  /** The Pro list, when what opened the dialog leads with its own line. */
  proBenefits = ADD_MORE_PRO_BENEFITS,
}: {
  plans: readonly PaidPlan[];
  cycles: Record<PaidPlan, ProBillingCycle>;
  onCycle: (plan: PaidPlan, cycle: ProBillingCycle) => void;
  onChoose: (plan: PaidPlan, cycle: ProBillingCycle) => void;
  busy: boolean;
  proBenefits?: readonly string[];
}) {
  const prices = useVisitorPrices();
  const priceOf = (plan: PaidPlan, cycle: ProBillingCycle) =>
    plan === "studio"
      ? cycle === "annual"
        ? prices.studioAnnualPerMonth
        : prices.studioMonthly
      : cycle === "annual"
        ? prices.annualPerMonth
        : prices.label(PRO_PRICE_FALLBACKS.monthly).replace(/\s*\/\s*mo\.?$/i, "");
  const yearlyOf = (plan: PaidPlan) => (plan === "studio" ? prices.studioAnnualTotal : prices.annualTotal);

  return (
    <div className="plan-choice">
      {plans.map((plan) => {
        const cycle = cycles[plan];
        const benefits = plan === "studio" ? STUDIO_CARD_BENEFITS : proBenefits;
        return (
          <section
            key={plan}
            className={`plan-choice__card${plan === "studio" ? " plan-choice__card--top" : ""}`}
            aria-labelledby={`plan-choice-${plan}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-cp-2">
              <h3 id={`plan-choice-${plan}`} className="plan-choice__name">
                {PLAN_NAME[plan]}
              </h3>
              <SegmentedControl
                label={`${PLAN_NAME[plan]} billing`}
                className="segmented-control--compact"
                value={cycle}
                onChange={(next) => onCycle(plan, next)}
                options={
                  // The plan's own default first: Pro annual, Studio monthly.
                  (plan === "pro" ? DEFAULT_PRO_CYCLE : DEFAULT_STUDIO_CYCLE) === "annual"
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
            <p className="plan-choice__tagline">{PLAN_TAGLINE[plan]}</p>
            <p className="plan-choice__price">
              {priceOf(plan, cycle)} <span className="plan-choice__per">/ month</span>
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
  );
}
