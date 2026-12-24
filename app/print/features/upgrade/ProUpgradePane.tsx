"use client";

/**
 * The Pro upgrade dialog (the `upgrade` feature, docs/print-architecture.md). Moved out of the print page's JSX unchanged (A-3).
 * Owns the import pack it offers at the import limit (lib/useImportPackPurchase.ts), so the page holds none of it.
 */
import { forgetProUpgradeIntent } from "@/lib/proUpgradeIntent";
import dynamic from "next/dynamic";
import { User } from "firebase/auth";
import { ProUpgradeCopy, type ProFreeWay } from "@/lib/proUpgradeCopy";
import { Dispatch, SetStateAction, useCallback } from "react";
import { ProBillingCycle } from "@/lib/proProduct";
import { usePageDialogsStore, useToastStore } from "@/app/print/state/stores";
import { forgetImportPackIntent, useImportPackPurchase } from "@/lib/useImportPackPurchase";
import { offersImportPack } from "@/lib/importPackProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import type { PaidPlan, UpgradeOffer } from "@/lib/upgradeOffer";
import type { PlanChoice } from "@/lib/useProPurchase";

// Fetched when it first opens, not with /print: most visits never see it
// (bundle budget, 2026-12-19).
const ProUpgradeDialog = dynamic(() => import("@/components/ProUpgradeDialog").then((m) => m.ProUpgradeDialog), { ssr: false });

export interface ProUpgradePaneProps {
  showProUpgradeDialog: boolean;
  proBusy: boolean;
  cookPilotUser: User | null;
  proUpgradeDialogCopy: ProUpgradeCopy;
  setShowProUpgradeDialog: Dispatch<SetStateAction<boolean>>;
  handleProSignInRequired: (cycle: ProBillingCycle, plan?: PaidPlan) => void;
  continueProCheckout: (cycle: ProBillingCycle, trigger?: string, plan?: PlanChoice) => void;
  proUpgradeTrigger: string;
  /** The dialog's way on without Pro (`ProFreeWay`), taken by the page. */
  takeFreeWay: (way: ProFreeWay) => void;
  /** Which plan the dialog sells (useProUpgrade's `upgradePlan`). */
  upgradePlan: "pro" | "studio";
  /** Which plans it offers and how (lib/upgradeOffer.ts). */
  upgradeOffer: UpgradeOffer;
  /** No one feature opened it. */
  upgradeGeneral: boolean;
  /** Set for a paying Pro member: opens the customer portal to change plan. */
  switchToStudio?: () => void;
  /** A paying Pro Annual member: Studio is offered as an add-on (lib/studioAddon.ts). */
  studioAddonOffered?: boolean;
}

export function ProUpgradePane({ showProUpgradeDialog, proBusy, cookPilotUser, proUpgradeDialogCopy, setShowProUpgradeDialog, handleProSignInRequired, continueProCheckout, proUpgradeTrigger, takeFreeWay, upgradePlan, upgradeOffer, upgradeGeneral, switchToStudio, studioAddonOffered = false }: ProUpgradePaneProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { proSignInCycle } = usePageDialogsStore();
  const { showToast, showErrorToast } = useToastStore();
  const closeDialog = useCallback(() => setShowProUpgradeDialog(false), [setShowProUpgradeDialog]);
  const { importPack: packPrice } = useVisitorPrices();
  const importPack = useImportPackPurchase({
    user: cookPilotUser,
    trigger: proUpgradeTrigger,
    price: packPrice,
    onDone: closeDialog,
    notify: showToast,
    notifyError: showErrorToast,
  });
  return (
    <>
      {showProUpgradeDialog && (
        <ProUpgradeDialog
          busy={proBusy}
          cookPilotUser={cookPilotUser}
          {...proUpgradeDialogCopy}
          onClose={() => {
            // Closing after picking a plan but before finishing sign-in must
            // drop the stored intent — otherwise signing in later through an
            // unrelated flow (e.g. pressing Save) would surprise-launch a
            // checkout for a plan the cook never actually committed to.
            forgetProUpgradeIntent();
            forgetImportPackIntent();
            setShowProUpgradeDialog(false);
          }}
          onSignInRequired={handleProSignInRequired}
          onChoose={(cycle, plan) => continueProCheckout(cycle, proUpgradeTrigger, plan)}
          onFreeWay={takeFreeWay}
          signInFor={proSignInCycle}
          plan={upgradePlan}
          offer={upgradeOffer}
          trigger={proUpgradeTrigger}
          general={upgradeGeneral}
          // Shown only while Studio is the plan selected (a Pro member).
          onSwitchPlan={upgradeOffer.plans.includes("studio") ? switchToStudio : undefined}
          onAddStudio={studioAddonOffered ? () => continueProCheckout("monthly", proUpgradeTrigger, "studio_addon") : undefined}
          importPack={offersImportPack(proUpgradeTrigger, upgradeOffer.plans) ? importPack : undefined}
        />
      )}
    </>
  );
}
