"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { AccountImportAllowanceUsage } from "@/components/AccountImportAllowanceUsage";
import { rememberedExtraImports, subscribeImportUsage } from "@/lib/importMeter";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";

const NO_EXTRA = { left: 0, onAccount: false };

/**
 * Settings' Plan section with Studio live (Amelia, 2026-12-10): a paid plan
 * in one compact card, and how to manage it. Comparing plans is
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

/**
 * Settings' Free plan card (Amelia's mockups, 2026-12-21). Under "Free plan"
 * and a rule, "Recipe imports": the free allowance (what's left, the bar, the
 * reset date) and, only once they've bought some, "Extra imports" with what's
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
        <p className="text-cp-body font-extrabold text-ink">Recipe imports</p>
        <div className="mt-cp-2">
          <AccountImportAllowanceUsage inline />
        </div>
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
