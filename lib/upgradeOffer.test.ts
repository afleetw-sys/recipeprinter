import { describe, expect, it } from "vitest";
import type { PlanId, Place } from "@/lib/access/plans";
import { headerUpgradeShown, paywallOffer, plansOnOffer, upgradeOfferFor } from "@/lib/upgradeOffer";

const PLANS: PlanId[] = ["free", "pro", "studio"];
const BOUGHT: Place = { kind: "book", bought: true };
const PREVIEW: Place = { kind: "book", bought: false };
const CARDS: Place = { kind: "cards" };

describe("headerUpgradeShown", () => {
  it("never shows inside a book the customer has bought, whatever their plan", () => {
    for (const plan of PLANS) {
      expect(headerUpgradeShown(plan, BOUGHT), plan).toBe(false);
      expect(headerUpgradeShown(plan, { ...BOUGHT, grandfathered: true }), plan).toBe(false);
    }
  });

  it("still shows where there is something to buy", () => {
    expect(headerUpgradeShown("free", CARDS)).toBe(true);
    expect(headerUpgradeShown("free", PREVIEW)).toBe(true);
    expect(headerUpgradeShown("pro", PREVIEW)).toBe(true);
    expect(headerUpgradeShown("pro", CARDS)).toBe(false);
    expect(headerUpgradeShown("studio", PREVIEW)).toBe(false);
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
      const offer = upgradeOfferFor(trigger, "free");
      if (!offer) continue;
      const plan = plansOnOffer(offer);
      expect(plan === "both" ? offer.plans.length > 1 : offer.plans.includes(plan), trigger).toBe(true);
    }
  });
});

// `paywall_viewed` carries this so the Studio and Pro funnels each start from
// the paywalls that showed their plan (scripts/pricing-report.mjs).
describe("paywallOffer", () => {
  it("puts every paywall in the funnel of each plan it can sell, opening on one of them", () => {
    const triggers = ["topbar_button", "topbar_button_cookbook", "account_menu", "theme", "import_limit", "cookbook_design", "print_button"];
    for (const current of ["free", "pro"] as const) {
      for (const trigger of triggers) {
        for (const inCookbook of [false, true]) {
          const offer = upgradeOfferFor(trigger, current, inCookbook);
          if (!offer) continue;
          const { offered, start } = paywallOffer(offer);
          const label = `${current} ${trigger} ${inCookbook ? "in a book" : ""}`;
          expect(offer.plans.includes(start), label).toBe(true);
          for (const plan of ["pro", "studio"] as const) {
            const inFunnel = offered === plan || offered === "both";
            expect(inFunnel, `${label}: ${plan}`).toBe(offer.plans.includes(plan));
          }
        }
      }
    }
    // A Pro member is only ever sold Studio, so never counts in Pro's funnel.
    expect(paywallOffer(upgradeOfferFor("topbar_button", "pro")!)).toEqual({ offered: "studio", start: "studio" });
    expect(paywallOffer(upgradeOfferFor("topbar_button", "free")!)).toEqual({ offered: "both", start: "pro" });
  });
});
