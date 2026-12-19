"use client";

/**
 * The rail's "Buy once" on a book started before Studio (lib/access/plans
 * downloadOffer "book_or_studio"): says up front that this book can still be
 * bought once at its original price (Amelia, 2026-12-10), and a book started
 * since by a cook who started one before, through January 31 (2026-12-18). Download offers
 * Studio beside it.
 */
export function BuyBookOnce({ busy, onBuy, startedThisBook = true }: { price: string; busy: boolean; onBuy: () => void; startedThisBook?: boolean }) {
  return (
    <>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        className="recipe-page-rail__book-buy"
        onClick={onBuy}
        disabled={busy}
        title={
          startedThisBook
            ? "You started this cookbook before Studio, so you can buy it once and keep it"
            : "You started a cookbook before Studio, so you can buy this one once, through January 31"
        }
      >
        Buy
      </button>
    </>
  );
}
