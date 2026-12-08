/**
 * What each plan includes, and whether an account may use a feature where
 * it's using it: the one answer for the browser and the server
 * (docs/print-architecture.md, `lib/access`; roadmap P-1).
 *
 * The rules are data. A plan is a row in `PLANS` listing the capabilities it
 * includes; a feature names the capability it needs. Three things grant
 * capabilities:
 *
 * - a plan (Pro), from its RevenueCat entitlement;
 * - a single-theme purchase (retired, honoured forever), for that theme only;
 * - the place: a bought book includes everything used inside it; a book not
 *   bought yet is a preview, which includes everything except what buying it
 *   is for (`BOOK_PREVIEW_INCLUDES`); cards are never held to a book's size
 *   (`CARDS_INCLUDE`).
 *
 * A new plan or a changed rule is a change to these tables, not new logic.
 *
 * Feature gates go through `canUse` (or an `Access` built by `accessFor`).
 * Purchase flows that ask about a subscription itself ("did the Pro checkout
 * land", "is this account eligible for a discount") read the entitlement
 * through the billing adapters in lib/recipePrinterPurchases.ts instead.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 * End dates are checked by the adapters that build `Ownership`.
 */
import { entitlementForTemplate, isPremiumTemplate } from "@/lib/premiumTemplates";
import { isProOnlyCardSize } from "@/lib/printTemplates";
import { RECIPEPRINTER_PRO_ENTITLEMENT_ID } from "@/lib/proProduct";
import type { PrintCardSize, RecipePrintTemplate } from "@/types/recipe";

/** Something an account may or may not be able to do. */
export type Capability =
  /** Every premium theme. */
  | "premium_themes"
  /** The Pro-only card sizes (4×6). */
  | "large_card_sizes"
  /** Anything in Customize theme, a part's text size, which fields show. */
  | "customize"
  /** More than one recipe in one print or download. Nothing to preview or
      grandfather: a second recipe in one card job IS the premium action, so
      it's allowed or it doesn't happen (`openAddRecipeBelow` in
      app/print/page.tsx checks before opening the add-recipe dialog). */
  | "several_recipes"
  /** Imports past the Free monthly allowance. */
  | "unlimited_imports"
  /** Prints without the RecipePrinter footer. */
  | "no_branding"
  /** More recipes in a book than its free preview holds. */
  | "large_books"
  /** A print-ready cookbook. */
  | "book_download";

export type PlanId = "free" | "pro";

export interface PlanDefinition {
  id: PlanId;
  /** The RevenueCat entitlement that means an account is on this plan; null for Free. */
  entitlement: string | null;
  includes: readonly Capability[];
}

/** Smallest first. Each plan lists everything it includes. */
export const PLANS: readonly PlanDefinition[] = [
  { id: "free", entitlement: null, includes: [] },
  {
    id: "pro",
    entitlement: RECIPEPRINTER_PRO_ENTITLEMENT_ID,
    includes: ["premium_themes", "large_card_sizes", "customize", "several_recipes", "unlimited_imports", "no_branding", "large_books"],
  },
];

const ALL_CAPABILITIES: readonly Capability[] = [
  "premium_themes",
  "large_card_sizes",
  "customize",
  "several_recipes",
  "unlimited_imports",
  "no_branding",
  "large_books",
  "book_download",
];

/** Inside a cookbook not bought yet: everything to build and preview it.
    Downloading it, and growing it past the preview, is what buying it is for. */
export const BOOK_PREVIEW_INCLUDES: readonly Capability[] = ALL_CAPABILITIES.filter(
  (capability) => capability !== "book_download" && capability !== "large_books",
);

/** On cards: a book's size never applies to a card project. */
export const CARDS_INCLUDE: readonly Capability[] = ["large_books"];

/** What an account owns, from RevenueCat in the browser or the server's
    entitlement mirror, every end date already checked. */
export interface Ownership {
  plans: ReadonlySet<PlanId>;
  /** Owns this premium theme outright (a legacy single-theme purchase). */
  ownsTheme: (template: RecipePrintTemplate) => boolean;
}

