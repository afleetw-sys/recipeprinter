"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cookbookOfferFor, type CookbookOffer } from "@/lib/cookbookProduct";
import { isBlackFridayLive } from "@/lib/blackFriday";
import { readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import { GiftIcon, ICON_SIZE } from "@/components/icons";
import { track } from "@/lib/analytics";
import { holidayGiftPanelLive } from "@/lib/holidayGiftPanel";

/**
 * The seasonal nudge under the front door: start the book now so it is done
 * (printed, or sent off to a printer) before the holidays.
 *
 * A large panel with the finished product in it: a photograph of a printed
 * book fills the right-hand side. The ground is a faded warm blur over cream,
 * flat, with no border or shadow.
 *
 * It does not start its own import. The button is the Cookbook tab's
 * "start with nothing" path, handed in by PrinterWorkspace, so there is one way
 * a book begins and the welcome dialog on /print pitches the price over the
 * book itself, as it does from the tab.
 *
 * Making a book and giving one are one panel (Amelia, 2026-12-01: two
 * holiday panels stacked competed, and a gift line under the button read as
 * an afterthought). No price here: the welcome on /print shows it over the
 * book before anyone pays. "Start a cookbook" stays the one filled button.
 */
/** A photograph of a printed, spiral-bound book. */
const COOKBOOK_PEEK_IMAGE = "/images/cookbook.jpeg";
const COOKBOOK_PEEK_WIDTH = 1600;
const COOKBOOK_PEEK_HEIGHT = 2400;

export function HolidayCookbookBanner({
  onStart,
  busy,
  onWarm,
}: {
  onStart: () => void;
  busy: boolean;
  /** Prefetches /print on first touch, same as the import panel. */
  onWarm?: () => void;
}) {
  // In the HTML only from builds made before Christmas is over; whether it
  // shows is the `<html>` attribute (lib/holidayGiftPanel.ts), so a page
  // served after the end shows the everyday copy instead.
  const holiday = holidayGiftPanelLive();
  return (
    <section
      className="rp-cookbook-offer relative -mx-3 mt-cp-6 overflow-hidden lg:mx-0"
      onPointerDownCapture={onWarm}
      onFocusCapture={onWarm}
    >
      {holiday && (
        <div className="rp-cookbook-offer__copy rp-cookbook-offer__holiday relative z-10 min-w-0 flex-col items-start gap-cp-5">
          <div>
            <h2 className="rp-cookbook-offer__title">
              <span className="rp-cookbook-offer__title-line">Still need a gift?</span>{" "}
              <span className="rp-cookbook-offer__title-line">Give a cookbook</span>
            </h2>
            <p className="rp-cookbook-offer__lede mt-cp-4 text-cp-body-lg leading-relaxed">
              Personalize a gift card, then print it or send it tonight. They&rsquo;ll fill a cookbook with the recipes they love.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-cp-3">
            <Link
              href="/gift"
              className="btn rp-cookbook-offer__gift"
              onClick={() => track("gift_entry_clicked", { from: "home_banner_holiday" })}
            >
              <GiftIcon size={ICON_SIZE.md} />
              Gift a Cookbook
            </Link>
            <button
              type="button"
              className="btn rp-cookbook-offer__own"
              onClick={onStart}
              disabled={busy}
              aria-busy={busy || undefined}
            >
              Start your own
            </button>
          </div>
        </div>
      )}
      <div className={`rp-cookbook-offer__copy relative z-10 flex min-w-0 flex-col items-start gap-cp-4${holiday ? " rp-cookbook-offer__everyday" : ""}`}>
        <div>
          <h2 className="rp-cookbook-offer__title text-ink">
            Make or gift a cookbook this holiday season
          </h2>
          <p className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
            Turn your family&rsquo;s recipes into a book, or give someone the fun of making their own.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-cp-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onStart}
            disabled={busy}
            aria-busy={busy || undefined}
          >
            Start a cookbook
          </button>
          <Link
            href="/gift"
            className="btn btn-secondary"
            onClick={() => track("gift_entry_clicked", { from: "home_banner" })}
          >
            <GiftIcon size={ICON_SIZE.md} />
            Gift RecipePrinter
          </Link>
        </div>
      </div>
      {/* The book, beside the copy (above it on a phone). */}
      <div aria-hidden className="rp-cookbook-offer__peek pointer-events-none">
        <Image
          src={COOKBOOK_PEEK_IMAGE}
          alt=""
          width={COOKBOOK_PEEK_WIDTH}
          height={COOKBOOK_PEEK_HEIGHT}
          sizes="(max-width: 767px) 240px, 520px"
          className="block h-full w-full object-cover"
        />
      </div>
    </section>
  );
}

/**
 * The cookbook price to show this browser's cook. It starts as the price for
 * someone who isn't Pro (the sale price during the sale, else full), and stays
 * that way for anyone this browser has never seen signed in: the check needs
 * Firebase and RevenueCat, and the homepage does not load either for a visitor
 * who has no account to check. For everyone else it waits for idle, like the
 * header's avatar does, then shows their own price.
 */
export function useCookbookOffer(): CookbookOffer {
  const [offer, setOffer] = useState<CookbookOffer>(() =>
    cookbookOfferFor({ hasPro: false, proBeforeSale: false, firstCookbookGrantedAt: null, saleLive: isBlackFridayLive() }),
  );
  useEffect(() => {
    if (!readCookPilotWasSignedIn()) return;
    let alive = true;
    const run = () => {
      import("@/lib/cookbookDiscountCheck")
        .then(({ checkCookbookOffer }) => checkCookbookOffer())
        .then((result) => {
          if (alive) setOffer(result);
        })
        .catch((error) => {
          console.warn("RecipePrinter: could not check the cookbook price", error);
        });
    };
    if ("requestIdleCallback" in window) {
      const handle = window.requestIdleCallback(run, { timeout: 3000 });
      return () => {
        alive = false;
        window.cancelIdleCallback(handle);
      };
    }
    const timer = setTimeout(run, 1500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);
  return offer;
}
