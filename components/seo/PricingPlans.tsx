"use client";

import Link from "next/link";
import { useEffect, useState, type ComponentType } from "react";
import { PlanColumns } from "@/components/PlanColumns";
import { track } from "@/lib/analytics";
import { proCycleToOpenOn } from "@/lib/blackFriday";
import { readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import type { ProBillingCycle } from "@/lib/proProduct";
import { hasProUpgradeIntent } from "@/lib/proUpgradeIntent";
import type { PaidPlan } from "@/lib/upgradeOffer";

type Request = { plan: PaidPlan; cycle: ProBillingCycle; n: number };
type Checkout = ComponentType<{ request: Request | null }>;

const loadCheckout = () => import("@/components/seo/PricingProCheckout").then((mod) => mod.default as Checkout);

/**
 * /pricing's plans with Studio live (Amelia, 2026-12-10): Free, Pro and
 * Studio under one Yearly / Monthly switch, each paid plan with its own
 * Get button that opens the upgrade dialog on that plan and period. The
 * checkout behind it (sign-in, App Check) loads on the first press, or on
 * arrival only when it has work to do, as `PricingProButton` did.
 */
export function PricingPlans() {
  const [cycle, setCycle] = useState<ProBillingCycle>(proCycleToOpenOn);
  const [request, setRequest] = useState<Request | null>(null);
  const [Checkout, setCheckout] = useState<Checkout | null>(null);

  function load() {
    loadCheckout()
      .then((component) => setCheckout(() => component))
      .catch(() => setRequest(null));
  }

  useEffect(() => {
    if (readCookPilotWasSignedIn() || hasProUpgradeIntent()) load();
  }, []);

  return (
    <div className="flex flex-col gap-cp-4">
      <PlanColumns
        cycle={cycle}
        onCycle={(next) => {
          setCycle(next);
          track("pro_plan_selected", { cycle: next, plan: "both" });
        }}
        onChoose={(plan, chosen) => {
          track("pro_continue_clicked", { cycle: chosen, plan, surface: "pricing_page" });
          setRequest((last) => ({ plan, cycle: chosen, n: (last?.n ?? 0) + 1 }));
          if (!Checkout) load();
        }}
        freeNote="No account needed to print"
        freeAction={
          <Link href="/" className="btn btn-secondary w-full">
            Start printing
          </Link>
        }
      />
      {Checkout && <Checkout request={request} />}
    </div>
  );
}
