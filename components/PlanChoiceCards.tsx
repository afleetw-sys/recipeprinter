"use client";

import { BillingToggle } from "@/components/PlanPicker";
import { CheckIcon, ICON_SIZE } from "@/components/icons";
import { PRO_PRICE_FALLBACKS, type ProBillingCycle } from "@/lib/proProduct";
import { PLAN_ADDS_HEADING, PRO_BENEFITS, STUDIO_ADDS } from "@/lib/planBenefits";
import { PLAN_CANCEL_NOTE, PLAN_TAGLINE, billingNote, PRO_TAGLINE_IN_BOOK, STUDIO_BOOK_TAG } from "@/lib/studioUpgradeCopy";
import type { PaidPlan } from "@/lib/upgradeOffer";
import { useVisitorPrices } from "@/lib/visitorCurrency";

const PLAN_NAME: Record<PaidPlan, string> = { pro: "Pro", studio: "Studio" };

/**
 * Pro and Studio as a pricing table (Amelia, 2026-12-10, after a reference
 * she liked): each plan its own card with its name, what it's for, its
 * price as the strongest thing in it and its button straight under, then a
 * rule and, quieter, what it adds over the plan below it. Used by
 * the upgrade dialog whenever it offers both plans (lib/upgradeOffer.ts
 * "choice": the header's Upgrade, Settings, a limit both plans lift).
 *
 * One Monthly / Yearly switch, centred above both cards since it sets both
 * prices (Amelia, 2026-12-10). The two cards look alike: neither is greyed
 * out or outlined harder than the other.
 */
export function PlanChoiceCards({
  plans,
  cycle,
  onCycle,
  onChoose,
  busy,
  inBook = false,
}: {
  plans: readonly PaidPlan[];
  /** The billing period both cards are priced on. */
  cycle: ProBillingCycle;
  onCycle: (cycle: ProBillingCycle) => void;
  onChoose: (plan: PaidPlan, cycle: ProBillingCycle) => void;
  busy: boolean;
  /** Inside a cookbook (lib/upgradeOffer.ts `inBook`). */
  inBook?: boolean;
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
      <div className="plan-choice__cycle">
        <BillingToggle cycle={cycle} onCycle={onCycle} />
      </div>
      <div className="plan-choice">
        {plans.map((plan) => {
          const benefits = plan === "studio" ? STUDIO_ADDS : PRO_BENEFITS;
          return (
            <section
              key={plan}
              className="plan-choice__card"
              aria-labelledby={`plan-choice-${plan}`}
            >
              {/* On a phone the price sits beside the name, so each card
                  is shorter and both fit with less scrolling (Amelia,
                  2026-12-11). Side by side, it stays under the tagline. */}
              <div className="flex items-start justify-between gap-cp-3 max-sm:mb-cp-4 sm:block">
                <div className="min-w-0">
                  <h3 id={`plan-choice-${plan}`} className="plan-choice__name">
                    {PLAN_NAME[plan]}
                    {inBook && plan === "studio" && <span className="pro-plan-save-tag ml-cp-2">{STUDIO_BOOK_TAG}</span>}
                  </h3>
                  <p className="plan-choice__tagline">{inBook && plan === "pro" ? PRO_TAGLINE_IN_BOOK : PLAN_TAGLINE[plan]}</p>
                </div>
                <div className="shrink-0 text-right sm:text-left">
                  <p className="plan-choice__price whitespace-nowrap max-sm:!mt-0">
                    {priceOf(plan)}{" "}
                    <span className="plan-choice__per">
                      <span className="sm:hidden">/mo</span>
                      <span className="max-sm:hidden">/ month</span>
                    </span>
                  </p>
                  <p className="plan-choice__billing max-sm:!mb-0">
                    {billingNote(cycle, yearlyOf(plan))}
                  </p>
                </div>
              </div>
              {/* Under the price, so the name, what it's for, the price
                  and the button read as one (Amelia, 2026-12-10). */}
              <button
                type="button"
                className="btn btn-primary w-full"
                disabled={busy}
                onClick={() => onChoose(plan, cycle)}
              >
                Get {PLAN_NAME[plan]}
              </button>
              <hr className="plan-choice__rule" />
              <h4 className="plan-choice__adds">{PLAN_ADDS_HEADING[plan]}:</h4>
              <ul className="plan-choice__list">
                {benefits.map((line) => (
                  <li key={line}>
                    <CheckIcon size={ICON_SIZE.xs} className="mt-[3px] shrink-0" />
                    {line}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {/* One reassurance for both cards, for the period picked. */}
      <p className="text-center text-cp-label text-ink-soft">{PLAN_CANCEL_NOTE[cycle]}</p>
    </div>
  );
}
