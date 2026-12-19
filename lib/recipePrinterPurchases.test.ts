import { describe, expect, test, vi } from "vitest";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import {
  activeProLockReasons,
  authenticatedProManagementUrl,
  captureImportStartsFresh,
  computeProLocks,
  hasProEntitlement,
  hasStudioEntitlement,
  hasTemplateEntitlement,
  proEntitlementEndsAt,
  ownershipFromCustomerInfo,
  proSubscriptionDetails,
  studioAddonStatusOf,
} from "./recipePrinterPurchases";
import { synthesizeCustomerInfoFromMirror } from "./proAccessFallback";
import { meterGateFor } from "./importMeter";
import { FONT_SCALES } from "./fontScale";
import { PHOTO_SCALES } from "./photoScale";
import { cardLooksCustomized } from "./access/cardJob";
import { lookFor, normalizeThemeLooks } from "./themeLooks";
import { canUse, ON_CARDS, type Feature } from "@/lib/access/plans";

/** A feature gate as the print page asks it (lib/access/plans.ts), from
    RevenueCat's customer info through the browser's ownership adapter. */
function can(customerInfo: CustomerInfo | null, feature: Feature): boolean {
  return canUse(ownershipFromCustomerInfo(customerInfo), feature, ON_CARDS);
}

/** Whether a Document-theme look stored with these values counts as
    customized, through the same path the print page and the server take. */
function customizedWith(look: { fontScale?: number; photoScale?: number }): boolean {
  return cardLooksCustomized({ look: lookFor(normalizeThemeLooks({ document: look }, {}), "document"), pageLooks: undefined, recipeIds: [] });
}

/**
 * A minimal `CustomerInfo` stand-in: every function under test only ever
 * reads `.entitlements.active`/`.entitlements.all`, keyed by entitlement id.
 * Building real SDK objects would require configuring the RevenueCat client,
 * which is exactly what these pure functions exist to be tested without.
 */
function customerWith(
  active: Record<string, { productIdentifier?: string; expirationDate?: Date | null; willRenew?: boolean; isActive?: boolean }>,
): CustomerInfo {
  const entitlements = Object.fromEntries(
    Object.entries(active).map(([id, info]) => [
      id,
      {
        identifier: id,
        isActive: info.isActive ?? true,
        willRenew: info.willRenew ?? true,
        productIdentifier: info.productIdentifier ?? id,
        expirationDate: info.expirationDate ?? null,
      },
    ]),
  );
  return {
    entitlements: { active: entitlements, all: entitlements },
  } as unknown as CustomerInfo;
}

const NO_ENTITLEMENTS = customerWith({});

describe("hasTemplateEntitlement / hasProEntitlement", () => {
  test("a legacy template owner is recognized by that entitlement alone", () => {
    const owner = customerWith({ template_heirloom: {} });
    expect(hasTemplateEntitlement(owner, "heirloom")).toBe(true);
    expect(hasTemplateEntitlement(owner, "bistro")).toBe(false);
    expect(hasProEntitlement(owner)).toBe(false);
  });

  test("a Pro subscriber has no legacy template entitlement", () => {
    const pro = customerWith({ pro: {} });
    expect(hasProEntitlement(pro)).toBe(true);
    expect(hasTemplateEntitlement(pro, "heirloom")).toBe(false);
  });

  test("null customerInfo (never purchased) owns nothing", () => {
    expect(hasProEntitlement(null)).toBe(false);
    expect(hasTemplateEntitlement(null, "heirloom")).toBe(false);
  });

  test("Pro fetched while active stops counting once it expires, in a tab left open", () => {
    // customerInfo is read once per identity, and `entitlements.active` was decided when it was
    // fetched. A tab left open past the end of Pro (a canceled month, or promotional days) must lock
    // Pro features and meter imports again without a reload.
    const expired = new Date(Date.now() - 60_000);
    for (const productIdentifier of ["pro_monthly", "pro_annual", "rc_promo_pro_custom"]) {
      const stale = customerWith({ pro: { productIdentifier, expirationDate: expired, willRenew: false } });
      expect([productIdentifier, hasProEntitlement(stale)]).toEqual([productIdentifier, false]);
      expect(
        meterGateFor({ method: "url", cookbookMode: false, clientPro: hasProEntitlement(stale), deployed: true }),
      ).toBe("reserve");
    }
  });
});

