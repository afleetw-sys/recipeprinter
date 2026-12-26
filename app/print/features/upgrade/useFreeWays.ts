"use client";

/**
 * A paywall's way on without Pro (lib/proUpgradeCopy `ProFreeWay`; Amelia,
 * 2026-12-10: every paywall offers its free way as an action where one exists).
 * Which ways the Pro dialog can offer right now, and taking one, from the Pro
 * dialog or the Add more paywall. Each keeps the cook's work: revert has Undo,
 * Change recipe only removes the old recipe once the new one lands, one on its
 * own leaves the saved job as it was, and Try another way replaces only the
 * photo that failed.
 */
import type { MutableRefObject } from "react";
import { track } from "@/lib/analytics";
import { forgetProUpgradeIntent } from "@/lib/proUpgradeIntent";
import { openCookbookExample } from "@/components/print/BookDesigner";
import { hasLocalHistory } from "@/lib/localRecipeHistory";
import { IMPORT_LIMIT_TRIGGER, type ProFreeWay, type ProLockDetail, type ProUpgradeCopy } from "@/lib/proUpgradeCopy";
import { bookOrStudioCopy, isBookOrStudioTrigger, STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import { useChangeRecipeTipStore, usePageDialogsStore, usePrintJobStore, useToastStore } from "@/app/print/state/stores";

export function useFreeWays({
  changeRecipeRef,
  trigger,
  copyFor,
  revertToFree,
  openThemes,
  setShowProUpgradeDialog,
  swapRecipe,
  tryAnotherImportWay,
  printOneOnItsOwn,
  activeRecipeId,
  imageLimitFailedIdRef,
  signedIn,
  jobSaved,
  cookbookMode,
  bookOrStudio = false,
  startedThisBook = true,
  bookPrice = "",
  buyThisBook,
  keepThisBook,
  reuseRecipes,
}: {
  /** Add more's Change recipe (useCookbookInstead). */
  changeRecipeRef: MutableRefObject<() => void>;
  trigger: string;
  copyFor: (ways: Pick<ProLockDetail, "swappable" | "soloable" | "anotherWay" | "reusable" | "exampleBook">) => ProUpgradeCopy;
  revertToFree: () => void;
  /** Shows the themes on a phone, where they're in a sheet. */
  openThemes: () => void;
  setShowProUpgradeDialog: (show: boolean) => void;
  swapRecipe: () => void;
  tryAnotherImportWay: (id: string) => void;
  printOneOnItsOwn: (recipeId: string | null) => Promise<void>;
  activeRecipeId: string | null;
  imageLimitFailedIdRef: MutableRefObject<string | null>;
  signedIn: boolean;
  /** This job is saved in Projects (and in this mode), so leaving it loses nothing. */
  jobSaved: boolean;
  cookbookMode: boolean;
  /** A book that can still be bought once, not bought (lib/access/plans
      downloadOffer "book_or_studio"): Download's Studio dialog, and the
      design tools' (a book started after Studio by a cook who started one
      before), also sell this book once. */
  bookOrStudio?: boolean;
  /** This book itself was started before Studio, for the dialog's words. */
  startedThisBook?: boolean;
  /** The visitor's cookbook price, for that choice's words. */
  bookPrice?: string;
  /** Buys this book once and downloads it (usePrintActions). */
  buyThisBook?: () => void;
  /** Buys this book once and stays on it, from a design tool (useImportGates). */
  keepThisBook?: () => void;
  /** The import limit's way on: Your recipes, past the paywall (useAddFlow). */
  reuseRecipes?: () => void;
}) {
  const { items } = usePrintJobStore();
  const changeRecipeTip = useChangeRecipeTipStore();
  const { setCookbookInsteadOpen } = usePageDialogsStore();
  const { showToast } = useToastStore();

  function takeFreeWay(way: ProFreeWay, from: string = trigger) {
    track("paywall_free_way_taken", { kind: way.kind, trigger: from });
    if (way.kind === "revert") {
      revertToFree();
      if (way.pickTheme) openThemes();
      return;
    }
    // A plan chosen and then left for the free way must not resume a
    // checkout on some later sign-in.
    forgetProUpgradeIntent();
    setShowProUpgradeDialog(false);
    setCookbookInsteadOpen(null);
    if (way.kind === "buy_book") (from === STUDIO_TRIGGERS.download ? buyThisBook : keepThisBook)?.();
    else if (way.kind === "reuse") reuseRecipes?.();
    else if (way.kind === "example") openCookbookExample();
    // Nothing to change: the print is as they left it. It doesn't print by
    // itself, like every free way (revertProChoices). In a cookbook nobody
    // was printing, and the line staying on says it all.
    else if (way.kind === "keep_branding") {
      if (!cookbookMode) showToast("Ready to print.");
    }
    // The picker is behind this dialog, its recipes still held.
    else if (way.kind === "add_one") return;
    else if (way.kind === "swap") {
      changeRecipeTip.pressed("add_more_choice", items?.filter((item) => item.recipe).length ?? 0);
      swapRecipe();
    }
    else if (way.kind === "another_way") {
      const failedId = imageLimitFailedIdRef.current;
      if (failedId) tryAnotherImportWay(failedId);
    } else void printOneOnItsOwn(activeRecipeId);
  }
  changeRecipeRef.current = () => takeFreeWay({ kind: "swap", label: "" }, "add_more_recipes");

  const failedId = imageLimitFailedIdRef.current;
  const lockCopy = copyFor({
    swappable: trigger === "add_more_recipes" && Boolean(items?.some((item) => item.status === "ready" && item.recipe)),
    // Only while this job is saved in Projects, so the rest stay findable.
    soloable: (trigger === "print_button" || trigger === "download_button") && signedIn && jobSaved && !cookbookMode,
    // While the stopped photo's failed card is still there to be replaced.
    anotherWay: Boolean(failedId && items?.some((item) => item.id === failedId)),
    // The recipes they've imported before: Your recipes signed in, this
    // browser's own imports signed out (lib/localRecipeHistory).
    reusable: trigger === IMPORT_LIMIT_TRIGGER && (signedIn || hasLocalHistory()) && Boolean(reuseRecipes),
    exampleBook: trigger === IMPORT_LIMIT_TRIGGER && cookbookMode && !(signedIn || hasLocalHistory()),
  });

  const sellsBookHere = trigger === STUDIO_TRIGGERS.download ? Boolean(buyThisBook) : Boolean(keepThisBook);
  const proUpgradeDialogCopy =
    bookOrStudio && sellsBookHere && isBookOrStudioTrigger(trigger)
      ? bookOrStudioCopy(bookPrice, { trigger, startedThisBook })
      : lockCopy;

  return { takeFreeWay, proUpgradeDialogCopy };
}
