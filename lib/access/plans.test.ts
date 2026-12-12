import { describe, expect, it, vi } from "vitest";
import {
  accessFor,
  bookPlace,
  canUse,
  downloadOffer,
  isGrandfatheredBook,
  MIRRORED_ENTITLEMENT_IDS,
  OWNS_NOTHING,
  ownershipFromEntitlementIds,
  planFor,
  planOf,
  plansFromEntitlementIds,
  plansOnSale,
  type Feature,
  type Ownership,
  type Place,
  type PlanId,
} from "@/lib/access/plans";
import mirroredEntitlements from "@/lib/access/mirroredEntitlements.json";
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
  { kind: "book_design", tool: "cover" },
  { kind: "book_design", tool: "chapters" },
  { kind: "book_design", tool: "layout" },
  { kind: "book_download" },
];

const PLACES: { name: string; place: Place }[] = [
  { name: "on cards", place: { kind: "cards" } },
  { name: "in a book not bought", place: { kind: "book", bought: false } },
  { name: "in a book made before Studio", place: { kind: "book", bought: false, grandfathered: true } },
  { name: "in a bought book", place: { kind: "book", bought: true } },
];

const label = (feature: Feature) =>
  feature.kind === "theme"
    ? `theme ${feature.template}`
    : feature.kind === "card_size"
      ? `size ${feature.cardSize}`
      : feature.kind === "book_design"
        ? `book_design ${feature.tool}`
        : feature.kind;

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
    // Covers, chapters and layouts were open in every book, and don't exist on cards.
    case "book_design":
      return book;
    // The cookbook PDF route: the book's own unlock, nothing else.
    case "book_download":
      return bought;
  }
}

describe("what each plan includes, with Studio not live (today's rules)", () => {
  it("every gate answers what the separate gates answered, for every account, feature and place", () => {
    const differences: string[] = [];
    for (const account of ACCOUNTS) {
      for (const { name: where, place } of PLACES) {
        for (const feature of FEATURES) {
          const actual = canUse(account.owned, feature, place, false);
          if (actual !== before(account, feature, place)) differences.push(`${account.name}, ${label(feature)} ${where}: ${actual}`);
        }
      }
    }
    expect(differences).toEqual([]);
  });

  it("a bought book keeps everything with no plan, and a book's download is never a plan's to give", () => {
    for (const feature of FEATURES) {
      expect(canUse(OWNS_NOTHING, feature, { kind: "book", bought: true }, false), label(feature)).toBe(true);
    }
    expect(canUse(owns(["pro"]), { kind: "book_download" }, { kind: "book", bought: false }, false)).toBe(false);
  });

  it("plans come from live entitlement ids, and the dialog offers the smallest plan with the feature", () => {
    expect(Array.from(plansFromEntitlementIds(["pro", "template_heirloom"]))).toEqual(["pro"]);
    expect(Array.from(plansFromEntitlementIds(["template_heirloom", "cookbook"]))).toEqual([]);
    expect(ACCOUNTS.map(({ owned }) => planOf(owned))).toEqual(["free", "free", "pro", "pro"]);
    expect(FEATURES.map((feature) => `${label(feature)}: ${planFor(feature, false)}`)).toEqual([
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
      "book_design cover: null",
      "book_design chapters: null",
      "book_design layout: null",
      "book_download: null",
    ]);
    expect(plansOnSale(false).map((plan) => plan.id)).toEqual(["free", "pro"]);
  });

  it("an Access answers as canUse does where it was made", () => {
    for (const studioLive of [false, true]) {
      for (const account of [...ACCOUNTS, ...STUDIO_ACCOUNTS]) {
        for (const { place } of PLACES) {
          const access = accessFor(account.owned, place, studioLive);
          for (const feature of FEATURES) expect(access.can(feature)).toBe(canUse(account.owned, feature, place, studioLive));
        }
      }
    }
  });
});

/* Studio. Every account above, and every way of holding Studio: bought (which
 * RevenueCat attaches to both `studio` and `pro`), promotional (a grant
 * carries only `studio`, sandbox 2026-12-10), or on top of a Pro that's still
 * renewing (a gift of Studio to a Pro member). */
const STUDIO_ACCOUNTS: { name: string; owned: Ownership }[] = [
  { name: "Studio (studio + pro)", owned: ownershipFromEntitlementIds(["studio", "pro"]) },
  { name: "promotional Studio alone", owned: ownershipFromEntitlementIds(["studio"]) },
  { name: "Studio and the Heirloom theme", owned: ownershipFromEntitlementIds(["studio", "pro", "template_heirloom"]) },
];

