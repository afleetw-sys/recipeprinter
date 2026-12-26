import { describe, expect, test } from "vitest";
import { IMAGE_IMPORTS_PER_HOUR_FREE, IMAGE_IMPORTS_PER_HOUR_PRO } from "@/lib/imageImportQuota";
import {
  BASIC_BENEFITS,
  NO_BRANDING_BENEFIT,
  PRO_BENEFIT_BY_REASON,
  PRO_BENEFITS,
  proLedBenefits,
  STUDIO_BENEFITS,
  studioBenefits,
} from "@/lib/planBenefits";
import { formatImportReturnDate } from "@/lib/freeImports";
import {
  CUSTOMIZE_TRIGGER,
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
    // The line stays on for free, unless something else in the job is Pro's.
    expect(way([], REMOVE_BRANDING_TRIGGER)).toBe("keep_branding");
    expect(way([], REMOVE_BRANDING_TRIGGER, { otherLocks: true })).toBeUndefined();
    // No free way around the monthly allowance or a voluntary upgrade.
    for (const trigger of [IMPORT_LIMIT_TRIGGER, "topbar_button"]) {
      expect(way([], trigger, { ...all, anotherWay: true })).toBeUndefined();
    }
    // Several found on a link: one of them is always free to add.
    expect(proUpgradeCopy([], MULTI_RECIPE_FOUND_TRIGGER, null, { count: 6, source: "url" }).freeWay?.kind).toBe("add_one");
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
    }
  });
});

describe("planBenefits", () => {
  test("the full list keeps branding and leads with several recipes", () => {
    expect(PRO_BENEFITS).toContain(NO_BRANDING_BENEFIT);
    expect(PRO_BENEFITS[0]).toBe(PRO_BENEFIT_BY_REASON.multi_recipe);
  });
});

