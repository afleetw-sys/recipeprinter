"use client";

import { formatImportReturnDate, importsNearlyOut } from "@/lib/freeImports";
import { useImportUsage } from "@/lib/useImportUsage";

/**
 * This 30 days' free imports. The count is CookPilot's, not this browser's.
 * Renders nothing while the allowance isn't live.
 *
 * - `inline`: straight into Settings' Free plan card (Amelia, 2026-12-10): a
 *   "Recipe imports" line with the count beside it, the bar, the reset date.
 * - otherwise inset in its own box under the allowance line (the Free plan
 *   card before Studio, `AccountProStatus`).
 */
export function AccountImportAllowanceUsage({ inline = false }: { inline?: boolean } = {}) {
  const { hidden, usage } = useImportUsage();
  if (hidden) return null;
  const limit = usage?.limit ?? 0;
  const used = usage ? Math.min(usage.used, usage.limit) : 0;
  const bar = usage ? (
    <div
      className="mt-cp-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--cp-line)]"
      role="progressbar"
      aria-label="Free recipe imports used"
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={used}
    >
      <div
        className={`h-full rounded-full ${importsNearlyOut(used, limit) ? "bg-[var(--cp-error)]" : "bg-[var(--cp-accent)]"}`}
        style={{ width: `${(used / limit) * 100}%` }} />
    </div>
  ) : null;
  const resets = usage ? (
    <p className="mt-cp-1 text-cp-small text-ink-soft">
      {usage.nextFreeAt !== null
        ? `Resets ${formatImportReturnDate(usage.nextFreeAt)}`
        : "Your 30 days start with your next import"}
    </p>
  ) : null;

  if (inline) {
    return (
      <div>
        <p className="flex items-baseline justify-between gap-cp-3 text-cp-small">
          <span className="font-bold text-ink">Recipe imports</span>
          <span className="text-ink-soft">{usage ? `${used} of ${limit} used` : "None used yet"}</span>
        </p>
        {bar}
        {resets}
      </div>
    );
  }

  return (
    <div className="mt-cp-1 rounded-lg border border-line bg-page px-cp-3 py-cp-2">
      {usage ? (
        <>
          <p className="text-cp-small font-bold text-ink">
            {used} of {limit} used
          </p>
          {bar}
          {resets}
        </>
      ) : (
        <p className="text-cp-small text-ink-soft">None used yet</p>
      )}
    </div>
  );
}
