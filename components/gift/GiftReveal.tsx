import type { ReactNode } from "react";

/**
 * A gift box that opens once, and the card rises out of it (Amelia,
 * 2026-12-02): when a bought gift is ready, and when someone opens theirs on
 * /redeem. It plays on mount, about a second and a half, and leaves just the
 * card. Reduced motion skips straight to the card. Styles: app/globals.css,
 * `.rp-gift-reveal`.
 *
 * The card keeps its own size in the layout; the box is drawn over it, so
 * nothing around it moves when the box goes.
 */
export function GiftReveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rp-gift-reveal ${className}`}>
      <div className="rp-gift-reveal__card">{children}</div>
      <div aria-hidden className="rp-gift-reveal__box">
        <span className="rp-gift-reveal__base">
          <span className="rp-gift-reveal__ribbon" />
        </span>
        <span className="rp-gift-reveal__lid">
          <span className="rp-gift-reveal__ribbon" />
          <span className="rp-gift-reveal__bow rp-gift-reveal__bow--left" />
          <span className="rp-gift-reveal__bow rp-gift-reveal__bow--right" />
        </span>
      </div>
    </div>
  );
}