describe("Studio, from customer info", () => {
  test("Studio is Pro everywhere Pro is checked, including a promotional Studio with no pro beside it", () => {
    const future = new Date(Date.now() + 86_400_000);
    for (const info of [
      customerWith({ studio: { productIdentifier: "studio_monthly", expirationDate: future }, pro: { productIdentifier: "studio_monthly", expirationDate: future } }),
      customerWith({ studio: { productIdentifier: "rc_promo_studio_custom", expirationDate: future, willRenew: false } }),
    ]) {
      expect(hasProEntitlement(info)).toBe(true);
      expect(hasStudioEntitlement(info)).toBe(true);
      expect(can(info, { kind: "theme", template: "heirloom" })).toBe(true);
      expect(canUse(ownershipFromCustomerInfo(info), { kind: "book_download" }, { kind: "book", bought: false })).toBe(true);
    }
    const ended = customerWith({ studio: { productIdentifier: "studio_annual", expirationDate: new Date(Date.now() - 60_000) } });
    expect(hasProEntitlement(ended)).toBe(false);
    expect(hasStudioEntitlement(ended)).toBe(false);
  });

  test("the page refreshes when the first of Pro and Studio ends", () => {
    const soon = new Date(Date.now() + 60_000);
    const later = new Date(Date.now() + 86_400_000);
    const info = customerWith({ pro: { expirationDate: later }, studio: { expirationDate: soon } });
    expect(proEntitlementEndsAt(info)?.getTime()).toBe(soon.getTime());
    expect(proEntitlementEndsAt(NO_ENTITLEMENTS)).toBeNull();
  });
});

describe("a theme gate, from customer info", () => {
  test("a free theme is never locked, with or without any entitlement", () => {
    expect(can(null, { kind: "theme", template: "document" })).toBe(true);
    expect(can(NO_ENTITLEMENTS, { kind: "theme", template: "pantry" })).toBe(true);
  });

  test("a legacy owner unlocks only the specific theme they bought", () => {
    const owner = customerWith({ template_heirloom: {} });
    expect(can(owner, { kind: "theme", template: "heirloom" })).toBe(true);
    expect(can(owner, { kind: "theme", template: "bistro" })).toBe(false);
  });

  test("Pro unlocks every premium theme", () => {
    const pro = customerWith({ pro: {} });
    expect(can(pro, { kind: "theme", template: "heirloom" })).toBe(true);
    expect(can(pro, { kind: "theme", template: "bistro" })).toBe(true);
    expect(can(pro, { kind: "theme", template: "keepsake" })).toBe(true);
  });

  test("a brand-new free user is locked out of every premium theme", () => {
    expect(can(NO_ENTITLEMENTS, { kind: "theme", template: "heirloom" })).toBe(false);
  });
});

describe("a card size gate, from customer info", () => {
  test("the free 'letter' size is always allowed, regardless of entitlement", () => {
    expect(can(null, { kind: "card_size", cardSize: "letter" })).toBe(true);
    expect(can(NO_ENTITLEMENTS, { kind: "card_size", cardSize: "letter" })).toBe(true);
  });

  test("a brand-new free user cannot use card-6x4", () => {
    expect(can(NO_ENTITLEMENTS, { kind: "card_size", cardSize: "card-6x4" })).toBe(false);
    expect(can(null, { kind: "card_size", cardSize: "card-6x4" })).toBe(false);
  });

  test("Pro unlocks card-6x4", () => {
    const pro = customerWith({ pro: {} });
    expect(can(pro, { kind: "card_size", cardSize: "card-6x4" })).toBe(true);
  });

  test("a legacy theme owner does NOT get card-6x4 — owning a theme was never a card-size purchase", () => {
    // This used to be a "grandfather" exception (a legacy owner kept 4x6
    // access with a free or owned theme, since 4x6 itself was once free).
    // That exception is gone: 4x6 is Pro-only for everyone now, no matter
    // which theme is selected or owned.
    const owner = customerWith({ template_heirloom: {} });
    expect(can(owner, { kind: "card_size", cardSize: "card-6x4" })).toBe(false);
  });
});

