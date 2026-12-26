import { localStore } from "@/lib/storage";
import { CUSTOMIZE_TRIGGER, REMOVE_BRANDING_TRIGGER } from "@/lib/proUpgradeCopy";
import type { UpgradeOffer } from "@/lib/upgradeOffer";

/**
 * Pro first against Pro and Studio side by side, in the dialogs that stop a
 * print: 4×6 cards, a theme, customizations, several recipes at once, any of
 * those together, and the branding (Amelia, 2026-12-24). Only how the plans
 * are shown differs: title, line, free way, prices, yearly by default,
 * picture and button are the same in both.
 *
 * `CARD_PLANS_TEST_ON` starts it. Off, everyone gets Pro first, the design
 * Amelia chose, and every dialog still says which it was, so the numbers
 * before a test read the same way as the ones during it.
 *
 * On, a browser is given one of the two at random the first time one of these
 * dialogs opens, and keeps it: someone who meets several, or comes back after
 * signing in, never sees the plans rearranged. scripts/card-plans-report.mjs
 * reads it, by the first one a person saw (docs/post-release-evaluation.md).
 *
 * Stored per browser under `CARD_PLANS_KEY`, new on 2026-12-24 with no older
 * form: "pro_first" or "side_by_side". Anything else is "not given yet".
 */
export const CARD_PLANS_TEST_ON = false;
export const CARD_PLANS_KEY = "recipeprinter:card-plans:v1";

export type PlanPresentation = "pro_first" | "side_by_side";

const isPresentation = (value: string | null): value is PlanPresentation => value === "pro_first" || value === "side_by_side";

/** For a browser that blocks site data: at least this page remembers. */
let givenThisPage: PlanPresentation | null = null;

const PRINTING_TRIGGERS = new Set<string>(["print_button", "download_button", CUSTOMIZE_TRIGGER, REMOVE_BRANDING_TRIGGER]);

/** A dialog the comparison covers: a print stopped, outside a cookbook, for
    someone both plans can be sold to. */
export function comparesCardPlans(trigger: string, offer: Pick<UpgradeOffer, "plans" | "start" | "layout">): boolean {
  return PRINTING_TRIGGERS.has(trigger) && offer.layout === "choice" && offer.start === "pro" && offer.plans.length > 1;
}

/** This browser's presentation, giving it one the first time. Only for a
    dialog that is opening: asking counts them in. */
export function cardPlansPresentation(on: boolean = CARD_PLANS_TEST_ON, random: () => number = Math.random): PlanPresentation {
  if (!on) return "pro_first";
  const stored = localStore.get(CARD_PLANS_KEY);
  if (isPresentation(stored)) return stored;
  givenThisPage ??= random() < 0.5 ? "pro_first" : "side_by_side";
  localStore.set(CARD_PLANS_KEY, givenThisPage);
  return givenThisPage;
}

export function resetCardPlansForTest(): void {
  givenThisPage = null;
}
