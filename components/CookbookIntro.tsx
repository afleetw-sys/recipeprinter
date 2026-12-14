"use client";

import Image from "next/image";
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
 * The homepage's Cookbook tab: the door into a new book, laid out as an empty
 * state (Amelia, 2026-12-14): a printed book on the left, and on the right
 * what to do first, the one button that does it, and "See how it works",
 * which opens the cookbook designer demo (CookbookDemo) in a dialog.
 *
 * It opens an empty book and the recipes go in from inside it: a book is a
 * cover, chapters and a contents page that recipes go into over time.
 */
export function CookbookIntro({ busy, onStart }: { busy: boolean; onStart: () => void }) {
  const { label: local } = useVisitorPrices();
  const offer = useCookbookOffer();
  const [demoOpen, setDemoOpen] = useState(false);
  return (
    <div className="flex animate-fade-up flex-col items-center gap-cp-4">
      <section
        aria-labelledby="rp-cookbook-start-heading"
        // The Print recipes importer's own surface (ImportPanel): the same
        // fill, padding and outward margin, and no outline, so the two tabs
        // read as one front door (Amelia, 2026-12-14).
        className="panel -mx-3 grid w-full items-center justify-center gap-cp-6 border-transparent p-3 py-cp-6 sm:grid-cols-[auto_minmax(0,26rem)] sm:gap-cp-7 lg:mx-0 lg:p-cp-6"
      >
        {/* A flat drawing of a real cover (Apt 305 Recipes: its frame, type and
            photo of three friends) with a recipe card landing on its corner and
            a tag saying where it went, so "we lay it out for you" reads without
            words (Amelia, 2026-12-14). All of it flat, like the app's own
            cards and chips: a photographed book beside drawn UI looked mixed,
            and glossy shadows, a tilt and a dark pill read as generated art.
            The card is ghosted (dashed edge, faded photo, a soft line for its
            source) so the picture reads as an empty state. Cut out, so it
            stands on the panel's own white. Contained, never cropped. */}
        <div className="relative mx-auto aspect-[1200/930] h-[220px] sm:h-[288px]">
          <Image
            src="/images/cookbook-empty-state-drawn.webp"
            alt="A drawing of a cookbook titled Apt 305 Recipes, with a faint Pumpkin Bread recipe card being added to its Baking chapter."
            fill
            sizes="(max-width: 639px) 290px, 375px"
            className="object-contain"
          />
        </div>
        <div className="flex flex-col items-center gap-cp-4 text-center sm:items-start sm:text-left">
          <div>
            <h2 id="rp-cookbook-start-heading" className="text-cp-dialog-title font-extrabold tracking-[-0.02em] text-ink">
              You bring the recipes, we&rsquo;ll build the book.
            </h2>
            <p className="mt-cp-2 text-cp-body-lg leading-relaxed text-ink-soft">
              Preview your cookbook for free, complete with a cover, table of contents and formatted recipe pages.
            </p>
          </div>
          <div className="flex flex-col items-center gap-cp-2 sm:items-start">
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
            <button type="button" className="btn btn-ghost" onClick={() => setDemoOpen(true)}>
              <PlayIcon size={ICON_SIZE.sm} />
              See how it works
            </button>
          </div>
        </div>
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
      {/* Under the panel, not in it (Amelia, 2026-12-14): the panel is what
          to do; this is what it costs. */}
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
