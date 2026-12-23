/**
 * What may be added to the book, and what happens at each limit (A-3, out of
 * the print page): room left in a cookbook and the cap dialog, Buy and stay,
 * the sale banner's open-book claim, choosing recipes from a multi-recipe page,
 * and the gates handed to the queue (lib/queue configureImportGates) on every
 * render. Called where this run of statements sat, so its two effects and the
 * render-time configure call keep their order.
 */
import { canUse, Ownership } from "@/lib/access/plans";
import { MutableRefObject, useEffect, useRef, useState } from "react";
import { IMAGE_IMPORT_LIMIT_TRIGGER, IMPORT_LIMIT_TRIGGER } from "@/lib/proUpgradeCopy";
import { choiceLimit, needsChoice, type RecipeChoice } from "@/lib/recipeChoice";
import { importsKnownUnlimited } from "@/lib/importMeter";
import { bookRoomLeft } from "@/lib/cookbookFreeSize";
import { FREE_COOKBOOK_RECIPES } from "@/lib/freeImports";
import { useAddAfterBookBought } from "@/app/print/state/followUps";
import { SALE_CLAIM_COOKBOOK_EVENT, SALE_OPEN_BOOK_ATTR } from "@/components/SaleBanner";
import { track } from "@/lib/analytics";
import { withReplaceIntent } from "@/lib/withReplaceIntent";
import { type BookCapInfo } from "@/lib/queue";
import type { Recipe } from "@/types/recipe";
import { isCookbookProjectUnlocked } from "@/lib/cookbookUnlocks";
import { projectFullMessage } from "@/lib/projectCapacity";
import { User } from "firebase/auth";
import { CustomerInfoLoadStatus } from "@/lib/proAccessFallback";
import { useAddTargetStore, usePageDialogsStore, usePrintJobStore, useQueueStore, useRecipeChoiceStore, useToastStore } from "@/app/print/state/stores";

export interface ImportGatesDeps {
  owned: Ownership;
  cookbookMode: boolean;
  cookbookLocked: boolean;
  cookbookProjectId: string;
  recipeCount: number;
  cookbookPrice: string;
  purchaseCookbookAndContinue: (onUnlocked: (freshPurchase: boolean) => void) => Promise<void>;
  cookPilotUser: User | null;
  handleSaveProject: (projectIdOverride?: string) => Promise<void>;
  openProUpgradeDialogRef: MutableRefObject<(trigger: string) => void>;
  singleRecipeOnly: boolean;
  openBookBought: boolean;
  /** This book can be bought once (lib/access/plans downloadOffer is not
      Studio only): a new book once Studio is live never is. */
  bookSaleable?: boolean;
  importsUnlimited: boolean;
  customerInfoStatus: CustomerInfoLoadStatus;
  openProUpgradeDialog: (trigger: string) => void;
}

