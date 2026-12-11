"use client";

import { cookbookDiscountNote, cookbookPriceLabel, isSaleDiscount, type CookbookDiscount } from "@/lib/cookbookProduct";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import Image from "next/image";
import { Dialog } from "@/components/Dialog";
import { PartnerCookbookPrice } from "@/components/PartnerCookbookPrice";
import { ChevronLeftIcon, ChevronRightIcon, ICON_SIZE, XIcon } from "@/components/icons";
import type { CoverConfig } from "@/types/recipe";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { track } from "@/lib/analytics";
import { FREE_COOKBOOK_RECIPES, IMPORT_ALLOWANCE_LIVE } from "@/lib/freeImports";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { StudioCookbookPrice } from "@/components/StudioCookbookPrice";

// The cookbook's own rule, stated before the first recipe so the cap is never
// a surprise. Always shown under the price, which is what says the preview is
// not the whole book.
export const PREVIEW_RULE = IMPORT_ALLOWANCE_LIVE
  ? `Free to build and preview with up to ${FREE_COOKBOOK_RECIPES} recipes.`
  : "Pay when you download.";

/** The same rule for a Pro member, whose book has no preview cap
    (lib/cookbookFreeSize.ts): what they pay for is the finished book. */
export const PRO_PREVIEW_RULE = "Build with as many recipes as you like. Pay when you download.";

interface TourStep {
  title: string;
  body: string;
  image: {
    src: string;
    alt: string;
    width: number;
    height: number;
    position?: string;
    /** Crops into a photo that carries its own mat around the picture. A
        phone's picture is narrower, so it may need a closer crop. */
    zoom?: number;
    zoomPhone?: number;
    /** Where the zoom centres, so the part that matters stays in view. */
    origin?: string;
    originPhone?: string;
    /** Shown whole on a plain ground rather than cropped to fill. */
    whole?: boolean;
  };
}

/**
 * What they'll get, one picture at a time, then the price (Amelia,
 * 2026-11-17). The old dialog listed four jobs and the price over an empty
 * book, and about four in ten people who saw it left without doing anything
 * (half on phones). Each step is a result, not a chore, and the price comes
 * last, after the book has been shown.
 */
const TOUR_STEPS: readonly TourStep[] = [
  {
    title: "Your recipes, as real cookbook pages",
    body: "Bring them in from any website, a photo, a handwritten card or a recipe app. Each one is laid out as a page, with its photo.",
    image: {
      src: "/images/cookbook-onboarding-hero.jpg",
      alt: "An open cookbook showing a photo of bourbon chicken beside its recipe page",
      width: 1536,
      height: 1024,
      position: "50% 50%",
    },
  },
  {
    title: "Chapters and contents, done for you",
    body: "Sort your recipes into chapters. We add the table of contents and number every page.",
    image: {
      src: "/images/binder/binder-section-page-wide.jpg",
      alt: "A printed chapter page called Appetizers in a recipe binder",
      width: 2400,
      height: 1600,
      position: "50% 50%",
      zoom: 1.35,
      zoomPhone: 2.3,
      origin: "50% 60%",
      originPhone: "50% 75%",
    },
  },
  {
    title: "A cover that's all yours",
    body: "Pick a theme and a cover, then make any page your own with notes and photos.",
    // The whole cover, uncropped (Amelia, 2026-11-17): the printed photo
    // cut its edges off at every size.
    image: {
      src: "/images/cookbook-hardcover.webp",
      alt: "A family cookbook cover with a collage of food photos and the title Our Family Cookbook",
      width: 800,
      height: 1067,
      whole: true,
    },
  },
  {
    title: "That's all it takes. Ready to make yours?",
    body: "Download a print-ready PDF to print at home or at a copy shop, or send it to Lulu or Blurb for a hardcover.",
    image: {
      src: "/images/binder/spiral-and-binder.jpg",
      alt: "Two printed family cookbooks, one spiral-bound and one in a binder",
      width: 2000,
      height: 1333,
      position: "50% 50%",
    },
  },
];

