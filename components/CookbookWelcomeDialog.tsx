"use client";

import { cookbookDiscountNote, cookbookPriceLabel, isSaleDiscount, type CookbookDiscount } from "@/lib/cookbookProduct";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { getImageProps } from "next/image";
import { Dialog } from "@/components/Dialog";
import { PartnerCookbookPrice } from "@/components/PartnerCookbookPrice";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CrownIcon, ICON_SIZE, XIcon } from "@/components/icons";
import { STUDIO_ADDS, STUDIO_PRO_PART } from "@/lib/planBenefits";
import type { CoverConfig } from "@/types/recipe";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { track } from "@/lib/analytics";
import { FREE_COOKBOOK_RECIPES, IMPORT_ALLOWANCE_LIVE } from "@/lib/freeImports";
import { STUDIO_LIVE, STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";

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
  /** What the step shows the app doing, drawn in the flat style of the other
      upgrade and SEO pictures (Amelia, 2026-12-11: functionality, not product
      photos). One picture for the computer's tall panel and one for the
      phone's wide band, each laid out for its own shape rather than cropped. */
  image: { name: string };
}

const PICTURE = {
  desktop: { width: 1440, height: 1600 },
  phone: { width: 1560, height: 750 },
} as const;
const pictureSrc = (name: string, size: keyof typeof PICTURE) => `/images/cookbook-welcome-${name}-${size}.jpg`;

/**
 * What they'll get, one picture at a time, then the price (Amelia,
 * 2026-11-17). The old dialog listed four jobs and the price over an empty
 * book, and about four in ten people who saw it left without doing anything
 * (half on phones). Each step is a result, not a chore, and the price comes
 * last, after the book has been shown.
 */
const TOUR_STEPS: readonly TourStep[] = [
  {
    title: "Import recipes from anywhere",
    body: "Add recipes from websites, social media, photos, handwritten cards or recipe apps. We'll automatically format them into cookbook pages.",
    image: { name: "recipes" },
  },
  {
    title: "Organize your cookbook",
    body: "Arrange your recipes into chapters. Your table of contents and page numbers update automatically.",
    image: { name: "chapters" },
  },
  {
    title: "Make it your own",
    body: "Design your cover, choose a theme, customize page layouts and add personal notes and photos.",
    image: { name: "cover" },
  },
  {
    title: "That's all it takes. Ready to make yours?",
    body: "Download a print-ready PDF to print at home or at a copy shop, or send it to Lulu or Blurb for a hardcover.",
    image: { name: "pdf" },
  },
];

/** Which last step a book gets once Studio is live: the Studio pitch, what a
    member (or a bought book) already has, or a book made before Studio, which
    can still be bought once (lib/access/plans.ts `downloadOffer`). */
export type StudioWelcomeMode = "pitch" | "included" | "grandfathered";
export interface StudioWelcome {
  mode: StudioWelcomeMode;
  /** Opens the Studio upgrade dialog. */
  getStudio: () => void;
}

/**
 * The last step once Studio is live: what Studio does, its price and what
 * comes with it, compact (Amelia, 2026-12-11). A partner's books are free, so
 * they keep the step above. A member is told it's included and goes on; a
 * book from before Studio is offered both ways to download it.
 */
const STUDIO_LAST_STEP: TourStep = {
  ...TOUR_STEPS[TOUR_STEPS.length - 1],
  title: "Create your cookbook with Studio",
  body: "Download a print-ready PDF to print at home, at a copy shop, or through Lulu or Blurb.",
};
/**
 * The same step for someone who already has Studio (Amelia, 2026-12-14): not
 * a pitch with "Included" where the price was, but what they've unlocked,
 * line by line, so the plan they pay for feels like the reason the book can
 * be this good. The list is Studio's own (lib/planBenefits), the one the
 * upgrade dialog sells, so the two never say different things.
 */
const STUDIO_MEMBER_LAST_STEP: TourStep = {
  ...TOUR_STEPS[TOUR_STEPS.length - 1],
  title: "Your Studio plan unlocks all of it",
  body: "Design every page, then download a print-ready PDF to print at home, at a copy shop, or through Lulu or Blurb.",
};
const STUDIO_INCLUDES = "Full cookbook designer, unlimited recipe imports and all Pro benefits.";
const STUDIO_REMINDER = "When you download your cookbook, we'll remind you that you can switch plans or cancel.";

