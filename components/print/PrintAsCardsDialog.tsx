"use client";

import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { BookRecipePicker, type BookRecipe } from "@/components/BookRecipePicker";
import { ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";

/**
 * "Print as recipe cards": which of the book's recipes to print as cards.
 *
 * The same searchable list a chapter's "Add existing" uses, so a book of three
 * hundred recipes is as easy to pick from as one of three. It opens with every
 * recipe ticked (Amelia, 2026-12-23), so the common case is one press; opened
 * from chosen recipes in the rail, it opens with those.
 *
 * The cards open as a new job holding those recipes, saved to Projects. An
 * edit on either side is offered to the other and never made for the cook
 * (lib/linkedRecipes).
 */
export function PrintAsCardsDialog({
  open,
  onClose,
  recipes,
  initialIds,
  onPrint,
}: {
  open: boolean;
  onClose: () => void;
  recipes: BookRecipe[];
  /** What to open with ticked; empty for all of them. */
  initialIds: string[];
  /** Resolves once the cards are on their way, or rejects if they could not
      be made; the dialog stays open on a failure so the choice isn't lost. */
  onPrint: (itemIds: string[]) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setSelected(new Set(initialIds.length > 0 ? initialIds : recipes.map(({ item }) => item.id)));
    setError(null);
    // Ticks what was there when it opened, not whatever the book does after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const count = selected.size;
  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onClose}
      labelledBy="print-as-cards-title"
      className="recipe-add-dialog no-print"
      backdropClassName="recipe-add-dialog__backdrop"
      panelClassName="recipe-add-dialog__panel"
    >
      <div className="recipe-add-dialog__header">
        <h2 id="print-as-cards-title">Print as recipe cards</h2>
        <button
          type="button"
          className="recipe-add-dialog__close icon-close-btn"
          aria-label="Close"
          onClick={onClose}
          disabled={busy}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>
      </div>
      <div className="recipe-add-dialog__body">
        <BookRecipePicker recipes={recipes} selectedIds={selected} onSelectedIdsChange={(ids) => {
            setSelected(ids);
            setError(null);
          }} />
      </div>
      <div className="recipe-add-dialog__footer flex flex-col gap-cp-3">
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
            // Pressable with nothing ticked: say what to do instead of greying out.
            if (count === 0) {
              setError("Tick the recipes you want to print as cards.");
              return;
            }
            setBusy(true);
            setError(null);
            try {
              // In book order, not the order they were ticked in.
              await onPrint(recipes.map(({ item }) => item.id).filter((id) => selected.has(id)));
            } catch {
              setError("We couldn't open those cards. Please try again.");
              setBusy(false);
            }
          }}
        >
          {busy && <SpinnerIcon size={ICON_SIZE.md} />}
          {count > 1 ? `Print ${count} recipes as cards` : "Print as a recipe card"}
        </button>
      </div>
    </Dialog>
  );
}
