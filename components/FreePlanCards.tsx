"use client";

import { useState } from "react";
import { AccountImportAllowanceUsage } from "@/components/AccountImportAllowanceUsage";
import { PlanColumns } from "@/components/PlanColumns";
import { track } from "@/lib/analytics";
import type { ProBillingCycle } from "@/lib/proProduct";
import { FREE_IMPORTS_BENEFIT } from "@/lib/planBenefits";
import { proCycleToOpenOn } from "@/lib/blackFriday";
import type { PaidPlan } from "@/lib/upgradeOffer";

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
  // The three plans side by side the way /pricing shows them, under one
  // Yearly / Monthly switch, with what applies to all of them said once
  // underneath (Amelia, 2026-12-10).
  return (
    <PlanColumns
      size="settings"
      cycle={billingCycle}
      onCycle={(cycle) => {
        setBillingCycle(cycle);
        track("pro_plan_selected", { cycle, plan: "both" });
      }}
      onChoose={(plan, cycle) => onUpgrade(cycle, plan)}
      busy={busy}
      freeNote="No payment needed"
      freeAction={
        <button type="button" className="btn btn-secondary btn-compact w-full" disabled>
          Your current plan
        </button>
      }
      freeBenefitExtra={(benefit) => (benefit === FREE_IMPORTS_BENEFIT ? <AccountImportAllowanceUsage /> : null)}
    />
  );
}
