"use client";

import Link from "next/link";
import { AccountImportAllowanceUsage } from "@/components/AccountImportAllowanceUsage";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";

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

/** The Free plan: its name, Upgrade, and the import meter with its reset
    date, all in the one card. No "Your plan" badge or tagline: the whole
    card is their plan, and Settings isn't for selling (Amelia, 2026-12-10). */
export function FreePlanSummary({
  onUpgrade,
  busy = false,
  importPack,
}: {
  onUpgrade: () => void;
  busy?: boolean;
  /** Extra imports, bought once (docs/import-packs.md): on the Free plan
      whether or not the free ones are used up (Amelia, 2026-12-21). */
  importPack?: ImportPackOffer;
}) {
  return (
    <div className="flex flex-col gap-cp-3 rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
      <div className="flex items-center justify-between gap-cp-3">
        <p className="text-cp-body font-extrabold text-ink">Free</p>
        <button type="button" className="btn btn-primary btn-compact shrink-0" disabled={busy} onClick={onUpgrade}>
          Upgrade
        </button>
      </div>
      <AccountImportAllowanceUsage inline />
      {importPack && <ImportPackLine offer={importPack} disabled={busy} />}
    </div>
  );
}

/** "Get 25 more imports" under the free count: a link, then what it is. */
function ImportPackLine({ offer, disabled }: { offer: ImportPackOffer; disabled: boolean }) {
  if (offer.pending) {
    return (
      <p className="text-cp-small text-ink-soft" role="status" data-import-pack="">
        Your {offer.imports} extra imports are on their way.
      </p>
    );
  }
  return (
    <div className="flex flex-col items-start" data-import-pack="">
      {/* The ghost's own padding is pulled back so the words line up with
          the count above; the tap area stays. */}
      <button
        type="button"
        className="btn btn-ghost btn-ghost--accent btn-compact -ml-cp-3"
        disabled={disabled || offer.busy}
        onClick={offer.onBuy}
      >
        Get {offer.imports} more imports for {offer.price}
      </button>
      <p className="text-cp-label text-ink-soft">One-time purchase. Used after your free imports, and they never expire.</p>
    </div>
  );
}