describe("what a Pro-led dialog says under its title", () => {
  const usage = { limit: 10, nextFreeAt: new Date(2027, 0, 3).getTime() };
  const doors: Record<string, ReturnType<typeof proUpgradeCopy>> = {
    theme: proUpgradeCopy(["theme"], "print_button"),
    card_size: proUpgradeCopy(["card_size"], "print_button"),
    several_recipes: proUpgradeCopy(["multi_recipe"], "print_button"),
    several_recipes_download: proUpgradeCopy(["multi_recipe"], "download_button"),
    add_more: proUpgradeCopy(["multi_recipe"], "add_more_recipes"),
    customize: proUpgradeCopy(["font_size"], "print_button"),
    customize_named: proUpgradeCopy(["font_size"], "print_button", null, null, { customized: ["text size"] }),
    several_locks: proUpgradeCopy(["theme", "card_size"], "print_button"),
    import_limit: proUpgradeCopy([], IMPORT_LIMIT_TRIGGER, usage),
    image_limit: proUpgradeCopy([], IMAGE_IMPORT_LIMIT_TRIGGER),
    found: proUpgradeCopy([], MULTI_RECIPE_FOUND_TRIGGER, null, { count: 3, source: "url" }),
    branding: proUpgradeCopy([], REMOVE_BRANDING_TRIGGER),
  };

  // Someone stopped at Print must be able to tell what they'd be paying for,
  // and that printing itself is free: in words, or in the link that takes it.
  test("every door says what is Pro's and what is still free, briefly", () => {
    for (const [door, copy] of Object.entries(doors)) {
      const line = `${copy.context} ${copy.freeWay?.sentence ?? copy.freeNote ?? ""}`;
      expect(line, door).toMatch(/\bfree\b/);
      if (door !== "import_limit") expect(copy.context, door).toMatch(/\bPro\b/);
      expect(line.length, door).toBeLessThanOrEqual(110);
      expect(line, door).not.toMatch(/—|undefined/);
    }
  });

  // The free way finishes that line, in its own words rather than the label's "Or …".
  test("every free way a card dialog can offer reads on its own there", () => {
    const detail = { revertable: true, swappable: true, soloable: true, anotherWay: true, reusable: true, customized: ["text size"] };
    const cases: [ProLockReason[], string][] = [
      [["theme"], "print_button"],
      [["card_size"], "print_button"],
      [["font_size"], "download_button"],
      [["theme", "card_size"], "print_button"],
      [["card_size", "font_size"], "print_button"],
      [["theme", "card_size", "font_size"], "download_button"],
      [["multi_recipe"], "download_button"],
      [["multi_recipe"], "add_more_recipes"],
      [[], IMPORT_LIMIT_TRIGGER],
      [[], IMAGE_IMPORT_LIMIT_TRIGGER],
    ];
    for (const [reasons, trigger] of cases) {
      const { freeWay } = proUpgradeCopy(reasons, trigger, null, null, detail);
      expect(freeWay?.sentence, `${trigger} ${reasons}`).toMatch(/^(?!Or\b)[A-Z]/);
    }
  });

  test("a limit's line gives its numbers, and a lock's says what the cook was doing", () => {
    expect(doors.import_limit.context).toContain(new Date(usage.nextFreeAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }));
    for (const cap of [IMAGE_IMPORTS_PER_HOUR_FREE, IMAGE_IMPORTS_PER_HOUR_PRO]) expect(doors.image_limit.context).toContain(String(cap));
    for (const list of [doors.image_limit.proLed!, doors.image_limit.studioLed!]) expect(list[0]).toContain(String(IMAGE_IMPORTS_PER_HOUR_PRO));
    expect(doors.found.context).toContain("3");
    // However much they changed, one short heading (Amelia, 2026-12-24).
    expect(doors.customize_named.title).toBe(doors.customize.title);
    expect(doors.several_recipes_download.context).toMatch(/download/i);
    expect(doors.several_recipes.context).toMatch(/print/i);
  });

  // They came for one thing and are sold all of Pro: theirs first, and 4×6
  // cards always there by name (names alone show on a phone).
  test("every door lists all of Pro, with what opened it first", () => {
    // Its first line can be the door's own way of saying it; the rest can't go missing.
    for (const [door, copy] of Object.entries(doors)) {
      const missing = proLedBenefits().filter((line) => !copy.proLed!.includes(line));
      expect(missing.length, door).toBeLessThanOrEqual(door.startsWith("several_recipes") ? 1 : 0);
      expect(copy.proLed!.length, door).toBeGreaterThanOrEqual(proLedBenefits().length);
      expect(copy.proLed!.some((line) => line.includes("4×6")), door).toBe(true);
    }
    const firstOf = (door: string) => doors[door].proLed![0];
    expect(firstOf("card_size")).toContain("4×6");
    expect(new Set(["card_size", "theme", "several_recipes", "import_limit"].map(firstOf)).size).toBe(4);
    expect(firstOf("customize")).toBe(firstOf("theme"));
    expect(firstOf("several_recipes_download")).toBe(firstOf("several_recipes"));
  });

  // One Studio list everywhere (lib/planBenefits): what opened the dialog
  // first, then all of it, never the same line twice.
  test("Studio's list is the shared one, led by what opened the dialog", () => {
    for (const [door, copy] of Object.entries(doors)) {
      const list = copy.studioLed!;
      expect(list[0], door).toBe(copy.proLed![0]);
      expect(list.slice(-STUDIO_BENEFITS.length), door).toEqual(STUDIO_BENEFITS);
      expect(new Set(list).size, door).toBe(list.length);
    }
    // One of Studio's own lines moves up rather than being said again.
    expect(studioBenefits(STUDIO_BENEFITS[2])).toHaveLength(STUDIO_BENEFITS.length);
    expect(studioBenefits(STUDIO_BENEFITS[2])[0]).toBe(STUDIO_BENEFITS[2]);
  });

  test("the button says print or download only when that was asked for", () => {
    for (const reasons of [["theme"], ["card_size"], ["font_size"], ["theme", "card_size"]] as ProLockReason[][]) {
      expect(proUpgradeCopy(reasons, "print_button").ctaLabel).toMatch(/print/);
      expect(proUpgradeCopy(reasons, "download_button").ctaLabel).toMatch(/download/);
    }
    expect(doors.branding.ctaLabel).not.toMatch(/print|download/);
    // From the settings banner they were changing the design, not printing.
    expect(proUpgradeCopy(["font_size"], CUSTOMIZE_TRIGGER).ctaLabel).not.toMatch(/print|download/);
  });

  // Customizing a cookbook or pressing its branding isn't printing (Amelia,
  // 2026-12-26). On recipe cards the same doors keep their own words.
  test("in a cookbook, a design change never says print or download", () => {
    for (const [reasons, trigger] of [[["font_size"], CUSTOMIZE_TRIGGER], [["theme"], CUSTOMIZE_TRIGGER], [["theme", "font_size"], CUSTOMIZE_TRIGGER], [["card_size", "font_size"], CUSTOMIZE_TRIGGER], [[], REMOVE_BRANDING_TRIGGER]] as [ProLockReason[], string][]) {
      for (const revertable of [true, false]) {
        const copy = proUpgradeCopy(reasons, trigger, null, null, { inCookbook: true, revertable });
        const said = [copy.title, copy.context, copy.freeNote, copy.freeWay?.sentence, copy.ctaLabel].join(" ");
        expect(said, `${trigger} ${reasons}`).not.toMatch(/\b(print|download)|4×6|full page/i);
        expect(copy.title).not.toBe(proUpgradeCopy(reasons, trigger).title);
      }
    }
    // Print and Download, asked for, still say so.
    expect(proUpgradeCopy(["theme"], "print_button", null, null, { inCookbook: true }).title).toMatch(/print/i);
  });

  test("a door no one thing opened has no line", () => {
    expect(proUpgradeCopy([], "topbar_button").context).toBeUndefined();
  });
});

/**
 * The import limit's line says the allowance is used and, when known, the day
 * it comes back (Amelia, 2026-12-21).
 */
describe("the import limit dialog", () => {
  test("the line under the title gives the allowance, and the reset day only when known", () => {
    const nextFreeAt = Date.UTC(2027, 0, 9, 12);
    const known = proUpgradeCopy([], IMPORT_LIMIT_TRIGGER, { limit: 10, nextFreeAt }).context!;
    expect(known).toContain("10");
    expect(known).toContain(formatImportReturnDate(nextFreeAt));
    const unknown = proUpgradeCopy([], IMPORT_LIMIT_TRIGGER, { limit: 10, nextFreeAt: null }).context!;
    expect(unknown).toContain("10");
    expect(unknown).not.toContain("reset");
  });
});
