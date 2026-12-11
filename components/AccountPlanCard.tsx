"use client";

import Link from "next/link";
import { Badge } from "@/components/Controls";
import { AccountImportAllowanceUsage } from "@/components/AccountImportAllowanceUsage";
import { FREE_TAGLINE } from "@/lib/studioUpgradeCopy";

/**
 * Settings' Plan section with Studio live (Amelia, 2026-12-10): the plan
 * you're on, in one compact card, and how to manage it. Comparing plans is
 * /pricing's job, a link beside the heading, so Settings never turns into a
 * second pricing page.
 */
export function PlanHeading({ level = 3 }: { level?: 2 | 3 }) {
  return (
    <div className={`${level === 2 ? "mb-cp-3" : "mb-cp-2"} flex items-baseline justify-between gap-cp-3`}>
      {level === 2 ? (
        <h2 className="text-cp-h2 font-extrabold text-ink">Plan</h2>
      ) : (
        <h3 className="text-cp-body font-extrabold text-ink">Plan</h3>
      )}
      <Link href="/pricing" className="text-cp-small font-semibold text-ink underline underline-offset-2 hover:text-accent-ink">
        Compare plans
      </Link>
    </div>
  );
}

/** The Free plan: what it is, the import meter and its reset date, Upgrade. */
export function FreePlanSummary({
  onUpgrade,
  busy = false,
  yours = true,
}: {
  onUpgrade: () => void;
  busy?: boolean;
  /** False signed out, where there's no account whose plan it is. */
  yours?: boolean;
}) {
  return (
    <div className="flex flex-col gap-cp-3 rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
      <div className="flex items-start justify-between gap-cp-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-cp-body font-extrabold text-ink">Free</p>
            {yours && <Badge tone="success">Your plan</Badge>}
          </div>
          <p className="text-cp-small text-ink-soft">{FREE_TAGLINE}</p>
        </div>
        <button type="button" className="btn btn-primary btn-compact shrink-0" disabled={busy} onClick={onUpgrade}>
          Upgrade
        </button>
      </div>
      <AccountImportAllowanceUsage label="Recipe imports" />
    </div>
  );
}
