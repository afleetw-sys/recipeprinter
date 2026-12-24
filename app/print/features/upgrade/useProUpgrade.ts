"use client";

/**
 * The Pro upgrade dialog (the `upgrade` feature, docs/print-architecture.md;
 * roadmap Initiative 1, A-3): whether it is open and what opened it, which
 * Pro features the book is using, what the dialog says, the print paywall's
 * reason, the sale banner's Claim Pro, and a plan chosen signed out. Moved out
 * of the page unchanged; its one effect only registers a window listener.
 */
import { isStudioTrigger, STUDIO_TRIGGERS, studioUpgradeCopy } from "@/lib/studioUpgradeCopy";
import { isGeneralUpgradeTrigger, paywallOffer, upgradeOfferFor, type UpgradeOffer } from "@/lib/upgradeOffer";
import type { PlanId } from "@/lib/access/plans";
import { useEffect, useRef, useState } from "react";
import { rememberProUpgradeIntent } from "@/lib/proUpgradeIntent";
import type { ProBillingCycle } from "@/lib/proProduct";
import { IMAGE_IMPORT_LIMIT_TRIGGER, IMPORT_LIMIT_TRIGGER, printedOneAtATimeShown, proUpgradeCopy, type ProLockDetail } from "@/lib/proUpgradeCopy";
import { offersImportPack } from "@/lib/importPackProduct";
import { rememberedImportUsage } from "@/lib/importMeter";
import { activeProLockReasons, type ProLockReason } from "@/lib/recipePrinterPurchases";
import { SALE_CLAIM_PRO_EVENT } from "@/components/SaleBanner";
import { paywallViewed } from "@/lib/paywallSeen";
import { DEFAULT_FONT_SCALE } from "@/lib/fontScale";
import { DEFAULT_PHOTO_SCALE } from "@/lib/photoScale";
import { DEFAULT_ART_SCALE, type ArtScale } from "@/lib/artScale";
import { useBookSettingsStore, usePageDialogsStore, usePrintJobStore, useProjectMetaStore, useRecipeChoiceStore, useToastStore } from "@/app/print/state/stores";
import { printedOneAtATime } from "@/lib/soloPrintCount";
import type { RecipePrintTemplate } from "@/components/RecipeCardPrint";
import { revertProChoices } from "./revertProChoices";

export interface ProUpgradeDeps {
  themeLocked: boolean;
  cardSizeLocked: boolean;
  fontScaleLocked: boolean;
  multiRecipeLocked: boolean;
  accent: string | null;
  posterColor: number | null;
  utensil: "fork" | "spoon" | "knife" | null;
  stacked: boolean;
  sideBySide: boolean;
  fontScale: 1 | 0.85 | 0.92 | 1.1 | 1.2;
  elementTextSized: boolean;
  photoScale: 1 | 1.1 | 0.9;
  artScale: ArtScale;
  pickTemplate: (template: RecipePrintTemplate) => void;
  /** The plan the account is on (lib/access/plans.ts `planOf`). */
  currentPlan: PlanId;
  /** Working on a cookbook: a choice of plans opens on Studio. */
  inCookbook?: boolean;
}

