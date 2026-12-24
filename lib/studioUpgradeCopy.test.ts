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

  test("each Studio dialog lists all of the shared list, with what opened it first", () => {
    for (const trigger of Object.values(STUDIO_TRIGGERS)) {
      expect(isStudioTrigger(trigger)).toBe(true);
      expect([...studioUpgradeCopy(trigger).studioLed!].sort(), trigger).toEqual([...STUDIO_BENEFITS].sort());
    }
    const first = (trigger: keyof typeof STUDIO_TRIGGERS) => studioUpgradeCopy(STUDIO_TRIGGERS[trigger]).studioLed![0];
    expect(first("cover")).toMatch(/cover/i);
    expect(first("chapters")).toBe(first("cover"));
    expect(first("download")).toMatch(/download/i);
  });
});
