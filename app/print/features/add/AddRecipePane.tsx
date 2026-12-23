"use client";

/**
 * The Add dialog (the `add` feature, docs/print-architecture.md), with
 * "Your recipes" in it for a signed-in cook. Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import { AddRecipeDialog } from "@/components/AddRecipeDialog";
import { WELCOME_ADD_STEP, WELCOME_ADD_TITLE } from "@/components/CookbookWelcomeDialog";
import { isRecipeEntry } from "@/lib/bookPages";
import { track } from "@/lib/analytics";
import { SavedRecipesContext } from "@/components/import/SavedRecipesSource";
import { CollectRecipesContext, type CollectRecipesEntry } from "@/components/import/CollectRecipesContext";
import { QueueItem, Section } from "@/types/recipe";
import { useAddDialogStore, useAddTargetStore, usePageDialogsStore, useProjectMetaStore, useQueueStore } from "@/app/print/state/stores";

export interface AddRecipePaneProps {
  savedRecipesSource: { uid: string | null; currentProjectId: string; onAdd: (copies: QueueItem[]) => Promise<number>; } | null;
  armSwap: () => void;
  multiRecipeAddLocked: boolean;
  singleRecipeOnly: boolean;
  openProUpgradeDialog: (trigger: string) => void;
  addChapterTarget: { options: { id: string; label: string; }[]; value: string | null; onChange: (sectionId: string) => void; onNewChapter?: () => void; } | undefined;
  sections: Section[];
  /** Recipes an unbought cookbook's free preview still has room for; null
      when there's no cap (lib/cookbookFreeSize.ts). */
  bookRoom: number | null;
  /** A cookbook's Collect recipes, a source beside the recipe apps. */
  collectRecipes: CollectRecipesEntry | null;
}

export function AddRecipePane({ savedRecipesSource, armSwap, multiRecipeAddLocked, singleRecipeOnly, openProUpgradeDialog, addChapterTarget, sections, bookRoom, collectRecipes }: AddRecipePaneProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { swapRef, cancelSwap } = useAddTargetStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { showAddRecipeDialog, setShowAddRecipeDialog, setAddDialogFrom, setSwapDialogOpen, swapDialogOpen, addDialogFrom, addDialogWelcome, setAddDialogWelcome } = useAddDialogStore();
  const { welcomeAddSource } = usePageDialogsStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const queue = useQueueStore();
  const projectMeta = useProjectMetaStore();
  return (
    <>
      {/* "Your recipes" in the Add dialog: signed in only (it reads the
          account's projects), and not for "Change recipe", which takes one. */}
      <CollectRecipesContext.Provider value={collectRecipes}>
      <SavedRecipesContext.Provider value={savedRecipesSource}>
      <AddRecipeDialog
        open={showAddRecipeDialog}
        onClose={(added) => {
          if (addDialogWelcome) {
            // The welcome's last step, answered the way the Add dialog always
            // is: something added, or closed.
            const recipeCount = queue.items.filter(isRecipeEntry).length;
            if (added) track("cookbook_onboarding_started", { hasRecipes: recipeCount > 0, recipeStep: "import", choice: "imported", recipeCount });
            else track("cookbook_onboarding_dismissed", { via: "close", recipeStep: "import", recipeCount });
            setAddDialogWelcome(false);
          }
          setShowAddRecipeDialog(false);
          setAddDialogFrom("new");
          setSwapDialogOpen(false);
          // Closed without adding anything: the swap never happened.
          if (swapRef.current && !swapRef.current.baseline) cancelSwap();
        }}
        title={swapDialogOpen ? "Print a different recipe" : addDialogWelcome ? WELCOME_ADD_TITLE : undefined}
        step={addDialogWelcome ? WELCOME_ADD_STEP : undefined}
        primarySource={addDialogWelcome ? (welcomeAddSource ?? undefined) : undefined}
        replacing={swapDialogOpen}
        items={queue.items}
        onAddUrl={(url) => {
          armSwap();
          queue.addUrl(url);
        }}
        onAddImageFiles={(files, label) => {
          armSwap();
          queue.addImageFiles(files, label);
        }}
        onAddText={(text) => {
          armSwap();
          queue.addText(text);
        }}
        onAddReadyRecipes={(recipes) => {
          armSwap();
          const replacesId = swapRef.current?.oldId;
          return queue.addReadyRecipes(recipes, replacesId ? { replacesId } : undefined);
        }}
        lastSource={projectMeta.meta.lastImportSource ?? "url"}
        onSourceUsed={projectMeta.setLastImportSource}
        libraryLocked={multiRecipeAddLocked && !swapDialogOpen}
        librarySingleSelect={swapDialogOpen || (singleRecipeOnly && !multiRecipeAddLocked)}
        bookRoom={swapDialogOpen ? null : bookRoom}
        onLibraryLockedTap={() => {
          track("pro_feature_encountered", { feature: "batch_print", source: "add_more_recipes" });
          openProUpgradeDialog("add_more_recipes");
        }}
        chapterTarget={addChapterTarget}
        from={addDialogFrom}
        bookRecipes={
          addChapterTarget
            ? {
                // Finished recipes only: one still importing has nothing to
                // show yet and lands where it was aimed anyway.
                recipes: sections.flatMap((section) =>
                  section.items
                    .filter((item) => item.status === "ready")
                    .map((item) => ({ item, chapterTitle: section.title?.trim() ?? "", sectionId: section.id })),
                ),
                // The same commit a rail drag makes, so it gets the same undo.
                onMove: (itemIds, sectionId) => {
                  const destination = projectMeta.meta.sections.find((section) => section.id === sectionId);
                  if (!destination) return;
                  projectMeta.moveItems(itemIds, sectionId, destination.itemIds.length);
                },
              }
            : undefined
        }
      />
      </SavedRecipesContext.Provider>
      </CollectRecipesContext.Provider>
    </>
  );
}
