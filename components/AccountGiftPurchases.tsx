"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRightIcon, ICON_SIZE } from "@/components/icons";
import { myGifts, type BoughtGift } from "@/lib/gift";
import { GiftCardDesign } from "@/components/gift/GiftCardDesign";
import { giftCardFace } from "@/lib/giftCard";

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
    // `#purchased-gifts`: /gift's "See purchased gifts" lands here.
    <div id="purchased-gifts" className="mt-cp-5 scroll-mt-24">
      {/* The link sits beside the title, not in the table (Amelia, 2026-12-01). */}
      <div className="mb-cp-2 flex items-baseline justify-between gap-cp-3">
        <h3 className="text-cp-body font-extrabold text-ink">Purchased gifts</h3>
        {gifts && gifts.length > 0 && (
          <Link
            href="/gift#your-gifts"
            className="inline-flex shrink-0 items-center gap-cp-1 text-cp-small font-bold text-ink underline-offset-2 hover:underline"
          >
            See all
            <ArrowRightIcon size={ICON_SIZE.sm} />
          </Link>
        )}
      </div>
      <div className="rounded-xl border border-line bg-card">
        {failed ? (
          <p className="p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">We couldn&rsquo;t load your gifts. Try again in a moment.</p>
        ) : gifts === null ? (
          <p className="p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">Loading…</p>
        ) : gifts.length === 0 ? (
          // Not a bare "none yet": the gift itself, and why someone would
          // love it (Amelia, 2026-12-02).
          <div className="flex flex-col gap-cp-4 p-cp-4 sm:flex-row sm:items-center sm:p-cp-5">
            <div className="w-44 shrink-0 self-center sm:self-auto">
              <GiftCardDesign
                className="rp-gift-preview"
                face={giftCardFace({ kind: "cookbook", code: null, toName: "Mom", fromName: null, design: "classic" })}
              />
            </div>
            <div className="min-w-0">
              <p className="text-cp-body font-bold text-ink">Know someone who loves to cook?</p>
              <p className="mt-cp-1 text-cp-small text-ink-soft">
                Give them a printed cookbook of their own recipes, or a year of Pro. You get a gift card to print or text right away.
              </p>
              <Link href="/gift" className="btn btn-secondary btn-compact mt-cp-3">
                Gift RecipePrinter
              </Link>
            </div>
          </div>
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