describe("the several-recipes gate, from customer info", () => {
  test("a free user cannot print multiple recipes at once", () => {
    expect(can(null, { kind: "several_recipes" })).toBe(false);
    expect(can(NO_ENTITLEMENTS, { kind: "several_recipes" })).toBe(false);
  });

  test("Pro can", () => {
    expect(can(customerWith({ pro: {} }), { kind: "several_recipes" })).toBe(true);
  });

  test("a legacy theme owner cannot — a template purchase never included this", () => {
    expect(can(customerWith({ template_heirloom: {} }), { kind: "several_recipes" })).toBe(false);
  });

  test("a cookbook purchase (as RevenueCat sees it) does not grant it either", () => {
    expect(can(customerWith({ cookbook: {} }), { kind: "several_recipes" })).toBe(false);
  });
});

/**
 * Cookbook ownership is deliberately absent from every function above: it is
 * a separate, per-project system (lib/cookbookUnlocks.ts, backed by a
 * Firestore doc per project) rather than an account-wide RevenueCat
 * entitlement these functions read. But RevenueCat itself DOES record a
 * "cookbook" entitlement on the customer who bought one (the same checkout
 * flow as everything else here) — so it's worth proving directly that this
 * file's Pro/theme/card-size/multi-recipe checks never key off it, in either
 * direction. A prior bug (the deleted "account-wide cookbook entitlement
 * bridge") was exactly this mistake: treating the presence of a `cookbook`
 * RevenueCat entitlement as proof of owning some specific project.
 */
describe("access model — every ownership state stays distinct", () => {
  const freeUser = NO_ENTITLEMENTS;
  const monthlyPro = customerWith({ pro: { productIdentifier: "pro_monthly" } });
  const annualPro = customerWith({ pro: { productIdentifier: "pro_annual" } });
  const legacyOwner = customerWith({ template_heirloom: {} });
  const cookbookOwner = customerWith({ cookbook: {} });
  const legacyOwnerWithCookbook = customerWith({ template_heirloom: {}, cookbook: {} });
  const proWithLegacyAndCookbook = customerWith({ pro: {}, template_heirloom: {}, cookbook: {} });

  test("free: no theme, no card size beyond letter, no multi-recipe", () => {
    expect(hasProEntitlement(freeUser)).toBe(false);
    expect(can(freeUser, { kind: "theme", template: "heirloom" })).toBe(false);
    expect(can(freeUser, { kind: "card_size", cardSize: "letter" })).toBe(true);
    expect(can(freeUser, { kind: "card_size", cardSize: "card-6x4" })).toBe(false);
    expect(can(freeUser, { kind: "several_recipes" })).toBe(false);
  });

  test("monthly and annual Pro grant identical access — billing cycle never changes what's unlocked", () => {
    for (const pro of [monthlyPro, annualPro]) {
      expect(hasProEntitlement(pro)).toBe(true);
      expect(can(pro, { kind: "theme", template: "heirloom" })).toBe(true);
      expect(can(pro, { kind: "theme", template: "bistro" })).toBe(true);
      expect(can(pro, { kind: "card_size", cardSize: "card-6x4" })).toBe(true);
      expect(can(pro, { kind: "several_recipes" })).toBe(true);
    }
  });

  test("legacy theme owner: only that one theme, nothing else Pro grants", () => {
    expect(hasProEntitlement(legacyOwner)).toBe(false);
    expect(can(legacyOwner, { kind: "theme", template: "heirloom" })).toBe(true);
    expect(can(legacyOwner, { kind: "theme", template: "bistro" })).toBe(false);
    expect(can(legacyOwner, { kind: "card_size", cardSize: "card-6x4" })).toBe(false);
    expect(can(legacyOwner, { kind: "several_recipes" })).toBe(false);
    // The one thing a legacy owner is explicitly guaranteed: their theme on
    // an otherwise free Full Page setup still just works.
    expect(can(legacyOwner, { kind: "card_size", cardSize: "letter" })).toBe(true);
  });

  test("cookbook owner (per RevenueCat): grants nothing here — cookbook access is checked elsewhere, per project", () => {
    expect(hasProEntitlement(cookbookOwner)).toBe(false);
    expect(can(cookbookOwner, { kind: "theme", template: "heirloom" })).toBe(false);
    expect(can(cookbookOwner, { kind: "card_size", cardSize: "card-6x4" })).toBe(false);
    expect(can(cookbookOwner, { kind: "several_recipes" })).toBe(false);
  });

  test("legacy theme + cookbook: the two combine additively, never adding up to Pro", () => {
    expect(hasProEntitlement(legacyOwnerWithCookbook)).toBe(false);
    expect(can(legacyOwnerWithCookbook, { kind: "theme", template: "heirloom" })).toBe(true);
    expect(can(legacyOwnerWithCookbook, { kind: "theme", template: "bistro" })).toBe(false);
    expect(can(legacyOwnerWithCookbook, { kind: "card_size", cardSize: "card-6x4" })).toBe(false);
    expect(can(legacyOwnerWithCookbook, { kind: "several_recipes" })).toBe(false);
  });

  test("Pro + legacy + cookbook together: Pro alone accounts for everything Pro grants", () => {
    expect(hasProEntitlement(proWithLegacyAndCookbook)).toBe(true);
    expect(can(proWithLegacyAndCookbook, { kind: "theme", template: "bistro" })).toBe(true);
    expect(can(proWithLegacyAndCookbook, { kind: "card_size", cardSize: "card-6x4" })).toBe(true);
    expect(can(proWithLegacyAndCookbook, { kind: "several_recipes" })).toBe(true);
  });
});

