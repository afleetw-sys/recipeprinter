"use client";

import { useEffect, useState } from "react";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { availableGifts, type AvailableGift } from "@/lib/gift";

function redeemedOn(ms: number | null): string | null {
  return ms === null
    ? null
    : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(ms);
}

/**
 * Cookbook gifts this account has redeemed but not yet put on a book, under
 * the plan in Settings' Purchases (Amelia, 2026-12-02). A cookbook gift is a
 * credit until a book uses it at checkout; then it leaves this list and the
 * book is under Cookbooks, "Gifted". A gifted year of Pro starts the day it's
 * redeemed, so it's the plan above, never waiting here.
 *
 * Only shown when there's one to use. A gift isn't tied to anyone until it's
 * redeemed (we never ask for the recipient's email), so an unredeemed one
 * can't be listed.
 */
export function AccountAvailableGifts({ uid }: { uid: string }) {
  const [gifts, setGifts] = useState<AvailableGift[]>([]);

  useEffect(() => {
    let alive = true;
    availableGifts()
      .then((list) => {
        if (alive) setGifts(list);
      })
      .catch((error) => {
        // Nothing to use is the usual answer, so a failed look stays quiet.
        console.warn("RecipePrinter: could not load your available gifts", error);
      });
    return () => {
      alive = false;
    };
  }, [uid]);

  if (gifts.length === 0) return null;
  return (
    <div className="mt-cp-5">
      <h3 className="mb-cp-2 text-cp-body font-extrabold text-ink">Available gifts</h3>
      <ul className="divide-y divide-[var(--cp-line)] rounded-xl border border-line bg-card">
        {gifts.map((gift, index) => {
          const date = redeemedOn(gift.redeemedAtMs);
          return (
            <li
              key={`${gift.redeemedAtMs ?? 0}-${index}`}
              className="flex flex-wrap items-center justify-between gap-cp-3 px-cp-4 py-cp-3 sm:px-cp-5"
            >
              <span className="min-w-0">
                <span className="block truncate text-cp-small font-bold text-ink">
                  {gift.fromName ? `A cookbook from ${gift.fromName}` : "A cookbook"}
                </span>
                <span className="block text-cp-caption text-ink-soft">
                  {date ? `Redeemed ${date}. ` : ""}It unlocks your next cookbook, with nothing to pay.
                </span>
              </span>
              {/* At the "See all" links' size, not the body's (Amelia, 2026-12-02). */}
              <span className="shrink-0 text-cp-small font-bold">
                <CookbookStartButton variant="link" />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
