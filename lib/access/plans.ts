/**
 * What each plan includes, and whether an account may use a feature where
 * it's using it: the one answer for the browser and the server
 * (docs/print-architecture.md, `lib/access`; roadmap P-1).
 *
 * The rules are data. A plan is a row in `PLANS` listing the capabilities it
 * includes; a feature names the capability it needs. Three things grant
 * capabilities:
 *
 * - a plan (Pro, Studio), from its RevenueCat entitlement;
 * - a single-theme purchase (retired, honoured forever), for that theme only;
 * - the place: a bought book (bought, credited or partner-unlocked) includes
 *   everything used inside it; a book not bought yet is a preview; cards are
 *   never held to a book's size (`placeIncludes`).
 *
 * `studioLive` is STUDIO_LIVE (lib/studioProduct.ts), a parameter so tests
 * pin both sides. It changes only what a place gives for free: while it's
 * off every rule is today's, and a book preview includes the design tools
 * and everything but the download and the size cap. Once it's on, a preview
 * is for choosing and paging through recipes, a book made before launch is
 * grandfathered into today's design tools, and designing or downloading a
 * book is Studio's. A plan's row never depends on the flag: an account
 * holding `studio` has every Studio capability whatever the flag says, so
 * turning pricing off never takes away what someone paid for.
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
import { entitlementForTemplate, isPremiumTemplate, PREMIUM_TEMPLATE_ENTITLEMENTS } from "@/lib/premiumTemplates";
import { isProOnlyCardSize } from "@/lib/printTemplates";
import { RECIPEPRINTER_PRO_ENTITLEMENT_ID } from "@/lib/proProduct";
import { RECIPEPRINTER_STUDIO_ENTITLEMENT_ID, STUDIO_LAUNCHED_AT_MS, STUDIO_LIVE } from "@/lib/studioProduct";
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
  /** Designing a book: its cover, chapters and dividers, its layout. */
  | "book_design"
  /** A print-ready cookbook, at any size, with its cover wrap. */
  | "book_download";

export type PlanId = "free" | "pro" | "studio";

export interface PlanDefinition {
  id: PlanId;
  /** The RevenueCat entitlement that means an account is on this plan; null for Free. */
  entitlement: string | null;
  includes: readonly Capability[];
}

const PRO_INCLUDES: readonly Capability[] = [
  "premium_themes",
  "large_card_sizes",
  "customize",
  "several_recipes",
  "unlimited_imports",
  "no_branding",
  "large_books",
];

/** Smallest first. Each plan lists everything it includes, so a plan never
    depends on the entitlement below it: a promotional `studio` grant alone
    (the sandbox showed it carries no `pro`) is everything Pro has too. */
export const PLANS: readonly PlanDefinition[] = [
  { id: "free", entitlement: null, includes: [] },
  { id: "pro", entitlement: RECIPEPRINTER_PRO_ENTITLEMENT_ID, includes: PRO_INCLUDES },
  {
    id: "studio",
    entitlement: RECIPEPRINTER_STUDIO_ENTITLEMENT_ID,
    includes: [...PRO_INCLUDES, "book_design", "book_download"],
  },
];

/** Plans on sale. Studio is sold only once it's live; until then nobody is
    offered it, though anyone who holds it keeps it (`PLANS`). */
export function plansOnSale(studioLive: boolean = STUDIO_LIVE): readonly PlanDefinition[] {
  return studioLive ? PLANS : PLANS.filter((plan) => plan.id !== "studio");
}

const ALL_CAPABILITIES: readonly Capability[] = [...PRO_INCLUDES, "book_design", "book_download"];

const except = (...left: Capability[]) => ALL_CAPABILITIES.filter((capability) => !left.includes(capability));

/** Inside a cookbook not bought yet, before Studio: everything to build and
    preview it, design tools included. Downloading it, and growing it past the
    preview, is what buying it is for. Also what a grandfathered book keeps. */
const TODAY_BOOK_PREVIEW_INCLUDES: readonly Capability[] = except("book_download", "large_books");

/** What each place gives an account with no plan, before and after Studio. */
const PLACE_RULES: Record<"off" | "live", Record<PlaceKind, readonly Capability[]>> = {
  off: {
    cards: ["large_books"],
    bought: ALL_CAPABILITIES,
    preview: TODAY_BOOK_PREVIEW_INCLUDES,
    grandfathered: TODAY_BOOK_PREVIEW_INCLUDES,
  },
  live: {
    // A book's size never applies to a card project.
    cards: ["large_books"],
    // Bought, credited or partner-unlocked: that book works as if on Studio.
    bought: ALL_CAPABILITIES,
    // Choose recipes and page through the book; no recipe cap, no design
    // tools, no download, and Pro's own features stay Pro's (D13).
    preview: ["several_recipes", "large_books"],
    // Made before launch: today's tools stay, untagged. Downloading still
    // takes Studio, a gift credit or a partner unlock (D2, D3), and imports
    // count on the meter as everywhere else.
    grandfathered: except("book_download", "unlimited_imports"),
  },
};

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
  | { kind: "book_design"; tool: BookDesignTool }
  | { kind: "book_download" };

/** The book design tools, named for the upgrade dialog and analytics. */
export type BookDesignTool = "cover" | "chapters" | "layout";

