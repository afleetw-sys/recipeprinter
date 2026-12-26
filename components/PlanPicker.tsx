"use client";

import type { ReactNode } from "react";
import { Switch } from "@/components/Controls";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { PLAN_TAGLINE, STUDIO_BOOK_TAG } from "@/lib/studioUpgradeCopy";
import type { ProBillingCycle } from "@/lib/proProduct";
import type { PaidPlan } from "@/lib/upgradeOffer";

export const PLAN_NAME: Record<PaidPlan, string> = { pro: "Pro", studio: "Studio" };
/** What each plan is for, in a plan row. */
export const PLAN_ROW_TAGLINE: Record<PaidPlan, string> = PLAN_TAGLINE;

export type PlanRowPrice = {
  /** The price as a monthly figure, without "/ month". */
  amount: string;
  /** What it bills: "Billed yearly at …" or "Billed monthly". */
  note: string;
  /** The struck-through price during a sale. */
  was?: string | null;
};

/** Each plan in a few words where the two are picked between as equals. */
export const PLAN_USE: Record<PaidPlan, string> = { pro: "Recipe printing", studio: "Pro + cookbooks" };

/**
 * Choosing a plan with Studio live (Amelia, 2026-12-10): one Yearly /
 * Monthly switch, left-aligned above the plans, setting both; then a row per
 * plan with what it's for and its price at that period. The same in the
 * upgrade dialog, Add more and Settings, so they can't drift apart.
 *
 * On a phone, what each plan gets sits inside its own option (`details`,
 * Amelia 2026-12-18): Pro's list inside Pro, Studio's line inside Studio,
 * rather than one list under both that read as belonging to neither. A
 * computer keeps the tagline in the row and the list under the plans.
 *
 * With only one plan on offer there's nothing to pick (Amelia, 2026-12-11):
 * no radio and no card, just the plan and its price under the same switch.
 */
