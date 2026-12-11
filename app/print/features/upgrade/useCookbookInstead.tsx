import { useRef } from "react";
import { AddMoreChoiceDialog } from "@/components/print/AddMoreChoiceDialog";
import { MakeCookbookDialog } from "@/components/print/MakeCookbookDialog";
import { track } from "@/lib/analytics";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { isBookPage } from "@/lib/bookPages";
import type { CookbookDiscount } from "@/lib/cookbookProduct";
import type { ProBillingCycle } from "@/lib/proProduct";
import { rememberProUpgradeIntent } from "@/lib/proUpgradeIntent";
import { usePageDialogsStore, usePrintJobStore, useProjectMetaStore } from "@/app/print/state/stores";

/**
 * A cookbook instead of Pro, on recipe cards: the ⋯ menu's "Make a cookbook"
 * (MakeCookbookDialog) and free cards' "Add more" paywall, which offers Pro or
 * a cookbook (AddMoreChoiceDialog, Amelia 2026-12-07). Draws both dialogs.
 * Which one is open, and the plan a signed-out cook picked on the paywall
 * (which the Pro dialog then opens on sign-in for rather than on its own plan
 * step), are the page dialogs store's, because the Pro dialog's open and its
 * checkout close them too (app/print/state/uiState.ts).
 */
export function useCookbookInstead({
  cookbookMode,
  recipeCount,
  signedIn,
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
  recipeCount: number;
  signedIn: boolean;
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
  /** Add more's free way on (`ProFreeWay` "swap"): Change recipe. Set by
      useFreeWays, which runs once the add flow it needs exists. */
  const changeRecipeRef = useRef<() => void>(() => {});
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { items } = usePrintJobStore();
  const cardsFromCookbook = Boolean(useProjectMetaStore().meta.cardsFromCookbook);
  const offeredOnCards = !cookbookMode && !cardsFromCookbook && recipeCount > 0;
  /** The ⋯ menu's "Make a cookbook". Signed in only: the recipes a free book
      can't hold yet wait in the saved card project, and buying the book needs
      an account anyway. */
  const makeOffered = signedIn && offeredOnCards;
  /** Add more's cookbook. Signed out too: a free cook's cards hold fewer
      recipes than a free book, so none are left waiting in a card project
      nobody saved. */
  // With Studio live, Add more opens the same upgrade dialog as every other
  // lock (Amelia, 2026-12-10), Pro or Studio; a partner's books are free,
  // so theirs still offers a cookbook beside Pro.
  const addMoreOffered = offeredOnCards && (!STUDIO_LIVE || partner);
  const { cookbookInsteadOpen: open, setCookbookInsteadOpen: setOpen, setProSignInCycle: setSignInCycle } = usePageDialogsStore();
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
          onChangeRecipe={() => changeRecipeRef.current()}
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
    changeRecipeRef,
    dialogs,
  };
}