export function useProUpgrade({ themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked, accent, posterColor, utensil, stacked, sideBySide, fontScale, elementTextSized, photoScale, artScale, pickTemplate, currentPlan, inCookbook = false }: ProUpgradeDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { recipeChoice } = useRecipeChoiceStore();
  const { setProSignInCycle } = usePageDialogsStore();
  const { template, cardSize, themeLooks, setCardSize, setThemeLooks } = useBookSettingsStore();
  const projectMeta = useProjectMetaStore();
  const { showToast } = useToastStore();
  const { items } = usePrintJobStore();
  const [showProUpgradeDialog, setShowProUpgradeDialog] = useState(false);
  /** Recipes this tab printed one at a time today (lib/soloPrintCount), read
      as the dialog opens so its words hold still while it's up. */
  const [printedAtOpen, setPrintedAtOpen] = useState(0);
  // State, not a ref: the dialog's title read this during render
  // (see `proUpgradeLockReasons` below) to name the actual reason it opened,
  // which needs a re-render to show up.
  const [proUpgradeTrigger, setProUpgradeTrigger] = useState<string>("print_button");
  function proLockFeature(): "batch_print" | "card_size" | "font_size" | "theme" {
    const reasons = activeProLockReasons(
      { themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked },
      "print_button",
    );
    if (reasons.includes("multi_recipe")) return "batch_print";
    if (reasons.includes("card_size")) return "card_size";
    if (!reasons.includes("theme") && reasons.includes("font_size")) return "font_size";
    return "theme";
  }
  // Names the actual reason(s) this dialog opened rather than a generic
  // pitch, and says so plainly when more than one applies at once (a locked
  // theme AND a locked card size, say) instead of silently picking whichever
  // happens to be checked first.
  const proUpgradeLockReasons = activeProLockReasons(
    { themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked },
    proUpgradeTrigger,
  );
  /** The failed photo import whose card opened the hourly-limit paywall, for
      its "Try another way" free way (`ProFreeWay` "another_way"). */
  const imageLimitFailedIdRef = useRef<string | null>(null);
  // Which plans this opening offers, for the plan the account is on
  // (lib/upgradeOffer.ts). With nothing to offer (a Studio member) the
  // dialog never opens; Pro alone is only a fallback for the type.
  const upgradeOffer: UpgradeOffer =
    upgradeOfferFor(proUpgradeTrigger, currentPlan, inCookbook) ?? { plans: ["pro"], start: "pro", layout: "single" };
  const upgradePlan = upgradeOffer.start;
  const upgradeGeneral = isGeneralUpgradeTrigger(proUpgradeTrigger);
  /** The dialog's words, given what the page knows about which free ways
      (lib/proUpgradeCopy `ProFreeWay`) it can take right now. */
  const proUpgradeDialogCopyFor = (freeWays: Pick<ProLockDetail, "swappable" | "soloable" | "anotherWay" | "reusable" | "exampleBook">) => upgradePlan === "studio" && upgradeOffer.layout !== "choice" ? studioUpgradeCopy(isStudioTrigger(proUpgradeTrigger) ? proUpgradeTrigger : STUDIO_TRIGGERS.general) : proUpgradeCopy(
    proUpgradeLockReasons,
    proUpgradeTrigger,
    // Read when the dialog renders: the refusal that opened it has just
    // recorded the server's count.
    proUpgradeTrigger === IMPORT_LIMIT_TRIGGER ? rememberedImportUsage() : null,
    recipeChoice ? { count: recipeChoice.recipes.length, source: recipeChoice.source } : null,
    // So a lock's dialog names each Customize theme change that's Pro, in the
    // panel's order and from the same values `computeProLocks` reads.
    {
      // Print and download stop on a lock the dialog can clear (features/upgrade).
      revertable: proUpgradeTrigger === "print_button" || proUpgradeTrigger === "download_button",
      otherLocks: themeLocked || cardSizeLocked || fontScaleLocked || multiRecipeLocked,
      ...freeWays,
      // For "Print all 3 recipes at once".
      recipes: (items ?? []).flatMap((item) => (item.recipe ? [{ title: item.recipe.title || item.title }] : [])),
      printedOneAtATime: printedAtOpen,
      customized: [
        accent !== null && "accent color",
        posterColor !== null && "band color",
        utensil !== null && "utensil",
        stacked && "layout",
        sideBySide && "side by side",
        (fontScale !== DEFAULT_FONT_SCALE || elementTextSized) && "text size",
        photoScale !== DEFAULT_PHOTO_SCALE && "photo size",
        artScale !== DEFAULT_ART_SCALE && "art size",
      ].filter((label): label is string => Boolean(label)),
    },
  );
  /**
   * Which Pro lock a Print press ran into, for `paywall_viewed`. `print_button`
   * alone lumps a 4×6 print, a premium-theme print and a multi-recipe print
   * together, and which of those people will pay for is the question the
   * funnel is there to answer. Only for Print: every other trigger already
   * names its reason, or has none (the header button), and reading the locks
   * then would report whatever happened to be selected, not what was asked for.
   */
  function printPaywallReason(trigger: string): { reason?: ProLockReason | "several" } {
    if (trigger !== "print_button") return {};
    const reasons = activeProLockReasons({ themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked }, trigger);
    if (reasons.length === 0) return {};
    return { reason: reasons.length === 1 ? reasons[0] : "several" };
  }
  /**
   * Opens the upgrade dialog — plan choice first, for everyone, signed in or
   * not. `ProUpgradeDialog` itself turns into sign-in in place if the cook
   * picks a plan while signed out (see `onSignInRequired`/`onChoose` below);
   * this function no longer branches on sign-in state at all.
   */
  function openProUpgradeDialog(trigger: string) {
    // Nothing to sell (a Studio member, or a Pro member at a Pro feature):
    // no dialog at all (Amelia, 2026-12-10).
    if (!upgradeOfferFor(trigger, currentPlan)) return;
    // What this opening shows, as the dialog itself works it out above.
    const opening = upgradeOfferFor(trigger, currentPlan, inCookbook) ?? { plans: ["pro"], start: "pro" };
    setProUpgradeTrigger(trigger);
    setProSignInCycle(undefined);
    const printed = trigger === "add_more_recipes" ? printedOneAtATimeShown({ printedOneAtATime: printedOneAtATime() }) : 0;
    setPrintedAtOpen(printed);
    // Which Add more the cook saw, so the count variant can be compared
    // with the general one. Only when the dialog says it (2 or more).
    paywallViewed({
      trigger,
      ...paywallOffer(opening),
      ...printPaywallReason(trigger),
      ...(printed ? { printed_one_at_a_time: printed } : {}),
      ...(offersImportPack(trigger, opening.plans) ? { packOffered: true as const } : {}),
    });
    setShowProUpgradeDialog(true);
  }
  /** The hourly photo limit's paywall, from that photo's failed card. */
  function openImageLimitPaywall(failedId: string) {
    imageLimitFailedIdRef.current = failedId;
    openProUpgradeDialog(IMAGE_IMPORT_LIMIT_TRIGGER);
  }
  // The sale banner's "Claim Pro" (components/SaleBanner.tsx) opens this page's
  // own dialog, whose purchase updates the workspace, not a second one.
  const openProUpgradeDialogRef = useRef(openProUpgradeDialog);
  openProUpgradeDialogRef.current = openProUpgradeDialog;
  useEffect(() => {
    const open = () => openProUpgradeDialogRef.current("sale_banner");
    window.addEventListener(SALE_CLAIM_PRO_EVENT, open);
    return () => window.removeEventListener(SALE_CLAIM_PRO_EVENT, open);
  }, []);
  /**
   * A plan was chosen while signed out — `ProUpgradeDialog` is about to swap
   * to its own sign-in step, and checkout will start automatically once that
   * succeeds (see `onAuthenticated` inside the dialog, and the intent-
   * spending effect below for the case where sign-in reloads the page).
   */
  function handleProSignInRequired(cycle: ProBillingCycle, plan?: "pro" | "studio") {
    rememberProUpgradeIntent(proUpgradeTrigger, cycle, plan);
  }

  /** The dialog's "go back to free" link: puts back the Pro choices that
      stopped Print or download (revertProChoices). */
  function revertToFree() {
    revertProChoices({
      template, cardSize, themeLooks, locks: { themeLocked, cardSizeLocked, fontScaleLocked }, meta: projectMeta.meta,
      setElementStyle: projectMeta.setElementStyle, pickTemplate, setCardSize, setThemeLooks,
      trigger: proUpgradeTrigger, close: () => setShowProUpgradeDialog(false), showToast,
    });
  }

  return { upgradePlan, upgradeOffer, upgradeGeneral, revertToFree, setProUpgradeTrigger, openProUpgradeDialogRef, openProUpgradeDialog, openImageLimitPaywall, imageLimitFailedIdRef, proUpgradeTrigger, setShowProUpgradeDialog, proLockFeature, showProUpgradeDialog, proUpgradeDialogCopyFor, handleProSignInRequired };
}