describe("proSubscriptionDetails", () => {
  test("no entitlement at all reads as fully inactive", () => {
    expect(proSubscriptionDetails(null)).toEqual({
      plan: "pro",
      cycle: null,
      active: false,
      willRenew: false,
      expiresAtMs: null,
      studioAddon: null,
    });
    expect(proSubscriptionDetails(NO_ENTITLEMENTS)).toEqual({
      plan: "pro",
      cycle: null,
      active: false,
      willRenew: false,
      expiresAtMs: null,
      studioAddon: null,
    });
  });

  test("an active, renewing monthly subscriber", () => {
    const expires = new Date("2026-11-01T00:00:00Z");
    const info = customerWith({
      pro: { productIdentifier: "pro_monthly", expirationDate: expires, willRenew: true, isActive: true },
    });
    expect(proSubscriptionDetails(info)).toEqual({
      plan: "pro",
      cycle: "monthly",
      active: true,
      willRenew: true,
      expiresAtMs: expires.getTime(),
      studioAddon: null,
    });
  });

  test("an annual subscriber who canceled stays active through the paid period", () => {
    const expires = new Date("2027-01-01T00:00:00Z");
    const info = customerWith({
      pro: { productIdentifier: "pro_annual", expirationDate: expires, willRenew: false, isActive: true },
    });
    const details = proSubscriptionDetails(info);
    expect(details.cycle).toBe("annual");
    expect(details.active).toBe(true);
    expect(details.willRenew).toBe(false);
    expect(details.expiresAtMs).toBe(expires.getTime());
  });

  // Every subscription product someone can be paying for reads with its
  // period: Settings treats a missing one as "not a subscription", which hid
  // billing from Black Friday subscribers and offered them a second checkout.
  test.each([
    ["pro_monthly", "pro", "monthly"],
    ["pro_monthly_bf", "pro", "monthly"],
    ["pro_annual", "pro", "annual"],
    ["studio_monthly", "studio", "monthly"],
    ["studio_annual", "studio", "annual"],
  ] as const)("%s is a %s subscription billed %s", (productIdentifier, plan, cycle) => {
    const info = customerWith({
      [plan]: { productIdentifier, expirationDate: new Date("2027-01-01T00:00:00Z"), willRenew: true, isActive: true },
    });
    expect(proSubscriptionDetails(info)).toMatchObject({ plan, cycle });
  });

  // Studio includes Pro, so a Studio member (who may also still hold a Pro
  // entitlement while a plan change settles) is described by Studio: its
  // cycle, its renewal, and the price Settings shows.
  test("a Studio member reads as Studio, with Studio's cycle and renewal", () => {
    const studioEnds = new Date("2027-02-01T00:00:00Z");
    const proEnds = new Date("2026-12-20T00:00:00Z");
    for (const info of [
      customerWith({ studio: { productIdentifier: "studio_annual", expirationDate: studioEnds, willRenew: true, isActive: true } }),
      customerWith({
        pro: { productIdentifier: "pro_monthly", expirationDate: proEnds, willRenew: false, isActive: true },
        studio: { productIdentifier: "studio_annual", expirationDate: studioEnds, willRenew: true, isActive: true },
      }),
    ]) {
      expect(proSubscriptionDetails(info)).toEqual({
        plan: "studio",
        cycle: "annual",
        active: true,
        willRenew: true,
        expiresAtMs: studioEnds.getTime(),
        studioAddon: null,
      });
    }
  });

  test("Pro Annual with Studio added reads as that Pro, with the add-on beside it", () => {
    const proEnds = new Date("2027-12-01T00:00:00Z");
    const addonRenews = new Date("2027-01-18T00:00:00Z");
    const info = customerWith({
      pro: { productIdentifier: "pro_annual", expirationDate: proEnds, willRenew: true },
      studio: { productIdentifier: "studio_addon_monthly", expirationDate: addonRenews, willRenew: true },
    });
    expect(proSubscriptionDetails(info)).toEqual({
      plan: "pro",
      cycle: "annual",
      active: true,
      willRenew: true,
      expiresAtMs: proEnds.getTime(),
      studioAddon: { willRenew: true, expiresAtMs: addonRenews.getTime() },
    });
    // And every Studio feature is open: the add-on is the `studio` entitlement.
    expect(ownershipFromCustomerInfo(info).plans.has("studio")).toBe(true);
    expect(studioAddonStatusOf(info)).toBe("has_addon");
  });

  test("only a paying Pro Annual member is offered the add-on", () => {
    const later = new Date(Date.now() + 86_400_000 * 100);
    expect(studioAddonStatusOf(customerWith({ pro: { productIdentifier: "pro_annual", expirationDate: later } }))).toBe("eligible");
    expect(studioAddonStatusOf(customerWith({ pro: { productIdentifier: "pro_monthly", expirationDate: later } }))).toBe("not_eligible");
    expect(
      studioAddonStatusOf(
        customerWith({
          pro: { productIdentifier: "studio_annual", expirationDate: later },
          studio: { productIdentifier: "studio_annual", expirationDate: later },
        }),
      ),
    ).toBe("not_eligible");
  });
});

