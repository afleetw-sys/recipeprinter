import { describe, expect, it } from "vitest";
import {
  accessFor,
  canUse,
  OWNS_NOTHING,
  planFor,
  planOf,
  plansFromEntitlementIds,
  type Feature,
  type Ownership,
  type Place,
  type PlanId,
} from "@/lib/access/plans";
import { isPremiumTemplate } from "@/lib/premiumTemplates";
import { isProOnlyCardSize } from "@/lib/printTemplates";
import type { RecipePrintTemplate } from "@/types/recipe";

/* Every feature gate now asks lib/access/plans.ts. Before it, each gate was
 * its own function (hasTemplateOrProEntitlement, canUseCardSize,
 * hasMultiRecipeEntitlement, the cookbook unlock, the book cap's Pro
 * exception), and this test freezes what those answered on 2026-12-07 for
 * every kind of account, feature and place, so moving them changed nothing a
 * customer meets. Purchases are where a mistake takes away something paid
 * for, so all of it is pinned. */

const owns = (plans: PlanId[] = [], themes: RecipePrintTemplate[] = []): Ownership => ({
  plans: new Set(plans),
  ownsTheme: (template) => themes.includes(template),
});

const ACCOUNTS: { name: string; owned: Ownership; pro: boolean }[] = [
  { name: "free (or a Pro that has ended)", owned: OWNS_NOTHING, pro: false },
  { name: "the Heirloom theme alone", owned: owns([], ["heirloom"]), pro: false },
  { name: "Pro", owned: owns(["pro"]), pro: true },
  { name: "Pro and the Heirloom theme", owned: owns(["pro"], ["heirloom"]), pro: true },
];

const FEATURES: Feature[] = [
  { kind: "theme", template: "document" },
  { kind: "theme", template: "heirloom" },
  { kind: "theme", template: "poster" },
  { kind: "card_size", cardSize: "letter" },
  { kind: "card_size", cardSize: "card-6x4" },
  { kind: "customize" },
  { kind: "several_recipes" },
  { kind: "unlimited_imports" },
  { kind: "no_branding" },
  { kind: "large_book" },
  { kind: "book_download" },
];

const PLACES: { name: string; place: Place }[] = [
  { name: "on cards", place: { kind: "cards" } },
  { name: "in a book not bought", place: { kind: "book", bought: false } },
  { name: "in a bought book", place: { kind: "book", bought: true } },
];

const label = (feature: Feature) =>
  feature.kind === "theme" ? `theme ${feature.template}` : feature.kind === "card_size" ? `size ${feature.cardSize}` : feature.kind;

/** What the separate gates answered on 2026-12-07, written out as they were. */
function before(account: { owned: Ownership; pro: boolean }, feature: Feature, place: Place): boolean {
  const { owned, pro } = account;
  const book = place.kind === "book";
  const bought = place.kind === "book" && place.bought;
  switch (feature.kind) {
    // hasTemplateOrProEntitlement on cards; cardJobLocks exempted cookbook mode.
    case "theme":
      return book || !isPremiumTemplate(feature.template) || pro || owned.ownsTheme(feature.template);
    // canUseCardSize; exempt in cookbook mode.
    case "card_size":
      return book || !isProOnlyCardSize(feature.cardSize) || pro;
    // Customize's Pro mark and lock, multi-recipe, the import meter: cards only.
    case "customize":
    case "several_recipes":
    case "unlimited_imports":
      return book || pro;
    // brandHidden followed Pro (card downloads, the print footer).
    case "no_branding":
      return book || pro;
    // bookRoomLeft: no cap for a bought book or Pro (12-03); cards have no cap.
    case "large_book":
      return !book || bought || pro;
    // The cookbook PDF route: the book's own unlock, nothing else.
    case "book_download":
      return bought;
  }
}

describe("what each plan includes", () => {
  it("every gate answers what the separate gates answered, for every account, feature and place", () => {
    const differences: string[] = [];
    for (const account of ACCOUNTS) {
      for (const { name: where, place } of PLACES) {
        for (const feature of FEATURES) {
          const actual = canUse(account.owned, feature, place);
          if (actual !== before(account, feature, place)) differences.push(`${account.name}, ${label(feature)} ${where}: ${actual}`);
        }
      }
    }
    expect(differences).toEqual([]);
  });

  it("a bought book keeps everything with no plan, and a book's download is never a plan's to give", () => {
    for (const feature of FEATURES) {
      expect(canUse(OWNS_NOTHING, feature, { kind: "book", bought: true }), label(feature)).toBe(true);
    }
    expect(canUse(owns(["pro"]), { kind: "book_download" }, { kind: "book", bought: false })).toBe(false);
  });

  it("plans come from live entitlement ids, and the dialog offers the smallest plan with the feature", () => {
    expect(Array.from(plansFromEntitlementIds(["pro", "template_heirloom"]))).toEqual(["pro"]);
    expect(Array.from(plansFromEntitlementIds(["template_heirloom", "cookbook"]))).toEqual([]);
    expect(ACCOUNTS.map(({ owned }) => planOf(owned))).toEqual(["free", "free", "pro", "pro"]);
    expect(FEATURES.map((feature) => `${label(feature)}: ${planFor(feature)}`)).toEqual([
      "theme document: null",
      "theme heirloom: pro",
      "theme poster: pro",
      "size letter: null",
      "size card-6x4: pro",
      "customize: pro",
      "several_recipes: pro",
      "unlimited_imports: pro",
      "no_branding: pro",
      "large_book: pro",
      "book_download: null",
    ]);
  });

  it("an Access answers as canUse does where it was made", () => {
    for (const account of ACCOUNTS) {
      for (const { place } of PLACES) {
        const access = accessFor(account.owned, place);
        for (const feature of FEATURES) expect(access.can(feature)).toBe(canUse(account.owned, feature, place));
      }
    }
  });
});
