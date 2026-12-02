import type { ReactNode } from "react";

/**
 * The card's entrance, once: it lifts in from below with a slight tilt and
 * settles flat, like a card set down on the table. When a bought gift is
 * ready, and when someone's own card appears on /redeem. Reduced motion shows
 * the card as it is. Styles: app/globals.css, `.rp-gift-reveal`.
 *
 * A gift box drawn in CSS was tried first (2026-12-02) and looked like clip
 * art (Amelia: "very old school (css coded)"). A box would need real
 * illustrated art, drawn like the theme art, before it comes back.
 */
export function GiftReveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rp-gift-reveal ${className}`}>
      <div className="rp-gift-reveal__card">{children}</div>
    </div>
  );
}