describe("computeProLocks — the print page's Pro-gate matrix", () => {
  const BOUGHT_BOOK = { kind: "book", bought: true } as const;
  const baseArgs = {
    cookbookMode: false,
    template: "classic" as const,
    cardSize: "card-6x4" as const,
    recipeCount: 1,
  };

  test("free user: card size locked, nothing owned", () => {
    const locks = computeProLocks({ ...baseArgs, customerInfo: NO_ENTITLEMENTS });
    expect(locks.cardSizeLocked).toBe(true);
    expect(locks.proLocked).toBe(true);
  });

  test("new monthly Pro purchase: nothing locked", () => {
    const info = customerWith({ pro: { productIdentifier: "pro_monthly" } });
    const locks = computeProLocks({ ...baseArgs, customerInfo: info });
    expect(locks.proLocked).toBe(false);
  });

  test("new annual Pro purchase: nothing locked, identical to monthly", () => {
    const info = customerWith({ pro: { productIdentifier: "pro_annual" } });
    const locks = computeProLocks({ ...baseArgs, customerInfo: info });
    expect(locks.proLocked).toBe(false);
  });

  test("a renewed subscription (willRenew: true, future expiry) is unlocked", () => {
    const info = customerWith({
      pro: { productIdentifier: "pro_monthly", willRenew: true, expirationDate: new Date(Date.now() + 1_000_000) },
    });
    expect(computeProLocks({ ...baseArgs, customerInfo: info }).proLocked).toBe(false);
  });

  test("canceled but still active through the paid period is unlocked — locks care about `active`, not `willRenew`", () => {
    const info = customerWith({
      pro: { productIdentifier: "pro_annual", willRenew: false, expirationDate: new Date(Date.now() + 1_000_000) },
    });
    expect(computeProLocks({ ...baseArgs, customerInfo: info }).proLocked).toBe(false);
  });

  test("an expired subscription is locked again", () => {
    // `customerWith` always puts whatever key it's given straight into
    // `entitlements.active` (matching how the real SDK only ever populates
    // `.active` with entitlements that ARE active) — so "expired" has to be
    // modeled via the mirror synthesizer, which does its own expiry check,
    // not by handing `customerWith` an inactive-but-present entry.
    const info = synthesizeCustomerInfoFromMirror(
      {
        pro: {
          active: true,
          expiresAtMs: Date.now() - 1_000_000,
          productIdentifier: "pro_monthly",
          willRenew: true,
        },
      },
      Date.now(),
    );
    expect(computeProLocks({ ...baseArgs, customerInfo: info }).proLocked).toBe(true);
  });

  test("restoring on a new device (a freshly-fetched live CustomerInfo for the same account) unlocks identically to the original device", () => {
    const originalDeviceInfo = customerWith({ pro: { productIdentifier: "pro_monthly" } });
    // A second device signing in gets its own fresh `CustomerInfo` object from
    // RevenueCat, not a copy of the first — same account, same entitlement
    // data, different object identity. Locks must not care about identity.
    const secondDeviceInfo = customerWith({ pro: { productIdentifier: "pro_monthly" } });
    expect(computeProLocks({ ...baseArgs, customerInfo: originalDeviceInfo }))
      .toEqual(computeProLocks({ ...baseArgs, customerInfo: secondDeviceInfo }));
  });

  test("a legacy $1.99 theme owner without Pro: their theme works, but 4x6 stays locked", () => {
    const owner = customerWith({ template_heirloom: {} });
    expect(
      computeProLocks({ ...baseArgs, customerInfo: owner, template: "heirloom" })
        .themeLocked,
    ).toBe(false);
    expect(computeProLocks({ ...baseArgs, customerInfo: owner }).cardSizeLocked).toBe(true);
  });

  test("a cookbook owner without Pro: cookbook ownership grants nothing here", () => {
    const owner = customerWith({ cookbook: {} });
    expect(computeProLocks({ ...baseArgs, customerInfo: owner }).proLocked).toBe(true);
  });

  test("a legacy theme owner who also has Pro: Pro accounts for everything, theme ownership is redundant but harmless", () => {
    const owner = customerWith({ template_heirloom: {}, pro: { productIdentifier: "pro_monthly" } });
    expect(computeProLocks({ ...baseArgs, customerInfo: owner }).proLocked).toBe(false);
  });

  test("any text size but Normal locks Print on cards for a free account, never in a bought cookbook or for Pro", () => {
    const free = { ...baseArgs, customerInfo: NO_ENTITLEMENTS, template: "document" as const, cardSize: "letter" as const };
    const pro = { ...free, customerInfo: customerWith({ pro: { productIdentifier: "pro_monthly" } }) };
    for (const fontScale of FONT_SCALES) {
      const changed = fontScale !== 1;
      const customized = customizedWith({ fontScale });
      expect(computeProLocks({ ...free, customized }).fontScaleLocked, `free at ${fontScale}`).toBe(changed);
      expect(computeProLocks({ ...free, customized }).proLocked, `free at ${fontScale}`).toBe(changed);
      expect(computeProLocks({ ...free, customized, cookbookMode: true, place: BOUGHT_BOOK }).proLocked, `cookbook at ${fontScale}`).toBe(false);
      expect(computeProLocks({ ...pro, customized }).proLocked, `Pro at ${fontScale}`).toBe(false);
    }
  });

  // A photo size other than Normal wore the Pro crown on a free card but was
  // never part of the lock, so it printed without Pro. Every size the panel
  // crowns locks Print, on cards only, and never for Pro.
  test("any photo size but Normal locks Print on cards for a free account, never in a bought cookbook or for Pro", () => {
    const free = { ...baseArgs, customerInfo: NO_ENTITLEMENTS, template: "document" as const, cardSize: "letter" as const };
    const pro = { ...free, customerInfo: customerWith({ pro: { productIdentifier: "pro_monthly" } }) };
    for (const photoScale of PHOTO_SCALES) {
      const changed = photoScale !== 1;
      const customized = customizedWith({ photoScale });
      expect(computeProLocks({ ...free, customized }).proLocked, `free at ${photoScale}`).toBe(changed);
      expect(computeProLocks({ ...free, customized, cookbookMode: true, place: BOUGHT_BOOK }).proLocked, `cookbook at ${photoScale}`).toBe(false);
      expect(computeProLocks({ ...pro, customized }).proLocked, `Pro at ${photoScale}`).toBe(false);
    }
  });

  test("a bought cookbook exempts every lock regardless of entitlement", () => {
    const locks = computeProLocks({ ...baseArgs, customerInfo: NO_ENTITLEMENTS, cookbookMode: true, place: BOUGHT_BOOK, recipeCount: 5 });
    expect(locks.proLocked).toBe(false);
    expect(locks.multiRecipeLocked).toBe(false);
  });

  test("printing more than one recipe requires Pro; a single recipe never does", () => {
    const free = { ...baseArgs, customerInfo: NO_ENTITLEMENTS, template: "classic" as const, cardSize: "letter" as const };
    // The print JOB itself isn't locked with only one recipe in it...
    expect(computeProLocks({ ...free, recipeCount: 1 }).multiRecipeLocked).toBe(false);
    expect(computeProLocks({ ...free, recipeCount: 2 }).multiRecipeLocked).toBe(true);
    // ...but the NEXT add (recipe #2) is already known to be locked before
    // it's ever added — this is what drives the Add-more-recipes gate/badge.
    expect(computeProLocks({ ...free, recipeCount: 1 }).multiRecipeAddLocked).toBe(true);
    expect(computeProLocks({ ...free, recipeCount: 0 }).multiRecipeAddLocked).toBe(false);
  });

  test("a fallback CustomerInfo synthesized from the Firestore mirror unlocks identically to a live one showing the same entitlement", () => {
    const nowMs = Date.now();
    const liveInfo = customerWith({
      pro: { productIdentifier: "pro_monthly", expirationDate: new Date(nowMs + 1_000_000) },
    });
    const fallbackInfo = synthesizeCustomerInfoFromMirror(
      { pro: { active: true, expiresAtMs: nowMs + 1_000_000, productIdentifier: "pro_monthly", willRenew: true } },
      nowMs,
    );
    expect(computeProLocks({ ...baseArgs, customerInfo: liveInfo }))
      .toEqual(computeProLocks({ ...baseArgs, customerInfo: fallbackInfo }));
  });
});

