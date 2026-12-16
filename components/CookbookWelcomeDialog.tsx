"use client";

import { cookbookDiscountNote, cookbookPriceLabel, isSaleDiscount, type CookbookDiscount } from "@/lib/cookbookProduct";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { getImageProps } from "next/image";
import { Dialog } from "@/components/Dialog";
import { PartnerCookbookPrice } from "@/components/PartnerCookbookPrice";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, ICON_SIZE, XIcon } from "@/components/icons";
import type { CoverConfig } from "@/types/recipe";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { track } from "@/lib/analytics";
import { FREE_COOKBOOK_RECIPES, IMPORT_ALLOWANCE_LIVE } from "@/lib/freeImports";
import { STUDIO_LIVE, STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";
import { useWelcomeRecipes, type WelcomeRecipesConfig, type WelcomeRecipesOutcome } from "@/components/CookbookWelcomeRecipes";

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
 * What they'll get, one picture at a time (Amelia, 2026-11-17), then their
 * recipes into the book (2026-12-16). Each step is a result, not a chore.
 *
 * Organizing and designing were two steps; they are one now, with step 2's
 * picture, so the welcome stays three steps with recipes as the last (Amelia,
 * 2026-12-16). Of 86 people who opened an empty cookbook none bought, and every
 * buyer's book had at least ten recipes.
 */
const TOUR_STEPS: readonly TourStep[] = [
  {
    title: "Import recipes from anywhere",
    body: "Add recipes from websites, social media, photos, handwritten cards or recipe apps. We'll automatically format them into cookbook pages.",
    image: { name: "recipes" },
  },
  {
    title: "Organize it and make it your own",
    body: "Sort recipes into chapters, choose a theme and design your cover.",
    image: { name: "chapters" },
  },
];
/** The last step is the cook's recipes (components/CookbookWelcomeRecipes),
    with no picture: the list and the import panel get the whole panel. */
const STEP_COUNT = TOUR_STEPS.length + 1;
/**
 * Where the price goes. It sat on the last step, the Studio pitch, which is
 * now the recipe step. It comes before it rather than after or beside it: a
 * cook should know what the book costs before putting their recipes in (the
 * same reason the preview rule was stated "before the first recipe"), and the
 * recipe step stays about recipes. The design step is where Studio's own tools
 * are described, so the price sits under them.
 */
const PRICE_STEP = 1;

/** Which last step a book gets once Studio is live: the Studio pitch, what a
    member (or a bought book) already has, or a book made before Studio, which
    can still be bought once (lib/access/plans.ts `downloadOffer`). */
export type StudioWelcomeMode = "pitch" | "included" | "grandfathered";
export interface StudioWelcome {
  mode: StudioWelcomeMode;
  /** Opens the Studio upgrade dialog. */
  getStudio: () => void;
}

/** On the price step for a Studio member: what the plan they have gives
    them, line by line (Amelia, 2026-12-14), where a pitch has the price. */
const STUDIO_MEMBER_HAS = [
  "Unlimited recipe imports",
  "Full cookbook designer",
  "Unlimited print-ready PDF downloads",
] as const;
const STUDIO_MEMBER_PRINT = "Print at home, at a local print shop, or through Lulu or Blurb.";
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

const LAST = STEP_COUNT - 1;
// A swipe has to travel this far sideways (and more sideways than down) to
// turn the page, so a tap or a scroll never does.
const SWIPE_PX = 48;

type StepVia = "next" | "back" | "swipe" | "key";

/**
 * The cookbook walkthrough, in a dialog the size of every other one. On a
 * computer the picture fills the left and the words sit on the right; on a
 * phone it is a bottom sheet with the picture across its top, and the cook
 * swipes or taps Next. Escape and the X close it; there is no Skip (Amelia,
 * 2026-11-17). The last step has no picture: it is the cook's recipes, to
 * choose or import, across the whole panel.
 */
export function CookbookWelcomeDialog({
  open,
  suspended = false,
  price,
  fullPrice,
  discount = fullPrice ? "pro_first" : null,
  partner = false,
  pro = false,
  studio,
  recipes,
  onDone,
  onClose,
}: {
  open: boolean;
  /** Stepped aside for a dialog an import on the last step opened (a link
      that found several recipes, the upgrade dialog): hidden, but where it
      was, and back when that closes. */
  suspended?: boolean;
  cover?: CoverConfig;
  price: string;
  /** The regular price, when `price` is discounted. A sale shows it struck
      through; the Pro first-cookbook price doesn't, since its label says why
      it's lower. */
  fullPrice?: string;
  /** Why the price is lower (lib/cookbookProduct.ts `cookbookOfferFor`). */
  discount?: CookbookDiscount | null;
  /** A partner's books are free: no price on the price step. */
  partner?: boolean;
  /** A Pro member: their book has no preview cap, so the rule says so. */
  pro?: boolean;
  /** With Studio live, which price step this book gets. */
  studio?: StudioWelcome;
  /** The book and the ways into it, for the last step. */
  recipes?: WelcomeRecipesConfig;
  /** The last step was answered: recipes added, imported, or not yet. */
  onDone?: (outcome: WelcomeRecipesOutcome) => void;
  /** Dismiss and stay in the book: the X, Escape and the backdrop. With the
      last step's version, when the cook had reached it. */
  onClose: (recipeStep?: "pick" | "import") => void;
}) {
  const { label: local } = useVisitorPrices();
  const [step, setStep] = useState(0);
  const [arrivedVia, setArrivedVia] = useState<"next" | "swipe" | "key">("next");
  const swipeFrom = useRef<{ x: number; y: number } | null>(null);
  const atEnd = step === LAST;
  const welcomeRecipes = useWelcomeRecipes({
    config: recipes,
    active: open,
    shown: open && !suspended && atEnd,
    shownVia: arrivedVia,
    onDone: (outcome) => onDone?.(outcome),
  });

  // Every opening starts at the beginning. Stepping aside for another
  // dialog and coming back is not an opening.
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  const go = (to: number, via: StepVia) => {
    const next = Math.max(0, Math.min(LAST, to));
    if (next === step) return;
    setStep(next);
    // The last step is counted once its version is known (useWelcomeRecipes).
    if (next === LAST && via !== "back") {
      setArrivedVia(via);
      return;
    }
    track("cookbook_tour_step", { step: next + 1, via });
  };

  // Arrow keys turn the page, but not on the last step, where they move
  // through a list or a field, and never out of a field.
  useEffect(() => {
    if (!open || suspended || atEnd) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]")) return;
      if (event.key === "ArrowRight") go(step + 1, "key");
      else if (event.key === "ArrowLeft") go(step - 1, "key");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const onPointerDown = (event: ReactPointerEvent) => {
    // The last step scrolls a list and takes typing: a drag there is not a
    // page turn.
    if (event.pointerType === "mouse" || atEnd) return;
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

  const close = () => onClose(welcomeRecipes.version ?? undefined);

  const studioMode = studio?.mode ?? "pitch";
  const studioMonthly = local(STUDIO_PRICE_FALLBACKS.monthly);
  const discounted = Boolean(fullPrice && fullPrice !== price);
  // A sale shows its regular price struck through and says why. The Pro
  // first-book price is one line, "$15.99 for your first cookbook with Pro":
  // its label already says why it's lower (Amelia, 2026-11-30).
  const sale = discounted && isSaleDiscount(discount ?? null);

  /** What the book costs, or that it's included or free: under the design
      step's words (see `PRICE_STEP`). */
  function renderPrice() {
    if (partner) return <PartnerCookbookPrice />;
    if (!STUDIO_LIVE) {
      return (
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
      );
    }
    if (studioMode === "included") {
      return (
        <>
          <div className="cookbook-tour__unlocked">
            <ul>
              {STUDIO_MEMBER_HAS.map((line) => (
                <li key={line}>
                  <CheckIcon size={ICON_SIZE.xs} className="mt-[4px] shrink-0" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="cookbook-tour__note">{STUDIO_MEMBER_PRINT}</p>
        </>
      );
    }
    return (
      <>
        <div className="cookbook-tour__price">
          <p className="cookbook-tour__amount">
            {studioMonthly} <span className="cookbook-tour__per">/ month</span>
          </p>
          <p>{STUDIO_INCLUDES}</p>
          {studioMode === "grandfathered" && <p>Or buy this cookbook once for {local(price)}.</p>}
        </div>
        <p className="cookbook-tour__note">{STUDIO_REMINDER}</p>
      </>
    );
  }

  function renderWords(at: number) {
    const words = at === LAST ? welcomeRecipes.renderWords() : TOUR_STEPS[at]!;
    return (
      <>
        <p className="cookbook-tour__count">
          Step {at + 1} of {STEP_COUNT}
        </p>
        <h2 id="cookbook-tour-title">{words.title}</h2>
        {words.body && <p className="cookbook-tour__body">{words.body}</p>}
        {at === PRICE_STEP && renderPrice()}
        {at === LAST && welcomeRecipes.renderBody()}
      </>
    );
  }

  return (
    <Dialog
      open={open && !suspended}
      onClose={close}
      labelledBy="cookbook-tour-title"
      className="cookbook-tour no-print"
      backdropClassName="cookbook-tour__backdrop"
      panelClassName={`cookbook-tour__panel mobile-sheet-panel${atEnd ? " cookbook-tour__panel--recipes" : ""}`}
      portal
    >
      <div
        className={`cookbook-tour__stage${atEnd ? " cookbook-tour__stage--recipes" : ""}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          swipeFrom.current = null;
        }}
      >
        {/* On a phone the X sits over the top of the picture; the one beside
            the progress bar is the computer's, and the phone's on the last
            step, which has no picture. */}
        {!atEnd && (
          <button
            type="button"
            className="cookbook-tour__close cookbook-tour__close--over icon-close-btn"
            aria-label="Close"
            onClick={close}
          >
            <XIcon size={ICON_SIZE.md} />
          </button>
        )}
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
              <button type="button" className="cookbook-tour__close cookbook-tour__close--top icon-close-btn" aria-label="Close" onClick={close}>
                <XIcon size={ICON_SIZE.md} />
              </button>
            </div>
          </div>

          {/* Keyed by step so each one's words fade in fresh. Each step is
              its own height (Amelia, 2026-12-12). */}
          <div key={step} className="cookbook-tour__words" aria-live={atEnd ? undefined : "polite"}>
            {renderWords(step)}
          </div>

          <div className="cookbook-tour__actions">
            {step > 0 && (
              <button
                type="button"
                // Quiet on the recipe step, where the outline is Add's.
                className={`btn ${atEnd ? "btn-ghost" : "btn-secondary"} cookbook-tour__back`}
                onClick={() => go(step - 1, "back")}
              >
                <ChevronLeftIcon size={ICON_SIZE.md} />
                Back
              </button>
            )}
            {atEnd ? (
              welcomeRecipes.renderActions()
            ) : (
              <button type="button" className="btn btn-primary cookbook-tour__next" onClick={() => go(step + 1, "next")}>
                Next
                <ChevronRightIcon size={ICON_SIZE.md} />
              </button>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