describe("Studio", () => {
  it("holding studio grants every capability everywhere, with the flag on or off", () => {
    const missing: string[] = [];
    for (const studioLive of [false, true]) {
      for (const account of STUDIO_ACCOUNTS) {
        expect(planOf(account.owned)).toBe("studio");
        for (const { name: where, place } of PLACES) {
          for (const feature of FEATURES) {
            if (!canUse(account.owned, feature, place, studioLive)) missing.push(`${account.name}, ${label(feature)} ${where}, live=${studioLive}`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("adding an entitlement never removes a capability, anywhere, with the flag on or off", () => {
    const pieces = ["pro", "studio", "template_heirloom"];
    const subsets = pieces.reduce<string[][]>((all, piece) => [...all, ...all.map((set) => [...set, piece])], [[]]);
    const lost: string[] = [];
    for (const studioLive of [false, true]) {
      for (const smaller of subsets) {
        for (const larger of subsets.filter((set) => smaller.every((id) => set.includes(id)))) {
          for (const { name: where, place } of PLACES) {
            for (const feature of FEATURES) {
              const before = canUse(ownershipFromEntitlementIds(smaller), feature, place, studioLive);
              const after = canUse(ownershipFromEntitlementIds(larger), feature, place, studioLive);
              if (before && !after) lost.push(`[${smaller}] -> [${larger}], ${label(feature)} ${where}, live=${studioLive}`);
            }
          }
        }
      }
    }
    expect(lost).toEqual([]);
  });

  // D11, the no-loss check in code: turning Studio on takes nothing from
  // anyone already here, on cards or in any book that exists at launch
  // (bought, or made before launch and so grandfathered). The one change is
  // the plan's own: imports into a book that isn't bought count against the
  // free allowance once Studio is live, as they do everywhere else (the
  // consolidated plan, "Cookbook previews"); nothing was bought or promised
  // there. Any other loss fails here by name.
  it("launching Studio takes nothing from any account, on cards or in any book made before launch", () => {
    const existing = PLACES.filter(({ place }) => place.kind === "cards" || place.bought || place.grandfathered);
    const decided = new Set(["free (or a Pro that has ended)|unlimited_imports|in a book made before Studio", "the Heirloom theme alone|unlimited_imports|in a book made before Studio"]);
    const lost: string[] = [];
    for (const account of [...ACCOUNTS, { name: "Studio", owned: owns(["studio"]), pro: true }]) {
      for (const { name: where, place } of existing) {
        for (const feature of FEATURES) {
          if (canUse(account.owned, feature, place, false) && !canUse(account.owned, feature, place, true)) {
            const key = `${account.name}|${label(feature)}|${where}`;
            if (!decided.has(key)) lost.push(key);
          }
        }
      }
    }
    expect(lost).toEqual([]);
  });

  it("once live, a place gives only what the plan settled (D2, D13)", () => {
    const table = (owned: Ownership) =>
      Object.fromEntries(
        PLACES.map(({ name, place }) => [
          name,
          FEATURES.filter((feature) => canUse(owned, feature, place, true)).map(label),
        ]),
      );
    const proFeatures = [
      "theme document",
      "theme heirloom",
      "theme poster",
      "size letter",
      "size card-6x4",
      "customize",
      "several_recipes",
      "unlimited_imports",
      "no_branding",
      "large_book",
    ];
    const design = ["book_design cover", "book_design chapters", "book_design layout"];
    expect(table(OWNS_NOTHING)).toEqual({
      "on cards": ["theme document", "size letter", "large_book"],
      // A preview: choose recipes and page through them, no cap.
      "in a book not bought": ["theme document", "size letter", "several_recipes", "large_book"],
      // Today's tools stay; imports count and the download takes Studio, a credit or a partner unlock.
      "in a book made before Studio": [...proFeatures.filter((feature) => feature !== "unlimited_imports"), ...design],
      "in a bought book": [...proFeatures, ...design, "book_download"],
    });
    expect(table(owns(["pro"]))).toEqual({
      "on cards": proFeatures,
      "in a book not bought": proFeatures,
      "in a book made before Studio": [...proFeatures, ...design],
      "in a bought book": [...proFeatures, ...design, "book_download"],
    });
    // A legacy theme stays its owner's in a book as on cards.
    expect(canUse(owns([], ["heirloom"]), { kind: "theme", template: "heirloom" }, { kind: "book", bought: false }, true)).toBe(true);
  });

  it("once live, the dialog offers Studio for book design and downloads, and Pro for the rest", () => {
    expect(FEATURES.map((feature) => `${label(feature)}: ${planFor(feature, true)}`)).toEqual([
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
      "book_design cover: studio",
      "book_design chapters: studio",
      "book_design layout: studio",
      "book_download: studio",
    ]);
    expect(plansOnSale(true).map((plan) => plan.id)).toEqual(["free", "pro", "studio"]);
    expect(Array.from(plansFromEntitlementIds(["studio", "pro"])).sort()).toEqual(["pro", "studio"]);
  });
});

describe("grandfathered books (D2)", () => {
  const LAUNCH = Date.parse("2026-12-21T15:00:00Z");
  /* Every row of the plan's "Grandfathered books" table comes down to the
     creation date a project keeps, or to the book's own unlock. */
  const ROWS: { name: string; bought: boolean; createdAtMs: number | null | undefined; grandfathered: boolean }[] = [
    { name: "made before launch, reopened or recovered (same project, same date)", bought: false, createdAtMs: LAUNCH - 86_400_000, grandfathered: true },
    { name: "made a millisecond before launch", bought: false, createdAtMs: LAUNCH - 1, grandfathered: true },
    { name: "saved with no creation date", bought: false, createdAtMs: undefined, grandfathered: true },
    { name: "a stored null or zero date", bought: false, createdAtMs: 0, grandfathered: true },
    { name: "made at launch", bought: false, createdAtMs: LAUNCH, grandfathered: false },
    { name: "made after launch, or a new project from old recipes", bought: false, createdAtMs: LAUNCH + 1, grandfathered: false },
    { name: "bought, credited or partner-unlocked, made after launch", bought: true, createdAtMs: LAUNCH + 1, grandfathered: false },
    { name: "bought, made before launch", bought: true, createdAtMs: LAUNCH - 1, grandfathered: false },
  ];

  it.each(ROWS)("$name", ({ bought, createdAtMs, grandfathered }) => {
    const place = bookPlace({ bought, createdAtMs, launchedAtMs: LAUNCH });
    expect(place).toEqual({ kind: "book", bought, grandfathered });
    // A bought book never needs the date: it keeps everything either way.
    if (bought) expect(canUse(OWNS_NOTHING, { kind: "book_download" }, place, true)).toBe(true);
  });

  it("every book counts as made before launch while no launch date is set", () => {
    expect(isGrandfatheredBook(Date.now(), null)).toBe(true);
  });
});

/* Amelia, 2026-12-10: a book started before Studio can still be bought once
   at the original price, or finished with Studio; a book started after is
   Studio's. A gift credit or a partner unlock always pays for the book itself,
   and with Studio off every book is bought once, as before. */
describe("what a locked book's Download sells", () => {
  const LAUNCH = Date.parse("2026-12-21T15:00:00Z");
  const before = bookPlace({ bought: false, createdAtMs: LAUNCH - 1, launchedAtMs: LAUNCH });
  const after = bookPlace({ bought: false, createdAtMs: LAUNCH + 1, launchedAtMs: LAUNCH });
  const stillReading: Place = { ...before, pending: true } as Place;
  const ROWS: { name: string; place: Place; credit?: boolean; partner?: boolean; live: boolean; offer: string }[] = [
    { name: "started before launch: the book once, or Studio", place: before, live: true, offer: "book_or_studio" },
    { name: "started after launch, or a copy made after: Studio only", place: after, live: true, offer: "studio" },
    { name: "creation date not read yet: nothing sold on a guess", place: stillReading, live: true, offer: "studio" },
    { name: "started before, with a gift credit: the credit pays for it", place: before, credit: true, live: true, offer: "book" },
    { name: "started after, with a gift credit: the credit pays for it", place: after, credit: true, live: true, offer: "book" },
    { name: "a partner's book: unlocked, never sold", place: after, partner: true, live: true, offer: "book" },
    { name: "Studio not live: every book is bought once", place: after, live: false, offer: "book" },
  ];
  it.each(ROWS)("$name", ({ place, credit = false, partner = false, live, offer }) => {
    expect(downloadOffer(place, { hasGiftCredit: credit, isPartner: partner }, live)).toBe(offer);
  });
});

describe("the mirrored entitlement list", () => {
  it("is every retired theme and every plan, and matches the copy CookPilot checks itself against", () => {
    expect(MIRRORED_ENTITLEMENT_IDS).toEqual(mirroredEntitlements);
    expect(MIRRORED_ENTITLEMENT_IDS).toContain("studio");
  });
});

describe("card locks inside a book", () => {
  it("a bought or grandfathered book never locks what it gives, with Studio live or not; a live preview does", async () => {
    for (const live of ["false", "true"]) {
      vi.resetModules();
      vi.stubEnv("NEXT_PUBLIC_STUDIO_LIVE", live);
      const { cardJobLocks } = await import("@/lib/access/cardJob");
      const { OWNS_NOTHING: nothing } = await import("@/lib/access/plans");
      const job = { owned: nothing, cookbookMode: true, template: "heirloom" as const, cardSize: "card-6x4" as const, recipeCount: 3, customized: true };
      for (const place of [{ kind: "book", bought: true }, { kind: "book", bought: false, grandfathered: true }] as Place[]) {
        expect(cardJobLocks({ ...job, place }).proLocked, `${JSON.stringify(place)} live=${live}`).toBe(false);
      }
      expect(cardJobLocks({ ...job, place: { kind: "book", bought: false } }).proLocked, `preview live=${live}`).toBe(live === "true");
    }
    vi.unstubAllEnvs();
    vi.resetModules();
  });
});