export const OWNS_NOTHING: Ownership = { plans: new Set(), ownsTheme: () => false };

/** Plans from a list of active entitlement ids. */
export function plansFromEntitlementIds(ids: Iterable<string>): Set<PlanId> {
  const active = new Set(ids);
  return new Set(PLANS.filter((plan) => plan.entitlement !== null && active.has(plan.entitlement)).map((plan) => plan.id));
}

/** Ownership from a list of active entitlement ids (the server's mirror). */
export function ownershipFromEntitlementIds(ids: readonly string[]): Ownership {
  const owned = new Set(ids);
  return {
    plans: plansFromEntitlementIds(owned),
    ownsTheme: (template) => {
      if (!isPremiumTemplate(template)) return false;
      const entitlement = entitlementForTemplate(template);
      return entitlement !== null && owned.has(entitlement);
    },
  };
}

/** Something an account does that a plan may include. */
export type Feature =
  | { kind: "theme"; template: RecipePrintTemplate }
  | { kind: "card_size"; cardSize: PrintCardSize }
  | { kind: "customize" }
  | { kind: "several_recipes" }
  | { kind: "unlimited_imports" }
  | { kind: "no_branding" }
  | { kind: "large_book" }
  | { kind: "book_download" };

/** Where a feature is used. Only a book can have been bought. */
export type Place = { kind: "cards" } | { kind: "book"; bought: boolean };

export const ON_CARDS: Place = { kind: "cards" };

/** The capability a feature needs; null when everyone has it. */
export function capabilityFor(feature: Feature): Capability | null {
  switch (feature.kind) {
    case "theme":
      return isPremiumTemplate(feature.template) ? "premium_themes" : null;
    case "card_size":
      return isProOnlyCardSize(feature.cardSize) ? "large_card_sizes" : null;
    case "customize":
      return "customize";
    case "several_recipes":
      return "several_recipes";
    case "unlimited_imports":
      return "unlimited_imports";
    case "no_branding":
      return "no_branding";
    case "large_book":
      return "large_books";
    case "book_download":
      return "book_download";
  }
}

/** Whether one of the account's plans includes a capability, wherever it's used. */
export function plansInclude(owned: Ownership, capability: Capability): boolean {
  return PLANS.some((plan) => owned.plans.has(plan.id) && plan.includes.includes(capability));
}

/** Whether any plan could grant a capability, so a server that has already
    checked the book's own unlock only looks up the account's plans when
    they could change the answer. */
export function somePlanIncludes(capability: Capability): boolean {
  return PLANS.some((plan) => plan.includes.includes(capability));
}

/** Every entitlement that puts an account on a plan. */
export const PLAN_ENTITLEMENTS: readonly string[] = PLANS.flatMap((plan) => (plan.entitlement ? [plan.entitlement] : []));

/** The largest plan the account is on. */
export function planOf(owned: Ownership): PlanId {
  return [...PLANS].reverse().find((plan) => plan.id === "free" || owned.plans.has(plan.id))!.id;
}

/** The smallest plan that includes a feature; null when Free has it or no
    plan sells it (a book's download is bought with the book). The upgrade
    dialog selects this plan first. */
export function planFor(feature: Feature): PlanId | null {
  const capability = capabilityFor(feature);
  if (capability === null) return null;
  return PLANS.find((plan) => plan.includes.includes(capability))?.id ?? null;
}

export function canUse(owned: Ownership, feature: Feature, place: Place): boolean {
  const capability = capabilityFor(feature);
  if (capability === null) return true;
  if (plansInclude(owned, capability)) return true;
  if (feature.kind === "theme" && owned.ownsTheme(feature.template)) return true;
  if (place.kind === "book") return place.bought || BOOK_PREVIEW_INCLUDES.includes(capability);
  return CARDS_INCLUDE.includes(capability);
}

/** An account's access where it's working, for callers that ask often. */
export interface Access {
  owned: Ownership;
  place: Place;
  plan: PlanId;
  can: (feature: Feature) => boolean;
}

export function accessFor(owned: Ownership, place: Place): Access {
  return { owned, place, plan: planOf(owned), can: (feature) => canUse(owned, feature, place) };
}
