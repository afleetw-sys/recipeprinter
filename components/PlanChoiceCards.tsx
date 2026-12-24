"use client";

import { BillingToggle } from "@/components/PlanPicker";
import { PlanCard, PlanCardList } from "@/components/PlanCard";
import { PRO_PRICE_FALLBACKS, type ProBillingCycle } from "@/lib/proProduct";
import { PLAN_ADDS_HEADING, PLAN_CARD_BENEFITS, PRO_BENEFITS, STUDIO_ADDS } from "@/lib/planBenefits";
import { PLAN_CANCEL_NOTE, PLAN_TAGLINE, billingNote, STUDIO_BOOK_TAG } from "@/lib/studioUpgradeCopy";
import type { PaidPlan } from "@/lib/upgradeOffer";
import { useVisitorPrices } from "@/lib/visitorCurrency";

const PLAN_NAME: Record<PaidPlan, string> = { pro: "Pro", studio: "Studio" };

/**
 * Pro and Studio as a pricing table (Amelia, 2026-12-10, after a reference
 * she liked): each plan its own card with its name, what it's for, its
 * price as the strongest thing in it and its button straight under, then a
 * rule and, quieter, what it includes (three lines on a phone). Used by
 * the upgrade dialog whenever it offers both plans (lib/upgradeOffer.ts
 * "choice": the header's Upgrade, Settings, a limit both plans lift).
 *
 * One Monthly / Yearly switch, centred above both cards since it sets both
 * prices (Amelia, 2026-12-10), on a phone too (2026-12-18). The two cards look alike, neither greyed out,
 * except inside a cookbook, where Studio's card is marked "Recommended" with
 * a quiet blue edge (Amelia, 2026-12-14): the one we'd suggest for what
 * they're making, without the gold that was off-brand and jarring. Outside
 * one, the plan the door leads with has the primary button and the other a
 * secondary one (Amelia, 2026-12-24).
 */
export function PlanChoiceCards({
  plans,
  cycle,
  onCycle,
  onChoose,
  busy,
  inBook = false,
  lead,
}: {
  plans: readonly PaidPlan[];
  /** The billing period both cards are priced on. */
  cycle: ProBillingCycle;
  onCycle: (cycle: ProBillingCycle) => void;
  onChoose: (plan: PaidPlan, cycle: ProBillingCycle) => void;
  busy: boolean;
  /** Inside a cookbook (lib/upgradeOffer.ts `inBook`). */
  inBook?: boolean;
  /** The plan with the primary button; without one, both have it. */
  lead?: PaidPlan;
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
        {plans.map((plan) => (
          <PlanCard
            key={plan}
            id={`plan-choice-${plan}`}
            className={inBook && plan === "studio" ? "plan-choice__card--featured" : undefined}
            name={PLAN_NAME[plan]}
            tag={inBook && plan === "studio" ? STUDIO_BOOK_TAG : undefined}
            tagline={PLAN_TAGLINE[plan]}
            price={priceOf(plan)}
            billing={billingNote(cycle, yearlyOf(plan))}
            action={
              // Under the price, so the name, what it's for, the price and
              // the button read as one (Amelia, 2026-12-10).
              <button type="button" className={`btn ${!lead || lead === plan ? "btn-primary" : "btn-secondary"} w-full`} disabled={busy} onClick={() => onChoose(plan, cycle)}>
                Get {PLAN_NAME[plan]}
              </button>
            }
          >
            {/* A phone gets each plan in three paired lines, so they don't
                wrap; wider, the full lists (Amelia, 2026-12-18). Neither has
                "Everything in Free, plus" over Pro. */}
            <div className="sm:hidden">
              <PlanCardList items={PLAN_CARD_BENEFITS[plan]} />
            </div>
            <div className="max-sm:hidden">
              <PlanCardList
                heading={plan === "studio" ? PLAN_ADDS_HEADING.studio : undefined}
                items={plan === "studio" ? STUDIO_ADDS : PRO_BENEFITS}
              />
            </div>
          </PlanCard>
        ))}
      </div>
      {/* One reassurance for both cards, for the period picked. */}
      <p className="text-center text-cp-label text-ink-soft">{PLAN_CANCEL_NOTE[cycle]}</p>
    </div>
  );
}
