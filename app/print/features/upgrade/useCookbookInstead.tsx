import { useState } from "react";

import { AddMoreChoiceDialog } from "@/components/print/AddMoreChoiceDialog";
import { MakeCookbookDialog } from "@/components/print/MakeCookbookDialog";
import { track } from "@/lib/analytics";
import { isBookPage } from "@/lib/bookPages";
import type { CookbookDiscount } from "@/lib/cookbookProduct";
import type { ProBillingCycle } from "@/lib/proProduct";
import { rememberProUpgradeIntent } from "@/lib/proUpgradeIntent";
import type { QueueItem } from "@/types/recipe";

type Item = Pick<QueueItem, "recipe" | "status" | "pageKind">;

/**
 * A cookbook instead of Pro, on recipe cards: the ⋯ menu's "Make a cookbook"
 * (MakeCookbookDialog) and free cards' "Add more" paywall, which offers Pro or
 * a cookbook (AddMoreChoiceDialog, Amelia 2026-12-07). Owns both dialogs and
 * the plan a signed-out cook picked on the paywall, which the Pro dialog then
 * opens on sign-in for rather than on its own plan step.
 */
export function useCookbookInstead({
  cookbookMode,
  cardsFromCookbook,
  recipeCount,
  signedIn,
  items,
  makeCookbook,
  proBusy,
  setProUpgradeTrigger,
  continueProCheckout,
  setShowProUpgradeDialog,
  price,
  fullPrice,
  discount,
  partner,
  pro,
}: {
  cookbookMode: boolean;
  cardsFromCookbook: boolean;
  recipeCount: number;
  signedIn: boolean;
  items: Item[] | null | undefined;
  makeCookbook: (keepInSync: boolean) => Promise<void>;
  proBusy: boolean;
  setProUpgradeTrigger: (trigger: string) => void;
  continueProCheckout: (cycle: ProBillingCycle, trigger: string) => void;
  setShowProUpgradeDialog: (show: boolean) => void;
  price: string;
  fullPrice: string;
  discount: CookbookDiscount | null | undefined;
  partner: boolean;
  pro: boolean;
}) {
  const offeredOnCards = !cookbookMode && !cardsFromCookbook && recipeCount > 0;
  /** The ⋯ menu's "Make a cookbook". Signed in only: the recipes a free book
      can't hold yet wait in the saved card project, and buying the book needs
      an account anyway. */
  const makeOffered = signedIn && offeredOnCards;
  /** Add more's cookbook. Signed out too: a free cook's cards hold fewer
      recipes than a free book, so none are left waiting in a card project
      nobody saved. */
  const addMoreOffered = offeredOnCards;
  const [open, setOpen] = useState<"make" | "add-more" | null>(null);
  const [signInCycle, setSignInCycle] = useState<ProBillingCycle | undefined>(undefined);
  const close = () => setOpen(null);
  const shownFullPrice = fullPrice !== price ? fullPrice : undefined;

  const dialogs = (
    <>
      {addMoreOffered && (
        <AddMoreChoiceDialog
          open={open === "add-more"}
          onClose={close}
          proBusy={proBusy}
          onPro={(cycle) => {
            // The plan was chosen on the paywall: straight to checkout, or to
            // sign-in and then checkout, never a second plan screen.
            setProUpgradeTrigger("add_more_recipes");
            if (signedIn) {
              continueProCheckout(cycle, "add_more_recipes");
              return;
            }
            close();
            track("auth_started_from_upgrade", { trigger: "add_more_recipes" });
            rememberProUpgradeIntent("add_more_recipes", cycle);
            setSignInCycle(cycle);
            setShowProUpgradeDialog(true);
          }}
          onCookbook={() => makeCookbook(signedIn)}
          cookbookPrice={price}
          cookbookFullPrice={shownFullPrice}
          cookbookDiscount={discount}
          partner={partner}
        />
      )}
      {makeOffered && (
        <MakeCookbookDialog
          open={open === "make"}
          onClose={close}
          recipeCount={(items ?? []).filter((item) => item.recipe && item.status === "ready" && !isBookPage(item)).length}
          price={price}
          fullPrice={shownFullPrice}
          discount={discount}
          partner={partner}
          pro={pro}
          onMake={makeCookbook}
        />
      )}
    </>
  );

  return {
    makeOffered,
    addMoreOffered,
    openMake: () => setOpen("make"),
    openAddMore: () => setOpen("add-more"),
    close,
    signInCycle,
    clearSignInCycle: () => setSignInCycle(undefined),
    dialogs,
  };
}
