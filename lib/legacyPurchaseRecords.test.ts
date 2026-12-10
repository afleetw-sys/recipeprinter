import { afterEach, describe, expect, it, vi } from "vitest";
import { PREMIUM_TEMPLATE_ENTITLEMENTS } from "@/lib/premiumTemplates";
import { PLAN_ENTITLEMENTS } from "@/lib/access/plans";

/**
 * A purchase recorded only in the pre-namespace profile (`users/{uid}`) still
 * counts, in the browser and on the server.
 *
 * The RevenueCat webhook used to mirror entitlements onto `users/{uid}`; it now
 * writes `products/recipePrinter/users/{uid}`. The production audit on
 * 2026-12-09 found 2 accounts whose `recipePrinterEntitlements` exist ONLY in
 * the old profile. Amelia chose to keep that compatibility rather than migrate
 * (docs/engineering-roadmap.md, "Retained on purpose"), and asked for those
 * accounts to stand in the entitlement regression tests before pricing
 * changes: a new plan, or a change to how entitlements are read, must not drop
 * them. On the server this mirror is the only source (card export, the
 * cookbook PDF and the print pass have no RevenueCat call), so losing the
 * old-profile read there takes away what they paid for outright.
 *
 * Every mirrored entitlement is checked, so a plan added later is covered.
 * The shapes are synthetic: no customer data is in this file.
 */

const NOW = Date.parse("2026-12-09T12:00:00Z");
const EXPIRES = "2027-12-09T00:00:00Z";
const ENTITLEMENTS = [...new Set([...Object.values(PREMIUM_TEMPLATE_ENTITLEMENTS), ...PLAN_ENTITLEMENTS])];

/** Is the namespaced profile there at all? Both happen: an account that has
    since saved settings has one without the entitlements field. */
const NAMESPACED = ["missing", "present without entitlements"] as const;

describe("the server's entitlement read (lib/server/printPass)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(NAMESPACED.flatMap((namespaced) => ENTITLEMENTS.map((id) => [namespaced, id] as const)))(
    "namespaced profile %s: %s held only in users/{uid} is active",
    async (namespaced, id) => {
      vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "test-project");
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (url.includes("/documents/products/recipePrinter/users/")) {
            return namespaced === "missing"
              ? new Response("{}", { status: 404 })
              : Response.json({ fields: { recipePrinterRevenueCatSyncedAt: { timestampValue: "2026-12-01T00:00:00Z" } } });
          }
          if (url.includes("/documents/users/")) {
            return Response.json({
              fields: {
                recipePrinterEntitlements: {
                  mapValue: {
                    fields: {
                      [id]: { mapValue: { fields: { active: { booleanValue: true }, expiresAt: { timestampValue: EXPIRES } } } },
                    },
                  },
                },
              },
            });
          }
          return new Response("{}", { status: 404 });
        }),
      );
      const { activeEntitlements } = await import("@/lib/server/printPass");
      const { ent } = await activeEntitlements("legacy-only-uid", "id-token", NOW);
      expect(ent).toContain(id);
    },
  );
});

describe("the browser's entitlement read (lib/recipePrinterUserProfile, then the fallback)", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("firebase/firestore");
    vi.doUnmock("@/lib/firebase/db");
  });

  it.each(NAMESPACED.flatMap((namespaced) => ENTITLEMENTS.map((id) => [namespaced, id] as const)))(
    "namespaced profile %s: %s held only in users/{uid} grants access when RevenueCat can't answer",
    async (namespaced, id) => {
      const legacy = {
        recipePrinterEntitlements: { [id]: { active: true, expiresAt: { toMillis: () => Date.parse(EXPIRES) } } },
        recipePrinterRevenueCatSyncedAt: { toMillis: () => NOW - 60_000 },
      };
      vi.doMock("@/lib/firebase/db", () => ({ getDb: () => ({}) }));
      vi.doMock("firebase/firestore", () => ({
        doc: (_db: unknown, ...path: string[]) => path.join("/"),
        getDoc: async (path: string) => {
          if (path.startsWith("users/")) return { data: () => legacy };
          return { data: () => (namespaced === "missing" ? undefined : { someSetting: true }) };
        },
      }));
      const { loadRecipePrinterUserProfile } = await import("@/lib/recipePrinterUserProfile");
      const { resolveEffectiveCustomerInfo } = await import("@/lib/proAccessFallback");

      const profile = await loadRecipePrinterUserProfile("legacy-only-uid");
      expect(profile.mirroredEntitlements[id]?.active, `${id} is read from users/{uid}`).toBe(true);

      const effective = resolveEffectiveCustomerInfo({
        liveCustomerInfo: null,
        liveStatus: "error",
        liveLastVerifiedAtMs: null,
        mirroredEntitlements: profile.mirroredEntitlements,
        mirrorSyncedAtMs: profile.syncedAtMs,
        nowMs: NOW,
      });
      expect(effective.source).toBe("mirror-fallback");
      expect(Object.keys(effective.customerInfo?.entitlements.active ?? {})).toContain(id);
    },
  );
});
