"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { CheckIcon, ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";
import { SalePrice } from "@/components/SalePrice";
import { COOKBOOK_HIGHLIGHTS } from "@/components/print/MakeCookbookDialog";
import { cookbookPriceLabel, isSaleDiscount, type CookbookDiscount } from "@/lib/cookbookProduct";
import { ADD_MORE_PRO_BENEFITS } from "@/lib/proUpgradeCopy";
import { useVisitorPrices } from "@/lib/visitorCurrency";

/**
 * What "Add more" on free recipe cards opens (Amelia, 2026-12-07): a paywall
 * with two plans side by side, each with its picture, its price and its own
 * button, under the cook's goal ("What are you making?") rather than the free
 * plan's limit.
 *
 * - Recipe cards is Pro, priced as the Pro dialog prices it (Annual as a
 *   monthly figure, with what it bills once a year). Its button opens the Pro
 *   dialog, which takes the plan choice, sign-in and checkout.
 * - A cookbook makes a book from these cards (`makeCookbookFromCards`, the
 *   same path as the cards' ⋯ "Make a cookbook"), carrying the recipes
 *   already on them, so nothing just made is lost. Building and previewing
 *   is free; the price is paid to print.
 */
export function AddMoreChoiceDialog({
  open,
  onClose,
  onPro,
  onCookbook,
  cookbookPrice,
  cookbookFullPrice,
  cookbookDiscount,
  partner = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Opens the Pro upgrade dialog. */
  onPro: () => void;
  /** Starts a cookbook with these cards' recipes. Rejects if it couldn't. */
  onCookbook: () => Promise<void>;
  cookbookPrice: string;
  /** The regular price, when `cookbookPrice` is discounted. */
  cookbookFullPrice?: string;
  cookbookDiscount?: CookbookDiscount | null;
  /** A partner's books are free. */
  partner?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { label: local, annualPerMonth, annualTotal } = useVisitorPrices();
  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
  }, [open]);

  if (!open) return null;
  const discounted = Boolean(cookbookFullPrice && cookbookFullPrice !== cookbookPrice);
  const discount = discounted ? (cookbookDiscount ?? null) : null;

  return (
    <Dialog
      onClose={busy ? () => {} : onClose}
      closeDisabled={busy}
      labelledBy="add-more-choice-title"
      className="fixed inset-0 z-[var(--z-dialog)] flex items-end sm:items-center justify-center dialog-scrim p-0 sm:px-cp-4 sm:py-cp-6"
      panelClassName="panel panel--modal mobile-sheet-panel w-full sm:max-w-[760px] max-h-[92dvh] overflow-y-auto rounded-t-2xl rounded-b-none sm:rounded-2xl border-0 sm:border p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-cp-6 flex flex-col gap-cp-5 relative"
      portal
    >
      <button
        type="button"
        className="icon-close-btn absolute right-3 top-3 z-10"
        aria-label="Close"
        disabled={busy}
        onClick={onClose}
      >
        <XIcon size={ICON_SIZE.md} />
      </button>

      {/* Their goal first, not the free plan's limit (Amelia, 2026-12-07). */}
      <div className="pr-10 sm:text-center sm:pr-0">
        <h2 id="add-more-choice-title" className="text-cp-offer-title font-extrabold leading-tight tracking-tight">
          Add more recipes
        </h2>
        <p className="mt-cp-1 text-cp-body text-ink-soft">What are you making?</p>
      </div>

      <div className="add-more-plans">
        <section className="add-more-plan" aria-labelledby="add-more-plan-cards">
          <span className="add-more-plan__art">
            <Image src="/images/dialog-themes-flat.jpg" alt="" fill sizes="(min-width: 640px) 340px, 100vw" className="object-cover" />
          </span>
          <div className="add-more-plan__body">
            <h3 id="add-more-plan-cards" className="add-more-plan__name">
              Recipe cards <span className="add-more-plan__tag">Pro</span>
            </h3>
            <p className="add-more-plan__amount">
              {annualPerMonth} <span className="add-more-plan__per">/ month</span>
            </p>
            <p className="add-more-plan__note">Billed yearly at {annualTotal}</p>
            <ul className="add-more-plan__list">
              {ADD_MORE_PRO_BENEFITS.map((line) => (
                <li key={line}>
                  <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
                  {line}
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-primary w-full mt-auto" disabled={busy} onClick={onPro}>
              Get Pro
            </button>
          </div>
        </section>

        <section className="add-more-plan" aria-labelledby="add-more-plan-book">
          <span className="add-more-plan__art add-more-plan__art--book">
            <Image src="/images/cookbook-hardcover.webp" alt="" fill sizes="(min-width: 640px) 340px, 100vw" className="object-contain" />
          </span>
          <div className="add-more-plan__body">
            <h3 id="add-more-plan-book" className="add-more-plan__name">
              A cookbook
            </h3>
            {partner ? (
              <>
                <p className="add-more-plan__amount">
                  Free <span className="add-more-plan__per">for you</span>
                </p>
                <p className="add-more-plan__note">Download and print it as often as you like.</p>
              </>
            ) : (
              <>
                {cookbookPrice && (
                <p className="add-more-plan__amount">
                  <SalePrice
                    price={local(cookbookPrice)}
                    was={discounted && isSaleDiscount(discount) && cookbookFullPrice ? local(cookbookFullPrice) : null}
                    wasClassName="add-more-plan__was"
                  />{" "}
                  <span className="add-more-plan__per">{cookbookPriceLabel(discount, { withPro: true })}</span>
                </p>
                )}
                <p className="add-more-plan__note">Free to build and preview. Pay when you&apos;re ready to print.</p>
              </>
            )}
            <ul className="add-more-plan__list">
              {COOKBOOK_HIGHLIGHTS.map((line) => (
                <li key={line}>
                  <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
                  {line}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn btn-primary w-full mt-auto"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await onCookbook();
                } catch {
                  setError("We couldn't start your cookbook. Please try again.");
                  setBusy(false);
                }
              }}
            >
              {busy && <SpinnerIcon size={ICON_SIZE.sm} />}
              Start a cookbook
            </button>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </section>
      </div>
    </Dialog>
  );
}