export function PlanPicker({
  plans,
  selected,
  onSelect,
  cycle,
  onCycle,
  priceFor,
  details,
  taglines,
  disabled = false,
  inBook = false,
}: {
  plans: readonly PaidPlan[];
  selected: PaidPlan;
  onSelect: (plan: PaidPlan) => void;
  cycle: ProBillingCycle;
  onCycle: (cycle: ProBillingCycle) => void;
  priceFor: (plan: PaidPlan) => PlanRowPrice;
  /** What each plan gets, inside its option under the name and price, on a
      phone only. There it stands in for the tagline and "Billed monthly". */
  details?: Partial<Record<PaidPlan, ReactNode>>;
  /** A plan's line in its row, where the dialog words it its own way. */
  taglines?: Partial<Record<PaidPlan, string>>;
  disabled?: boolean;
  /** Inside a cookbook (lib/upgradeOffer.ts `inBook`): Studio marked
      "Recommended". */
  inBook?: boolean;
}) {
  return (
    <div className="flex flex-col gap-cp-3">
      <div className="pb-cp-2">
        <BillingToggle cycle={cycle} onCycle={onCycle} disabled={disabled} />
      </div>
      {plans.length === 1 ? (
        <OnePlan plan={plans[0]} price={priceFor(plans[0])} />
      ) : (
      <div role="radiogroup" aria-label="Plan" className="plan-pick">
        {plans.map((plan) => {
          const { amount, note, was } = priceFor(plan);
          const picked = plan === selected;
          // Inside a book, Studio is the one we suggest: marked, picked or not.
          const featured = inBook && plan === "studio";
          const detail = details?.[plan];
          return (
            <div
              key={plan}
              className={`plan-pick__option${featured ? " plan-pick__option--featured" : ""}${picked ? " is-picked" : ""}`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={picked}
                aria-describedby={detail ? `plan-pick-detail-${plan}` : undefined}
                className="plan-pick__row"
                disabled={disabled}
                onClick={() => onSelect(plan)}
              >
                <span className="plan-pick__what">
                  <span className="plan-pick__name">
                    {PLAN_NAME[plan]}
                    {inBook && plan === "studio" && <span className="pro-plan-save-tag ml-cp-2">{STUDIO_BOOK_TAG}</span>}
                  </span>
                  <span className={`plan-pick__tagline${detail ? " max-sm:hidden" : ""}`}>{taglines?.[plan] ?? PLAN_ROW_TAGLINE[plan]}</span>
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
                  {/* On a phone with details, "/ month" already says Monthly;
                      only Yearly's total needs saying (Amelia, 2026-12-18). */}
                  <span className={`plan-pick__note${detail && cycle === "monthly" ? " max-sm:hidden" : ""}`}>{note}</span>
                </span>
                <span className="plan-pick__radio" aria-hidden="true" />
              </button>
              {detail && (
                // Part of the option: a tap on it picks the plan too. The
                // radio carries the name for a screen reader and points here.
                <div id={`plan-pick-detail-${plan}`} className="plan-pick__detail sm:hidden" onClick={() => !disabled && onSelect(plan)}>
                  {detail}
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
}

/** The one plan on offer: its name and price, nothing to select. */
function OnePlan({ plan, price: { amount, note, was } }: { plan: PaidPlan; price: PlanRowPrice }) {
  return (
    <div className="flex items-center gap-cp-3">
      <span className="plan-pick__what">
        <span className="plan-pick__name">{PLAN_NAME[plan]}</span>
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
    </div>
  );
}

/**
 * Monthly, a switch, Yearly (Amelia, 2026-12-10, after a pricing page she
 * liked): one control for both plans. The words either side pick their
 * period too. `showSavings` adds what yearly saves; only the pricing and
 * account pages ask for it. The upgrade dialog doesn't (Amelia,
 * 2026-12-12): its prices already show the saving.
 */
export function BillingToggle({
  cycle,
  onCycle,
  disabled = false,
  showSavings = false,
  small = false,
}: {
  cycle: ProBillingCycle;
  onCycle: (cycle: ProBillingCycle) => void;
  disabled?: boolean;
  showSavings?: boolean;
  /** A size down, for inside a plan card. */
  small?: boolean;
}) {
  const { annualSavingsPercent, studioAnnualSavingsPercent } = useVisitorPrices();
  const low = Math.min(annualSavingsPercent, studioAnnualSavingsPercent);
  const high = Math.max(annualSavingsPercent, studioAnnualSavingsPercent);
  const pick = (next: ProBillingCycle) => !disabled && next !== cycle && onCycle(next);
  return (
    <div className={small ? "billing-toggle billing-toggle--small" : "billing-toggle"}>
      <button type="button" className="billing-toggle__label" aria-hidden tabIndex={-1} data-on={cycle === "monthly" || undefined} onClick={() => pick("monthly")}>
        Monthly
      </button>
      <Switch
        checked={cycle === "annual"}
        onChange={(yearly) => onCycle(yearly ? "annual" : "monthly")}
        label="Bill yearly"
        disabled={disabled}
      />
      <button type="button" className="billing-toggle__label" aria-hidden tabIndex={-1} data-on={cycle === "annual" || undefined} onClick={() => pick("annual")}>
        Yearly
      </button>
      {showSavings && high > 0 && <span className="billing-toggle__save" data-on={cycle === "annual" || undefined}>{low === high ? `Save ${high}%` : `Save up to ${high}%`}</span>}
    </div>
  );
}

/**
 * One plan's part of the dialog, with the other plan's laid out in the same
 * space but hidden, so picking a plan never changes the dialog's height
 * (Amelia, 2026-12-10).
 */
export function PlanSwap<K extends string>({
  selected,
  parts,
  atFoot = false,
}: {
  selected: K;
  parts: Record<K, ReactNode>;
  /** Each part sits at the foot of the shared space, so any room to spare
      is above it: for what closes a dialog. */
  atFoot?: boolean;
}) {
  return (
    <div className="grid h-full">
      {(Object.keys(parts) as K[]).map((plan) => (
        <div
          key={plan}
          className={`[grid-area:1/1] ${atFoot ? "self-end" : ""} ${plan === selected ? "" : "invisible"}`}
          aria-hidden={plan === selected ? undefined : true}
        >
          {parts[plan]}
        </div>
      ))}
    </div>
  );
}
