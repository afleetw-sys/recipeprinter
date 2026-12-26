"use client";

import type { User } from "firebase/auth";
import { track } from "@/lib/analytics";
import type { ProBillingCycle } from "@/lib/proProduct";
import { forgetPendingPrintAfterCheckout, rememberPendingPrintAfterCheckout } from "@/lib/proUpgradeIntent";
import { IMAGE_IMPORT_LIMIT_TRIGGER, IMPORT_LIMIT_TRIGGER, MULTI_RECIPE_FOUND_TRIGGER, REMOVE_BRANDING_TRIGGER } from "@/lib/proUpgradeCopy";
import type { PlanChoice, ProPurchaseOutcome } from "@/lib/useProPurchase";
import { planForTrigger, STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import { usePageDialogsStore, usePrintOutputStore } from "@/app/print/state/stores";

/** Which Pro feature a completed purchase from `trigger` is credited to. */
export function purchasedProFeature<T extends string>(trigger: string, lockFeature: () => T) {
  if (trigger === IMAGE_IMPORT_LIMIT_TRIGGER) return "image_imports" as const;
  if (trigger === IMPORT_LIMIT_TRIGGER) return "imports" as const;
  if (trigger === REMOVE_BRANDING_TRIGGER) return "no_branding" as const;
  if (trigger === MULTI_RECIPE_FOUND_TRIGGER) return "batch_print" as const;
  return lockFeature();
}

/**
 * The Pro checkout workflow (the `upgrade` feature). No hooks but a store
 * read and no effects, so it sits after the values it needs (the autosave
 * gate, Print) without moving any effect. The print that resumes after a
 * checkout torn down by a reload stays a page effect, in its place.
 */
export function useProCheckout({
  purchaseProAndContinue,
  proUpgradeTrigger,
  setShowProUpgradeDialog,
  proLockFeature,
  cookPilotUser,
  autosaveEnabledForCurrentMode,
  handleSaveProject,
}: {
  purchaseProAndContinue: (
    cycle: ProBillingCycle,
    onSettled: (outcome: ProPurchaseOutcome) => void,
    options?: { plan?: PlanChoice; trigger?: string },
  ) => Promise<void>;
  proUpgradeTrigger: string;
  setShowProUpgradeDialog: (show: boolean) => void;
  proLockFeature: () => "batch_print" | "card_size" | "font_size" | "theme";
  cookPilotUser: User | null;
  autosaveEnabledForCurrentMode: boolean;
  handleSaveProject: () => Promise<unknown>;
}) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setCookbookInsteadOpen } = usePageDialogsStore();
  const { setPrintPending, setDownloadPending } = usePrintOutputStore();
  /** Starts checkout for `cycle` — called by `ProUpgradeDialog` once it's
   *  known the cook is signed in (immediately, or right after signing in
   *  inside the dialog's own sign-in step). Settles to every outcome the
   *  same way: close the dialog and return to the editor; only a completed
   *  purchase started from Print or Download also resumes that.
   *
   *  `trigger` defaults to the current `proUpgradeTrigger` state — right for
   *  the direct, same-tab path (`ProUpgradeDialog`'s `onChoose`), where
   *  nothing has reloaded between opening the dialog and choosing a plan.
   *  The sign-in-redirect resumption effect passes it explicitly instead,
   *  since it needs the answer synchronously and a `setProUpgradeTrigger`
   *  call right before this one wouldn't be reflected in state until the
   *  next render.
   *
   *  Every OTHER trigger — "add_more_recipes" chief among them — opens this
   *  exact same dialog but was never a print attempt, so a completed
   *  purchase from one of those must not open the system print dialog: a
   *  cook who clicked "Add more recipes," bought Pro, and landed back on
   *  /print to find the browser's print sheet already open over it, as if
   *  they'd clicked Print, is the bug this guards against.
   *
   *  Same reasoning applies to the save right below: a completed purchase
   *  is not a Save click, so it must not be the thing that first writes an
   *  unsaved project to the account (see the "save then autosave" rule —
   *  nothing reaches Firestore before an explicit Save). It only continues
   *  a save that was already agreed to, via `autosaveEnabledForCurrentMode`
   *  — the same gate the debounced autosave effect uses — so a project
   *  that's already been saved once keeps saving through a purchase, but
   *  one that never was doesn't get its first save from a purchase alone. */
  return function continueProCheckout(
    cycle: ProBillingCycle,
    trigger: string = proUpgradeTrigger,
    /** The plan chosen in the dialog (lib/upgradeOffer.ts); by default the
        one the trigger sells. */
    plan: PlanChoice = planForTrigger(trigger),
  ) {
    // Covers checkout itself being torn down by a reload (a bank redirect, 3-D
    // Secure) the same way `rememberProUpgradeIntent` covers the sign-in step
    // before it (see that function's doc comment). Cleared the moment
    // `onSettled` actually runs, since that only happens when checkout
    // resolved in this same session and needs no persisted fallback.
    // Download sells Studio once it's live; buying it carries on to Download
    // just as Pro carries on to Print.
    const resumesPrint = trigger === "print_button" || trigger === STUDIO_TRIGGERS.download;
    if (resumesPrint) rememberPendingPrintAfterCheckout();
    void purchaseProAndContinue(cycle, (outcome) => {
      // A paying Pro member chose Studio (back from signing in, say): the
      // dialog stays open, now offering "Switch to Studio", which opens the
      // customer portal from the click (a portal can't open without one).
      if (outcome === "switch-plan") {
        forgetPendingPrintAfterCheckout();
        setShowProUpgradeDialog(true);
        return;
      }
      forgetPendingPrintAfterCheckout();
      setShowProUpgradeDialog(false);
      setCookbookInsteadOpen(null);
      if (outcome !== "purchased" && outcome !== "already-active") return;
      if (outcome === "purchased") {
        track("pro_feature_used", { feature: purchasedProFeature(trigger, proLockFeature) });
        if (cookPilotUser && autosaveEnabledForCurrentMode) void handleSaveProject();
      }
      // Queued, not called: this runs in the render checkout started from,
      // where the job is still locked, so printing from here reopened the
      // upgrade dialog on someone who had just paid (2026-12-17). The queue
      // (usePrintActions) prints once the page has the new plan. It is also no
      // longer the cook's click, which Safari needs to be told.
      if (resumesPrint) setPrintPending(true);
      if (trigger === "download_button") setDownloadPending(true);
    }, { plan, trigger });
  };
}