/** Where a feature is used. Only a book can have been bought; `grandfathered`
    marks a book made before Studio launched (`bookPlace`). `pending`: the
    book's creation date is still being read, so it counts as grandfathered
    for its tools (never less than today) but is offered nothing it would
    have to have been made before launch to buy (`downloadOffer`). */
export type Place = { kind: "cards" } | { kind: "book"; bought: boolean; grandfathered?: boolean; pending?: boolean };

export const ON_CARDS: Place = { kind: "cards" };

type PlaceKind = "cards" | "bought" | "preview" | "grandfathered";

function placeKind(place: Place): PlaceKind {
  if (place.kind === "cards") return "cards";
  if (place.bought) return "bought";
  return place.grandfathered ? "grandfathered" : "preview";
}

/** The capabilities a place gives on its own, whatever the account holds. */
export function placeIncludes(place: Place, studioLive: boolean = STUDIO_LIVE): readonly Capability[] {
  return PLACE_RULES[studioLive ? "live" : "off"][placeKind(place)];
}

/**
 * Whether a book was made before Studio went on sale (D2): no stored creation
 * date counts as before, and so does every book while no launch date is set.
 * A project keeps the creation date it was first saved with (lib/printProjects.ts),
 * so reopening, recovering or adopting a book keeps the answer; only a new
 * project is a new book.
 */
export function isGrandfatheredBook(createdAtMs: number | null | undefined, launchedAtMs: number | null = STUDIO_LAUNCHED_AT_MS): boolean {
  if (launchedAtMs === null) return true;
  if (typeof createdAtMs !== "number" || !Number.isFinite(createdAtMs) || createdAtMs <= 0) return true;
  return createdAtMs < launchedAtMs;
}

/** The place for an open book. */
export function bookPlace({
  bought,
  createdAtMs,
  launchedAtMs = STUDIO_LAUNCHED_AT_MS,
}: {
  bought: boolean;
  createdAtMs: number | null | undefined;
  launchedAtMs?: number | null;
}): Place {
  return { kind: "book", bought, grandfathered: !bought && isGrandfatheredBook(createdAtMs, launchedAtMs) };
}

/**
 * What a locked book's Download sells (Amelia, 2026-12-10):
 *
 * - `book`: this one book, once, at the cookbook price. Every book before
 *   Studio is live; and whenever a gift credit or a partner unlock can pay
 *   for it instead (decisions D3, D7), whose flow starts at the same place.
 * - `book_or_studio`: a book started before Studio launched (D2) and not
 *   bought: its original one-time price, or Studio if they'd rather. Tied to
 *   this project and its first creation date, which reopening, recovering
 *   and adopting keep and a new or copied book doesn't.
 * - `studio`: every other book once Studio is live. Never the one-time
 *   purchase.
 *
 * Only asked about a locked book: a bought, credited or partner-unlocked book
 * and a Studio member's books are never locked.
 */
export type DownloadOffer = "book" | "book_or_studio" | "studio";

export function downloadOffer(
  place: Place,
  { hasGiftCredit, isPartner }: { hasGiftCredit: boolean; isPartner: boolean },
  studioLive: boolean = STUDIO_LIVE,
): DownloadOffer {
  if (!studioLive || hasGiftCredit || isPartner) return "book";
  if (place.kind === "book" && !place.bought && place.grandfathered && !place.pending) return "book_or_studio";
  return "studio";
}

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
    case "book_design":
      return "book_design";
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

/** Every entitlement CookPilot's webhook mirrors into Firestore, and the one
    list the browser mirror, the server's print pass and CookPilot read
    (closeout row 19): the retired single themes, then every plan. CookPilot
    is a separate repo, so it keeps a copy of lib/access/mirroredEntitlements.json,
    and a test on each side fails when its list and that file disagree. */
export const MIRRORED_ENTITLEMENT_IDS: readonly string[] = [...Object.values(PREMIUM_TEMPLATE_ENTITLEMENTS), ...PLAN_ENTITLEMENTS];

/** The largest plan the account is on. */
export function planOf(owned: Ownership): PlanId {
  return [...PLANS].reverse().find((plan) => plan.id === "free" || owned.plans.has(plan.id))!.id;
}

/** The smallest plan on sale that includes a feature; null when Free has it
    or no plan on sale sells it (before Studio, a book's download is bought
    with the book). The upgrade dialog selects this plan first. */
export function planFor(feature: Feature, studioLive: boolean = STUDIO_LIVE): PlanId | null {
  const capability = capabilityFor(feature);
  if (capability === null) return null;
  return plansOnSale(studioLive).find((plan) => plan.id !== "free" && plan.includes.includes(capability))?.id ?? null;
}

export function canUse(owned: Ownership, feature: Feature, place: Place, studioLive: boolean = STUDIO_LIVE): boolean {
  const capability = capabilityFor(feature);
  if (capability === null) return true;
  if (plansInclude(owned, capability)) return true;
  if (feature.kind === "theme" && owned.ownsTheme(feature.template)) return true;
  return placeIncludes(place, studioLive).includes(capability);
}

/** An account's access where it's working, for callers that ask often. */
export interface Access {
  owned: Ownership;
  place: Place;
  plan: PlanId;
  can: (feature: Feature) => boolean;
}

export function accessFor(owned: Ownership, place: Place, studioLive: boolean = STUDIO_LIVE): Access {
  return { owned, place, plan: planOf(owned), can: (feature) => canUse(owned, feature, place, studioLive) };
}
