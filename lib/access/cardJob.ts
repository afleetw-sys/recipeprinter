/**
 * What a recipe-card job needs Pro for: one rule for the browser and the
 * server (docs/print-architecture.md, `lib/access`; roadmap P-1).
 *
 * The print page (`computeProLocks`) and `/api/card-export` (`planCardExport`)
 * used to decide this separately. The page picked by hand which parts of a
 * theme's look counted as customizing it; the server asked `isProCustomized`.
 * They agreed, but nothing kept them agreeing, and a disagreement tells a cook
 * "go ahead" and then refuses the download (`card_download_failed`,
 * `needs_pro`). Both now come here, through an adapter that says what the
 * customer owns: RevenueCat's customer info in the browser
 * (`ownershipFromCustomerInfo` in lib/recipePrinterPurchases.ts), the server's
 * entitlement list on the server (`ownershipFromEntitlementIds` below).
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import { hasNonNormalTextSize, prunePageLooks, recipePageAddress, REPEATED_PART_ADDRESSES } from "@/lib/pageLookRules";
import { entitlementForTemplate, isPremiumTemplate } from "@/lib/premiumTemplates";
import { isProOnlyCardSize } from "@/lib/printTemplates";
import { RECIPEPRINTER_PRO_ENTITLEMENT_ID } from "@/lib/proProduct";
import { isProCustomized, type ResolvedThemeLook } from "@/lib/themeLooks";
import type { PageLooks, PrintCardSize, RecipePrintTemplate } from "@/types/recipe";

/** What a customer owns that bears on a card job. */
export interface CardOwnership {
  /** Active RecipePrinter Pro, its end date already checked by the adapter. */
  pro: boolean;
  /** Owns this premium theme outright (a legacy single-theme purchase). */
  ownsTheme: (template: RecipePrintTemplate) => boolean;
}

/** Ownership from a list of active entitlement ids (the server's mirror). */
export function ownershipFromEntitlementIds(ids: readonly string[]): CardOwnership {
  const owned = new Set(ids);
  return {
    pro: owned.has(RECIPEPRINTER_PRO_ENTITLEMENT_ID),
    ownsTheme: (template) => {
      if (!isPremiumTemplate(template)) return false;
      const entitlement = entitlementForTemplate(template);
      return entitlement !== null && owned.has(entitlement);
    },
  };
}

/**
 * Whether the cards are customized, which is Pro on recipe cards: anything in
 * Customize theme for this theme (`isProCustomized`), or any part of a recipe
 * in this job at a text size other than Normal. A size left behind by a
 * deleted recipe doesn't count; a photo crop isn't a customization.
 */
export function cardLooksCustomized({
  look,
  pageLooks,
  recipeIds,
}: {
  look: ResolvedThemeLook;
  pageLooks: PageLooks | undefined;
  recipeIds: readonly string[];
}): boolean {
  return isProCustomized(look) || partTextSized({ pageLooks, recipeIds });
}

/** Whether a part of a recipe in this job is at a text size other than
    Normal. Sizes left behind by a deleted recipe don't count. */
export function partTextSized({ pageLooks, recipeIds }: { pageLooks: PageLooks | undefined; recipeIds: readonly string[] }): boolean {
  const livePages = new Set<string>([...REPEATED_PART_ADDRESSES, ...recipeIds.map((id) => recipePageAddress(id))]);
  return hasNonNormalTextSize(prunePageLooks(pageLooks, livePages));
}

export interface ProLocks {
  themeLocked: boolean;
  cardSizeLocked: boolean;
  /** Named for its first member; covers everything in Customize theme. */
  fontScaleLocked: boolean;
  multiRecipeLocked: boolean;
  /** Whether the NEXT recipe added would be the locked one (the Add gate and
      the rail's badge share it, so they can't disagree). */
  multiRecipeAddLocked: boolean;
  proLocked: boolean;
}

export type ProLockReason = "theme" | "card_size" | "font_size" | "multi_recipe";

/**
 * The locks on a job. A cookbook includes every theme, size and look, and its
 * own unlock is its only gate, so nothing here applies in cookbook mode.
 */
export function cardJobLocks({
  owned,
  cookbookMode,
  template,
  cardSize,
  recipeCount,
  customized,
}: {
  owned: CardOwnership;
  cookbookMode: boolean;
  template: RecipePrintTemplate;
  cardSize: PrintCardSize;
  recipeCount: number;
  customized: boolean;
}): ProLocks {
  const cards = !cookbookMode;
  const themeLocked = cards && isPremiumTemplate(template) && !owned.pro && !owned.ownsTheme(template);
  // A theme bought on its own is that theme, never a card size.
  const cardSizeLocked = cards && isProOnlyCardSize(cardSize) && !owned.pro;
  const fontScaleLocked = cards && customized && !owned.pro;
  const multiRecipeLocked = cards && recipeCount > 1 && !owned.pro;
  const multiRecipeAddLocked = cards && recipeCount >= 1 && !owned.pro;
  const proLocked = themeLocked || cardSizeLocked || fontScaleLocked || multiRecipeLocked;
  return { themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked, multiRecipeAddLocked, proLocked };
}

/** The locks in effect, in the order the upgrade dialog and analytics name them. */
export function proLockReasons(
  locks: Pick<ProLocks, "themeLocked" | "cardSizeLocked" | "fontScaleLocked" | "multiRecipeLocked">,
): ProLockReason[] {
  const reasons: ProLockReason[] = [];
  if (locks.themeLocked) reasons.push("theme");
  if (locks.cardSizeLocked) reasons.push("card_size");
  if (locks.fontScaleLocked) reasons.push("font_size");
  if (locks.multiRecipeLocked) reasons.push("multi_recipe");
  return reasons;
}
