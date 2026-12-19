import { describe, expect, it } from "vitest";
import { studioAddonStatus, type PlanEntitlementSnapshot } from "@/lib/studioAddon";

/* Amelia, 2026-12-18: Studio as a $5 a month add-on, only for paying Pro
   Annual subscribers, cancelled when Pro ends. A year of Studio is a switch to
   Studio Annual instead. Every holding an account can have, and what each may
   do: buy the add-on, already have it, or neither. */
const NOW = Date.parse("2026-12-18T15:00:00Z");
const LATER = NOW + 86_400_000 * 200;
const EARLIER = NOW - 1;

const pro = (productIdentifier: string, store = "rc_billing", expiresAtMs: number | null = LATER): PlanEntitlementSnapshot => ({
  productIdentifier,
  store,
  expiresAtMs,
});

const ROWS: { name: string; pro?: PlanEntitlementSnapshot; studio?: PlanEntitlementSnapshot; status: string }[] = [
  { name: "paying Pro Annual, no Studio: may add it", pro: pro("pro_annual"), status: "eligible" },
  { name: "paying Pro Annual who has cancelled but still has time left: may add it", pro: pro("pro_annual"), status: "eligible" },
  { name: "Pro Annual with the add-on: has it", pro: pro("pro_annual"), studio: pro("studio_addon_monthly"), status: "has_addon" },
  { name: "Pro Monthly: switches plan instead", pro: pro("pro_monthly"), status: "not_eligible" },
  { name: "Black Friday Pro Monthly: switches plan instead", pro: pro("pro_monthly_bf"), status: "not_eligible" },
  { name: "a gifted or promotional year of Pro: not a subscriber", pro: pro("rc_promo_pro_yearly", "promotional"), status: "not_eligible" },
  { name: "a partner's lifetime Pro: not a subscriber", pro: pro("rc_promo_pro_lifetime", "promotional", null), status: "not_eligible" },
  { name: "Pro Annual that has ended", pro: pro("pro_annual", "rc_billing", EARLIER), status: "not_eligible" },
  { name: "full Studio Monthly: already has Studio", pro: pro("studio_monthly"), studio: pro("studio_monthly"), status: "not_eligible" },
  { name: "Pro Annual and a gifted Studio: already has Studio", pro: pro("pro_annual"), studio: pro("rc_promo_studio", "promotional"), status: "not_eligible" },
  { name: "no plan at all", status: "not_eligible" },
  { name: "the add-on left behind after Pro ended: still has it until it runs out", studio: pro("studio_addon_monthly"), status: "has_addon" },
];

describe("studioAddonStatus", () => {
  it.each(ROWS)("$name", ({ pro: proHeld, studio, status }) => {
    expect(studioAddonStatus({ pro: proHeld ?? null, studio: studio ?? null, nowMs: NOW })).toBe(status);
  });

  it("an add-on that has run out is gone, and a Pro Annual member may add it again", () => {
    expect(
      studioAddonStatus({ pro: pro("pro_annual"), studio: pro("studio_addon_monthly", "rc_billing", EARLIER), nowMs: NOW }),
    ).toBe("eligible");
  });
});
