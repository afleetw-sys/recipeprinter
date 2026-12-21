/**
 * The access contract (Release E, roadmap rows 68 and 69): for every
 * combination of what an account can hold, every gate answers the same in the
 * browser, in the browser's mirror fallback and on the server, and that answer
 * is the plan model's (`canUse`).
 *
 * The combinations are generated from the product of the inputs, not written
 * by hand, so a combination nobody thought of is still checked. The expected
 * answers are this file's table (`PLAN_GIVES`, `PLACE_GIVES`): written out
 * apart from lib/access/plans.ts on purpose, so a change to the plan model
 * that moves a capability fails here and is a decision, not a side effect.
 *
 * Characterization first: this passed against production `a12ef2ea` before
 * any helper was derived from the plan model, and must pass unchanged after.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import {
  canUse,
  ownershipFromEntitlementIds,
  planOf,
  type Capability,
  type Feature,
  type PlanId,
  type Place,
} from "@/lib/access/plans";
import {
  hasProEntitlement,
  hasStudioEntitlement,
  ownershipFromCustomerInfo,
  proEntitlementEndsAt,
} from "@/lib/recipePrinterPurchases";
import { synthesizeCustomerInfoFromMirror } from "@/lib/proAccessFallback";
import type { RecipePrinterMirroredEntitlement } from "@/lib/recipePrinterUserProfile";
import { activeEntitlements } from "@/lib/server/printPass";
import type { RecipePrintTemplate } from "@/types/recipe";

const NOW = Date.UTC(2026, 11, 19, 12);
const DAY = 86_400_000;

// ---------------------------------------------------------------------------
// The table: what each plan and each place gives, written out.

const PRO: readonly Capability[] = [
  "premium_themes",
  "large_card_sizes",
  "customize",
  "several_recipes",
  "unlimited_imports",
  "no_branding",
  "large_books",
];
const EVERYTHING: readonly Capability[] = [...PRO, "book_design", "book_download", "collect_recipes"];

const PLAN_GIVES: Record<PlanId, readonly Capability[]> = { free: [], pro: PRO, studio: EVERYTHING };

const PLACES = {
  cards: { kind: "cards" },
  bought: { kind: "book", bought: true },
  preview: { kind: "book", bought: false, grandfathered: false },
  grandfathered: { kind: "book", bought: false, grandfathered: true },
} satisfies Record<string, Place>;
type PlaceName = keyof typeof PLACES;

const PLACE_GIVES: Record<PlaceName, readonly Capability[]> = {
  cards: ["large_books"],
  bought: EVERYTHING,
  preview: ["several_recipes", "large_books"],
  // Collect recipes came after launch: a book made before it gets it only by
  // being bought (Amelia, 2026-12-20).
  grandfathered: EVERYTHING.filter(
    (capability) => capability !== "book_download" && capability !== "unlimited_imports" && capability !== "collect_recipes",
  ),
};

const OWNED_THEME: RecipePrintTemplate = "heirloom";
const OTHER_THEME: RecipePrintTemplate = "bistro";

/** Every gate, with the capability it needs (null: everyone has it). */
const GATES: readonly { name: string; feature: Feature; needs: Capability | null }[] = [
  { name: "free theme", feature: { kind: "theme", template: "document" }, needs: null },
  { name: "owned single theme", feature: { kind: "theme", template: OWNED_THEME }, needs: "premium_themes" },
  { name: "another premium theme", feature: { kind: "theme", template: OTHER_THEME }, needs: "premium_themes" },
  { name: "4×6 card", feature: { kind: "card_size", cardSize: "card-6x4" }, needs: "large_card_sizes" },
  { name: "customize", feature: { kind: "customize" }, needs: "customize" },
  { name: "several recipes", feature: { kind: "several_recipes" }, needs: "several_recipes" },
  { name: "unlimited imports", feature: { kind: "unlimited_imports" }, needs: "unlimited_imports" },
  { name: "no branding", feature: { kind: "no_branding" }, needs: "no_branding" },
  { name: "large book", feature: { kind: "large_book" }, needs: "large_books" },
  { name: "book cover", feature: { kind: "book_design", tool: "cover" }, needs: "book_design" },
  { name: "book chapters", feature: { kind: "book_design", tool: "chapters" }, needs: "book_design" },
  { name: "book layout", feature: { kind: "book_design", tool: "layout" }, needs: "book_design" },
  { name: "book download", feature: { kind: "book_download" }, needs: "book_download" },
  { name: "collect recipes", feature: { kind: "collect_recipes" }, needs: "collect_recipes" },
];

