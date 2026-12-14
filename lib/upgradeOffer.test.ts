import { describe, expect, it } from "vitest";
import { plansOnOffer, upgradeOfferFor } from "@/lib/upgradeOffer";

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
