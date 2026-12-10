"use client";

import { STUDIO_LIVE } from "@/lib/studioProduct";
import { giftTitle } from "@/lib/giftProduct";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { IconButton } from "@/components/Controls";
import { Dialog } from "@/components/Dialog";
import { ArrowRightIcon, GiftIcon, ICON_SIZE, XIcon } from "@/components/icons";
import { myGifts, type BoughtGift } from "@/lib/gift";

// The card and its Print / Copy link, as on /gift; loaded only when a card is opened.
const GiftCardActions = dynamic(() => import("@/components/gift/GiftPage").then((module) => module.GiftCardActions), {
  ssr: false,
});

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
  // The gift whose card is open. Every bought card stays printable and
  // sendable from here (Amelia, 2026-12-02: Show card went missing when
  // Purchased gifts moved to Settings).
  const [showing, setShowing] = useState<BoughtGift | null>(null);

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
          // Icon on top, then the words, centred: an empty state, not a row.
          <div className="flex flex-col items-center px-cp-4 py-cp-6 text-center sm:px-cp-5">
            {/* The same gift mark as /redeem's empty page (Amelia, 2026-12-02: an icon, not the card). */}
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-line bg-page text-ink">
              <GiftIcon size={22} />
            </span>
            <p className="mt-cp-4 text-cp-body font-bold text-ink">Know someone who loves to cook?</p>
            {/* They make the book; the gift is what lets them (Amelia, 2026-12-02). */}
            <p className="mt-cp-1 max-w-[28rem] text-cp-small text-ink-soft">
              {STUDIO_LIVE ? "Give them cookbooks of their own or a year of recipe cards, paid once with nothing to renew." : "Gift a cookbook they can make or a year of Pro."} You get a gift card to print or text right away.
            </p>
            <Link href="/gift" className="btn btn-secondary btn-compact mt-cp-4">
              Gift RecipePrinter
            </Link>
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
                    {giftTitle(gift.kind)}
                    {gift.toName ? ` for ${gift.toName}` : ""}
                  </span>
                  <span className="block text-cp-caption text-ink-soft">{STATUS[gift.status]}</span>
                </span>
                <span className="flex shrink-0 items-baseline gap-cp-3">
                  <span className="text-cp-caption text-ink-soft">Bought {boughtOn(gift.purchasedAtMs)}</span>
                  {gift.status !== "void" && (
                    <button
                      type="button"
                      className="text-cp-small font-bold text-ink underline-offset-2 hover:underline"
                      onClick={() => setShowing(gift)}
                    >
                      Show card
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {showing && (
        <Dialog
          onClose={() => setShowing(null)}
          labelledBy="purchased-gift-title"
          className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center overflow-y-auto dialog-scrim p-cp-4"
          panelClassName="relative w-full max-w-lg rounded-2xl border border-line bg-card px-cp-5 pb-cp-5 pt-14 shadow-cp-lg sm:px-cp-6 sm:pb-cp-6"
          portal
        >
          <IconButton className="absolute right-3 top-3" aria-label="Close" onClick={() => setShowing(null)}>
            <XIcon size={ICON_SIZE.md} />
          </IconButton>
          <GiftCardActions
            gift={showing}
            compact
            heading={
              <h2 id="purchased-gift-title" className="text-cp-dialog-title font-bold tracking-tight">
                {giftTitle(showing.kind)}
                {showing.toName ? ` for ${showing.toName}` : ""}
              </h2>
            }
          />
        </Dialog>
      )}
    </div>
  );
}
