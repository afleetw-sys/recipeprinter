"use client";

import { useState } from "react";
import { ArrowRightIcon, ICON_SIZE, PlayIcon, XIcon } from "@/components/icons";
import { PREVIEW_RULE } from "@/components/CookbookWelcomeDialog";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { StudioCookbookPrice } from "@/components/StudioCookbookPrice";
import { useCookbookOffer } from "@/components/HolidayCookbookBanner";
import { cookbookPriceLabel, isSaleDiscount } from "@/lib/cookbookProduct";
import { SalePrice } from "@/components/SalePrice";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { CookbookDemo } from "@/components/CookbookDemo";
import { Dialog } from "@/components/Dialog";

/**
 * The homepage's Cookbook tab: under the centred headline and subhead, the
 * one button that starts a book and "See how it works", which opens the
 * cookbook designer demo (CookbookDemo) in a dialog, then what it costs
 * (Amelia, 2026-12-14). No picture or panel: a two-column hero with the book
 * and an empty-state panel were both tried and not kept.
 *
 * It opens an empty book and the recipes go in from inside it: a book is a
 * cover, chapters and a contents page that recipes go into over time.
 */
export function CookbookIntro({ busy, onStart }: { busy: boolean; onStart: () => void }) {
  const { label: local } = useVisitorPrices();
  const offer = useCookbookOffer();
  const [demoOpen, setDemoOpen] = useState(false);
  return (
    // Pulled up a step so the buttons sit 24px under the subhead rather than
    // the front door's 32px gap, which is spacing for a whole panel.
    // The extra bottom margin is room before the photo cards (Amelia,
    // 2026-12-14, and a little more on 2026-12-16); Print recipes gets its
    // own from the holiday banner.
    <div className="-mt-cp-2 mb-[40px] flex animate-fade-up flex-col items-center gap-cp-5">
      {/* On a phone, See how it works stacks under Start a cookbook, the two
          the same width (Amelia, 2026-12-16), rather than wrapping when the
          row runs out. */}
      <section aria-label="Start a cookbook" className="flex flex-wrap items-center justify-center gap-cp-2 max-[820px]:flex-col max-[820px]:items-stretch max-[820px]:gap-cp-3">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onStart}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          Start a cookbook
          <ArrowRightIcon size={ICON_SIZE.md} />
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setDemoOpen(true)}>
          <PlayIcon size={ICON_SIZE.sm} />
          See how it works
        </button>
        {demoOpen && (
          <Dialog
            onClose={() => setDemoOpen(false)}
            labelledBy="rp-cookbook-demo-title"
            className="sheet-scrim"
            panelClassName="sheet sheet--lg gap-cp-4"
            dismissOnBackdropClick
            portal
          >
            <button
              type="button"
              className="icon-close-btn icon-close-btn--soft absolute right-3 top-3 z-10"
              aria-label="Close"
              onClick={() => setDemoOpen(false)}
            >
              <XIcon size={ICON_SIZE.md} />
            </button>
            <h2 id="rp-cookbook-demo-title" className="pr-10 text-cp-dialog-title font-extrabold tracking-[-0.02em]">
              How a cookbook comes together
            </h2>
            <CookbookDemo autoPlay />
          </Dialog>
        )}
      </section>
      {/* Last, and small: what it costs. */}
      <p className="rp-cookbook-page__price text-center text-cp-small text-ink-soft">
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
  );
}