describe("activeProLockReasons", () => {
  test("clicking Add more recipes always names multi-recipe alone, even if a theme and a card size are also locked", () => {
    expect(
      activeProLockReasons(
        { themeLocked: true, cardSizeLocked: true, fontScaleLocked: false, multiRecipeLocked: false },
        "add_more_recipes",
      ),
    ).toEqual(["multi_recipe"]);
  });

  test("the print button reports every lock currently in effect, combined", () => {
    expect(
      activeProLockReasons(
        { themeLocked: true, cardSizeLocked: true, fontScaleLocked: false, multiRecipeLocked: false },
        "print_button",
      ),
    ).toEqual(["theme", "card_size"]);
  });

  test("the print button reports a single reason plainly when only one applies", () => {
    expect(
      activeProLockReasons(
        { themeLocked: false, cardSizeLocked: true, fontScaleLocked: false, multiRecipeLocked: false },
        "print_button",
      ),
    ).toEqual(["card_size"]);
  });

  test("the print button includes multi-recipe when the job already holds more than one", () => {
    expect(
      activeProLockReasons(
        { themeLocked: false, cardSizeLocked: false, fontScaleLocked: false, multiRecipeLocked: true },
        "print_button",
      ),
    ).toEqual(["multi_recipe"]);
  });

  test("the print button names a locked text size", () => {
    expect(
      activeProLockReasons(
        { themeLocked: false, cardSizeLocked: false, fontScaleLocked: true, multiRecipeLocked: false },
        "print_button",
      ),
    ).toEqual(["font_size"]);
  });
});

