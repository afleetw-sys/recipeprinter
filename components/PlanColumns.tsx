"use client";

import type { ReactNode } from "react";
import { CheckIcon, CrownIcon, ICON_SIZE } from "@/components/icons";
import { BillingToggle } from "@/components/PlanPicker";
import { BLACK_FRIDAY_PRO_MONTHLY_MONTHS, BLACK_FRIDAY_PRO_MONTHLY_PRICE } from "@/lib/blackFriday";
import { PRO_MONTHLY_PRICE_FALLBACK, type ProBillingCycle } from "@/lib/proProduct";
import { FREE_BENEFITS, PLAN_ADDS_HEADING, PRO_BENEFITS, STUDIO_ADDS } from "@/lib/planBenefits";
import { FREE_TAGLINE, PHOTO_FAIR_USE_NOTE, PLAN_CANCEL_NOTE, PLAN_TAGLINE, billingNote } from "@/lib/studioUpgradeCopy";
import type { PaidPlan } from "@/lib/upgradeOffer";
import { useSaleLive } from "@/lib/useSaleLive";
import { useVisitorPrices } from "@/lib/visitorCurrency";

const perMonth = (price: string) => price.replace(/\s*\/\s*mo\.?$/i, "");

/**
 * Free, Pro and Studio side by side under one Yearly / Monthly switch: the
 * /pricing page and Settings' Plan section, so the two show the plans the
 * same way (Amelia, 2026-12-10). Each card's button sits at its foot, and
 * the fine print that applies to all of them goes once, under the cards.
 */
export function PlanColumns({
  cycle,
  onCycle,
  onChoose,
  busy = false,
  size = "page",
  freeNote,
  freeAction,
  freeBenefitExtra,
}: {
  cycle: ProBillingCycle;
  onCycle: (cycle: ProBillingCycle) => void;
  onChoose: (plan: PaidPlan, cycle: ProBillingCycle) => void;
  busy?: boolean;
  /** `page` for /pricing's headings, `settings` for a section of Settings. */
  size?: "page" | "settings";
  /** Under Free's $0, where the paid plans say how they're billed. */
  freeNote: ReactNode;
  /** The Free card's button or link. */
  freeAction: ReactNode;
  /** Shown under one of Free's lines (Settings' import allowance). */
  freeBenefitExtra?: (benefit: string) => ReactNode;
}) {
  const prices = useVisitorPrices();
  const saleLive = useSaleLive();
  const page = size === "page";
  const heading = page ? "text-cp-h2 font-extrabold text-ink" : "text-cp-body font-extrabold text-ink";
  const card = `flex h-full flex-col rounded-2xl border border-line ${page ? "p-cp-6" : "p-cp-4 sm:p-cp-5"}`;
  const listText = page ? "text-cp-body" : "text-cp-small";
  const priceClass = `mt-cp-3 font-extrabold text-ink ${page ? "text-cp-h2" : "text-cp-body"}`;

  function price(plan: PaidPlan): { amount: string; was?: string; note: string } {
    if (plan === "studio") {
      return cycle === "annual"
        ? { amount: prices.studioAnnualPerMonth, note: billingNote(cycle, prices.studioAnnualTotal) }
        : { amount: prices.studioMonthly, note: billingNote(cycle, prices.studioAnnualTotal) };
    }
    if (cycle === "annual") return { amount: prices.annualPerMonth, note: billingNote(cycle, prices.annualTotal) };
    const monthly = perMonth(prices.label(PRO_MONTHLY_PRICE_FALLBACK));
    return saleLive
      ? {
          amount: perMonth(prices.label(BLACK_FRIDAY_PRO_MONTHLY_PRICE)),
          was: monthly,
          note: `For your first ${BLACK_FRIDAY_PRO_MONTHLY_MONTHS} months, then ${monthly} a month`,
        }
      : { amount: monthly, note: billingNote(cycle, prices.annualTotal) };
  }

  // Each list under a heading, so the three start on one line and the paid
  // plans say they build on the one before (Amelia, 2026-12-10).
  function list(heading: string, items: readonly string[], extra?: (benefit: string) => ReactNode) {
    return (
      <>
      <p className={`mt-cp-4 border-t border-line pt-cp-4 ${listText} font-bold text-ink`}>{heading}</p>
      <ul className="mt-cp-2 mb-cp-5 flex flex-col gap-cp-2">
        {items.map((item) => (
          <li key={item} className={`flex items-start gap-cp-2 ${listText} text-ink-soft`}>
            <CheckIcon size={ICON_SIZE.sm} className="mt-[4px] shrink-0" />
            <div className="min-w-0 flex-1">
              {item}
              {extra?.(item)}
            </div>
          </li>
        ))}
      </ul>
      </>
    );
  }

  function paid(plan: PaidPlan) {
    const { amount, was, note } = price(plan);
    return (
      <div
        // Neither paid plan is shown as the one to pick (Amelia, 2026-12-11).
        className={`${card} bg-card`}
      >
        <div className="flex items-center gap-2">
          <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
          <h3 className={heading}>{page ? `RecipePrinter ${plan === "pro" ? "Pro" : "Studio"}` : plan === "pro" ? "Pro" : "Studio"}</h3>
        </div>
        <p className={`mt-1 ${listText} text-ink-soft`}>{PLAN_TAGLINE[plan]}</p>
        <p className={priceClass}>
          {was && (
            <>
              <s className="font-semibold text-ink-soft">
                <span className="sr-only">Was </span>
                {was}
              </s>{" "}
              <span className="sr-only">now </span>
            </>
          )}
          {amount} <span className="text-cp-small font-semibold text-ink-soft">/ month</span>
        </p>
        <p className="text-cp-label text-ink-soft">{note}</p>
        {plan === "pro" ? list(PLAN_ADDS_HEADING.pro, PRO_BENEFITS) : list(PLAN_ADDS_HEADING.studio, STUDIO_ADDS)}
        <button
          type="button"
          className={`btn btn-primary mt-auto w-full${page ? "" : " btn-compact"}`}
          disabled={busy}
          onClick={() => onChoose(plan, cycle)}
        >
          {plan === "pro" && saleLive && cycle === "monthly" ? "Claim offer" : `Get ${plan === "pro" ? "Pro" : "Studio"}`}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-cp-4">
      <BillingToggle cycle={cycle} onCycle={onCycle} disabled={busy} />
      <div className={`grid gap-cp-3 ${page ? "lg:grid-cols-3 lg:gap-cp-5" : "md:grid-cols-3"}`}>
        <div className={`${card} bg-card`}>
          {/* Laid out as the paid cards are, $0 where their price is, so the
              prices, lists and buttons line up across all three. */}
          <h3 className={heading}>Free</h3>
          <p className={`mt-1 ${listText} text-ink-soft`}>{FREE_TAGLINE}</p>
          <p className={priceClass}>
            {prices.free} <span className="text-cp-small font-semibold text-ink-soft">/ month</span>
          </p>
          <p className="text-cp-label text-ink-soft">{freeNote}</p>
          {list("Includes", FREE_BENEFITS, freeBenefitExtra)}
          <div className="mt-auto">{freeAction}</div>
        </div>
        {paid("pro")}
        {paid("studio")}
      </div>
      {/* The same for every plan, for the period picked, said once. */}
      <p className="text-center text-cp-label text-ink-soft">
        {PLAN_CANCEL_NOTE[cycle]} {PHOTO_FAIR_USE_NOTE}
      </p>
    </div>
  );
}
