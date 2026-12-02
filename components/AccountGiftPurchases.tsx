"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRightIcon, ICON_SIZE } from "@/components/icons";
import { myGifts, type BoughtGift } from "@/lib/gift";

function boughtOn(ms: number): string {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(ms);
}

const STATUS: Record<BoughtGift["status"], string> = {
  unredeemed: "Not redeemed yet",
  redeemed: "Redeemed",
  void: "Refunded",
};

/**
 * The gifts this account has bought, under Cookbooks in Settings' Purchases
 * (Amelia, 2026-12-01: a gift is a purchase, so it is listed with the rest).
 * A record like the cookbooks above it: what, for whom, the day, whether it
 * was redeemed. The card itself is downloaded again on /gift, so the list
 * ends in one link there rather than repeating the card actions.
 */
export function AccountGiftPurchases({ uid }: { uid: string }) {
  const [gifts, setGifts] = useState<BoughtGift[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    myGifts()
      .then((list) => {
        if (alive) setGifts([...list].sort((a, b) => b.purchasedAtMs - a.purchasedAtMs));
      })
      .catch((error) => {
        console.warn("RecipePrinter: could not load your gifts", error);
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [uid]);

  return (
    <div className="mt-cp-5">
      {/* The link sits beside the title, not in the table (Amelia, 2026-12-01). */}
      <div className="mb-cp-2 flex items-baseline justify-between gap-cp-3">
        <h3 className="text-cp-body font-extrabold text-ink">Gifts</h3>
        <Link
          href={gifts && gifts.length > 0 ? "/gift#your-gifts" : "/gift"}
          className="inline-flex shrink-0 items-center gap-cp-1 text-cp-small font-bold text-ink underline-offset-2 hover:underline"
        >
          {gifts && gifts.length > 0 ? "See your gift cards" : "Gift RecipePrinter"}
          <ArrowRightIcon size={ICON_SIZE.sm} />
        </Link>
      </div>
      <div className="rounded-xl border border-line bg-card">
        {failed ? (
          <p className="p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">We couldn&rsquo;t load your gifts. Try again in a moment.</p>
        ) : gifts === null ? (
          <p className="p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">Loading…</p>
        ) : gifts.length === 0 ? (
          <p className="p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">
            No gifts bought yet. Each gift you buy is listed here.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--cp-line)]">
            {gifts.map((gift) => (
              <li
                key={gift.code}
                className="flex items-baseline justify-between gap-cp-3 px-cp-4 py-cp-3 sm:px-cp-5"
              >
                <span className="min-w-0">
                  <span className="block truncate text-cp-small font-bold text-ink">
                    {gift.kind === "cookbook" ? "A cookbook" : "A year of Pro"}
                    {gift.toName ? ` for ${gift.toName}` : ""}
                  </span>
                  <span className="block text-cp-caption text-ink-soft">{STATUS[gift.status]}</span>
                </span>
                <span className="shrink-0 text-cp-caption text-ink-soft">Bought {boughtOn(gift.purchasedAtMs)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
