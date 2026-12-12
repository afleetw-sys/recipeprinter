import { describe, expect, test } from "vitest";
import { cookbookOfferFor, isFirstCookbookDiscountEligible } from "./cookbookProduct";

describe("isFirstCookbookDiscountEligible", () => {
  test("a Pro subscriber who has never had a cookbook grant is eligible", () => {
    expect(
      isFirstCookbookDiscountEligible({ hasPro: true, firstCookbookGrantedAt: null }),
    ).toBe(true);
  });

  test("a Pro subscriber who already has a cookbook grant is not eligible", () => {
    expect(
      isFirstCookbookDiscountEligible({ hasPro: true, firstCookbookGrantedAt: Date.now() }),
    ).toBe(false);
  });

  test("a non-Pro user is never eligible, even with no prior grant", () => {
    expect(
      isFirstCookbookDiscountEligible({ hasPro: false, firstCookbookGrantedAt: null }),
    ).toBe(false);
  });

  test("a non-Pro user with a prior grant is not eligible either", () => {
    expect(
      isFirstCookbookDiscountEligible({ hasPro: false, firstCookbookGrantedAt: Date.now() }),
    ).toBe(false);
  });

  test("eligibility flips to false the instant firstCookbookGrantedAt moves off null — the exact transition the same-session optimistic update relies on", () => {
    const beforeGrant = isFirstCookbookDiscountEligible({ hasPro: true, firstCookbookGrantedAt: null });
    const afterGrant = isFirstCookbookDiscountEligible({ hasPro: true, firstCookbookGrantedAt: Date.now() });
    expect(beforeGrant).toBe(true);
    expect(afterGrant).toBe(false);
  });
});

/* With Studio on sale, Pro's 20% off a first cookbook is gone (its copy went
   with Studio's launch, 2026-12-11), but a Pro member buying a book started
   before Studio was still charged the Pro price (found 2026-12-12). Every
   way a Pro member could have qualified now pays the book's own price. */
describe("cookbookOfferFor once Studio is live", () => {
  test.each([
    { hasPro: true, firstCookbookGrantedAt: null },
    { hasPro: true, firstCookbookGrantedAt: 0 },
    { hasPro: false, firstCookbookGrantedAt: null },
  ])("no Pro discount (Pro $hasPro, first book $firstCookbookGrantedAt)", ({ hasPro, firstCookbookGrantedAt }) => {
    const offer = cookbookOfferFor({ hasPro, proBeforeSale: false, firstCookbookGrantedAt, saleLive: false, studioLive: true });
    expect(offer.discount).toBeNull();
    expect(offer.price).toBe(offer.fullPrice);
  });
});
