"use client";

import { useEffect, useState } from "react";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import { STUDIO_MONTHLY_PROMISE, STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";

/**
 * What a cookbook costs once Studio is live, where the per-book price used to
 * be (the cookbook welcome, Make a cookbook, the homepage's Cookbook tab):
 * free to make and preview, Studio to download, with monthly's promise. Shown
 * before anyone upgrades, so the promise is a reason to say yes. In the
 * visitor's currency like every other price.
 *
 * Someone who already has Studio sees what's included instead, never a price
 * or a pitch. While a signed-in cook's plan is still being read, the box
 * waits rather than flash a price at a member. Draft words, for staging review.
 */
export function StudioCookbookPrice({ variant = "box" }: { variant?: "box" | "line" | "plan" }) {
  const { label: local } = useVisitorPrices();
  const owns = useOwnsStudio();
  const monthly = local(STUDIO_PRICE_FALLBACKS.monthly);
  if (owns === null) return null;
  if (variant === "plan") {
    // Add more recipes' cookbook card (components/print/AddMoreChoiceDialog.tsx).
    return owns ? (
      <>
        <p className="add-more-plan__amount">
          Included <span className="add-more-plan__per">in your Studio plan</span>
        </p>
        <p className="add-more-plan__note">Make it, design it and download it whenever you&rsquo;re ready.</p>
      </>
    ) : (
      <>
        <p className="add-more-plan__amount">
          {monthly} <span className="add-more-plan__per">a month with Studio, to download</span>
        </p>
        <p className="add-more-plan__note">Free to make and preview, with as many recipes as you like. {STUDIO_MONTHLY_PROMISE}</p>
      </>
    );
  }
  if (variant === "line") {
    return owns ? (
      <>
        <b className="font-semibold text-ink">Included in your Studio plan.</b>{" "}
        <span>Make it, design it and download it whenever you&rsquo;re ready.</span>
      </>
    ) : (
      <>
        <b className="font-semibold text-ink">Free to make and preview.</b>{" "}
        <span>Download it with Studio, {monthly} a month.</span>
      </>
    );
  }
  return owns ? (
    <>
      <p className="cookbook-tour__amount">Included in your Studio plan</p>
      <p>Add as many recipes as you like, design every page, and download it whenever you&rsquo;re ready.</p>
    </>
  ) : (
    <>
      <p className="cookbook-tour__amount">
        {monthly} <span className="cookbook-tour__per">a month with Studio, to download</span>
      </p>
      <p>Free to make and preview, with as many recipes as you like. {STUDIO_MONTHLY_PROMISE}</p>
    </>
  );
}

/** true / false once known; null while a signed-in cook's plan is read. */
function useOwnsStudio(): boolean | null {
  // Null on the server and the first paint too, so hydration matches.
  const [owns, setOwns] = useState<boolean | null>(null);
  useEffect(() => {
    if (!readCookPilotWasSignedIn()) {
      setOwns(false);
      return;
    }
    let alive = true;
    import("@/lib/cookbookDiscountCheck")
      .then(({ checkOwnsStudio }) => checkOwnsStudio())
      .catch(() => false)
      .then((result) => {
        if (alive) setOwns(result);
      });
    return () => {
      alive = false;
    };
  }, []);
  return owns;
}
