"use client";

/**
 * An import that found more recipes than the account or book can take, and
 * a full book (the `upgrade` feature, docs/print-architecture.md). Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import { MULTI_RECIPE_FOUND_TRIGGER } from "@/lib/proUpgradeCopy";
import { needsChoice, RecipeChoice } from "@/lib/recipeChoice";
import { FoundRecipesDialog } from "@/components/FoundRecipesDialog";
import { FREE_COOKBOOK_RECIPES } from "@/lib/freeImports";
import { BookCapDialog } from "@/components/print/BookCapDialog";
import { CookbookOffer, isSaleDiscount } from "@/lib/cookbookProduct";
import { QueueItem, Recipe } from "@/types/recipe";
import { BookCapInfo } from "@/lib/queue";
import { Dispatch, SetStateAction } from "react";
import { useQueueStore, useRecipeChoiceStore } from "@/app/print/state/stores";

export interface ImportLimitDialogsProps {
  recipeChoiceAnchorPresent: boolean;
  recipeChoiceLimit: number | null;
  /** Each recipe added from it counts as a free import (useImportGates). */
  recipeChoiceCounts: boolean;
  showProUpgradeDialog: boolean;
  cookbookMode: boolean;
  cookbookPrice: string;
  cookbookOffer: CookbookOffer;
  cookbookFullPrice: string;
  cookbookPurchaseBusy: boolean;
  deckMobile: boolean;
  addChosen: (choice: RecipeChoice, chosen: Recipe[]) => number;
  purchaseCookbookAndContinue: (onUnlocked: (freshPurchase: boolean) => void) => Promise<void>;
  openProUpgradeDialog: (trigger: string) => void;
  bookCapDialog: BookCapInfo | null;
  setBookCapDialog: Dispatch<SetStateAction<BookCapInfo | null>>;
  setAddAfterBookBought: (recipes: QueueItem[] | null) => void;
}

export function ImportLimitDialogs({ recipeChoiceAnchorPresent, recipeChoiceLimit, recipeChoiceCounts, showProUpgradeDialog, cookbookMode, cookbookPrice, cookbookOffer, cookbookFullPrice, cookbookPurchaseBusy, deckMobile, addChosen, purchaseCookbookAndContinue, openProUpgradeDialog, bookCapDialog, setBookCapDialog, setAddAfterBookBought }: ImportLimitDialogsProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { recipeChoice, holdRecipeChoice, settleRecipeChoice } = useRecipeChoiceStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const queue = useQueueStore();
  return (
    <>
      {/* An import found more recipes than this account or book can take:
          which ones, or the way to all of them. Behind the upgrade dialog it
          opens, never under it: closing that comes straight back here, and
          buying adds them all (the `recipeChoice` effect). */}
      {recipeChoice &&
        queue.hydrated &&
        recipeChoiceAnchorPresent &&
        needsChoice(recipeChoice.recipes.length, recipeChoiceLimit, recipeChoiceCounts) &&
        !showProUpgradeDialog && (
          <FoundRecipesDialog
            key={recipeChoice.itemId}
            choice={recipeChoice}
            limit={recipeChoiceLimit}
            counts={recipeChoiceCounts}
            cookbook={cookbookMode}
            bookPrice={cookbookPrice}
            bookWasPrice={isSaleDiscount(cookbookOffer.discount) ? cookbookFullPrice : null}
            busy={cookbookMode && cookbookPurchaseBusy}
            phone={deckMobile}
            onAdd={(chosen) => {
              addChosen(recipeChoice, chosen);
              settleRecipeChoice(recipeChoice.itemId);
            }}
            onCancel={() => {
              queue.addChosenRecipes(recipeChoice, []);
              settleRecipeChoice(recipeChoice.itemId);
            }}
            onGetAll={(picked) => {
              // Still ticked if they come back without buying.
              holdRecipeChoice({ ...recipeChoice, picked });
              if (cookbookMode) {
                // Bought, the book has no cap and the effect adds them all.
                void purchaseCookbookAndContinue(() => {});
              } else {
                openProUpgradeDialog(MULTI_RECIPE_FOUND_TRIGGER);
              }
            }}
          />
        )}
      {bookCapDialog && (
        <BookCapDialog
          found={bookCapDialog.found}
          kept={bookCapDialog.kept}
          freeRecipes={FREE_COOKBOOK_RECIPES}
          price={cookbookPrice}
          wasPrice={isSaleDiscount(cookbookOffer.discount) ? cookbookFullPrice : null}
          willAddRest={Boolean(bookCapDialog.withheld?.length)}
          busy={cookbookPurchaseBusy}
          onClose={() => setBookCapDialog(null)}
          onBuy={() => {
            const withheld = bookCapDialog.withheld ?? null;
            void purchaseCookbookAndContinue(() => {
              setBookCapDialog(null);
              if (withheld?.length) setAddAfterBookBought(withheld);
            });
          }}
        />
      )}
    </>
  );
}
