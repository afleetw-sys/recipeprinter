"use client";

/**
 * The new cookbook's welcome (the `cookbook` feature, docs/print-architecture.md):
 * the dialog, its last step's ways into the book, and what it reports. Moved
 * out of the print page with the recipe step (2026-12-16); reads the stores it
 * needs (app/print/state/stores.tsx). Its one effect counts the book's
 * recipes for `cookbook_recipes_reached`.
 */
import { useMemo, useRef, type ReactNode } from "react";
import type { User } from "firebase/auth";
import { CookbookWelcomeDialog, type StudioWelcome } from "@/components/CookbookWelcomeDialog";
import type { WelcomeRecipesConfig, WelcomeRecipesOutcome } from "@/components/CookbookWelcomeRecipes";
import type { SavedRecipesSourceConfig } from "@/components/import/SavedRecipesSource";
import type { CookbookDiscount } from "@/lib/cookbookProduct";
import { isRecipeEntry } from "@/lib/bookPages";
import { track } from "@/lib/analytics";
import type { QueueItem } from "@/types/recipe";
import { useCookbookMilestones } from "./useCookbookMilestones";
import { usePageDialogsStore, usePrintJobStore, useProjectMetaStore, useQueueStore, useRecipeChoiceStore } from "@/app/print/state/stores";

export interface CookbookWelcomePaneProps {
  cookbookPrice: string;
  cookbookFullPrice: string;
  discount: CookbookDiscount | null;
  partner: boolean;
  pro: boolean;
  studio?: StudioWelcome;
  recipeCount: number;
  cookbookMode: boolean;
  cookbookProjectId: string | null;
  cookPilotUser: User | null;
  cookPilotAuthReady: boolean;
  savedRecipesSource: SavedRecipesSourceConfig | null;
  /** Dialogs an import on the last step can open, which the welcome steps
      aside for (they are drawn under it). */
  recipeChoiceAnchorPresent: boolean;
  bookCapOpen: boolean;
  showProUpgradeDialog: boolean;
}

export function CookbookWelcomePane({ cookbookPrice, cookbookFullPrice, discount, partner, pro, studio, recipeCount, cookbookMode, cookbookProjectId, cookPilotUser, cookPilotAuthReady, savedRecipesSource, recipeChoiceAnchorPresent, bookCapOpen, showProUpgradeDialog }: CookbookWelcomePaneProps): ReactNode {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { showCookbookOfferDialog, setShowCookbookOfferDialog, showCookPilotLogin } = usePageDialogsStore();
  const { recipeChoice } = useRecipeChoiceStore();
  const queue = useQueueStore();
  const projectMeta = useProjectMetaStore();
  const { removeFromJob } = usePrintJobStore();
  // Which last step this book's welcome showed, for the milestones.
  const recipeStepRef = useRef<{ bookId: string | null; recipeStep: "pick" | "import" } | null>(null);
  useCookbookMilestones({
    cookbookMode,
    cookbookId: cookbookProjectId,
    items: queue.items,
    recipeStep: () => (recipeStepRef.current?.bookId === cookbookProjectId ? recipeStepRef.current.recipeStep : undefined),
  });

  const recipes = useMemo<WelcomeRecipesConfig>(
    () => ({
      uid: cookPilotUser?.uid ?? null,
      authReady: cookPilotAuthReady,
      currentProjectId: cookbookProjectId,
      items: queue.items,
      // Copies of what the cook already has: uncounted, and held to the book's
      // own limits (lib/queue.ts `addReadyRecipes`), the same as Your recipes
      // in the Add dialog.
      onAddSaved: (copies: QueueItem[]) => queue.addReadyRecipes(copies, { pickedAsMulti: true }),
      onAddUrl: queue.addUrl,
      onAddImageFiles: queue.addImageFiles,
      onAddText: queue.addText,
      onAddReadyRecipes: (picks: QueueItem[]) => queue.addReadyRecipes(picks),
      // As a book page's own delete does (usePageDeletion): out of the job,
      // then the queue. Saved recipes keep their copy.
      onRemove: (ids: string[]) => {
        removeFromJob(ids);
        ids.forEach((id) => queue.remove(id));
      },
      lastSource: projectMeta.meta.lastImportSource ?? "url",
      onSourceUsed: projectMeta.setLastImportSource,
      savedSource: savedRecipesSource,
    }),
    // The queue's add methods are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cookPilotUser, cookPilotAuthReady, cookbookProjectId, queue.items, projectMeta.meta.lastImportSource, savedRecipesSource, removeFromJob],
  );

  /** Recipes in the book now, importing ones included. */
  const bookRecipes = () => queue.items.filter(isRecipeEntry).length;

  return (
    <CookbookWelcomeDialog
      open={showCookbookOfferDialog}
      // Drawn under the welcome, so it steps aside while one is up.
      suspended={Boolean(recipeChoice && recipeChoiceAnchorPresent) || bookCapOpen || showProUpgradeDialog || showCookPilotLogin}
      price={cookbookPrice}
      fullPrice={cookbookFullPrice !== cookbookPrice ? cookbookFullPrice : undefined}
      discount={discount}
      partner={partner}
      pro={pro}
      studio={studio}
      recipes={recipes}
      onClose={(recipeStep) => {
        // The X, Escape and the backdrop only dismiss the panel. The cook
        // just watched this book get built; closing the thing sitting on top
        // of it is not a decision to throw it away. Recipes imported on the
        // last step stay in the book.
        track("cookbook_onboarding_dismissed", {
          price: cookbookPrice,
          via: "close",
          ...(recipeStep ? { recipeStep } : {}),
          recipeCount: bookRecipes(),
        });
        if (recipeStep) recipeStepRef.current = { bookId: cookbookProjectId, recipeStep };
        setShowCookbookOfferDialog(false);
      }}
      onDone={(outcome: WelcomeRecipesOutcome) => {
        recipeStepRef.current = { bookId: cookbookProjectId, recipeStep: outcome.recipeStep };
        if (outcome.via === "skip") {
          // Create cookbook with nothing ticked: an empty book.
          track("cookbook_onboarding_dismissed", { price: cookbookPrice, via: "skip", recipeStep: outcome.recipeStep, recipeCount: 0 });
        } else {
          track("cookbook_onboarding_started", {
            price: cookbookPrice,
            hasRecipes: recipeCount > 0,
            recipeStep: outcome.recipeStep,
            choice: outcome.picked > 0 && outcome.kept > 0 ? "both" : outcome.picked > 0 ? "picked" : "imported",
            recipeCount: outcome.picked + outcome.kept,
            savedCount: outcome.savedCount,
            picked: outcome.picked,
            imported: outcome.kept,
          });
        }
        // Into the book, from its cover: the recipes are in the rail and
        // after the contents, and a book with none has Add recipes where it
        // always is.
        setShowCookbookOfferDialog(false);
      }}
    />
  );
}
