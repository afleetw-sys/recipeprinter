"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useStandaloneProUpgrade } from "@/lib/useStandaloneProUpgrade";
import type { ProBillingCycle } from "@/lib/proProduct";
import type { PaidPlan } from "@/lib/upgradeOffer";
import { GENERAL_UPGRADE_COPY } from "@/lib/studioUpgradeCopy";

/**
 * The /pricing page's way into checkout: the same Pro upgrade dialog and
 * purchase flow the home page's Recipe apps picker uses (choose a plan, sign
 * in if needed, RevenueCat checkout), so this page never grows a second,
 * slightly different checkout of its own. Loaded by `PricingProButton` only
 * when it's needed, because it starts sign-in.
 */
export default function PricingProCheckout({
  openOnMount = false,
  request,
}: {
  openOnMount?: boolean;
  /** With Studio live, /pricing's own cards hold the buttons: each press
      (a new `n`) opens the dialog on the plan and period chosen there. */
  request?: { plan: PaidPlan; cycle: ProBillingCycle; n: number } | null;
}) {
  const { openProUpgrade, proUpgradeDialog, proMessage, proJustActivated } =
    useStandaloneProUpgrade(
    "pricing_page",
    // With Studio live the page's cards choose either plan, so the dialog
    // names neither.
    request !== undefined ? GENERAL_UPGRADE_COPY : undefined,
  );

  // The press that loaded this file opens the dialog once it's here.
  useEffect(() => {
    if (openOnMount) openProUpgrade();
    // Mount only: the press already happened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (request) openProUpgrade({ plan: request.plan, cycle: request.cycle });
    // A new press is a new `n`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.n]);

  if (request !== undefined) {
    return (
      <>
        {proJustActivated && (
          <p className="text-center text-cp-body text-ink" role="status">
            You&apos;re all set.{" "}
            <Link href="/" className="font-semibold underline underline-offset-2">
              Start printing
            </Link>
          </p>
        )}
        {proMessage && (
          <p className="text-center text-cp-small text-ink-soft" role="status">
            {proMessage}
          </p>
        )}
        {proUpgradeDialog}
      </>
    );
  }

  return (
    <div>
      {proJustActivated ? (
        <Link href="/" className="btn btn-primary w-full">
          Pro is on. Start printing
        </Link>
      ) : (
        <button type="button" className="btn btn-primary w-full" onClick={() => openProUpgrade()}>
          Get RecipePrinter Pro
        </button>
      )}
      {proMessage && (
        <p className="mt-cp-2 text-cp-small text-ink-soft" role="status">
          {proMessage}
        </p>
      )}
      {proUpgradeDialog}
    </div>
  );
}