// ---------------------------------------------------------------------------
// The inputs, generated.

/** One entitlement as RevenueCat or the webhook mirror holds it. */
type Held = "absent" | "live" | "expired" | "no_end";
const HELD: readonly Held[] = ["absent", "live", "expired", "no_end"];

interface Combination {
  pro: Held;
  studio: Held;
  /** Studio from the full plan or from the $5 add-on beside Pro Annual. */
  studioProduct: "studio_monthly" | "studio_addon_monthly";
  /** A retired single-theme purchase (lifetime). */
  ownsTheme: boolean;
  /** Where the server finds the mirror: the namespaced profile, or only the
      legacy users/{uid} (two accounts still buy only there; A-6). */
  profile: "namespaced" | "legacy";
}

function combinations(): Combination[] {
  const all: Combination[] = [];
  for (const pro of HELD)
    for (const studio of HELD)
      for (const studioProduct of ["studio_monthly", "studio_addon_monthly"] as const)
        for (const ownsTheme of [false, true])
          for (const profile of ["namespaced", "legacy"] as const) {
            if (studio === "absent" && studioProduct !== "studio_monthly") continue;
            all.push({ pro, studio, studioProduct, ownsTheme, profile });
          }
  return all;
}

const label = (c: Combination) =>
  `pro ${c.pro}, studio ${c.studio}${c.studio === "absent" ? "" : ` (${c.studioProduct})`}${c.ownsTheme ? ", owns a theme" : ""}, ${c.profile} profile`;

function expiresAtMs(held: Held): number | null {
  return held === "live" ? NOW + 30 * DAY : held === "expired" ? NOW - DAY : null;
}

/** The webhook mirror on the account's profile. */
function mirrorOf(c: Combination): Record<string, RecipePrinterMirroredEntitlement> {
  const mirror: Record<string, RecipePrinterMirroredEntitlement> = {};
  const put = (id: string, held: Held, productIdentifier: string) => {
    if (held === "absent") return;
    mirror[id] = { active: true, expiresAtMs: expiresAtMs(held), productIdentifier, willRenew: held === "live" };
  };
  put("pro", c.pro, "pro_annual");
  put("studio", c.studio, c.studioProduct);
  if (c.ownsTheme) mirror.template_heirloom = { active: true, expiresAtMs: null, productIdentifier: "template_heirloom", willRenew: null };
  return mirror;
}

/** RevenueCat's customer info as the browser fetched it: `active` was decided
    at fetch time, so an entitlement that has since ended can still be listed
    (the adapter checks its end date), and an entitlement with no end date is
    a lifetime one to RevenueCat. */
function liveCustomerInfo(c: Combination): CustomerInfo {
  const active: Record<string, unknown> = {};
  for (const [id, held] of Object.entries(mirrorOf(c))) {
    const ms = held.expiresAtMs;
    active[id] = { identifier: id, isActive: true, willRenew: held.willRenew ?? false, productIdentifier: held.productIdentifier, expirationDate: ms === null ? null : new Date(ms), store: "stripe" };
  }
  return { entitlements: { active, all: active } } as unknown as CustomerInfo;
}

/** The mirror as Firestore's REST API returns it to the server. */
function firestoreFields(mirror: Record<string, RecipePrinterMirroredEntitlement>) {
  const fields: Record<string, unknown> = {};
  for (const [id, held] of Object.entries(mirror)) {
    fields[id] = {
      mapValue: {
        fields: {
          active: { booleanValue: held.active },
          ...(held.expiresAtMs === null ? {} : { expiresAt: { timestampValue: new Date(held.expiresAtMs).toISOString() } }),
        },
      },
    };
  }
  return { recipePrinterEntitlements: { mapValue: { fields } } };
}

/** What the server's routes (card export, print pass, cookbook download)
    read: the account's mirror through `activeEntitlements`. */
async function serverEntitlements(c: Combination): Promise<string[]> {
  const fields = firestoreFields(mirrorOf(c));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const legacy = /\/documents\/users\//.test(url);
      const holds = (c.profile === "legacy") === legacy;
      return holds
        ? new Response(JSON.stringify({ fields }), { status: 200 })
        : new Response("{}", { status: 404 });
    }),
  );
  return (await activeEntitlements("uid-1", "token", NOW)).ent;
}

// ---------------------------------------------------------------------------
// The expected answers, from the table.

