"use client";

/**
 * The Add dialog (the `add` feature, docs/print-architecture.md), with
 * "Your recipes" in it for a signed-in cook. Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import { AddRecipeDialog } from "@/components/AddRecipeDialog";
import { track } from "@/lib/analytics";
import { SavedRecipesContext } from "@/components/import/SavedRecipesSource";
import { QueueItem, Section } from "@/types/recipe";
import { Dispatch, MutableRefObject, SetStateAction } from "react";
import { Swap } from "@/lib/book/landing";
import { useProjectMetaStore, useQueueStore } from "@/app/print/state/stores";

export interface AddRecipePaneProps {
  savedRecipesSource: { uid: string; currentProjectId: string; onAdd: (copies: QueueItem[]) => number; } | null;
  showAddRecipeDialog: boolean;
  setShowAddRecipeDialog: Dispatch<SetStateAction<boolean>>;
  setAddDialogFrom: Dispatch<SetStateAction<"new" | "book">>;
  setAddingFirstRecipe: Dispatch<SetStateAction<boolean>>;
  setAddDialogPrimarySource: Dispatch<SetStateAction<"paprika" | null>>;
  setSwapDialogOpen: Dispatch<SetStateAction<boolean>>;
  swapRef: MutableRefObject<Swap | null>;
  cancelSwap: () => void;
  addingFirstRecipe: boolean;
  swapDialogOpen: boolean;
  addDialogPrimarySource: "paprika" | null;
  armSwap: () => void;
  multiRecipeAddLocked: boolean;
  singleRecipeOnly: boolean;
  openProUpgradeDialog: (trigger: string) => void;
  addChapterTarget: { options: { id: string; label: string; }[]; value: string | null; onChange: (sectionId: string) => void; } | undefined;
  addDialogFrom: "new" | "book";
  sections: Section[];
}

export function AddRecipePane({ savedRecipesSource, showAddRecipeDialog, setShowAddRecipeDialog, setAddDialogFrom, setAddingFirstRecipe, setAddDialogPrimarySource, setSwapDialogOpen, swapRef, cancelSwap, addingFirstRecipe, swapDialogOpen, addDialogPrimarySource, armSwap, multiRecipeAddLocked, singleRecipeOnly, openProUpgradeDialog, addChapterTarget, addDialogFrom, sections }: AddRecipePaneProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const queue = useQueueStore();
  const projectMeta = useProjectMetaStore();
  return (
    <>
      {/* "Your recipes" in the Add dialog: signed in only (it reads the
          account's projects), and not for "Change recipe", which takes one. */}
      <SavedRecipesContext.Provider value={savedRecipesSource}>
      <AddRecipeDialog
        open={showAddRecipeDialog}
        onClose={() => {
          setShowAddRecipeDialog(false);
          setAddDialogFrom("new");
          setAddingFirstRecipe(false);
          setAddDialogPrimarySource(null);
          setSwapDialogOpen(false);
          // Closed without adding anything: the swap never happened.
          if (swapRef.current && !swapRef.current.baseline) cancelSwap();
        }}
        title={addingFirstRecipe ? "Add your first recipe" : swapDialogOpen ? "Print a different recipe" : undefined}
        replacing={swapDialogOpen && !addingFirstRecipe}
        primarySource={swapDialogOpen ? undefined : addDialogPrimarySource ?? undefined}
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
    </>
  );
}
