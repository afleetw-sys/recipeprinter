"use client";

import { SegmentedControl } from "@/components/Controls";
import type { ProBillingCycle } from "@/lib/proProduct";
import type { PaidPlan } from "@/lib/upgradeOffer";

export const PLAN_NAME: Record<PaidPlan, string> = { pro: "Pro", studio: "Studio" };
/** What each plan is for, in a plan row. */
export const PLAN_ROW_TAGLINE: Record<PaidPlan, string> = {
  pro: "For everyday recipe printing",
  studio: "Everything in Pro, plus cookbooks",
};
const CYCLES: { id: ProBillingCycle; label: string }[] = [
  { id: "annual", label: "Yearly" },
  { id: "monthly", label: "Monthly" },
];

export type PlanRowPrice = {
  /** The price as a monthly figure, without "/ month". */
  amount: string;
  /** What it bills: "Billed yearly at …" or "Billed monthly". */
  note: string;
  /** The struck-through price during a sale. */
  was?: string | null;
};

/**
 * Choosing a plan with Studio live (Amelia, 2026-12-10): one Yearly /
 * Monthly switch, left-aligned above the plans, setting both; then a row per
 * plan with what it's for and its price at that period. The same in the
 * upgrade dialog, Add more and Settings, so they can't drift apart.
 */
export function PlanPicker({
  plans,
  selected,
  onSelect,
  cycle,
  onCycle,
  priceFor,
  disabled = false,
}: {
  plans: readonly PaidPlan[];
  selected: PaidPlan;
  onSelect: (plan: PaidPlan) => void;
  cycle: ProBillingCycle;
  onCycle: (cycle: ProBillingCycle) => void;
  priceFor: (plan: PaidPlan) => PlanRowPrice;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-cp-2">
      <div className="flex justify-start pb-cp-2">
        <SegmentedControl
          label="Billing period"
          className="segmented-control--compact segmented-control--track"
          value={cycle}
          onChange={onCycle}
          options={CYCLES}
        />
      </div>
      <div role="radiogroup" aria-label="Plan" className="plan-pick">
        {plans.map((plan) => {
          const { amount, note, was } = priceFor(plan);
          const picked = plan === selected;
          return (
            <div key={plan} className={`plan-pick__option${picked ? " is-picked" : ""}`}>
              <button
                type="button"
                role="radio"
                aria-checked={picked}
                className="plan-pick__row"
                disabled={disabled}
                onClick={() => onSelect(plan)}
              >
                <span className="plan-pick__radio" aria-hidden="true" />
                <span className="plan-pick__what">
                  <span className="plan-pick__name">{PLAN_NAME[plan]}</span>
                  <span className="plan-pick__tagline">{PLAN_ROW_TAGLINE[plan]}</span>
                </span>
                <span className="plan-pick__cost">
                  <span className="plan-pick__price">
                    {was && (
                      <>
                        <s className="pro-plan-option__was">
                          <span className="sr-only">Was </span>
                          {was}
                        </s>{" "}
                        <span className="sr-only">now </span>
                      </>
                    )}
                    {amount} <span className="plan-pick__per">/ month</span>
                  </span>
                  <span className="plan-pick__note">{note}</span>
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
