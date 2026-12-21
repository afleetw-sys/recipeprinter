/**
 * Import packs: 25 extra imports bought once, for someone out of free imports
 * who doesn't want a subscription (Amelia, 2026-12-20; docs/import-packs.md).
 *
 * Not a plan and not on the pricing page: it is offered only in the import
 * limit dialog, under Pro, which stays the main way on. A pack never expires,
 * is spent only once the 10 free imports are used up, and is kept, untouched,
 * while the account has Pro or Studio.
 *
 * In RevenueCat it is a consumable attached to NO entitlement (a one-time
 * product on an entitlement would grant it forever). CookPilot's webhook turns
 * each purchase into credit on the account, once (recipePrinterImportCredits),
 * and the import meter spends it and reports what is left (`extraLeft`).
 *
 * Pure: the browser, the tests and CookPilot's copy read the same numbers.
 */

/** The RevenueCat product (and package) id, the same in staging and production.
    Match CookPilot functions/src/recipePrinterImportCredits.ts. */
export const IMPORT_PACK_PRODUCT_ID = "import_pack_25";

/** The offering that sells it, on its own so no plan picker ever lists it. */
export const IMPORT_PACK_OFFERING_ID = "import_packs";

/** Imports one pack adds. */
export const IMPORT_PACK_SIZE = 25;

/** USD list price, for words written before checkout states the charged one. */
export const IMPORT_PACK_PRICE_FALLBACK = "$2.99";


/**
 * Whether a dialog opened from `trigger`, selling `plans`, offers a pack: only
 * the import limit dialog, and only to someone it sells Pro to (a Free cook;
 * Pro and Studio are never out of imports).
 */
/** The import limit dialog's door: lib/proUpgradeCopy `IMPORT_LIMIT_TRIGGER`,
    kept as a literal so the price constants above don't pull the dialog copy
    into every page (the test holds the two together). */
const IMPORT_LIMIT_TRIGGER = "import_limit";

export function offersImportPack(trigger: string, plans: readonly string[] | null | undefined): boolean {
  return trigger === IMPORT_LIMIT_TRIGGER && Boolean(plans?.includes("pro"));
}
