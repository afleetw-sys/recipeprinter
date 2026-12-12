"use client";

import { STUDIO_LIVE } from "@/lib/studioProduct";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { retryChunkLoad } from "@/lib/retryChunkLoad";
import { CrownIcon, ICON_SIZE } from "@/components/icons";
import { useSaleLive } from "@/lib/useSaleLive";
import { saleInPageHtml } from "@/lib/blackFriday";
import {
  importsKnownUnlimited,
  rememberedImportUsage,
  subscribeImportRefusal,
  subscribeImportUsage,
} from "@/lib/importMeter";
import { peekProUpgradeIntent } from "@/lib/proUpgradeIntent";
import { claimPendingCodeResume } from "@/lib/emailCodePending";
import type { ProBillingCycle } from "@/lib/proProduct";
import type { PaidPlan } from "@/lib/upgradeOffer";

/**
 * The header's Pro control on every page, the same one `/print` carries in its
 * own header (Amelia, 2026-10-11; every page, 2026-10-16): "Upgrade to Pro"
 * beside the wordmark. The
 * free-import count is a ring on the account avatar (`ImportUsageBadge`).
 *
 * It and the import box open one dialog, held by `FrontDoorUpgradeHost`, which the import box
 * mounts. They reach it through `requestUpgrade` rather than props because
 * they sit in different slots of a server-rendered header.
 */

interface UpgradeRequest {
  trigger: string;
  /** Out of imports: the dialog uses the allowance's own wording. */
  spent: boolean;
  /** Back to finish signing in for this plan: open on the sign-in step. */
  signInFor?: ProBillingCycle;
  /** The plan that period belongs to (Pro or Studio). */
  signInPlan?: PaidPlan;
}

const hosts = new Set<(request: UpgradeRequest) => void>();

function requestUpgrade(trigger: string) {
  const usage = rememberedImportUsage();
  const spent = trigger !== "topbar_button" && Boolean(usage && usage.used >= usage.limit);
  hosts.forEach((host) => host({ trigger, spent }));
}

// Loaded on the first request, not with the page: it brings the purchase flow
// with it, and most visitors never ask.
const FrontDoorUpgradeDialog = dynamic(
  () => retryChunkLoad(() => import("@/components/FrontDoorUpgradeDialog")).then((mod) => mod.FrontDoorUpgradeDialog),
  { ssr: false },
);

/**
 * Holds the upgrade dialog for a page that hands imports off to `/print`.
 * Besides the header's buttons, an import submitted with none left opens it
 * here instead of navigating (`refuseImportIfSpent`).
 */
export function FrontDoorUpgradeHost() {
  const [request, setRequest] = useState<(UpgradeRequest & { signal: number }) | null>(null);
  useEffect(() => {
    const open = (next: UpgradeRequest) =>
      setRequest((current) => ({ ...next, signal: (current?.signal ?? 0) + 1 }));
    hosts.add(open);
    // A plan chosen and a code emailed for it, before this page loaded: the
    // cook went to their mail app and came back, often to a new tab
    // (recording 01a261b4, 2026-12-10). Reopen the upgrade on its sign-in
    // step, which comes back on the code (lib/emailCodePending), so the
    // checkout for that plan follows the sign-in. The header's plain sign-in
    // dialog would sign them in and forget the plan.
    const waiting = peekProUpgradeIntent();
    if (waiting && claimPendingCodeResume()) open({ trigger: waiting.trigger, spent: false, signInFor: waiting.cycle, signInPlan: waiting.plan });
    const stopRefusals = subscribeImportRefusal(() => open({ trigger: "import_banner", spent: true }));
    return () => {
      hosts.delete(open);
      stopRefusals();
    };
  }, []);
  if (!request) return null;
  return (
    <FrontDoorUpgradeDialog
      openSignal={request.signal}
      trigger={request.trigger}
      spent={request.spent}
      signInFor={request.signInFor}
      signInPlan={request.signInPlan}
    />
  );
}

/**
 * Opens the upgrade dialog under `trigger`: the page's host when it has one,
 * else a dialog of the caller's own, which the caller renders.
 */
export function useFrontDoorUpgrade(trigger: string): [() => void, ReactNode] {
  // Every page's header carries the upgrade button, but only pages with an
  // import box mount `FrontDoorUpgradeHost`. Elsewhere (the guides, Settings,
  // Projects) the caller opens the same dialog itself.
  const [ownSignal, setOwnSignal] = useState(0);
  const open = () => {
    if (hosts.size > 0) requestUpgrade(trigger);
    else setOwnSignal((signal) => signal + 1);
  };
  return [open, ownSignal > 0 ? <FrontDoorUpgradeDialog openSignal={ownSignal} trigger={trigger} spent={false} /> : null];
}

/** Plain "Upgrade" once Studio is live: the dialog offers Pro and Studio
    (lib/upgradeOffer.ts). */
const UPGRADE_LABEL = STUDIO_LIVE ? "Upgrade" : "Upgrade to Pro";

/** "Upgrade to Pro", beside the wordmark. Gone for a cook this browser knows
    is Pro; in the page's HTML for everyone else, so it never pops in. */
export function FrontDoorUpgradeButton() {
  const pro = useSyncExternalStore(subscribeImportUsage, importsKnownUnlimited, () => false);
  const [openUpgrade, upgradeDialog] = useFrontDoorUpgrade("topbar_button");
  const saleLive = useSaleLive();
  if (pro) return null;
  return (
    <>
      <button
        type="button"
        className="btn btn-premium btn-header rp-upgrade-collapsible"
        aria-label={saleLive ? "Claim offer" : UPGRADE_LABEL}
        title={saleLive ? "Claim offer" : UPGRADE_LABEL}
        onClick={openUpgrade}
      >
        <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
        {/* The crown alone at 820px and under, as on /print's phone bar, except
            during the sale, when "Claim offer" shows at every width. Both are
            in the HTML; the layout's inline script picks one before paint. */}
        <span className="rp-upgrade-collapsible__label">
          <span className="rp-sale-hide">{UPGRADE_LABEL}</span>
          {saleInPageHtml() && <span className="rp-sale-only">Claim offer</span>}
        </span>
      </button>
      {upgradeDialog}
    </>
  );
}
