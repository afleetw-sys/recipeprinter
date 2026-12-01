"use client";

import Link from "next/link";
import { GiftCardDesign } from "@/components/gift/GiftCardDesign";
import { GiftIcon, ICON_SIZE } from "@/components/icons";
import { giftCardFace } from "@/lib/giftCard";
import { track } from "@/lib/analytics";

/**
 * The homepage's gift note, under the cookbook banner: one strip for both
 * gifts, one button to /gift, where the buyer picks a year of Pro or a
 * cookbook.
 *
 * Deliberately not a second "Make your cookbook": a compact strip on the
 * plain page with a hairline, the gift card itself small on the left (a card,
 * not a book; left, not right) and a secondary button, so the page keeps one
 * primary action.
 */
const SAMPLE = giftCardFace({ kind: "pro_year", code: null });

export function GiftBanner() {
  return (
    <section aria-labelledby="rp-gift-banner-heading" className="rp-gift-banner -mx-3 mt-cp-3 lg:mx-0">
      <div aria-hidden className="rp-gift-banner__card">
        <GiftCardDesign face={SAMPLE} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-cp-1">
        <h2 id="rp-gift-banner-heading" className="text-cp-body-lg font-extrabold leading-snug text-ink">
          Know someone with a recipe box?
        </h2>
        <p className="text-cp-small leading-relaxed text-ink-soft">
          Give them a year of Pro or a cookbook they make themselves. Print the gift card or send it.
        </p>
      </div>
      <Link
        href="/gift"
        className="btn btn-secondary rp-gift-banner__button"
        onClick={() => track("gift_entry_clicked", { from: "home_banner" })}
      >
        <GiftIcon size={ICON_SIZE.md} />
        Gift RecipePrinter
      </Link>
    </section>
  );
}
