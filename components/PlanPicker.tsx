"use client";

import type { ReactNode } from "react";
import { Switch } from "@/components/Controls";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import type { ProBillingCycle } from "@/lib/proProduct";
import type { PaidPlan } from "@/lib/upgradeOffer";

export const PLAN_NAME: Record<PaidPlan, string> = { pro: "Pro", studio: "Studio" };
/** Each plan in a few words where the two are picked between as equals. */
export const PLAN_USE: Record<PaidPlan, string> = { pro: "Recipe printing", studio: "Pro + cookbooks" };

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
