"use client";

import { useEffect, useState } from "react";
import { ICON_SIZE, TrashIcon, XIcon } from "@/components/icons";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Dialog } from "@/components/Dialog";
import { track } from "@/lib/analytics";

export function PrintDialogs({
  showDonateDialog,
  onCloseDonateDialog,
  onPrintThisRecipe,
  onAddMoreWithPro,
  showDeleteRecipeDialog,
  deleteItemTitle,
  deleteItemDescription,
  deletePrimaryLabel,
  deleteVerb = "Delete",
  sectionRecipeCount,
  onCancelDeleteRecipe,
  onConfirmDeleteRecipe,
  onConfirmDeleteSectionRecipes,
}: {
  showDonateDialog: boolean;
  onCloseDonateDialog: () => void;
  /** Print the one recipe after all, inside this click. */
  onPrintThisRecipe: () => void;
  /** The Pro dialog "Add more recipes" opens, plan and period to choose. */
  onAddMoreWithPro: () => void;
  showDeleteRecipeDialog: boolean;
  deleteItemTitle: string;
  deleteItemDescription: string;
  deletePrimaryLabel?: string;
  /** The title's verb. "Remove" for a book's optional pages, which come back
      from the page list; everything else is a Delete. */
  deleteVerb?: "Delete" | "Remove";
  sectionRecipeCount?: number;
  onCancelDeleteRecipe: () => void;
  onConfirmDeleteRecipe: () => void;
  onConfirmDeleteSectionRecipes?: () => void;
}) {
  const [alsoDeleteSectionRecipes, setAlsoDeleteSectionRecipes] = useState(false);
  const showSectionRecipeCheckbox =
    sectionRecipeCount !== undefined && sectionRecipeCount > 0 && Boolean(onConfirmDeleteSectionRecipes);
  useEffect(() => {
    if (showDeleteRecipeDialog) setAlsoDeleteSectionRecipes(false);
  }, [showDeleteRecipeDialog, sectionRecipeCount]);

  function confirmDelete() {
    if (showSectionRecipeCheckbox && alsoDeleteSectionRecipes && onConfirmDeleteSectionRecipes) {
      onConfirmDeleteSectionRecipes();
      return;
    }
    onConfirmDeleteRecipe();
  }

  return (
    <>
      <Dialog
        open={showDonateDialog}
        onClose={onCloseDonateDialog}
        labelledBy="print-success-title"
        className="print-success-dialog no-print"
        backdropClassName="print-success-dialog__backdrop"
        panelClassName="print-success-dialog__panel"
      >
            <button
              type="button"
              className="print-success-dialog__close icon-close-btn"
              aria-label="Close"
              onClick={onCloseDonateDialog}
            >
              <XIcon size={ICON_SIZE.md} />
            </button>
            {/* In place of the first card print (Amelia, 2026-12-21; after it
                from 2026-12-19): Pro puts the rest in the same print, or this
                one prints now. Change recipe moved to the toast after the
                print (usePrintReadiness `offerNextRecipe`). */}
            <h2 id="print-success-title" className="another-recipe__title">Have more recipes to print?</h2>
            <p className="another-recipe__body">Save yourself trips to the printer by adding all your recipes and printing them together.</p>
            <div className="another-recipe__actions">
              <button type="button" className="btn btn-primary w-full" onClick={() => {
                  // As "Add more recipes" counts it, with where it came from.
                  track("pro_feature_encountered", { feature: "batch_print", source: "before_print_dialog" });
                  onAddMoreWithPro();
                }}>
                Add more recipes with Pro
              </button>
              <button type="button" className="btn btn-secondary w-full" onClick={onPrintThisRecipe}>
                Print this recipe
              </button>
            </div>
      </Dialog>
      {/* The shared confirm, not a second one built on the panel above. */}
      <ConfirmDialog
        open={showDeleteRecipeDialog}
        title={`${deleteVerb} ${deleteItemTitle}?`}
        description={deleteItemDescription}
        confirmLabel={deletePrimaryLabel ?? "Delete"}
        confirmIcon={<TrashIcon size={ICON_SIZE.md} />}
        autoFocusConfirm
        onCancel={onCancelDeleteRecipe}
        onConfirm={confirmDelete}
      >
        {showSectionRecipeCheckbox && (
          <label className="confirm-dialog__checkbox">
            <input
              type="checkbox"
              checked={alsoDeleteSectionRecipes}
              onChange={(event) => setAlsoDeleteSectionRecipes(event.target.checked)}
            />
            <span>
              Also delete the {sectionRecipeCount} recipe{sectionRecipeCount === 1 ? "" : "s"} in this chapter
            </span>
          </label>
        )}
      </ConfirmDialog>
      {/* The "switch back to recipe cards?" confirm lived here. It is gone:
          before a book is bought the switch is reversible exploration and has
          nothing to warn about, and once bought there is no switch at all —
          leaving is an explicit "New recipe cards" action that forks a
          separate project. See `renderModeSwitch` in app/print/page.tsx. */}
    </>
  );
}