export function useImportGates({ owned, cookbookMode, cookbookLocked, bookSaleable = true, cookbookProjectId, recipeCount, cookbookPrice, purchaseCookbookAndContinue, cookPilotUser, handleSaveProject, openProUpgradeDialogRef, singleRecipeOnly, openBookBought, importsUnlimited, customerInfoStatus, openProUpgradeDialog }: ImportGatesDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { swapRef } = useAddTargetStore();
  const { cookbookPurchaseThenRef } = usePageDialogsStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { recipeChoice, holdRecipeChoice, settleRecipeChoice, spendWaitingImports } = useRecipeChoiceStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const queue = useQueueStore();
  const { showToast, showErrorToast } = useToastStore();
  const { removeFromJob } = usePrintJobStore();
  // An unbought cookbook's free preview size (lib/cookbookFreeSize): how many
  // more recipes this book can take, or null when nothing caps it (a bought
  // book, a card project, or the allowance not live yet).
  // No cap for a plan that includes large books, nor at all once Studio is
  // live (a preview has no recipe cap then): lib/access/plans.ts.
  const proBookMember = canUse(owned, { kind: "large_book" }, { kind: "book", bought: false });
  const bookRoom = bookRoomLeft({
    cookbookMode,
    locked: cookbookLocked && !isCookbookProjectUnlocked(cookbookProjectId),
    recipeCount,
    pro: proBookMember,
  });
  const bookCapReached = bookRoom === 0;
  const openBookUnbought = cookbookMode && cookbookLocked && bookSaleable && !isCookbookProjectUnlocked(cookbookProjectId);
  /**
   * Buys the open book without downloading it: the rail's Buy now, beside
   * "3 of 10 free", and the sale banner's Claim cookbook. For a cook who has
   * decided to buy but isn't finished. Same checkout as Buy & download, but the
   * book stays in front of them and the rail's line turns into its recipe
   * count, which is the confirmation. Signed out, it asks for sign-in and
   * carries on, still staying, once there is an account.
   */
  function buyCookbookAndStay(source: "rail" | "pages" | "sale_banner" | "studio_tool") {
    track("cookbook_buy_here", { source, recipeCount, price: cookbookPrice });
    cookbookPurchaseThenRef.current = "stay";
    void purchaseCookbookAndContinue((freshPurchase) => {
      // Buying a book is asking us to keep it (as Buy & download does).
      if (freshPurchase && cookPilotUser) void handleSaveProject();
    });
    cookbookPurchaseThenRef.current = "download";
  }
  // The sale banner (components/SaleBanner.tsx) lives in the layout and can't
  // see the project: this tells it an unbought cookbook is open, so its Claim
  // cookbook buys THIS book rather than starting another, and leads.
  const buyCookbookAndStayRef = useRef(buyCookbookAndStay);
  buyCookbookAndStayRef.current = buyCookbookAndStay;
  useEffect(() => {
    if (!openBookUnbought) return;
    const root = document.documentElement;
    root.setAttribute(SALE_OPEN_BOOK_ATTR, "");
    const claim = () => buyCookbookAndStayRef.current("sale_banner");
    window.addEventListener(SALE_CLAIM_COOKBOOK_EVENT, claim);
    return () => {
      root.removeAttribute(SALE_OPEN_BOOK_ATTR);
      window.removeEventListener(SALE_CLAIM_COOKBOOK_EVENT, claim);
    };
  }, [openBookUnbought]);
  // More recipes arrived than the free preview holds: a dialog that stays
  // until it's answered (components/print/BookCapDialog), not a toast gone in
  // seconds. The ones that didn't fit wait in `bookCapWithheldRef` and are
  // added once the book is bought.
  const [bookCapDialog, setBookCapDialog] = useState<BookCapInfo | null>(null);
  function handleBookCapReached(info: BookCapInfo) {
    track("cookbook_preview_full", { recipeCount, price: cookbookPrice });
    setBookCapDialog(info);
  }
  // Recipes a full free preview held back go in once the book is bought
  // (app/print/state/followUps.ts).
  const setAddAfterBookBought = useAddAfterBookBought({ bookRoom, addReadyRecipes: queue.addReadyRecipes, showToast });
  function handleMultiRecipeBlocked() {
    // The pickers already refuse to let a locked account select more than
    // fits (see `libraryLocked`/`librarySingleSelect` below), so this only
    // fires as a safety net — still worth saying something rather than the
    // recipes just quietly not being there. A link, photo or paste that finds
    // several asks instead (`recipeChoice`).
    showToast("Adding more than one recipe at a time is part of Pro.", {
      label: "Upgrade",
      // Same trigger the rail's own `+ Add recipe` gate uses:
      // `activeProLockReasons` special-cases it to name the multi-recipe
      // feature outright rather than counting recipes on screen, which would
      // read as zero right after this toast kept the deck at exactly one.
      run: () => openProUpgradeDialogRef.current("add_more_recipes"),
    });
  }
  // How many recipes one import can add right now, or null for all of them
  // (lib/recipeChoice). Counted the way the queue counts, over finished
  // recipes only: the import being chosen from is still a placeholder.
  // Pro for sure, or remembered as Pro while the purchase SDK is still
  // loading: a Pro member's first import after a reload must not be metered
  // (or refused) in the second before their entitlement arrives.
  const clientPro = importsUnlimited || (customerInfoStatus !== "ok" && importsKnownUnlimited());
  // Each recipe it adds counts as a free import, until Pro or the book is
  // bought from the picker (lib/recipeChoice). Then they all go in uncounted.
  const recipeChoiceCounts =
    recipeChoice?.counts === true && !clientPro && !(cookbookMode && openBookBought);
  const recipeChoiceLimit = choiceLimit({
    singleRecipeOnly,
    bookRoom:
      bookRoom === null
        ? null
        : Math.max(0, FREE_COOKBOOK_RECIPES - queue.items.filter((item) => item.status === "ready").length),
    importsLeft: recipeChoiceCounts ? recipeChoice?.importsLeft ?? null : null,
  });
  /**
   * Lands a choice. A Change recipe import whose swap this page no longer
   * remembers (it reloaded on the way to Pro) still replaces its recipe: the
   * swap's own arrival effect does that when it is still armed.
   */
  function addChosen(choice: RecipeChoice, chosen: Recipe[]): number {
    const added = queue.addChosenRecipes(choice, chosen);
    // Its second recipe on each used a free import the choices still waiting
    // were offered (app/print/state/recipeChoice).
    if (choice.counts === true && recipeChoiceCounts) spendWaitingImports(added - 1);
    const oldId = choice.replacesId;
    if (added > 0 && oldId && !swapRef.current && queue.items.some((item) => item.id === oldId)) {
      removeFromJob([oldId]);
      queue.remove(oldId);
      withReplaceIntent((intent) => track("change_recipe_completed", { tipSeen: intent.changeRecipeTipHistory().tipSeen }));
    }
    return added;
  }
  const recipeChoiceAnchorPresent =
    recipeChoice !== null && queue.items.some((item) => item.id === recipeChoice.itemId);
  // A choice outlives its import only while the import's placeholder is still
  // in the queue: a deleted placeholder or another project opened drops it,
  // unadded and uncounted. And once nothing leaves any of them out (Pro or
  // the book bought from the picker, after checkout or the reload a phone's
  // sign-in causes), they all go in without asking again.
  useEffect(() => {
    if (!recipeChoice || !queue.hydrated) return;
    if (!recipeChoiceAnchorPresent) {
      queue.addChosenRecipes(recipeChoice, []);
      settleRecipeChoice(recipeChoice.itemId);
      return;
    }
    if (needsChoice(recipeChoice.recipes.length, recipeChoiceLimit, recipeChoiceCounts)) return;
    const added = addChosen(recipeChoice, recipeChoice.recipes);
    settleRecipeChoice(recipeChoice.itemId);
    // Added by itself, after a purchase and maybe a reload: news (rule 4 in
    // useToast), where a pick the cook made is not.
    if (added > 1) showToast(`We added all ${added} recipes.`);
    // The queue's add methods are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeChoice, recipeChoiceAnchorPresent, recipeChoiceLimit, recipeChoiceCounts, queue.hydrated]);
  // Called every render (not from an effect — see `configureImportGates`'s
  // own doc comment): cheap, and keeps the gate correct within the very
  // render that first resolves entitlement rather than one render behind.
  queue.configureImportGates({
    singleRecipeOnly,
    cookbookMode,
    bookBought: cookbookMode && openBookBought,
    ...(cookbookMode && openBookBought ? { bookId: cookbookProjectId } : {}),
    clientPro,
    onMultiRecipeBlocked: handleMultiRecipeBlocked,
    // Change recipe's import keeps which recipe it replaces with it.
    onRecipesFound: (choice) =>
      holdRecipeChoice(swapRef.current ? { ...choice, replacesId: swapRef.current.oldId } : choice),
    // Out of free imports, or out of this hour's free photos on recipe cards:
    // the existing Pro dialog, with that limit's own wording. Nothing the cook
    // already has is touched.
    onImportLimitReached: (info) =>
      openProUpgradeDialog(info.kind === "image_hourly" ? IMAGE_IMPORT_LIMIT_TRIGGER : IMPORT_LIMIT_TRIGGER),
    bookCap: bookRoom === null ? null : FREE_COOKBOOK_RECIPES,
    onBookCapReached: handleBookCapReached,
    // Most of a batch lands off screen (the page shows one recipe, and the
    // rail is hidden on a phone), so the count is news: rule 4 in useToast.
    onBatchAdded: (count) => showToast(`Imported ${count} recipes`),
    onProjectFull: (info) => showErrorToast(projectFullMessage({ ...info, cookbook: cookbookMode, signedIn: Boolean(cookPilotUser) })),
    importContext: cookbookMode
      ? { context: "cookbook", ...(cookbookProjectId ? { cookbookId: cookbookProjectId } : {}) }
      : { context: "recipe_cards" },
  });

  return { buyCookbookAndStay, proBookMember, bookRoom, bookCapReached, recipeChoiceAnchorPresent, recipeChoiceLimit, recipeChoiceCounts, addChosen, bookCapDialog, setBookCapDialog, setAddAfterBookBought };
}
