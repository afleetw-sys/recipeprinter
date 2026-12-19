import { describe, expect, it } from "vitest";
import { cancelledPlanToAsk } from "@/lib/proCancelReason";
import type { RecipePrinterMirroredEntitlement } from "@/lib/recipePrinterUserProfile";

function sub(productIdentifier: string | null, willRenew: boolean | null, active = true): RecipePrinterMirroredEntitlement {
  return { active, expiresAtMs: null, productIdentifier, willRenew };
}

describe("cancelledPlanToAsk", () => {
  it("asks about a paid plan that won't renew, whether it is still running or has ended", () => {
    for (const product of ["pro_monthly", "pro_annual", "pro_monthly_bf"]) {
      expect(cancelledPlanToAsk({ pro: sub(product, false) })).toBe("pro");
      expect(cancelledPlanToAsk({ pro: sub(product, false, false) })).toBe("pro");
    }
    for (const product of ["studio_monthly", "studio_annual"]) {
      expect(cancelledPlanToAsk({ studio: sub(product, false), pro: sub(product, false) })).toBe("studio");
    }
  });

  it("never asks someone still renewing, never subscribed, or holding a plan that ends on its own", () => {
    const cases: Record<string, RecipePrinterMirroredEntitlement | undefined>[] = [
      {},
      { pro: sub(null, null, false) },
      { pro: sub("pro_monthly", true) },
      { pro: sub("pro_annual", null) },
      // Promotional grants and gifts end on their own date.
      { pro: sub("rc_promo_pro_custom", false) },
      { pro: sub("gift_pro_year", false) },
      // Moved from Pro to Studio: the old Pro product stops, the account renews.
      { pro: sub("pro_monthly", false), studio: sub("studio_monthly", true) },
      { studio: sub("studio_monthly", false), pro: sub("pro_annual", true) },
    ];
    for (const mirrored of cases) expect(cancelledPlanToAsk(mirrored)).toBeNull();
  });
});
