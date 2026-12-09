"use client";

/**
 * The print page's open-and-closed UI state: which dialogs are up, what the
 * Add dialog is open for, and what the deck should move to next. Held in
 * PrintStoresProvider so the features that open, close or follow them read
 * this directly (app/print/state/stores.tsx). Plain state with no effects, so
 * lifting it moves no effect.
 */
import { useRef, useState } from "react";
import type { ProBillingCycle } from "@/lib/proProduct";
import type { CookbookPurchaseThen } from "@/lib/purchaseAfterSignIn";

/** The Add dialog and the Add menu, and what they're open for. */
export function useAddDialogState() {
  const [showAddRecipeDialog, setShowAddRecipeDialog] = useState(false);
  /** A chapter's "From this book" opens the dialog on the book's own recipes. */
  const [addDialogFrom, setAddDialogFrom] = useState<"new" | "book">("new");
  /** The Add dialog is open for Swap recipe (its title, and its library picks one). */
  const [swapDialogOpen, setSwapDialogOpen] = useState(false);
  /** Opened from the cookbook welcome's "Start adding recipes": titled for the
      first recipe. Set by that button only, not by "the book is empty", so a
      pick from a recipe app (which adds without closing) can't retitle the
      sheet under the cook. */
  const [addingFirstRecipe, setAddingFirstRecipe] = useState(false);
  /** The Add dialog opens on this app's export alone, until it next closes
      (see the page's `arrivalAddSource`). */
  const [addDialogPrimarySource, setAddDialogPrimarySource] = useState<"paprika" | null>(null);
  /** Set by the scaffold, which runs in a timer; the effect that opens the
      dialog reads this render's gates rather than the timer's stale ones. */
  const [openAddOnArrival, setOpenAddOnArrival] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  return {
    showAddRecipeDialog,
    setShowAddRecipeDialog,
    addDialogFrom,
    setAddDialogFrom,
    swapDialogOpen,
    setSwapDialogOpen,
    addingFirstRecipe,
    setAddingFirstRecipe,
    addDialogPrimarySource,
    setAddDialogPrimarySource,
    openAddOnArrival,
    setOpenAddOnArrival,
    addMenuOpen,
    setAddMenuOpen,
    addMenuRef,
  };
}

/** The dialogs that come after a print or a purchase, and the sign-in sheet. */
export function usePageDialogsState() {
  const [showDonateDialog, setShowDonateDialog] = useState(false);
  const [showCookbookOfferDialog, setShowCookbookOfferDialog] = useState(false);
  const [showCookbookPrintDialog, setShowCookbookPrintDialog] = useState(false);
  // True only when the cookbook print dialog was reached via a fresh purchase
  // (not a re-export), so it can lead with a one-time "your cookbook is ready"
  // celebration instead of the plain "print your cookbook" framing.
  const [cookbookJustPurchased, setCookbookJustPurchased] = useState(false);
  const [showFeedbackDialog, setShowFeedbackDialog] = useState(false);
  const [showCookPilotLogin, setShowCookPilotLogin] = useState(false);
  /**
   * Why sign-in opened, so it can say so. "default" is the general wording
   * (the same as signing in from the avatar); "purchase" is Buy & download on
   * a cookbook; "save" is the save cloud, which says what saving will do
   * (`signInIntro`). Pro signs in inside its own dialog (ProUpgradeDialog).
   */
  const [cookPilotLoginReason, setCookPilotLoginReason] = useState<"default" | "purchase" | "save">("default");
  /** A cookbook instead of Pro on recipe cards: the ⋯ menu's Make a cookbook,
      or free cards' Add more paywall (features/upgrade/useCookbookInstead). */
  const [cookbookInsteadOpen, setCookbookInsteadOpen] = useState<"make" | "add-more" | null>(null);
  /** The plan a signed-out cook picked on the Add more paywall; the Pro dialog
      opens on sign-in for it rather than on its own plan step. Cleared
      whenever the Pro dialog opens for anything else. */
  const [proSignInCycle, setProSignInCycle] = useState<ProBillingCycle | undefined>(undefined);
  /**
   * Where a cookbook purchase that has to stop for sign-in goes once it's
   * bought: Buy & download carries on to the download; the rail's Buy now and
   * the sale banner's Claim cookbook stay on the book. Read synchronously when
   * the purchase asks for sign-in, before its first await, so it's set just
   * for the one call (see `buyCookbookAndStay`, features/add/useImportGates).
   */
  const cookbookPurchaseThenRef = useRef<CookbookPurchaseThen>("download");
  return {
    cookbookPurchaseThenRef,
    cookbookInsteadOpen,
    setCookbookInsteadOpen,
    proSignInCycle,
    setProSignInCycle,
    showDonateDialog,
    setShowDonateDialog,
    showCookbookOfferDialog,
    setShowCookbookOfferDialog,
    showCookbookPrintDialog,
    setShowCookbookPrintDialog,
    cookbookJustPurchased,
    setCookbookJustPurchased,
    showFeedbackDialog,
    setShowFeedbackDialog,
    showCookPilotLogin,
    setShowCookPilotLogin,
    cookPilotLoginReason,
    setCookPilotLoginReason,
  };
}

/** Where the deck and the rail move next: set by imports and adds, consumed by
    the deck's focus effects once the target exists. */
export function useDeckFocusState() {
  const [pendingFocusRecipeId, setPendingFocusRecipeId] = useState<string | null>(null);
  const [pendingFocusNavId, setPendingFocusNavId] = useState<string | null>(null);
  // Bumped once a cookbook scaffolded under an incoming import has laid out,
  // so the deck re-parks on that import (see `beginCookbookBuild`).
  const [followImportTick, setFollowImportTick] = useState(0);
  const followImportAfterScaffoldRef = useRef(false);
  // A just-added chapter, so the rail can scroll to its row and select the
  // "New chapter" placeholder title once it actually exists in the DOM.
  const [pendingRailChapterFocusId, setPendingRailChapterFocusId] = useState<string | null>(null);
  // The recipe whose rail row is currently shaking, set when a re-imported
  // duplicate points back at a recipe already in this deck. `nonce` lets the
  // same recipe re-shake on a repeat import (a bare id wouldn't change).
  const [railShake, setRailShake] = useState<{ recipeId: string; nonce: number } | null>(null);
  return {
    pendingFocusRecipeId,
    setPendingFocusRecipeId,
    pendingFocusNavId,
    setPendingFocusNavId,
    followImportTick,
    setFollowImportTick,
    followImportAfterScaffoldRef,
    pendingRailChapterFocusId,
    setPendingRailChapterFocusId,
    railShake,
    setRailShake,
  };
}
