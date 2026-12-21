"use client";

import { useEffect, useSyncExternalStore } from "react";
import { refreshImportUsage, rememberedExtraImports, subscribeImportUsage } from "@/lib/importMeter";

const NONE = { left: 0, onAccount: false };

/**
 * Bought imports on a paid plan (docs/import-packs.md; Amelia, 2026-12-21):
 * one line under the plan card, only while some are left. A paid plan
 * imports without limit, so there's no meter and nothing to buy; the line
 * just says they're kept. On Free they're in the Recipe imports card
 * (`RecipeImportsCard`). The number is the server's, asked for once here.
 */
export function AccountSavedExtraImports() {
  const extra = useSyncExternalStore(subscribeImportUsage, rememberedExtraImports, () => NONE);
  useEffect(() => {
    void refreshImportUsage();
  }, []);
  if (extra.left < 1) return null;
  return (
    <p className="mt-cp-2 text-cp-small text-ink-soft" data-account-extra-imports="">
      {extra.left} extra {extra.left === 1 ? "import" : "imports"}, saved for later
    </p>
  );
}
