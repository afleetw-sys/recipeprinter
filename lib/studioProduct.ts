/**
 * RecipePrinter Studio: the plan above Pro, for designing and downloading
 * cookbooks ("Free, Pro and Studio: consolidated plan", the Claude Doc;
 * docs/engineering-roadmap.md row 32).
 *
 * Built behind `STUDIO_LIVE`. While it's off, every rule a customer meets and
 * everything they see is today's: nothing sells Studio, books keep their free
 * preview and the one-time cookbook purchase. It's turned on only with
 * Amelia's approval, per environment, by setting NEXT_PUBLIC_STUDIO_LIVE=true
 * (staging first) together with NEXT_PUBLIC_STUDIO_LAUNCHED_AT.
 *
 * One thing never waits for the flag: an active `studio` entitlement always
 * grants everything Studio includes (lib/access/plans.ts). Turning the flag
 * back off stops selling Studio; it never takes away what someone paid for.
 */
export const STUDIO_LIVE = process.env.NEXT_PUBLIC_STUDIO_LIVE === "true";

/**
 * When Studio went on sale, in epoch ms. A cookbook created before it (or with
 * no stored creation date) keeps today's free design tools: it's
 * grandfathered (decision D2). Read from NEXT_PUBLIC_STUDIO_LAUNCHED_AT, an
 * ISO date set once at launch and never moved. Null while it isn't set: then
 * every existing book counts as made before launch, which can only ever give
 * someone more, never less (lib/environmentGuard.mjs refuses a build with
 * the flag on and no date).
 */
export const STUDIO_LAUNCHED_AT_MS: number | null = parseLaunchDate(process.env.NEXT_PUBLIC_STUDIO_LAUNCHED_AT);

export function parseLaunchDate(value: string | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/** The RevenueCat entitlement, mirrored by CookPilot's webhook into
    `recipePrinterEntitlements` like `pro`. Studio products are attached to
    both `studio` and `pro` in RevenueCat. */
export const RECIPEPRINTER_STUDIO_ENTITLEMENT_ID = "studio";

export type StudioBillingCycle = "monthly" | "annual";

/** RevenueCat product (and package) ids, the same in staging and production. */
export const RECIPEPRINTER_STUDIO_PRODUCT_IDS = {
  monthly: "studio_monthly",
  annual: "studio_annual",
} as const satisfies Record<StudioBillingCycle, string>;

/** The RevenueCat offering that sells Pro and Studio once Studio is live
    (`plans_2027`, set up in staging for the 2026-12-10 sandbox; production gets
    the same on Amelia's go-ahead). Its packages are named like their products. */
export const RECIPEPRINTER_STUDIO_OFFERING_ID = "plans_2027";

export function studioProductId(cycle: StudioBillingCycle): string {
  return RECIPEPRINTER_STUDIO_PRODUCT_IDS[cycle];
}

export function studioPackageId(cycle: StudioBillingCycle): string {
  return RECIPEPRINTER_STUDIO_PRODUCT_IDS[cycle];
}

/** USD list prices, for copy written in dollars (lib/priceCurrency.ts
    localizes them). */
export const STUDIO_PRICE_FALLBACKS = {
  monthly: "$9.99",
  annual: "$79.99",
} as const satisfies Record<StudioBillingCycle, string>;

/** The period a Studio picker opens on: Monthly, the same as Pro
    (lib/proProduct DEFAULT_PRO_CYCLE; Amelia, 2026-12-10). */
export const DEFAULT_STUDIO_CYCLE: StudioBillingCycle = "monthly";

/** The non-renewing gift sold as "Gift a Cookbook" after launch: two months
    of Studio from the day it's redeemed. */
export const GIFT_STUDIO_TWO_MONTHS_PRODUCT_ID = "gift_studio_2mo";

/** Whether a locked book's Download sells Studio rather than one book: Studio
    is on sale and there's no gift credit or partner unlock to spend
    (decisions D3, D7). */
export function downloadSellsStudio(hasGiftCredit: boolean, isPartner: boolean, studioLive = STUDIO_LIVE): boolean {
  return studioLive && !hasGiftCredit && !isPartner;
}

/**
 * Monthly Studio's promise, said where someone decides (the Studio dialog, the
 * pricing page, the cookbook pages, the product update page) and kept by the
 * reminder after a book's download (lib/studioDoneReminder.ts). Monthly only:
 * annual is a year chosen on purpose. Draft words, for review on staging.
 */
export const STUDIO_MONTHLY_PROMISE =
  "Use it for as long as your cookbook takes. When you download your cookbook, we'll remind you that you can switch to Pro or cancel.";
