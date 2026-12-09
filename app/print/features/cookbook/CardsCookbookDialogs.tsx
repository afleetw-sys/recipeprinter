"use client";

/**
 * Print as cards (the `cookbook`
 * feature, docs/print-architecture.md). Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import { PrintAsCardsDialog } from "@/components/print/PrintAsCardsDialog";
import { Dispatch, SetStateAction } from "react";
import { Section } from "@/types/recipe";

export interface CardsCookbookDialogsProps {
  cookbookMode: boolean;
  printCardsOpen: boolean;
  setPrintCardsOpen: Dispatch<SetStateAction<boolean>>;
  sections: Section[];
  printCardsInitialIds: string[];
  printRecipesAsCards: (itemIds: string[], keepInSync: boolean) => Promise<void>;
}

export function CardsCookbookDialogs({ cookbookMode, printCardsOpen, setPrintCardsOpen, sections, printCardsInitialIds, printRecipesAsCards }: CardsCookbookDialogsProps) {
  return (
    <>
      {cookbookMode && (
        <PrintAsCardsDialog
          open={printCardsOpen}
          onClose={() => setPrintCardsOpen(false)}
          recipes={sections.flatMap((section) =>
            section.items
              .filter((item) => item.status === "ready" && item.recipe)
              .map((item) => ({ item, chapterTitle: section.title?.trim() ?? "" })),
          )}
          initialIds={printCardsInitialIds}
          onPrint={printRecipesAsCards}
        />
      )}
    </>
  );
}
