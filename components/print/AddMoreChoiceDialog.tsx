"use client";

import { Dialog } from "@/components/Dialog";
import { ProDialogArt } from "@/components/ProDialogArt";
import { SalePrice } from "@/components/SalePrice";
import { CrownIcon, ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";
import { cookbookPriceLabel, isSaleDiscount, type CookbookDiscount } from "@/lib/cookbookProduct";
import { FREE_COOKBOOK_RECIPES, IMPORT_ALLOWANCE_LIVE } from "@/lib/freeImports";
import { PRO_DIALOG_IMAGES, type ProDialogImage } from "@/lib/proUpgradeCopy";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { useEffect, useState } from "react";

const COOKBOOK_ART: ProDialogImage[] = [
  {
    src: "/images/cookbook-cover-wide.jpg",
    alt: "A printed spiral-bound family cookbook with a cover of food photos",
    width: 2176,
    height: 1451,
  },
];
const PRO_ART: ProDialogImage[] = [PRO_DIALOG_IMAGES.several];

/**
 * What "Add more" on free recipe cards opens (Amelia, 2026-12-07): the two
 * ways to print more than one recipe, side by side, instead of the Pro
 * upsell alone. Pro keeps printing cards; a cookbook turns the cards into a
 * book. Book-makers used to buy Pro by mistake, so each path says what it is
 * and what it costs, and the cookbook says it isn't a subscription.
 *
 * Pro opens the one Pro dialog (`openProUpgradeDialog`); the cookbook is
 * "Make a cookbook" from the cards' ⋯ (`makeCookbookFromCards`), carrying
 * the recipes already on the cards.
 */
export function AddMoreChoiceDialog({
  open,
  onClose,
  onPro,
  onCookbook,
  signedIn,
  price,
  fullPrice,
  discount = null,
  partner = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Opens the Pro upgrade dialog. */
  onPro: () => void;
  /** Starts a cookbook with these cards' recipes. Rejects if it couldn't. */
  onCookbook: () => Promise<void>;
  /** Signed in, every imported recipe is already in Your recipes. */
  signedIn: boolean;
  price: string;
  fullPrice?: string;
  discount?: CookbookDiscount | null;
  partner?: boolean;
}) {
  const { label: local, annualPerMonth } = useVisitorPrices();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
  }, [open]);

  if (!open) return null;
  const discounted = Boolean(fullPrice && fullPrice !== price);

  return (
    <Dialog
      onClose={busy ? () => {} : onClose}
      closeDisabled={busy}
      labelledBy="add-more-choice-title"
      className="fixed inset-0 z-[var(--z-dialog)] flex items-end sm:items-center justify-center dialog-scrim p-0 sm:px-cp-4 sm:py-cp-6"
      panelClassName="panel panel--modal mobile-sheet-panel w-full sm:max-w-[720px] max-h-[92dvh] sm:max-h-[calc(100dvh-48px)] overflow-y-auto rounded-t-2xl rounded-b-none sm:rounded-2xl border-0 sm:border p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-cp-6 flex flex-col gap-cp-4 relative"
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

      <div>
        <h2 id="add-more-choice-title" className="pr-10 text-cp-dialog-title font-extrabold tracking-tight">
          Add more recipes
        </h2>
        <p className="mt-cp-1 text-cp-body text-ink-soft">
          Free prints one recipe at a time. Here are two ways to print more.
        </p>
      </div>

      {/* Pro on the left, the cookbook on the right: the order Amelia named
          them in, and the filled button on the commit side. Stacked in the
          same order on a phone, so the cookbook's button is nearest the
          thumb. Pictures on a computer only, as in every dialog with one. */}
      <div className="grid grid-cols-1 gap-cp-3 sm:grid-cols-2">
        <section className="add-more-choice" aria-labelledby="add-more-choice-pro">
          <ProDialogArt images={PRO_ART} className="add-more-choice__art add-more-choice__art--top hidden sm:block" />
          <div className="add-more-choice__body">
            <h3 id="add-more-choice-pro" className="text-cp-body font-bold">
              More recipe cards with Pro
            </h3>
            <p className="text-cp-small text-ink-soft">
              Print several recipes at once as cards, in every theme and size.
            </p>
            <p className="add-more-choice__price">
              {annualPerMonth} <span className="add-more-choice__per">a month, billed yearly</span>
            </p>
          </div>
          <button type="button" className="btn btn-premium w-full" disabled={busy} onClick={onPro}>
            <CrownIcon size={ICON_SIZE.md} />
            Add more with Pro
          </button>
        </section>

        <section className="add-more-choice" aria-labelledby="add-more-choice-cookbook">
          <ProDialogArt images={COOKBOOK_ART} className="add-more-choice__art hidden sm:block" />
          <div className="add-more-choice__body">
            <h3 id="add-more-choice-cookbook" className="text-cp-body font-bold">
              A printed cookbook
            </h3>
            <p className="text-cp-small text-ink-soft">
              {signedIn
                ? "Turn these cards into a book. Every recipe you've imported is already in Your recipes, ready to add."
                : "Turn these cards into a book, with chapters, contents and a cover."}
            </p>
            <p className="add-more-choice__price">
              {partner ? (
                <>
                  Free <span className="add-more-choice__per">for you</span>
                </>
              ) : price ? (
                <>
                  <SalePrice
                    price={local(price)}
                    was={discounted && isSaleDiscount(discount) && fullPrice ? local(fullPrice) : null}
                    wasClassName="cookbook-tour__was"
                  />{" "}
                  <span className="add-more-choice__per">
                    {cookbookPriceLabel(discounted ? discount : null, { withPro: true, deadline: false })}, not a
                    subscription
                  </span>
                </>
              ) : null}
            </p>
            {!partner && IMPORT_ALLOWANCE_LIVE && (
              <p className="text-cp-label text-ink-soft">Preview up to {FREE_COOKBOOK_RECIPES} recipes free.</p>
            )}
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={busy}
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
            {busy && <SpinnerIcon size={ICON_SIZE.md} />}
            Start a cookbook
          </button>
        </section>
      </div>
    </Dialog>
  );
}
