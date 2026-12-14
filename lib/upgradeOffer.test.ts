import { describe, expect, it } from "vitest";
import type { PlanId, Place } from "@/lib/access/plans";
import { headerUpgradeShown } from "@/lib/upgradeOffer";

const PLANS: PlanId[] = ["free", "pro", "studio"];
const BOUGHT: Place = { kind: "book", bought: true };
const PREVIEW: Place = { kind: "book", bought: false };
const CARDS: Place = { kind: "cards" };

describe("headerUpgradeShown", () => {
  it("never shows inside a book the customer has bought, whatever their plan", () => {
    for (const plan of PLANS) {
      expect(headerUpgradeShown(plan, BOUGHT, plan !== "free", true), plan).toBe(false);
      expect(headerUpgradeShown(plan, { ...BOUGHT, grandfathered: true }, plan !== "free", true), plan).toBe(false);
    }
  });

  it("still shows where there is something to buy", () => {
    expect(headerUpgradeShown("free", CARDS, false, true)).toBe(true);
    expect(headerUpgradeShown("free", PREVIEW, false, true)).toBe(true);
    expect(headerUpgradeShown("pro", PREVIEW, true, true)).toBe(true);
    expect(headerUpgradeShown("pro", CARDS, true, true)).toBe(false);
    expect(headerUpgradeShown("studio", PREVIEW, true, true)).toBe(false);
  });
});
