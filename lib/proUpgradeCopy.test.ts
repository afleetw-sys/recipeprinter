import { describe, expect, test } from "vitest";
import { BASIC_BENEFITS, PRO_BENEFITS } from "@/lib/planBenefits";
import {
  IMAGE_IMPORT_LIMIT_TRIGGER,
  IMPORT_LIMIT_TRIGGER,
  MULTI_RECIPE_FOUND_TRIGGER,
  REMOVE_BRANDING_TRIGGER,
  proUpgradeCopy,
} from "@/lib/proUpgradeCopy";
import type { ProLockReason } from "@/lib/recipePrinterPurchases";

// Which pitch the dialog makes, not its words: copy changes freely.
const REASONS: ProLockReason[] = ["multi_recipe", "card_size", "theme"];
const generic = proUpgradeCopy([], "topbar_button");
const lead = (reason: ProLockReason) => proUpgradeCopy([reason], "print_button").benefits[0];

describe("proUpgradeCopy", () => {
  test("a single lock gets its own title and leads with its own benefit", () => {
    const titles = REASONS.map((reason) => proUpgradeCopy([reason], "print_button").title);
    const leads = REASONS.map(lead);
    expect(new Set(titles).size).toBe(REASONS.length);
    expect(titles).not.toContain(generic.title);
    expect(new Set(leads).size).toBe(REASONS.length);
    // Add more recipes is the multi-recipe lock, whatever else is locked.
    expect(proUpgradeCopy(["multi_recipe"], "add_more_recipes").benefits[0]).toBe(lead("multi_recipe"));
  });

  test("several locks lead with each triggered benefit", () => {
    const copy = proUpgradeCopy(["card_size", "multi_recipe"], "print_button");
    expect(new Set(copy.benefits.slice(0, 2))).toEqual(new Set([lead("card_size"), lead("multi_recipe")]));
  });

  test("every variant keeps exactly the same benefits", () => {
    for (const reasons of [[], ["theme"], ["card_size"], ["multi_recipe"], ["theme", "card_size", "multi_recipe"]] as const) {
      expect([...proUpgradeCopy([...reasons], "print_button").benefits].sort()).toEqual([...PRO_BENEFITS].sort());
    }
  });

  test("the header Upgrade button gets the generic copy, even with a lock in effect", () => {
    for (const reasons of [["theme"], ["theme", "card_size"]] as const) {
      expect(proUpgradeCopy([...reasons], "topbar_button")).toEqual(generic);
    }
  });

  test("hitting the hourly photo limit gets its own title, and the free plan lists no hourly number", () => {
    const copy = proUpgradeCopy([], IMAGE_IMPORT_LIMIT_TRIGGER);
    expect(copy.title).not.toBe(generic.title);
    expect(copy.benefits).toEqual(PRO_BENEFITS);
    // Pro names its photo cap so "unlimited" does not overclaim; Free has no
    // reason to sell a pace.
    expect(BASIC_BENEFITS.some((benefit) => /an hour/.test(benefit))).toBe(false);
  });

  // Every paywall offers its free way on as an action where one exists, and
  // none where it would undermine Pro (Amelia, 2026-12-10). Which way, not its words.
  test("each door offers the free way on it can, and only that one", () => {
    const way = (reasons: ProLockReason[], trigger: string, detail = {}) =>
      proUpgradeCopy(reasons, trigger, null, null, detail).freeWay?.kind;
    const all = { revertable: true, swappable: true, soloable: true };
    for (const trigger of ["print_button", "download_button"]) {
      for (const reasons of [["theme"], ["card_size"], ["font_size"], ["theme", "card_size", "font_size"]] as ProLockReason[][]) {
        expect(way(reasons, trigger, all)).toBe("revert");
        expect(way(reasons, trigger)).toBeUndefined();
      }
      // Several recipes can't be changed back: one goes on its own, when it can.
      expect(way(["multi_recipe"], trigger, all)).toBe("solo");
      expect(way(["theme", "multi_recipe"], trigger, all)).toBe("solo");
      expect(way(["multi_recipe"], trigger, { revertable: true })).toBeUndefined();
    }
    expect(way(["multi_recipe"], "add_more_recipes", all)).toBe("swap");
    expect(way(["multi_recipe"], "add_more_recipes", { revertable: true, soloable: true })).toBeUndefined();
    // A photo the hourly limit stopped can come in as a link or text instead.
    expect(way([], IMAGE_IMPORT_LIMIT_TRIGGER, { anotherWay: true })).toBe("another_way");
    expect(way([], IMAGE_IMPORT_LIMIT_TRIGGER)).toBeUndefined();
    // No free way around the monthly allowance, the branding or a voluntary upgrade.
    for (const trigger of [IMPORT_LIMIT_TRIGGER, REMOVE_BRANDING_TRIGGER, "topbar_button", MULTI_RECIPE_FOUND_TRIGGER]) {
      expect(way([], trigger, { ...all, anotherWay: true })).toBeUndefined();
    }
    // With a free way the body doesn't also explain it.
    for (const reasons of [["theme"], ["multi_recipe"]] as ProLockReason[][]) {
      const trigger = reasons[0] === "multi_recipe" ? "add_more_recipes" : "print_button";
      expect(proUpgradeCopy(reasons, trigger, null, null, all).body).not.toBe(proUpgradeCopy(reasons, trigger).body);
    }
  });
});
