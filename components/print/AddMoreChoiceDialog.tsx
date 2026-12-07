"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { ChevronRightIcon, ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";
import { PRO_DIALOG_IMAGES } from "@/lib/proUpgradeCopy";

/**
 * What "Add more" on free recipe cards opens (Amelia, 2026-12-07): one
 * question about the cook's project, not our plans. Two big rows, no prices
 * and no buttons:
 *
 * - Recipe cards goes on to the Pro dialog, where the price is in context.
 * - A cookbook makes a book from these cards (`makeCookbookFromCards`, the
 *   same path as the cards' ⋯ "Make a cookbook"), carrying the recipes
 *   already on them, so nothing just made is lost.
 */
export function AddMoreChoiceDialog({
  open,
  onClose,
  onPro,
  onCookbook,
}: {
  open: boolean;
  onClose: () => void;
  /** Opens the Pro upgrade dialog. */
  onPro: () => void;
  /** Starts a cookbook with these cards' recipes. Rejects if it couldn't. */
  onCookbook: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
  }, [open]);

  if (!open) return null;

  return (
    <Dialog
      onClose={busy ? () => {} : onClose}
      closeDisabled={busy}
      labelledBy="add-more-choice-title"
      className="fixed inset-0 z-[var(--z-dialog)] flex items-end sm:items-center justify-center dialog-scrim p-0 sm:px-cp-4 sm:py-cp-6"
      panelClassName="panel panel--modal mobile-sheet-panel w-full sm:max-w-[480px] max-h-[92dvh] overflow-y-auto rounded-t-2xl rounded-b-none sm:rounded-2xl border-0 sm:border p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-cp-6 flex flex-col gap-cp-4 relative"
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
      <div>
        <h2 id="add-more-choice-title" className="pr-10 text-cp-dialog-title font-extrabold tracking-tight">
          Add more recipes
        </h2>
        <p className="mt-cp-1 text-cp-body text-ink-soft">What are you making?</p>
      </div>

      <div className="flex flex-col gap-cp-3">
        <button type="button" className="add-more-choice" disabled={busy} onClick={onPro}>
          <span className="add-more-choice__thumb">
            <Image src={PRO_DIALOG_IMAGES.cards.src} alt="" fill sizes="64px" className="object-cover" />
          </span>
          <span className="add-more-choice__text">
            <span className="add-more-choice__name">Recipe cards</span>
            <span className="add-more-choice__line">Print several at once, in any theme and size. Included with Pro.</span>
          </span>
          <ChevronRightIcon size={ICON_SIZE.md} className="shrink-0 text-ink-soft" />
        </button>

        <button
          type="button"
          className="add-more-choice"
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
          <span className="add-more-choice__thumb">
            <Image src="/images/cookbook-cover-wide.jpg" alt="" fill sizes="64px" className="object-cover" />
          </span>
          <span className="add-more-choice__text">
            <span className="add-more-choice__name">A cookbook</span>
            <span className="add-more-choice__line">Put your recipes in a printed book. Free to build and preview.</span>
          </span>
          {busy ? (
            <SpinnerIcon size={ICON_SIZE.md} className="shrink-0 text-ink-soft" />
          ) : (
            <ChevronRightIcon size={ICON_SIZE.md} className="shrink-0 text-ink-soft" />
          )}
        </button>

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