/** One picture per step, the phone's band under 640px (the same line as the
    sheet layout in globals.css) and the computer's panel above it: a
    `<picture>` so each screen downloads only its own. */
function TourPicture({ name, first }: { name: string; first: boolean }) {
  const loading = first ? undefined : ("eager" as const);
  const { props: phone } = getImageProps({ src: pictureSrc(name, "phone"), alt: "", ...PICTURE.phone, sizes: "100vw", priority: first, loading });
  const { props: desktop } = getImageProps({ src: pictureSrc(name, "desktop"), alt: "", ...PICTURE.desktop, sizes: "360px", priority: first, loading });
  return (
    <picture>
      <source media="(max-width: 639.98px)" srcSet={phone.srcSet} sizes={phone.sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element -- getImageProps output, the documented art-direction pattern */}
      <img {...desktop} alt="" className="cookbook-tour__img" />
    </picture>
  );
}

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
  studio,
  onGetStudio,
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
  /** With Studio live, which last step this book gets. */
  studio?: StudioWelcome;
  /** Close the welcome and open the Studio upgrade dialog. */
  onGetStudio?: () => void;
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

  const studioEnd = atEnd && STUDIO_LIVE && !partner;
  const studioMode = studio?.mode ?? "pitch";
  const pitch = studioEnd && studioMode === "pitch";
  const studioMonthly = local(STUDIO_PRICE_FALLBACKS.monthly);
  const discounted = Boolean(fullPrice && fullPrice !== price);
  // A sale shows its regular price struck through and says why. The Pro
  // first-book price is one line, "$15.99 for your first cookbook with Pro":
  // its label already says why it's lower (Amelia, 2026-11-30).
  const sale = discounted && isSaleDiscount(discount ?? null);

  function renderWords(at: number) {
    const end = at === LAST;
    const sEnd = end && STUDIO_LIVE && !partner;
    const member = sEnd && studioMode === "included";
    const words = member ? STUDIO_MEMBER_LAST_STEP : sEnd ? STUDIO_LAST_STEP : TOUR_STEPS[at];
    return (
      <>
            <p className="cookbook-tour__count">
              Step {at + 1} of {TOUR_STEPS.length}
            </p>
            <h2 id="cookbook-tour-title">{words.title}</h2>
            <p className="cookbook-tour__body">{words.body}</p>

            {end && partner && <PartnerCookbookPrice />}
            {member && (
              <div className="cookbook-tour__unlocked">
                <p className="cookbook-tour__unlocked-heading">
                  <CrownIcon size={ICON_SIZE.sm} className="text-[var(--cp-premium)]" aria-hidden />
                  In your Studio plan
                </p>
                <ul>
                  {[...STUDIO_ADDS, `${STUDIO_PRO_PART.heading}: ${STUDIO_PRO_PART.summary}`].map((line) => (
                    <li key={line}>
                      <CheckIcon size={ICON_SIZE.xs} className="mt-[4px] shrink-0" aria-hidden />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {sEnd && !member && (
              <div className="cookbook-tour__price">
                <p className="cookbook-tour__amount">
                  {studioMonthly} <span className="cookbook-tour__per">/ month</span>
                </p>
                <p>{STUDIO_INCLUDES}</p>
                {studioMode === "grandfathered" && <p>Or buy this cookbook once for {local(price)}.</p>}
              </div>
            )}
            {sEnd && studioMode !== "included" && <p className="cookbook-tour__note">{STUDIO_REMINDER}</p>}
            {end && !partner && !STUDIO_LIVE && (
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
      </>
    );
  }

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
            <div key={item.image.name} className={`cookbook-tour__picture${index === step ? " is-active" : ""}`}>
              <TourPicture name={item.image.name} first={index === 0} />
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

          {/* Keyed by step so each one's words fade in fresh. Each step is
              its own height (Amelia, 2026-12-12). */}
          <div key={step} className="cookbook-tour__words" aria-live="polite">
            {renderWords(step)}
          </div>

          <div className="cookbook-tour__actions">
            {pitch ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary cookbook-tour__start"
                  onClick={() => {
                    track("cookbook_onboarding_get_studio", { hasRecipes });
                    onGetStudio?.();
                  }}
                >
                  Get Studio
                </button>
                <button type="button" className="btn btn-ghost" onClick={onLookAround}>
                  Look around first
                </button>
              </>
            ) : atEnd ? (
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
