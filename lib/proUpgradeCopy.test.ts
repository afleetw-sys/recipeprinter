import { describe, expect, test } from "vitest";
import { BASIC_BENEFITS, NO_BRANDING_BENEFIT, PRO_BENEFIT_BY_REASON, PRO_BENEFITS, PRO_BENEFITS_SHORT } from "@/lib/planBenefits";
import {
  IMAGE_IMPORT_LIMIT_TRIGGER,
  IMPORT_LIMIT_TRIGGER,
  MULTI_RECIPE_FOUND_TRIGGER,
  REMOVE_BRANDING_TRIGGER,
  forBothPlans,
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

  // Every title is what the cook gets to do, and no two open the same way
  // (Amelia, 2026-11-18): a cook can meet several in one session. Compared by
  // their first three words, for print and for download.
  test("no two titles a cook can meet open the same way", () => {
    const recipes = [{ title: "Soup" }, { title: "Bread" }];
    for (const trigger of ["print_button", "download_button"]) {
      const titles = [
        ...(["theme", "card_size", "multi_recipe", "font_size"] as ProLockReason[]).map(
          (reason) => proUpgradeCopy([reason], trigger, null, null, { recipes, customized: ["text size"] }).title,
        ),
        proUpgradeCopy(["theme", "card_size"], trigger).title,
        proUpgradeCopy(["multi_recipe"], "add_more_recipes").title,
        proUpgradeCopy(["multi_recipe"], "add_more_recipes", null, null, { printedOneAtATime: 3 }).title,
        proUpgradeCopy([], IMPORT_LIMIT_TRIGGER).title,
        proUpgradeCopy([], IMAGE_IMPORT_LIMIT_TRIGGER).title,
        proUpgradeCopy([], REMOVE_BRANDING_TRIGGER).title,
        generic.title,
      ];
      const openings = titles.map((title) => title.split(" ").slice(0, 3).join(" ").toLowerCase());
      expect(new Set(openings).size, titles.join(" | ")).toBe(titles.length);
      // A download's titles say download, not print.
      if (trigger === "download_button") {
        for (const reason of ["theme", "card_size", "multi_recipe", "font_size"] as ProLockReason[]) {
          expect(proUpgradeCopy([reason], trigger, null, null, { recipes }).title).toMatch(/^Download/);
        }
      }
    }
  });

  test("the button names what happens next: add, print or download", () => {
    const cta = (trigger: string) => proUpgradeCopy(["multi_recipe"], trigger).ctaLabel;
    expect(new Set([cta("add_more_recipes"), cta("print_button"), cta("download_button")]).size).toBe(3);
  });

  // Add more speaks to a cook who has printed recipes one at a time today,
  // from 2 (Amelia, 2026-12-15). Never for 0 or 1.
  test("Add more names the one-at-a-time count only from 2 prints", () => {
    const addMore = (printedOneAtATime?: number, swappable = true) =>
      proUpgradeCopy(["multi_recipe"], "add_more_recipes", null, null, { printedOneAtATime, swappable });
    const general = addMore(undefined);
    for (const count of [0, 1]) {
      expect(addMore(count).title).toBe(general.title);
      expect(addMore(count).body).toBe(general.body);
    }
    for (const count of [2, 7]) {
      const copy = addMore(count);
      expect(copy.title).not.toBe(general.title);
      expect(copy.body).toContain(String(count));
      // The free way on stays, as a link or in the body.
      expect(copy.freeWay?.kind).toBe("swap");
      expect(addMore(count, false).body).not.toBe(copy.body);
      // Said for both plans, it doesn't name Pro alone.
      expect(forBothPlans(copy.body)).not.toMatch(/\bPro\b/);
    }
  });
});

describe("planBenefits", () => {
  test("Pro's short list leads with several recipes and leaves branding to the full list", () => {
    expect(PRO_BENEFITS_SHORT).toHaveLength(4);
    expect(PRO_BENEFITS_SHORT).not.toContain(NO_BRANDING_BENEFIT);
    expect(PRO_BENEFITS).toContain(NO_BRANDING_BENEFIT);
    expect(PRO_BENEFITS[0]).toBe(PRO_BENEFIT_BY_REASON.multi_recipe);
  });
});

// The Pro pitch (lib/proPitch.ts) is the same everywhere; what opened the
// dialog is one line over it. Which doors get one and that they differ, not
// their words.
describe("proUpgradeCopy reason line", () => {
  const reasonFor = (reasons: ProLockReason[], trigger: string, detail = {}) =>
    proUpgradeCopy(reasons, trigger, null, { count: 4, source: "url" }, detail).reason;

  test("every door a feature opened says why, and the header's Upgrade says nothing", () => {
    const doors: [ProLockReason[], string][] = [
      [["theme"], "print_button"],
      [["card_size"], "print_button"],
      [["multi_recipe"], "print_button"],
      [["font_size"], "print_button"],
      [["theme", "card_size"], "print_button"],
      [["multi_recipe"], "add_more_recipes"],
      [[], IMPORT_LIMIT_TRIGGER],
      [[], IMAGE_IMPORT_LIMIT_TRIGGER],
      [[], MULTI_RECIPE_FOUND_TRIGGER],
      [[], REMOVE_BRANDING_TRIGGER],
    ];
    const reasons = doors.map(([locks, trigger]) => reasonFor(locks, trigger));
    for (const reason of reasons) expect(reason).toBeTruthy();
    expect(new Set(reasons).size).toBe(doors.length);
    expect(generic.reason).toBeUndefined();
  });

  test("a reason line is one short sentence or two, never a sales pitch", () => {
    for (const reason of REASONS) {
      const line = reasonFor([reason], "print_button", { recipes: [{ title: "A" }, { title: "B" }, { title: "C" }] })!;
      expect(line.length).toBeLessThanOrEqual(90);
      expect(line).not.toMatch(/\bGet Pro\b|—/);
    }
  });

  test("with both plans offered, a reason names both", () => {
    for (const reason of REASONS) {
      expect(forBothPlans(reasonFor([reason], "print_button"))).toMatch(/Pro and Studio/);
    }
  });
});