describe("authenticatedProManagementUrl", () => {
  /**
   * What the account page's Manage subscription / Resubscribe buttons are told.
   * Only a 404 may read as "no subscription" — that is what lets Resubscribe
   * open a fresh checkout past the already-active guard. Every failure has to
   * read as "unknown", or an outage would sell a second subscription.
   */
  async function answer(response: Response | Error) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        if (response instanceof Error) throw response;
        return response;
      }),
    );
    try {
      return await authenticatedProManagementUrl("token");
    } finally {
      vi.unstubAllGlobals();
    }
  }

  test("a link is a link", async () => {
    expect(await answer(Response.json({ url: "https://billing.example/manage" }))).toEqual({
      kind: "url",
      url: "https://billing.example/manage",
    });
  });

  test("404 means no web subscription", async () => {
    expect(await answer(new Response(null, { status: 404 }))).toEqual({ kind: "no-subscription" });
  });

  test.each([
    ["a server error", new Response(null, { status: 502 })],
    ["not configured", new Response(null, { status: 503 })],
    ["signed out", new Response(null, { status: 401 })],
    ["a 200 with no link", Response.json({})],
    ["the network failing", new Error("offline")],
  ])("%s is unknown, never 'no subscription'", async (_, response) => {
    expect(await answer(response)).toEqual({ kind: "unknown" });
  });
});

