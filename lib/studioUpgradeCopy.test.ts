import { describe, expect, test } from "vitest";
import { STUDIO_BENEFITS } from "@/lib/planBenefits";
import { isStudioTrigger, planForTrigger, STUDIO_TRIGGERS, studioUpgradeCopy } from "./studioUpgradeCopy";

describe("planForTrigger", () => {
  test("only Studio's triggers sell Studio", () => {
    for (const trigger of Object.values(STUDIO_TRIGGERS)) expect(planForTrigger(trigger)).toBe("studio");
    for (const trigger of ["print_button", "import_limit", "multi_recipe_found", "remove_branding"]) {
      expect(planForTrigger(trigger), trigger).toBe("pro");
    }
  });

  test("each Studio dialog lists every benefit, the title's or the list's", () => {
    for (const trigger of Object.values(STUDIO_TRIGGERS)) {
      expect(isStudioTrigger(trigger)).toBe(true);
      const copy = studioUpgradeCopy(trigger);
      expect(copy.benefits).toEqual(STUDIO_BENEFITS);
      expect(STUDIO_BENEFITS.length - copy.highlights.length).toBeLessThanOrEqual(2);
    }
  });
});