/**
 * The last step once Studio is live: what Studio is, then its price, and
 * nothing more (Amelia, 2026-12-11). A partner's books are free, so they keep
 * the step above.
 */
const STUDIO_LAST_STEP: TourStep = {
  ...TOUR_STEPS[TOUR_STEPS.length - 1],
  title: "Design and download it with Studio",
  body: "Studio is our full cookbook designer: your cover, chapters and page layouts, and a print-ready PDF for home, a copy shop, Lulu or Blurb.",
};

const LAST = TOUR_STEPS.length - 1;
// A swipe has to travel this far sideways (and more sideways than down) to
// turn the page, so a tap or a scroll never does.
const SWIPE_PX = 48;

type StepVia = "next" | "back" | "swipe" | "key";

/**
 * The cookbook walkthrough, in a dialog the size of every other one. On a
 * computer the picture fills the left and the words sit on the right; on a
 * phone it is a bottom sheet with the picture across its top, and the cook
 * swipes or taps Next. Escape and the X close it; there is no Skip (Amelia,
 * 2026-11-17).
 */
export function CookbookWelcomeDialog({
  open,
  price,
  fullPrice,
  discount = fullPrice ? "pro_first" : null,
  hasRecipes,
  partner = false,
  pro = false,
  onStart,
  onLookAround,
  onClose,
}: {
  open: boolean;
  cover: CoverConfig;
  price: string;
  /** The regular price, when `price` is discounted. A sale shows it struck
      through; the Pro first-cookbook price doesn't, since its label says why
      it's lower. */
  fullPrice?: string;
  /** Why the price is lower (lib/cookbookProduct.ts `cookbookOfferFor`). */
  discount?: CookbookDiscount | null;
  /** The book already holds a recipe (one still importing counts): the cook
      got here by importing from the homepage, so `onStart` shows them the book
      instead of asking for a first recipe, and the button says so. */
  hasRecipes: boolean;
  /** A partner's books are free: no price on the last step. */
  partner?: boolean;
  /** A Pro member: their book has no preview cap, so the rule says so. */
  pro?: boolean;
  onStart: () => void;
  /** Close onto the empty book without opening Add recipes. */
  onLookAround: () => void;
  /** Dismiss and stay in the book: the X, Escape and the backdrop. */
  onClose: () => void;
}) {
  const { label: local } = useVisitorPrices();
  const [step, setStep] = useState(0);
  const swipeFrom = useRef<{ x: number; y: number } | null>(null);
  const atEnd = step === LAST;

  // Every opening starts at the beginning.
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  const go = (to: number, via: StepVia) => {
    const next = Math.max(0, Math.min(LAST, to));
    if (next === step) return;
    setStep(next);
    track("cookbook_tour_step", { step: next + 1, via });
  };

  // Arrow keys turn the page.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === "ArrowRight") go(step + 1, "key");
      else if (event.key === "ArrowLeft") go(step - 1, "key");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onPointerDown = (event: ReactPointerEvent) => {
    if (event.pointerType === "mouse") return;
    swipeFrom.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: ReactPointerEvent) => {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (!from) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return;
    go(step + (dx < 0 ? 1 : -1), "swipe");
  };

  const current = atEnd && STUDIO_LIVE && !partner ? STUDIO_LAST_STEP : TOUR_STEPS[step];
  const discounted = Boolean(fullPrice && fullPrice !== price);
  // A sale shows its regular price struck through and says why. The Pro
  // first-book price is one line, "$15.99 for your first cookbook with Pro":
  // its label already says why it's lower (Amelia, 2026-11-30).
  const sale = discounted && isSaleDiscount(discount ?? null);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      labelledBy="cookbook-tour-title"
      className="cookbook-tour no-print"
      backdropClassName="cookbook-tour__backdrop"
      panelClassName="cookbook-tour__panel mobile-sheet-panel"
      portal
    >
      <div
        className="cookbook-tour__stage"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          swipeFrom.current = null;
        }}
      >
        {/* On a phone the X sits over the top of the picture; the one beside
            the progress bar is the computer's. */}
        <button
          type="button"
          className="cookbook-tour__close cookbook-tour__close--over icon-close-btn"
          aria-label="Close"
          onClick={onClose}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>
        <div className="cookbook-tour__pictures" aria-hidden>
          {TOUR_STEPS.map((item, index) => (
            <div
              key={item.image.src}
              className={`cookbook-tour__picture${index === step ? " is-active" : ""}${item.image.whole ? " is-whole" : ""}`}
            >
              <Image
                src={item.image.src}
                alt=""
                width={item.image.width}
                height={item.image.height}
                sizes="(max-width: 640px) 100vw, 360px"
                priority={index === 0}
                loading={index === 0 ? undefined : "eager"}
                style={
                  {
                    objectPosition: item.image.position,
                    "--tour-zoom": item.image.zoom ?? 1,
                    "--tour-zoom-phone": item.image.zoomPhone ?? item.image.zoom ?? 1,
                    "--tour-origin": item.image.origin ?? "50% 50%",
                    "--tour-origin-phone": item.image.originPhone ?? item.image.origin ?? "50% 50%",
                  } as CSSProperties
                }
              />
            </div>
          ))}
        </div>

        <div className="cookbook-tour__copy">
          <div className="cookbook-tour__top">
            <div className="cookbook-tour__top-actions">
              <button type="button" className="cookbook-tour__close cookbook-tour__close--top icon-close-btn" aria-label="Close" onClick={onClose}>
                <XIcon size={ICON_SIZE.md} />
              </button>
            </div>
          </div>

          {/* Keyed by step so each one's words fade in fresh. */}
          <div key={step} className="cookbook-tour__words" aria-live="polite">
            <p className="cookbook-tour__count">
              Step {step + 1} of {TOUR_STEPS.length}
            </p>
            <h2 id="cookbook-tour-title">{current.title}</h2>
            <p className="cookbook-tour__body">{current.body}</p>

            {atEnd && partner && <PartnerCookbookPrice />}
            {atEnd && !partner && STUDIO_LIVE && (
              <div className="cookbook-tour__price">
                <StudioCookbookPrice variant="short" />
              </div>
            )}
            {atEnd && !partner && !STUDIO_LIVE && (
              <div className="cookbook-tour__price">
                <p className="cookbook-tour__amount">
                  {sale && (
                    <>
                      <s className="cookbook-tour__was">
                        <span className="sr-only">Was </span>
                        {local(fullPrice ?? price)}
                      </s>{" "}
                      <span className="sr-only">now </span>
                    </>
                  )}
                  {local(price)} <span className="cookbook-tour__per">{cookbookPriceLabel(discounted ? discount : null, { withPro: true })}</span>
                </p>
                <p>{[sale && discount ? cookbookDiscountNote(discount) : "", pro ? PRO_PREVIEW_RULE : PREVIEW_RULE].filter(Boolean).join(" ")}</p>
              </div>
            )}
          </div>

          <div className="cookbook-tour__actions">
            {atEnd ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary cookbook-tour__start"
                  onClick={() => {
                    track("cookbook_onboarding_started", { price, hasRecipes });
                    onStart();
                  }}
                >
                  {hasRecipes ? "Take a look" : "Start adding recipes"}
                </button>
                {!hasRecipes && (
                  <button type="button" className="btn btn-ghost" onClick={onLookAround}>
                    Look around first
                  </button>
                )}
              </>
            ) : (
              <>
                {step > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary cookbook-tour__back"
                    onClick={() => go(step - 1, "back")}
                  >
                    <ChevronLeftIcon size={ICON_SIZE.md} />
                    Back
                  </button>
                )}
                <button type="button" className="btn btn-primary cookbook-tour__next" onClick={() => go(step + 1, "next")}>
                  Next
                  <ChevronRightIcon size={ICON_SIZE.md} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
