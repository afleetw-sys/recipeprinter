"use client";

/**
 * Make a cookbook from these cards, and Print as cards (the `cookbook`
 * feature, docs/print-architecture.md). Moved out of the print page's JSX unchanged (A-3); calls no hooks.
 */
import { isBookPage } from "@/lib/bookPages";
import { PrintAsCardsDialog } from "@/components/print/PrintAsCardsDialog";
import { MakeCookbookDialog } from "@/components/print/MakeCookbookDialog";
import { Dispatch, SetStateAction } from "react";
import { QueueItem, Section } from "@/types/recipe";
import { CookbookOffer } from "@/lib/cookbookProduct";

export interface CardsCookbookDialogsProps {
  makeCookbookOffered: boolean;
  makeCookbookOpen: boolean;
  setMakeCookbookOpen: Dispatch<SetStateAction<boolean>>;
  items: QueueItem[] | null;
  cookbookPrice: string;
  cookbookFullPrice: string;
  cookbookOffer: CookbookOffer;
  isPartner: boolean;
  proBookMember: boolean;
  makeCookbookFromCards: (keepInSync: boolean) => Promise<void>;
  cookbookMode: boolean;
  printCardsOpen: boolean;
  setPrintCardsOpen: Dispatch<SetStateAction<boolean>>;
  sections: Section[];
  printCardsInitialIds: string[];
  printRecipesAsCards: (itemIds: string[], keepInSync: boolean) => Promise<void>;
}

export function CardsCookbookDialogs({ makeCookbookOffered, makeCookbookOpen, setMakeCookbookOpen, items, cookbookPrice, cookbookFullPrice, cookbookOffer, isPartner, proBookMember, makeCookbookFromCards, cookbookMode, printCardsOpen, setPrintCardsOpen, sections, printCardsInitialIds, printRecipesAsCards }: CardsCookbookDialogsProps) {
  return (
    <>
      {makeCookbookOffered && (
        <MakeCookbookDialog
          open={makeCookbookOpen}
          onClose={() => setMakeCookbookOpen(false)}
          recipeCount={(items ?? []).filter((item) => item.recipe && item.status === "ready" && !isBookPage(item)).length}
          price={cookbookPrice}
          fullPrice={cookbookFullPrice !== cookbookPrice ? cookbookFullPrice : undefined}
        discount={cookbookOffer.discount}
          partner={isPartner}
          pro={proBookMember}
          onMake={makeCookbookFromCards}
        />
      )}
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
