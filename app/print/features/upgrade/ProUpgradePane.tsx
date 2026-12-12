"use client";

/**
 * The Pro upgrade dialog (the `upgrade` feature, docs/print-architecture.md). Moved out of the print page's JSX unchanged (A-3); calls no hooks.
 */
import { forgetProUpgradeIntent } from "@/lib/proUpgradeIntent";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import { track } from "@/lib/analytics";
import { User } from "firebase/auth";
import { ProUpgradeCopy, type ProFreeWay } from "@/lib/proUpgradeCopy";
import { Dispatch, SetStateAction } from "react";
import { ProBillingCycle } from "@/lib/proProduct";
import { usePageDialogsStore } from "@/app/print/state/stores";
import type { PaidPlan, UpgradeOffer } from "@/lib/upgradeOffer";

export interface ProUpgradePaneProps {
  showProUpgradeDialog: boolean;
  proBusy: boolean;
  cookPilotUser: User | null;
  proUpgradeDialogCopy: ProUpgradeCopy;
  setShowProUpgradeDialog: Dispatch<SetStateAction<boolean>>;
  handleProSignInRequired: (cycle: ProBillingCycle, plan?: PaidPlan) => void;
  continueProCheckout: (cycle: ProBillingCycle, trigger?: string, plan?: PaidPlan) => void;
  cookbookMode: boolean;
  proUpgradeTrigger: string;
  makeCookbookOffered: boolean;
  openMakeCookbook: () => void;
  /** The dialog's way on without Pro (`ProFreeWay`), taken by the page. */
  takeFreeWay: (way: ProFreeWay) => void;
  beginCookbookBuild: (options?: { offerAfter?: boolean; followImport?: boolean }) => void;
  /** Which plan the dialog sells (useProUpgrade's `upgradePlan`). */
  upgradePlan: "pro" | "studio";
  /** Which plans it offers and how (lib/upgradeOffer.ts). */
  upgradeOffer: UpgradeOffer;
  /** No one feature opened it. */
  upgradeGeneral: boolean;
  /** Set for a paying Pro member: opens the customer portal to change plan. */
  switchToStudio?: () => void;
}

export function ProUpgradePane({ showProUpgradeDialog, proBusy, cookPilotUser, proUpgradeDialogCopy, setShowProUpgradeDialog, handleProSignInRequired, continueProCheckout, cookbookMode, proUpgradeTrigger, makeCookbookOffered, openMakeCookbook, takeFreeWay, beginCookbookBuild, upgradePlan, upgradeOffer, upgradeGeneral, switchToStudio }: ProUpgradePaneProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { proSignInCycle } = usePageDialogsStore();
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
            setShowProUpgradeDialog(false);
          }}
          onSignInRequired={handleProSignInRequired}
          onChoose={(cycle, plan) => continueProCheckout(cycle, proUpgradeTrigger, plan)}
          // Building a book instead: this job's recipes into a new cookbook
          // (the ⋯ menu's "Make a cookbook"), or, with nothing to carry over
          // or no account to save the cards in, this job becomes the book,
          // as the homepage's Cookbook tab makes one.
          onMakeCookbook={
            cookbookMode
              ? undefined
              : () => {
                  track("pro_dialog_cookbook_clicked", { trigger: proUpgradeTrigger });
                  if (makeCookbookOffered) openMakeCookbook();
                  else beginCookbookBuild({ offerAfter: true });
                }
          }
          onFreeWay={takeFreeWay}
          signInFor={proSignInCycle}
          plan={upgradePlan}
          offer={upgradeOffer}
          general={upgradeGeneral}
          // Shown only while Studio is the plan selected (a Pro member).
          onSwitchPlan={upgradeOffer.plans.includes("studio") ? switchToStudio : undefined}
        />
      )}
    </>
  );
}
