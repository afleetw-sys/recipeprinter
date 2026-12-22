"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { getImageProps } from "next/image";
import { Dialog } from "@/components/Dialog";
import { PartnerCookbookPrice } from "@/components/PartnerCookbookPrice";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, ICON_SIZE, XIcon } from "@/components/icons";
import type { CoverConfig } from "@/types/recipe";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { track } from "@/lib/analytics";
import { STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";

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
/**
 * The last step is the Add dialog itself, with "Step 3 of 3" and this title
 * over it (Amelia, 2026-12-22): the same dialog, doing what it always does,
 * rather than a recipe step of its own with its own list of what was added.
 * Next on the step before closes the welcome and opens it
 * (features/cookbook/CookbookWelcomePane, features/add/AddRecipePane).
 */
const STEP_COUNT = TOUR_STEPS.length + 1;
export const WELCOME_ADD_STEP = { at: STEP_COUNT, of: STEP_COUNT } as const;
export const WELCOME_ADD_TITLE = "Let's add your recipes";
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

/** The last step in this dialog; Next on it goes to the Add dialog. */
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
 * 2026-11-17). Its last step is the Add dialog (`WELCOME_ADD_STEP`).
 */
export function CookbookWelcomeDialog({
  open,
  price,
  partner = false,
  studio,
  onAddRecipes,
  onClose,
}: {
  open: boolean;
  cover?: CoverConfig;
  price: string;
  /** A partner's books are free: no price on the price step. */
  partner?: boolean;
  /** Which price step this book gets. */
  studio?: StudioWelcome;
  /** Next past the tour: close it and open the Add dialog as the last step. */
  onAddRecipes: (via: "next" | "swipe" | "key") => void;
  /** Dismiss and stay in the book: the X, Escape and the backdrop. */
  onClose: () => void;
}) {
  const { label: local } = useVisitorPrices();
  const [step, setStep] = useState(0);
  const swipeFrom = useRef<{ x: number; y: number } | null>(null);

  // Every opening starts at the beginning.
  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  const go = (to: number, via: StepVia) => {
    if (to > LAST && via !== "back") {
      onAddRecipes(via);
      return;
    }
    const next = Math.max(0, Math.min(LAST, to));
    if (next === step) return;
    setStep(next);
    track("cookbook_tour_step", { step: next + 1, via });
  };

  // Arrow keys turn the page, never out of a field.
  useEffect(() => {
    if (!open) return;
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

  const close = () => onClose();

  const studioMode = studio?.mode ?? "pitch";
  const studioMonthly = local(STUDIO_PRICE_FALLBACKS.monthly);

  /** What the book costs, or that it's included or free: under the design
      step's words (see `PRICE_STEP`). */
  function renderPrice() {
    if (partner) return <PartnerCookbookPrice />;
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
      </>
    );
  }

  function renderWords(at: number) {
    const words = TOUR_STEPS[at]!;
    return (
      <>
        <p className="cookbook-tour__count">
          Step {at + 1} of {STEP_COUNT}
        </p>
        <h2 id="cookbook-tour-title">{words.title}</h2>
        <p className="cookbook-tour__body">{words.body}</p>
        {at === PRICE_STEP && renderPrice()}
      </>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={close}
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
          onClick={close}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>
        <div className="cookbook-tour__pictures" aria-hidden>
          {TOUR_STEPS.map((item, index) => (
            <div key={item.image.name} data-picture={item.image.name} className={`cookbook-tour__picture${index === step ? " is-active" : ""}`}>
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
          <div key={step} className="cookbook-tour__words" aria-live="polite">
            {renderWords(step)}
          </div>

          <div className="cookbook-tour__actions">
            {step > 0 && (
              <button type="button" className="btn btn-secondary cookbook-tour__back" onClick={() => go(step - 1, "back")}>
                <ChevronLeftIcon size={ICON_SIZE.md} />
                Back
              </button>
            )}
            <button type="button" className="btn btn-primary cookbook-tour__next" onClick={() => go(step + 1, "next")}>
              Next
              <ChevronRightIcon size={ICON_SIZE.md} />
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
