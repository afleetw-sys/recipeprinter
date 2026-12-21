"use client";

import { useEffect, useSyncExternalStore } from "react";
import { refreshImportUsage, rememberedExtraImports, subscribeImportUsage } from "@/lib/importMeter";

const NONE = { left: 0, onAccount: false };

/**
 * Bought imports left (docs/import-packs.md), in Settings beside the plan:
 * kept apart from the free allowance, because they work differently (bought
 * once, never expire, used only after the free ones). Shown on a paid plan too,
 * where they wait, unused, for as long as the plan lasts. Nothing at all when
 * there are none. The number is the server's (`extraLeft`), asked for once here.
 */
export function AccountExtraImports({ onPaidPlan }: { onPaidPlan: boolean }) {
  const extra = useSyncExternalStore(subscribeImportUsage, rememberedExtraImports, () => NONE);
  useEffect(() => {
    void refreshImportUsage();
  }, []);
  if (extra.left < 1) return null;
  return (
    <div className="mt-cp-3 rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5" data-account-extra-imports="">
      <p className="flex items-baseline justify-between gap-cp-3 text-cp-small">
        <span className="font-bold text-ink">Extra imports</span>
        <span className="text-ink-soft">{extra.left} left</span>
      </p>
      <p className="mt-cp-1 text-cp-small text-ink-soft">
        {onPaidPlan
          ? "Saved for later. Your plan doesn't use them, and they never expire."
          : "Used after your free imports. They never expire."}
      </p>
    </div>
  );
}
