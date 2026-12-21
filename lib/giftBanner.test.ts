import { describe, expect, it } from "vitest";
import { giftBannerOffPath } from "@/lib/giftBanner";

describe("where the gift strip never shows", () => {
  it("stays off a Collect recipes link, and only there", () => {
    expect(giftBannerOffPath("/c/rSXx8oPVxb-yT-7C4r6Ing")).toBe(true);
    expect(giftBannerOffPath("/c")).toBe(true);
    expect(giftBannerOffPath("/cookbook")).toBe(false);
    expect(giftBannerOffPath("/collect-family-recipes")).toBe(false);
  });
});
