"use client";

/**
 * The rail's "Buy once" on a book started before Studio (lib/access/plans
 * downloadOffer "book_or_studio"): says up front that this book can still be
 * bought once at its original price (Amelia, 2026-12-10). Download offers
 * Studio beside it.
 */
export function BuyBookOnce({ price, busy, onBuy }: { price: string; busy: boolean; onBuy: () => void }) {
  return (
    <>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        className="recipe-page-rail__book-buy"
        onClick={onBuy}
        disabled={busy}
        title="You started this cookbook before Studio, so you can buy it once and keep it"
      >
        Buy once for {price}
      </button>
    </>
  );
}
