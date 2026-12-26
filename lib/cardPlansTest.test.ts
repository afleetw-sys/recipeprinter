// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { CARD_PLANS_KEY, cardPlansPresentation, comparesCardPlans, resetCardPlansForTest } from "@/lib/cardPlansTest";
import { upgradeOfferFor } from "@/lib/upgradeOffer";

beforeEach(() => {
  localStorage.clear();
  resetCardPlansForTest();
});

describe("which way a browser sees the plans", () => {
  test("off, everyone gets Pro first and nothing is stored, whatever was given before", () => {
    localStorage.setItem(CARD_PLANS_KEY, "side_by_side");
    expect(cardPlansPresentation(false, () => 0.9)).toBe("pro_first");
    localStorage.clear();
    cardPlansPresentation(false, () => 0.9);
    expect(localStorage.length).toBe(0);
  });

  test("on, half get each, and a browser keeps the one it got", () => {
    for (const [roll, given] of [[0, "pro_first"], [0.499, "pro_first"], [0.5, "side_by_side"], [0.999, "side_by_side"]] as const) {
      localStorage.clear();
      resetCardPlansForTest();
      expect(cardPlansPresentation(true, () => roll)).toBe(given);
      // A reload: only what was stored is left.
      resetCardPlansForTest();
      expect(cardPlansPresentation(true, () => 1 - roll)).toBe(given);
    }
  });

  test("anything unreadable is given one again, and a browser that stores nothing keeps it for the page", () => {
    localStorage.setItem(CARD_PLANS_KEY, "both");
    expect(cardPlansPresentation(true, () => 0.9)).toBe("side_by_side");
    resetCardPlansForTest();
    localStorage.clear();
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(cardPlansPresentation(true, () => 0)).toBe("pro_first");
    expect(cardPlansPresentation(true, () => 0.9)).toBe("pro_first");
    blocked.mockRestore();
  });
});

test("only a stopped print on recipe cards, for someone both plans can be sold to", () => {
  const compared = (trigger: string, plan: "free" | "pro" = "free", inBook = false) => {
    const offer = upgradeOfferFor(trigger, plan, inBook);
    return offer !== null && comparesCardPlans(trigger, offer);
  };
  for (const trigger of ["print_button", "download_button", "customize_banner", "remove_branding"]) {
    expect(compared(trigger), trigger).toBe(true);
    expect(compared(trigger, "free", true), `${trigger} in a cookbook`).toBe(false);
    expect(compared(trigger, "pro"), `${trigger} on Pro`).toBe(false);
  }
  for (const trigger of ["topbar_button", "add_more_recipes", "import_limit", "image_import_limit", "multi_recipe_found", "studio_download", "studio_cover"]) {
    expect(compared(trigger), trigger).toBe(false);
  }
});
