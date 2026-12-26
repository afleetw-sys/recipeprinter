import { describe, expect, test, vi } from "vitest";
import type { PrintCardSize, RecipePrintTemplate } from "@/components/RecipeCardPrint";
import { cardJobLocks, cardLooksCustomized, proLockReasons } from "@/lib/access/cardJob";
import type { ProjectMeta } from "@/lib/project";
import { lookFor, type ThemeLooks } from "@/lib/themeLooks";
import type { PageLooks } from "@/types/recipe";
import { revertProChoices } from "./revertProChoices";

/**
 * A card dialog's free action (lib/proUpgradeCopy "revert"): every Pro choice
 * in the job goes back at once, so the next press never meets a second
 * paywall, and nothing that was free anyway is touched.
 */
const FREE = { plans: new Set<never>(), ownsTheme: () => false };
const RECIPE = "recipe:r1";

function job(start: { template: RecipePrintTemplate; cardSize: PrintCardSize; themeLooks: ThemeLooks; pageLooks: PageLooks }, inCookbook = false) {
  const now = structuredClone(start);
  const locks = () =>
    cardJobLocks({
      owned: FREE as never,
      cookbookMode: false,
      template: now.template,
      cardSize: now.cardSize,
      recipeCount: 1,
      customized: cardLooksCustomized({ look: lookFor(now.themeLooks, now.template), pageLooks: now.pageLooks, recipeIds: ["r1"] }),
    });
  const showToast = vi.fn();
  return {
    now,
    locks,
    showToast,
    revert: () =>
      revertProChoices({
        ...now,
        locks: locks(),
        meta: { pageLooks: now.pageLooks } as ProjectMeta,
        setElementStyle: (page, element, style) => {
          now.pageLooks = { ...now.pageLooks, [page]: { ...now.pageLooks[page], elements: { ...now.pageLooks[page]?.elements, [element]: { ...now.pageLooks[page]?.elements?.[element], ...style } } } } as PageLooks;
        },
        pickTemplate: (template) => (now.template = template),
        setCardSize: (size) => (now.cardSize = size),
        setThemeLooks: (change) => (now.themeLooks = typeof change === "function" ? change(now.themeLooks) : change),
        trigger: "print_button",
        inCookbook,
        close: () => {},
        showToast,
      }),
  };
}

const PRO_LOOK = { accent: "#aa3344", stacked: true, photoScale: 1.1, background: true } as never;
const RESIZED = { [RECIPE]: { elements: { title: { textSize: 1.2, align: "center" } } } } as unknown as PageLooks;

describe("taking a card dialog's free action", () => {
  test.each([
    ["a Pro theme", "bistro", "letter", {}, {}],
    ["4×6 cards", "document", "card-6x4", {}, {}],
    ["customizations", "document", "letter", { document: PRO_LOOK }, RESIZED],
    ["a Pro theme and 4×6 cards", "bistro", "card-6x4", {}, {}],
    ["everything at once", "bistro", "card-6x4", { bistro: PRO_LOOK, document: PRO_LOOK }, RESIZED],
  ] as [string, RecipePrintTemplate, PrintCardSize, ThemeLooks, PageLooks][])("%s: nothing is left to stop the next press, and Undo brings it all back", (_name, template, cardSize, themeLooks, pageLooks) => {
    const { now, locks, revert, showToast } = job({ template, cardSize, themeLooks, pageLooks });
    const before = proLockReasons(locks());
    expect(before.length).toBeGreaterThan(0);
    revert();
    expect(proLockReasons(locks())).toEqual([]);
    showToast.mock.calls[0][1].run();
    expect(proLockReasons(locks())).toEqual(before);
    expect({ template: now.template, cardSize: now.cardSize, themeLooks: now.themeLooks }).toEqual({ template, cardSize, themeLooks });
  });

  test("default settings undo only the Pro changes: the theme, size, background, alignment and other themes stay", () => {
    const { now, revert } = job({ template: "document", cardSize: "letter", themeLooks: { document: PRO_LOOK, bistro: PRO_LOOK }, pageLooks: RESIZED });
    const background = lookFor(now.themeLooks, "document").background;
    revert();
    expect(now).toMatchObject({ template: "document", cardSize: "letter" });
    expect(lookFor(now.themeLooks, "document").background).toBe(background);
    expect(now.themeLooks.bistro).toEqual(PRO_LOOK);
    expect((now.pageLooks[RECIPE] as never as { elements: { title: unknown } }).elements.title).toEqual({ align: "center", textSize: undefined, partScale: undefined });
  });

  test("it says it's ready to print only when a print was stopped, not in a cookbook", () => {
    for (const inCookbook of [false, true]) {
      const { revert, showToast } = job({ template: "document", cardSize: "letter", themeLooks: { document: PRO_LOOK }, pageLooks: {} }, inCookbook);
      revert();
      expect(/print/i.test(showToast.mock.calls[0][0])).toBe(!inCookbook);
    }
  });
});
