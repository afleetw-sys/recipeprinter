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
 * Settings on the Free plan (Amelia, 2026-12-21): no Plan card, one card
 * about the thing Free limits. The meter, any bought imports, and the two
 * ways past it: Upgrade, which answers the meter with unlimited imports, and a
 * pack. Pro stays the primary button. Compare plans is the quieter link
 * beside them.
 */
export function RecipeImportsCard({
  onUpgrade,
  busy = false,
  importPack,
  level = 3,
}: {
  onUpgrade: () => void;
  busy?: boolean;
  /** The pack (docs/import-packs.md). Signed out there's none: buying needs
      an account, and Upgrade already asks for one. */
  importPack?: ImportPackOffer;
  level?: 2 | 3;
}) {
  const extra = useSyncExternalStore(subscribeImportUsage, rememberedExtraImports, () => NO_EXTRA);
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className="flex flex-col gap-cp-3 rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5" data-recipe-imports="">
      <Heading className={`${level === 2 ? "text-cp-h2" : "text-cp-body"} font-extrabold text-ink`}>Recipe imports</Heading>
      <div className="flex flex-col gap-cp-1">
        <AccountImportAllowanceUsage inline />
        {extra.left > 0 && (
          <p className="text-cp-small text-ink" data-extra-imports="">
            {extra.left} extra {extra.left === 1 ? "import" : "imports"}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-cp-2 sm:flex-row sm:flex-wrap sm:items-center">
        <button type="button" className="btn btn-primary btn-compact" disabled={busy} onClick={onUpgrade}>
          Upgrade for unlimited imports
        </button>
        {importPack && !importPack.pending && (
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            disabled={busy || importPack.busy}
            onClick={importPack.onBuy}
            data-import-pack=""
          >
            Buy {importPack.imports} imports
          </button>
        )}
        <Link
          href="/pricing"
          className="self-center text-cp-small font-semibold text-ink underline underline-offset-2 hover:text-accent-ink sm:ml-cp-2"
        >
          Compare plans
        </Link>
      </div>
      {importPack &&
        (importPack.pending ? (
          <p className="text-cp-small text-ink-soft" role="status" data-import-pack="">
            Your {importPack.imports} extra imports are on their way.
          </p>
        ) : (
          <p className="text-cp-label text-ink-soft">
            {importPack.imports} imports for {importPack.price}, one-time. Used after your free imports, and they never
            expire.
          </p>
        ))}
    </div>
  );
}