/**
 * A Pro member who bought "print multiple recipes at once" kept importing from
 * a landing page and found one recipe on /print every time: each import wiped
 * the one before (recording 01a12c3d, 2026-10-11). The import arriving from a
 * landing page is replayed the moment the queue loads, which is before the
 * purchase SDK has answered, so the page still read the member as free.
 */
describe("captureImportStartsFresh", () => {
  const classic = {
    cookbookMode: false,
    template: "classic" as const,
    selectedPremiumTemplate: null,
    cardSize: "letter" as const,
  };
  const pro = customerWith({ pro: { productIdentifier: "pro_monthly" } });

  test("only an account that can hold one recipe has its recipe replaced, whatever has loaded so far", () => {
    const withOneRecipe = { ...classic, recipeCount: 1 };
    // Free: the new import replaces the one before.
    expect(
      captureImportStartsFresh({ ...withOneRecipe, customerInfo: NO_ENTITLEMENTS, entitlementLoaded: true, rememberedPro: false }),
    ).toBe(true);
    // Pro, known: kept.
    expect(
      captureImportStartsFresh({ ...withOneRecipe, customerInfo: pro, entitlementLoaded: true, rememberedPro: true }),
    ).toBe(false);
    // Pro, but the purchase SDK hasn't answered yet: still kept.
    for (const customerInfo of [null, NO_ENTITLEMENTS]) {
      expect(
        captureImportStartsFresh({ ...withOneRecipe, customerInfo, entitlementLoaded: false, rememberedPro: true }),
      ).toBe(false);
    }
    // A remembered Pro the SDK has since said is over: replaced again.
    expect(
      captureImportStartsFresh({ ...withOneRecipe, customerInfo: NO_ENTITLEMENTS, entitlementLoaded: true, rememberedPro: true }),
    ).toBe(true);
    // Nothing on the page, or a cookbook: nothing to replace.
    expect(
      captureImportStartsFresh({ ...classic, recipeCount: 0, customerInfo: NO_ENTITLEMENTS, entitlementLoaded: true, rememberedPro: false }),
    ).toBe(false);
    expect(
      captureImportStartsFresh({ ...withOneRecipe, cookbookMode: true, customerInfo: NO_ENTITLEMENTS, entitlementLoaded: true, rememberedPro: false }),
    ).toBe(false);
  });
});
