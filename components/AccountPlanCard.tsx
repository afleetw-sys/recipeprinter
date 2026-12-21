"use client";

import { useSyncExternalStore } from "react";
import { AccountImportAllowanceUsage, ImportCount } from "@/components/AccountImportAllowanceUsage";
import { rememberedExtraImports, subscribeImportUsage } from "@/lib/importMeter";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";

const NO_EXTRA = { left: 0, onAccount: false };

/**
 * Settings' Free plan card (Amelia's mockups, 2026-12-21). Under "Free plan"
 * and a rule, "Recipe imports" in two halves: the left says what's used (free
 * imports left, when they reset), the right offers the way past it. Before
 * buying, the right half is the pack as a button; once they have extra
 * imports it shows those, and the pack moves under a rule as a link. No bar:
 * the numbers say it. The halves stack in the phone layout (Amelia,
 * 2026-12-21).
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
  const pending = importPack?.pending ? (
    <p className="mt-cp-1 text-cp-small text-ink-soft" role="status" data-import-pack="">
      Your {importPack.imports} extra imports are on their way.
    </p>
  ) : null;
  return (
    <div className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5" data-free-plan="">
      <div className="flex items-center justify-between gap-cp-3">
        <p className="text-cp-section-sm font-extrabold text-ink">Free plan</p>
        <button type="button" className="btn btn-primary btn-compact shrink-0" disabled={busy} onClick={onUpgrade}>
          Upgrade
        </button>
      </div>
      <div className="mt-cp-4 border-t border-line pt-cp-4">
        <p className="text-cp-body font-extrabold text-ink">Recipe imports</p>
        <div className="mt-cp-3 grid grid-cols-1 gap-cp-4 expanded:grid-cols-2">
          <AccountImportAllowanceUsage inline />
          {hasExtra ? (
            <div data-extra-imports="">
              <p className="text-cp-small text-ink-soft">Extra imports</p>
              <ImportCount count={extra.left} rest="left" />
              <p className="mt-cp-1 text-cp-small text-ink-soft">Never expire</p>
            </div>
          ) : importPack ? (
            <div>
              <p className="text-cp-small text-ink-soft">Extra imports</p>
              {pending ?? (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact mt-cp-1"
                    disabled={busy || importPack.busy}
                    onClick={importPack.onBuy}
                    data-import-pack=""
                  >
                    Buy {importPack.imports} for {importPack.price}
                  </button>
                  <p className="mt-cp-1 text-cp-small text-ink-soft">One-time purchase. Never expire.</p>
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>
      {hasExtra && importPack && (
        <div className="mt-cp-4 border-t border-line pt-cp-3">
          {pending ?? (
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
                Buy {importPack.imports} more imports for {importPack.price}
              </button>
              <p className="text-cp-small text-ink-soft">One-time purchase. Imports never expire.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
