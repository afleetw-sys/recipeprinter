import { describe, expect, test } from "vitest";
import { cookbookOfferFor } from "./cookbookProduct";

/* With Studio on sale, Pro's 20% off a first cookbook is gone (its copy went
   with Studio's launch, 2026-12-11), but a Pro member buying a book started
   before Studio was still charged the Pro price (found 2026-12-12). Every
   way a Pro member could have qualified now pays the book's own price. */
describe("cookbookOfferFor", () => {
  test.each([
    { hasPro: true, firstCookbookGrantedAt: null },
    { hasPro: true, firstCookbookGrantedAt: 0 },
    { hasPro: false, firstCookbookGrantedAt: null },
  ])("no Pro discount (Pro $hasPro, first book $firstCookbookGrantedAt)", ({ hasPro, firstCookbookGrantedAt }) => {
    const offer = cookbookOfferFor({ hasPro, proBeforeSale: false, firstCookbookGrantedAt, saleLive: false });
    expect(offer.discount).toBeNull();
    expect(offer.price).toBe(offer.fullPrice);
  });
});
