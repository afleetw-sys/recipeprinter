"use client";

import { useSyncExternalStore } from "react";
import { AccountImportAllowanceUsage } from "@/components/AccountImportAllowanceUsage";
import { rememberedExtraImports, subscribeImportUsage } from "@/lib/importMeter";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";

const NO_EXTRA = { left: 0, onAccount: false };

/**
 * Settings' Free plan card (Amelia's mockups, 2026-12-21). No heading over
 * it, and no Compare plans: the card says its plan. Under "Free plan" and a
 * rule, the free allowance (what's left, the bar, the reset date) and, only once they've bought some, "Extra imports" with what's
 * left of them. Under another rule the pack, always there on Free: "Buy 25
 * imports" with what it is, or "Buy 25 more imports" once they have some, when
 * the extra imports line has already said they never expire.
 */
export function FreePlanSummary({
  onUpgrade,
  busy = false,
  importPack,
}: {
  onUpgrade: () => void;
  busy?: boolean;
  /** The pack (docs/import-packs.md). Signed out there's none: buying needs
      an account, and Upgrade already asks for one. */
  importPack?: ImportPackOffer;
}) {
  const extra = useSyncExternalStore(subscribeImportUsage, rememberedExtraImports, () => NO_EXTRA);
  const hasExtra = extra.left > 0;
  return (
    <div className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5" data-free-plan="">
      <div className="flex items-center justify-between gap-cp-3">
        <p className="text-cp-section-sm font-extrabold text-ink">Free plan</p>
        <button type="button" className="btn btn-primary btn-compact shrink-0" disabled={busy} onClick={onUpgrade}>
          Upgrade
        </button>
      </div>
      <div className="mt-cp-4 border-t border-line pt-cp-4">
        <AccountImportAllowanceUsage inline />
        {hasExtra && (
          <div className="mt-cp-3" data-extra-imports="">
            <p className="flex items-baseline justify-between gap-cp-3 text-cp-small text-ink">
              <span>Extra imports</span>
              <span>{extra.left} left</span>
            </p>
            <p className="mt-cp-1 text-cp-small text-ink-soft">Never expire.</p>
          </div>
        )}
      </div>
      {importPack && (
        <div className="mt-cp-4 border-t border-line pt-cp-3">
          {importPack.pending ? (
            <p className="text-cp-small text-ink-soft" role="status" data-import-pack="">
              Your {importPack.imports} extra imports are on their way.
            </p>
          ) : (
            <div className="flex flex-col items-start">
              {/* The ghost's padding is pulled back so the words line up with
                  the card's other text; the tap area stays. */}
              <button
                type="button"
                className="btn btn-ghost btn-ghost--accent btn-compact -ml-cp-3"
                disabled={busy || importPack.busy}
                onClick={importPack.onBuy}
                data-import-pack=""
              >
                Buy {importPack.imports} {hasExtra ? "more " : ""}imports for {importPack.price}
              </button>
              {!hasExtra && <p className="text-cp-small text-ink-soft">One-time purchase. Never expire.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
