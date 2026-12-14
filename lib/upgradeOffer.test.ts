import { describe, expect, it } from "vitest";
import type { PlanId, Place } from "@/lib/access/plans";
import { headerUpgradeShown, plansOnOffer, upgradeOfferFor } from "@/lib/upgradeOffer";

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

// `pro_plan_selected` reports which plans the paywall was showing, so the
// pricing report can tell a period picked beside both plans from one picked
// with a single plan on screen.
describe("plansOnOffer", () => {
  it("is both when the paywall shows both plans, otherwise the one it shows", () => {
    expect(plansOnOffer({ plans: ["pro", "studio"], start: "studio" })).toBe("both");
    expect(plansOnOffer({ plans: ["pro", "studio"], start: "pro" })).toBe("both");
    expect(plansOnOffer({ plans: ["pro"], start: "pro" })).toBe("pro");
    expect(plansOnOffer({ plans: ["studio"], start: "studio" })).toBe("studio");
    // Whatever a real offer is, the answer names a plan it shows.
    for (const trigger of ["topbar_button", "topbar_button_cookbook", "theme", "import_limit", "cookbook_design"]) {
      const offer = upgradeOfferFor(trigger, "free", true);
      if (!offer) continue;
      const plan = plansOnOffer(offer);
      expect(plan === "both" ? offer.plans.length > 1 : offer.plans.includes(plan), trigger).toBe(true);
    }
  });
});
