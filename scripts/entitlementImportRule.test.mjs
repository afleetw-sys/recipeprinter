import { describe, expect, test } from "vitest";
import { entitlementRuleProblems } from "./entitlementImportRule.mjs";

const PLANTED = {
  "an import of the Pro id": 'import { RECIPEPRINTER_PRO_ENTITLEMENT_ID } from "@/lib/proProduct";\nexport const x = 1;',
  "an import of the Studio id": 'import { RECIPEPRINTER_STUDIO_ENTITLEMENT_ID } from "@/lib/studioProduct";',
  "a literal active read": 'export const pro = (info) => Boolean(info.entitlements.active["studio"]);',
  "a literal all read": "export const pro = (info) => info.entitlements.all['pro'];",
  "a dotted read": "export const pro = (info) => info?.entitlements?.active?.pro;",
};

describe("only lib/access and the purchase adapter decide plans", () => {
  test.each(Object.entries(PLANTED))("a planted %s outside them fails", (_name, source) => {
    for (const path of ["lib/someFeature.ts", "components/SomeDialog.tsx", "app/print/features/x/useX.ts", "app/api/x/route.ts"]) {
      expect(entitlementRuleProblems(path, source), path).toHaveLength(1);
    }
  });

  test.each(Object.entries(PLANTED))("%s is allowed in the plan model, the adapter and the id files", (_name, source) => {
    for (const path of ["lib/access/plans.ts", "lib/recipePrinterPurchases.ts", "lib/proProduct.ts", "lib/studioProduct.ts", "lib/someFeature.test.ts"]) {
      expect(entitlementRuleProblems(path, source), path).toEqual([]);
    }
  });

  test("plan names in display, pricing and plan-keyed reads stay free", () => {
    const source = [
      'const name = plan === "studio" ? "Studio" : "Pro";',
      'const held = info.entitlements.active[planEntitlementId("pro")];',
      "// RECIPEPRINTER_PRO_ENTITLEMENT_ID is named in a comment only",
      'const partner = info.entitlements.active[PARTNER_ENTITLEMENT_ID];',
    ].join("\n");
    expect(entitlementRuleProblems("components/PlanColumns.tsx", source)).toEqual([]);
  });
});
