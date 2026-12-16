"use client";

import { useEffect, useState } from "react";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import { STUDIO_MONTHLY_PROMISE, STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";

/**
 * What a cookbook costs once Studio is live, where the per-book price used to
 * be (the cookbook welcome, Make a cookbook, the homepage's Cookbook tab):
 * Studio, the full cookbook designer, and its price. In the visitor's
 * currency like every other price.
 *
 * Studio leads. The homepage's line under Start a cookbook promises no
 * preview of the cook's own book: how far one goes before Studio depends on
 * the import allowance (Amelia, 2026-12-11). The box gives monthly's promise; the welcome's last step
 * (`short`) is just the price, under its own description of Studio.
 *
 * Someone who already has Studio sees what's included instead, never a price
 * or a pitch. While a signed-in cook's plan is still being read, the box
 * waits rather than flash a price at a member.
 */
export function StudioCookbookPrice({
  variant = "box",
  cancelAnytime = false,
}: {
  variant?: "box" | "short" | "line";
  /** `line` only: ends the price with "Cancel anytime." Never to a member. */
  cancelAnytime?: boolean;
}) {
  const { label: local } = useVisitorPrices();
  const owns = useOwnsStudio();
  const monthly = local(STUDIO_PRICE_FALLBACKS.monthly);
  if (owns === null) return null;
  if (variant === "line") {
    return owns ? (
      <>
        <b className="font-semibold text-ink">Included in your Studio plan.</b>{" "}
        <span>Design it and download it whenever you&rsquo;re ready.</span>
      </>
    ) : (
      <span>
        Full cookbook design and PDF downloads with Studio, {monthly}/month.{cancelAnytime && " Cancel anytime."}
      </span>
    );
  }
  if (owns) {
    return (
      <>
        <p className="cookbook-tour__amount">Included in your Studio plan</p>
        {variant === "box" && (
          <p>Add as many recipes as you like, design every page, and download it whenever you&rsquo;re ready.</p>
        )}
      </>
    );
  }
  return (
    <>
      <p className="cookbook-tour__amount">
        {monthly} <span className="cookbook-tour__per">a month for Studio</span>
      </p>
      {variant === "box" && (
        <p>The full cookbook designer, with print-ready downloads. {STUDIO_MONTHLY_PROMISE}</p>
      )}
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
