"use client";

import { useVisitorPrices } from "@/lib/visitorCurrency";
import { STUDIO_MONTHLY_PROMISE, STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";

/**
 * What a cookbook costs once Studio is live, where the per-book price used to
 * be (the cookbook welcome, Make a cookbook, the homepage's Cookbook tab):
 * free to make and preview, Studio to download, with monthly's promise. Shown
 * before anyone upgrades, so the promise is a reason to say yes. In the
 * visitor's currency like every other price. Draft words, for staging review.
 */
export function StudioCookbookPrice({ variant = "box" }: { variant?: "box" | "line" }) {
  const { label: local } = useVisitorPrices();
  const monthly = local(STUDIO_PRICE_FALLBACKS.monthly);
  if (variant === "line") {
    return (
      <>
        <b className="font-semibold text-ink">Free to make and preview.</b>{" "}
        <span>Download it with Studio, {monthly} a month.</span>
      </>
    );
  }
  return (
    <>
      <p className="cookbook-tour__amount">
        {monthly} <span className="cookbook-tour__per">a month with Studio, to download</span>
      </p>
      <p>Free to make and preview, with as many recipes as you like. {STUDIO_MONTHLY_PROMISE}</p>
    </>
  );
}