/** Whether an entitlement counts. RevenueCat treats one with no end date as
    lifetime; the mirror (server and browser fallback) only trusts that for
    the retired single themes. A real lifetime plan grant never reaches the
    mirror without an end: CookPilot's webhook writes a promotional one with a
    far-future end, so it counts everywhere (Amelia, 2026-12-19: "count
    everywhere"). A plan with no end that isn't promotional is an upstream
    error the webhook stores as inactive, which is the `no_end` mirror case. */
function counts(held: Held, source: "live" | "mirror"): boolean {
  if (held === "live") return true;
  if (held === "no_end") return source === "live";
  return false;
}

function expectedPlan(c: Combination, source: "live" | "mirror"): PlanId {
  if (counts(c.studio, source)) return "studio";
  if (counts(c.pro, source)) return "pro";
  return "free";
}

function expectedCan(c: Combination, source: "live" | "mirror", gate: (typeof GATES)[number], place: PlaceName): boolean {
  if (gate.needs === null) return true;
  if (PLAN_GIVES[expectedPlan(c, source)].includes(gate.needs)) return true;
  if (c.ownsTheme && gate.feature.kind === "theme" && gate.feature.template === OWNED_THEME) return true;
  return PLACE_GIVES[place].includes(gate.needs);
}

// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "recipeprinter-test");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the access contract: every ownership combination × every gate × every place", () => {
  test("the inputs are the full product (none left out by hand)", () => {
    // 4 Pro states × (1 + 3 Studio states × 2 products) × theme or not × 2 profiles.
    expect(combinations()).toHaveLength(4 * (1 + 3 * 2) * 2 * 2);
  });

  test.each(combinations().map((c) => [label(c), c] as const))("%s", async (_name, c) => {
    const live = liveCustomerInfo(c);
    const fallback = synthesizeCustomerInfoFromMirror(mirrorOf(c), NOW);
    const browserLive = ownershipFromCustomerInfo(live);
    const browserFallback = ownershipFromCustomerInfo(fallback);
    const server = ownershipFromEntitlementIds(await serverEntitlements(c));

    for (const gate of GATES) {
      for (const place of Object.keys(PLACES) as PlaceName[]) {
        const where = `${gate.name} on ${place}`;
        expect(canUse(browserLive, gate.feature, PLACES[place]), `browser, ${where}`).toBe(expectedCan(c, "live", gate, place));
        expect(canUse(browserFallback, gate.feature, PLACES[place]), `browser fallback, ${where}`).toBe(expectedCan(c, "mirror", gate, place));
        // The contract itself: the server never answers differently from the
        // browser reading the same mirror.
        expect(canUse(server, gate.feature, PLACES[place]), `server, ${where}`).toBe(canUse(browserFallback, gate.feature, PLACES[place]));
      }
    }

    for (const [source, info] of [["live", live], ["mirror", fallback]] as const) {
      const plan = expectedPlan(c, source);
      const owned = ownershipFromCustomerInfo(info);
      expect(planOf(owned), `${source} plan`).toBe(plan);
      expect(hasProEntitlement(info), `${source} hasProEntitlement`).toBe(plan !== "free");
      expect(hasStudioEntitlement(info), `${source} hasStudioEntitlement`).toBe(plan === "studio");
      // What the print page and the export pass as "this account downloads
      // every book" is Studio's book_download, wherever the book is.
      expect(hasStudioEntitlement(info), `${source} downloads every book`).toBe(canUse(owned, { kind: "book_download" }, PLACES.preview));
      // The Studio welcome's "included": the account or the place gives a
      // download.
      for (const place of Object.keys(PLACES) as PlaceName[]) {
        const p = PLACES[place];
        const included = owned.plans.has("studio") || (p.kind === "book" && p.bought);
        expect(included, `${source} Studio welcome on ${place}`).toBe(canUse(owned, { kind: "book_download" }, p));
      }
    }
    expect(planOf(server), "server plan").toBe(expectedPlan(c, "mirror"));
  });
});

describe("when the page fetches access again", () => {
  test.each(combinations().filter((c) => c.profile === "namespaced").map((c) => [label(c), c] as const))("%s", (_name, c) => {
    // The first plan entitlement RevenueCat listed with an end date, whether
    // or not that date has passed: the page refetches at that moment.
    const ends = (["pro", "studio"] as const)
      .map((plan) => (c[plan] === "absent" ? null : expiresAtMs(c[plan])))
      .filter((ms): ms is number => ms !== null);
    expect(proEntitlementEndsAt(liveCustomerInfo(c))?.getTime() ?? null).toBe(ends.length ? Math.min(...ends) : null);
  });
});
