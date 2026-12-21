"use client";

import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { PartnerCookbookPrice } from "@/components/PartnerCookbookPrice";
import { ProDialogArt } from "@/components/ProDialogArt";
import type { ProDialogImage } from "@/lib/proUpgradeCopy";
import { Checkbox } from "@/components/Controls";
import { CheckIcon, ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";
import { StudioCookbookPrice } from "@/components/StudioCookbookPrice";

/** A printed cookbook's cover (Amelia, 2026-11-22): the thing being made,
    not an open page. The book sits in the middle of the photo, which is what
    stays when the panel crops its sides. */
const ART: ProDialogImage[] = [
  {
    src: "/images/cookbook-on-table-centered.jpg",
    alt: "A printed spiral-bound family cookbook with a cover of food photos",
    width: 1235,
    height: 926,
  },
];

// Three, each one line (Amelia, 2026-11-22: the dialog was too much).
export const COOKBOOK_HIGHLIGHTS = [
  "Each recipe becomes a real cookbook page, with its photo.",
  "Chapters, contents and a cover, done for you.",
  "Print at home, at a copy shop or as a hardcover.",
] as const;

/**
 * "Make a cookbook" from recipe cards (the cards' ⋯ menu).
 *
 * A cook who gets here is already using RecipePrinter, so instead of the
 * four-step cookbook welcome they get its highlights on one screen, with the
 * price (Studio's), and the same "keep them the same" choice as
 * "Print as recipe cards" (Amelia, 2026-11-22). The book then opens without
 * the welcome.
 */
export function MakeCookbookDialog({
  open,
  onClose,
  recipeCount,
  price,
  partner = false,
  onMake,
}: {
  open: boolean;
  onClose: () => void;
  /** The cards' recipes, all of which go into the book in the end. */
  recipeCount: number;
  price: string;
  /** A partner's books are free: no price. */
  partner?: boolean;
  /** Rejects if the book could not be made; the dialog stays open then. */
  onMake: (keepInSync: boolean) => Promise<void>;
}) {
  const [keepInSync, setKeepInSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setKeepInSync(true);
    setBusy(false);
    setError(null);
  }, [open]);

  // Nothing to draw while closed, and the price may not have loaded yet.
  if (!open || !price) return null;

  return (
    <Dialog
      onClose={busy ? () => {} : onClose}
      closeDisabled={busy}
      labelledBy="make-cookbook-title"
      // The Pro dialog's shell, so every dialog with a picture is the same
      // shape: the picture on the left on a computer, none on a phone, the
      // words and the one button on the right. At least 356px tall on a
      // computer, so the picture has room: what it is at the top, the choice
      // and the button at the bottom, the price centred between.
      className="sheet-scrim"
      panelClassName="sheet sheet--split sheet--lg sm:min-h-[356px]"
      portal
    >
      <div className="flex min-w-0 flex-1 flex-col gap-cp-5 p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:overflow-y-auto sm:p-cp-6 sm:justify-between">
        <button
          type="button"
          className="icon-close-btn absolute right-3 top-3 z-10"
          aria-label="Close"
          disabled={busy}
          onClick={onClose}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>

        {/* Three groups spread through the height (Amelia, 2026-11-22): what
            it is at the top, the choice and the button at the bottom, and the
            price centred between them. */}
        <div>
          <h2 id="make-cookbook-title" className="pr-8 text-cp-dialog-title font-extrabold tracking-tight">
            Make a cookbook from these recipes
          </h2>
          <ul className="mt-cp-3 flex flex-col gap-[4px]">
            {COOKBOOK_HIGHLIGHTS.map((line) => (
              <li key={line} className="flex items-start gap-cp-2 text-cp-small text-ink-soft">
                <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
                {line}
              </li>
            ))}
          </ul>
        </div>

        {/* The price in the box it has everywhere else (the cookbook welcome). */}
        {partner ? (
          <PartnerCookbookPrice className="cookbook-tour__price !mt-0" />
        ) : (
          <div className="cookbook-tour__price !mt-0">
            <StudioCookbookPrice />
          </div>
        )}

        {/* Pinned: on a phone the picture-less column can run past the
            screen, and this is the only way forward. */}
        <div className="sheet__footer gap-cp-3">
          <Checkbox
            checked={keepInSync}
            onChange={(event) => setKeepInSync(event.target.checked)}
            label="Recipe edits update both the cards and the cookbook"
          />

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
              // Pressable with no recipes yet: say what's missing instead.
              if (recipeCount === 0) {
                setError("Add a recipe first, then make your cookbook from it.");
                return;
              }
              setBusy(true);
              setError(null);
              try {
                await onMake(keepInSync);
              } catch {
                setError("We couldn't make your cookbook. Please try again.");
                setBusy(false);
              }
            }}
          >
            {busy && <SpinnerIcon size={ICON_SIZE.md} />}
            Make my cookbook
          </button>
        </div>
      </div>
      {/* After the words, so first focus lands there; drawn first on a
          computer, and not at all on a phone, as in the Pro dialog. Narrower
          than the Pro dialog's (40% of 770px, Amelia, 2026-11-22): the cover
          is a tall book, and a wide panel was mostly empty background. */}
      <ProDialogArt images={ART} className="hidden sm:order-first sm:block sm:w-[40%] sm:shrink-0" />
    </Dialog>
  );
}
