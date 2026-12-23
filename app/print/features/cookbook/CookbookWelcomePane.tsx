"use client";

/**
 * The new cookbook's welcome (the `cookbook` feature, docs/print-architecture.md):
 * the dialog and what it reports. Its last step is the Add dialog
 * (features/add/AddRecipePane), opened from here with "Step 3 of 3" over it.
 * Reads the stores it needs (app/print/state/stores.tsx). Its one effect
 * counts the book's recipes for `cookbook_recipes_reached`.
 */
import { useRef, type ReactNode } from "react";
import { CookbookWelcomeDialog, WELCOME_ADD_STEP, type StudioWelcome } from "@/components/CookbookWelcomeDialog";
import { isRecipeEntry } from "@/lib/bookPages";
import { track } from "@/lib/analytics";
import { useCookbookMilestones } from "./useCookbookMilestones";
import { useAddDialogStore, usePageDialogsStore, useQueueStore } from "@/app/print/state/stores";

export interface CookbookWelcomePaneProps {
  cookbookPrice: string;
  partner: boolean;
  studio?: StudioWelcome;
  cookbookMode: boolean;
  cookbookProjectId: string | null;
}

export function CookbookWelcomePane({ cookbookPrice, partner, studio, cookbookMode, cookbookProjectId }: CookbookWelcomePaneProps): ReactNode {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { showCookbookOfferDialog, setShowCookbookOfferDialog } = usePageDialogsStore();
  const { setShowAddRecipeDialog, setAddDialogFrom, setSwapDialogOpen, setAddDialogWelcome } = useAddDialogStore();
  const queue = useQueueStore();
  // The book whose welcome reached its last step in this visit, for the milestones.
  const reachedAddFor = useRef<string | null | undefined>(undefined);
  useCookbookMilestones({
    cookbookMode,
    cookbookId: cookbookProjectId,
    items: queue.items,
    recipeStep: () => (reachedAddFor.current === cookbookProjectId ? "import" : undefined),
  });

  return (
    <CookbookWelcomeDialog
      open={showCookbookOfferDialog}
      price={cookbookPrice}
      partner={partner}
      studio={studio}
      onAddRecipes={(via) => {
        track("cookbook_tour_step", { step: WELCOME_ADD_STEP.at, via, recipeStep: "import" });
        reachedAddFor.current = cookbookProjectId;
        setShowCookbookOfferDialog(false);
        // The Add dialog as it opens from the rail's Add, with the step over it.
        setAddDialogFrom("new");
        setSwapDialogOpen(false);
        setAddDialogWelcome(true);
        setShowAddRecipeDialog(true);
      }}
      onClose={() => {
        // The X, Escape and the backdrop only dismiss the panel. The cook
        // just watched this book get built; closing the thing sitting on top
        // of it is not a decision to throw it away.
        track("cookbook_onboarding_dismissed", {
          price: cookbookPrice,
          via: "close",
          recipeCount: queue.items.filter(isRecipeEntry).length,
        });
        setShowCookbookOfferDialog(false);
      }}
    />
  );
}
