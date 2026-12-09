import type React from "react";
import type { GiftCardFaceContent } from "@/types/recipe";
import { REPLAY_PRIVATE } from "@/lib/replayPrivacy";

/**
 * RecipePrinter's gift card, after Amelia's design (Frame 155, 1500x900), set
 * in the app's own Karla and re-spaced on 2026-12-01.
 * One component for the /gift preview, the homepage banner, /redeem and the
 * printed card (`RecipeCardFace` draws it for a `giftCard` recipe).
 *
 * Every size is in design pixels times `--gift-u` (1/1500 of the card's
 * width, from the frame's container width), so it is the same card at any
 * size: 300px in a banner, 4.5in on paper. Styles: components/gift/gift-card.css.
 */
export function GiftCardDesign({ face, className = "" }: { face: GiftCardFaceContent; className?: string }) {
  return (
    <div className={`rp-gift-card-frame ${className}`}>
      <div {...REPLAY_PRIVATE} className={`rp-gift-card rp-gift-card--${face.design ?? "classic"}`}>
        {/* The 5:3 layout. On screen it is the whole card; printed at
            4.5x2.8in the card (and its paper) fills it and this sits centred. */}
        <div className="rp-gift-card__stage">
        {/* The design's own art (gift-card.css), in a corner the layout leaves free. */}
        <span className="rp-gift-card__art" aria-hidden />
        <div className="rp-gift-card__brand" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- also printed by the PDF renderer, which has no next/image loader */}
          <img src="/images/recipeprinter-logo.png" alt="" className="rp-gift-card__mark" />
          <span className="rp-gift-card__wordmark">RecipePrinter</span>
        </div>
        <p className="rp-gift-card__title">Gift Card</p>
        <p className="rp-gift-card__to" style={fitChars(face.to ? `For ${face.to}` : "For")}>
          {/* "For" alone until there's a name (Amelia, 2026-12-01): no stand-in "you". */}
          {face.to ? `For ${face.to}` : "For"}
        </p>

        <div className="rp-gift-card__field rp-gift-card__field--amount">
          <span className="rp-gift-card__value" style={fitChars(face.amount)}>
            {face.amount}
          </span>
          <span className="rp-gift-card__label">{face.amountLabel}</span>
        </div>
        <div className="rp-gift-card__field rp-gift-card__field--from">
          {/* Blank when the buyer left it empty: a line to write on. */}
          <span className="rp-gift-card__value" style={fitChars(face.from ?? "")}>
            {face.from ?? ""}
          </span>
          <span className="rp-gift-card__label">From the kitchen of</span>
        </div>

        <ol className="rp-gift-card__steps">
          <li>
            <span className="rp-gift-card__step-number">1</span>
            <span>Go to {face.url}</span>
          </li>
          <li>
            <span className="rp-gift-card__step-number">2</span>
            <span>Create an account or sign in</span>
          </li>
          <li>
            <span className="rp-gift-card__step-number">3</span>
            <span>
              Enter your code <span className="rp-gift-card__code">{face.code}</span>
            </span>
          </li>
        </ol>

        <span className="rp-gift-card__scan" aria-hidden>
          Scan me
          <br />
          to redeem!
        </span>
        {/* Amelia's hand-drawn note and arrow, as in her design. */}
        <svg className="rp-gift-card__arrow" viewBox="0 0 100 100" aria-hidden fill="none">
          <path d="M14 90 C 12 50, 40 24, 86 20" />
          <path d="M70 6 L87 20 L71 35" />
        </svg>
        {face.qr ? (
          /* eslint-disable-next-line @next/next/no-img-element -- a data: URL, printed by the PDF renderer too */
          <img className="rp-gift-card__qr" src={face.qr} alt="QR code to redeem this gift" />
        ) : (
          <span className="rp-gift-card__qr rp-gift-card__qr--empty" aria-hidden />
        )}
        </div>
      </div>
    </div>
  );
}

/**
 * A name shrinks to fit its line rather than ending in "…" (Amelia,
 * 2026-12-01). CSS does the fitting from the text's length and each design's
 * measured character width (`--gift-title-em` / `--gift-body-em` in
 * gift-card.css), so it is the same on screen and in the PDF renderer, where
 * nothing is measured first.
 */
function fitChars(text: string): React.CSSProperties {
  return { ["--gift-chars" as string]: Math.max(1, text.length) };
}
