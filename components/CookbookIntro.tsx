"use client";

import { ArrowRightIcon, ICON_SIZE } from "@/components/icons";
import { PREVIEW_RULE } from "@/components/CookbookWelcomeDialog";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { StudioCookbookPrice } from "@/components/StudioCookbookPrice";
import { useCookbookOffer } from "@/components/HolidayCookbookBanner";
import { cookbookPriceLabel, isSaleDiscount } from "@/lib/cookbookProduct";
import { SalePrice } from "@/components/SalePrice";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { CookbookDemo } from "@/components/CookbookDemo";

/**
 * The homepage's Cookbook tab: the door into a new book. The three numbered
 * steps that sat under it went (Amelia, 2026-12-11): the demo already shows
 * how a book gets made.
 *
 * It used to be the Recipe cards box with a different button, so a book could
 * only begin by importing a recipe into it. A book is a cover, chapters and a
 * contents page that recipes go into over time, so this opens an empty book
 * and the recipes go in from inside it.
 *
 * In the same box as the recipe-cards tab's import form, at its width, so the
 * two tabs match (Amelia, 2026-12-11). Above the button, the real cookbook designer at work
 * (CookbookDemo), where a photo of a printed book used to be: the photo
 * showed what you get, and the designer shows how you make it, which is what
 * Studio is (Amelia, 2026-12-11). The button sits under it, not on it, so the
 * pair never reads as an ad.
 */
export function CookbookIntro({ busy, onStart }: { busy: boolean; onStart: () => void }) {
  const { label: local } = useVisitorPrices();
  const offer = useCookbookOffer();
  return (
    <section aria-label="Start a cookbook" className="rp-cookbook-page animate-fade-up">
      {/* The recipe-cards tab's own box (ImportPanel's classes), so both tabs
          put their one thing in the same frame at the same width, and the
          demo, the button and its price read as one piece (Amelia,
          2026-12-11). */}
      <div className="rp-cookbook-page__go panel rp-import-panel rp-import-panel--workspace -mx-3 p-3 lg:mx-0 lg:p-cp-6">
        <CookbookDemo />
        <button
          type="button"
          className="btn btn-primary rp-cookbook-page__start"
          onClick={onStart}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          Start a cookbook
          <ArrowRightIcon size={ICON_SIZE.md} />
        </button>
        {/* One sentence on a wide screen, two lines on a phone, where the
            sentence broke wherever the width happened to put it. */}
        <p className="rp-cookbook-page__price text-cp-small text-ink-soft">
          {STUDIO_LIVE ? <StudioCookbookPrice variant="line" /> : (<>
          <b className="font-semibold text-ink">
            {/* The Pro price is 20% off the FIRST cookbook only, never every one. */}
            <SalePrice price={local(offer.price)} was={isSaleDiscount(offer.discount) ? local(offer.fullPrice) : null} wasClassName="font-normal text-ink-soft" />{" "}
            {cookbookPriceLabel(offer.discount, { withPro: true })}.
          </b>{" "}
          <span>{PREVIEW_RULE}</span>
          </>)}
        </p>
      </div>
    </section>
  );
}
