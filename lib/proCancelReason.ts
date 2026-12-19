import { BLACK_FRIDAY_PRO_MONTHLY_PRODUCT_ID } from "@/lib/blackFriday";
import { RECIPEPRINTER_PRO_ENTITLEMENT_ID, proProductId } from "@/lib/proProduct";
import { RECIPEPRINTER_STUDIO_ENTITLEMENT_ID, studioProductId } from "@/lib/studioProduct";
import type { RecipePrinterMirroredEntitlement } from "@/lib/recipePrinterUserProfile";

/**
 * "Why did you cancel?" (components/ProCancelReasonHost.tsx): asked once per
 * person, ever, of anyone whose paid plan will not renew, whether they have
 * just cancelled or come back after their plan ran out (Amelia, 2026-12-18).
 *
 * Whether it has been asked lives in lib/proCancelAsked.ts.
 */

export type CancelledPlan = "pro" | "studio";

/** Plans someone pays for again and again, so a stop is a cancel. Gifts,
 *  promotional grants and one-time purchases end on their own. */
const SUBSCRIPTION_PRODUCTS = new Set([
  proProductId("monthly"),
  proProductId("annual"),
  BLACK_FRIDAY_PRO_MONTHLY_PRODUCT_ID,
  studioProductId("monthly"),
  studioProductId("annual"),
]);

/**
 * The plan to ask about, or null. Read from the server's mirror of the
 * account's entitlements, so it costs no RevenueCat call: a paid subscription
 * that will not renew, and no plan on the account that still does (someone who
 * moved from Pro to Studio did not cancel).
 *
 * The mirror also says "won't renew" for a card that failed; those cooks get
 * the question too, and can say so under Other.
 */
export function cancelledPlanToAsk(
  mirrored: Record<string, RecipePrinterMirroredEntitlement | undefined>,
): CancelledPlan | null {
  const plans: [CancelledPlan, RecipePrinterMirroredEntitlement | undefined][] = [
    ["studio", mirrored[RECIPEPRINTER_STUDIO_ENTITLEMENT_ID]],
    ["pro", mirrored[RECIPEPRINTER_PRO_ENTITLEMENT_ID]],
  ];
  if (plans.some(([, entitlement]) => entitlement?.willRenew === true)) return null;
  for (const [plan, entitlement] of plans) {
    if (
      entitlement?.willRenew === false &&
      entitlement.productIdentifier !== null &&
      SUBSCRIPTION_PRODUCTS.has(entitlement.productIdentifier)
    ) {
      return plan;
    }
  }
  return null;
}
