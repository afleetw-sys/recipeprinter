// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PromoBanner } from "@/components/seo/PromoBanner";
import { rememberDiscountCodeFromUrl, rememberedDiscountCode } from "@/lib/discountCode";
import type { Promo } from "@/lib/promos";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const promo = (endsAt: string): Promo => ({
  id: "test-promo",
  enabled: true,
  slugs: ["paprika-to-cookbook"],
  text: "Use code FROMPAPRIKA for 25% off.",
  linkPhrase: "FROMPAPRIKA",
  code: "FROMPAPRIKA",
  endsAt,
});

describe("A landing page's promo code reaches checkout", () => {
  // A cook read the Paprika page's banner, went on to make a book without
  // tapping the code, and at checkout had to go back looking for it
  // (2026-12-10). Seeing the offer is enough: checkout opens with it applied.
  it("is remembered on sight, never over a link's code, and not once it has ended", () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const past = new Date(Date.now() - 86_400_000).toISOString();

    render(<PromoBanner promo={promo(future)} />);
    expect(rememberedDiscountCode()).toBe("FROMPAPRIKA");
    cleanup();
    window.localStorage.clear();

    // A partner's link code is the one they came for.
    rememberDiscountCodeFromUrl("?code=PARTNER10");
    render(<PromoBanner promo={promo(future)} />);
    expect(rememberedDiscountCode()).toBe("PARTNER10");
    cleanup();
    window.localStorage.clear();

    // A page cached just before the end mustn't carry a dead code to checkout.
    render(<PromoBanner promo={promo(past)} />);
    expect(rememberedDiscountCode()).toBeNull();
  });
});
