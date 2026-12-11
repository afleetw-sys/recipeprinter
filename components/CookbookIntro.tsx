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
 * Above the button, the real cookbook designer at work
 * (CookbookDemo), where a photo of a printed book used to be: the photo
 * showed what you get, and the designer shows how you make it, which is what
 * Studio is (Amelia, 2026-12-11). It plays only when asked, and holds no
 * button of its own: this one, under it, is the tab's one action, there
 * whether or not the demo is playing.
 */
export function CookbookIntro({ busy, onStart }: { busy: boolean; onStart: () => void }) {
  const { label: local } = useVisitorPrices();
  const offer = useCookbookOffer();
  return (
    <section aria-label="Start a cookbook" className="rp-cookbook-page animate-fade-up">
      {/* No white box round it (Amelia, 2026-12-11): the demo brings its own
          blue panel, and the button and price sit under it on the page. */}
      <div className="rp-cookbook-page__go">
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
