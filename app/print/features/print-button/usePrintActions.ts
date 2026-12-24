/**
 * What the Print button does (A-3, out of the print page): the press spinner
 * and warm-up, the purchase gates in front of a print, and the print itself
 * (lib/printAttempt via the Output store). Called where the page's
 * `handlePrintRef` and queued-print effects ran, so they keep their order.
 * `handlePrintRef` is the latest `handlePrint`, for the auto-print effect.
 */
import { STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import { MutableRefObject, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { printDocumentTitle } from "@/lib/printDocumentTitle";
import { currentBrowserApp, printIsNative } from "@/lib/browserApp";
import { openInSafari, packPrintHandoff, printHandoffUrl } from "@/lib/printHandoff";
import { track } from "@/lib/analytics";
import { purchaseGate } from "@/lib/purchaseAccess";
import { isCookbookProjectUnlocked } from "@/lib/cookbookUnlocks";
import { isIOSPrinter, printNeedsLiveGesture } from "@/lib/printGesture";
import { PrintPrimaryAction } from "@/lib/printPrimaryAction";
import { User } from "firebase/auth";
import { CookbookPreset } from "@/lib/cookbookPresets";
import { useBookSettingsStore, usePageDialogsStore, usePrintJobStore, usePrintOutputStore, useProjectMetaStore, useToastStore } from "@/app/print/state/stores";

export interface PrintActionsDeps {
  /** The page arrived from an app's print hand-off (read once, at module scope, in the page). */
  arrivedByHandoff: boolean;
  printBlocked: boolean;
  /** Recipe cards with nothing on the deck. Print stays pressable then and
      opens Add recipe instead (docs/design-system.md, Disabled controls). */
  nothingToPrint?: boolean;
  onNothingToPrint?: () => void;
  cookbookMode: boolean;
  choosePrintPrimary: (action: PrintPrimaryAction) => void;
  twoPerSheetOffered: boolean;
  handoffPhotosRef: MutableRefObject<Map<string, string>>;
  handoffPassRef: MutableRefObject<string | null>;
  cookbookPurchaseBusy: boolean;
  proBusy: boolean;
  printLayoutReady: boolean;
  recipeCount: number;
  cookbookLocked: boolean;
  /** Studio is on sale and this book's Download has no gift credit or
      partner unlock to spend: Download sells Studio, never one book
      (decisions D3, D7). */
  downloadSellsStudio?: boolean;
  /** A book started before Studio launched and not bought (lib/access/plans
      downloadOffer): Download opens Studio's dialog, which also offers this
      one book once at its original price (`buyBookAndDownload`). */
  bookOrStudio?: boolean;
  cookbookProjectId: string;
  proLocked: boolean;
  purchaseCookbookAndContinue: (onUnlocked: (freshPurchase: boolean) => void) => Promise<void>;
  cookPilotUser: User | null;
  handleSaveProject: (projectIdOverride?: string) => Promise<void>;
  proLockFeature: () => "batch_print" | "card_size" | "font_size" | "theme";
  openProUpgradeDialog: (trigger: string) => void;
  activePreset: CookbookPreset;
  /** "Have more recipes to print?" in place of this press, once per person
      (usePrintReadiness). True when it opened. */
  offerMoreBeforePrint: (proLocked: boolean) => boolean;
}

export function usePrintActions({ arrivedByHandoff, printBlocked, nothingToPrint = false, onNothingToPrint, cookbookMode, choosePrintPrimary, twoPerSheetOffered, handoffPhotosRef, handoffPassRef, cookbookPurchaseBusy, proBusy, printLayoutReady, recipeCount, cookbookLocked, downloadSellsStudio = false, bookOrStudio = false, cookbookProjectId, proLocked, purchaseCookbookAndContinue, cookPilotUser, handleSaveProject, proLockFeature, openProUpgradeDialog, activePreset, offerMoreBeforePrint }: PrintActionsDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setCookbookJustPurchased, cookbookJustPurchased, setShowCookbookPrintDialog } = usePageDialogsStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const output = usePrintOutputStore();
  const { releasePrintPress, setPrintPending, printPending } = usePrintOutputStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  const { items } = usePrintJobStore();
  const { template, cardSize, showPhoto, doubleSided, twoPerSheet } = useBookSettingsStore();
  const { setToastTone, setToastMessage } = useToastStore();
  // The press spinner and the warm-up draw are the Output store's
  // (app/print/state/output.ts); a cookbook's Print opens the export screen.
  const pressPrint = (event: ReactPointerEvent) => output.pressPrint(event, printBlocked);
  function warmPrint() {
    if (!cookbookMode && !printBlocked) output.warmPrint();
  }
  function printNow() {
    // A cookbook has one way out, so only cards remember Print as the habit.
    if (!cookbookMode) choosePrintPrimary("print");
    output.printNow({
      // Name the exported PDF after what is in it. The browser seeds the
      // Save-as-PDF filename from document.title, so this is what turns the
      // deliverable from "Print preview · RecipePrinter.pdf" into "The Smith
      // Family Cookbook.pdf" or "Basil Pesto and Korean Beef Bowl.pdf".
      //
      // Cookbooks take the book's own title. Everything else is named from the
      // recipes being printed (see lib/printDocumentTitle): the alternative was
      // that every plain recipe anyone saved landed in Downloads under the same
      // generic name, which is exactly the folder our own /convert-recipe-to-pdf
      // page sends people to.
      title: cookbookMode
        ? projectMeta.meta.cover?.title?.trim() || null
        : printDocumentTitle((items ?? []).filter((item) => item.recipe).map((item) => item.recipe?.title)),
      report: {
        template,
        cardSize,
        showPhoto,
        doubleSided,
        twoPerSheet: twoPerSheet && twoPerSheetOffered,
        recipeCount: items?.filter((item) => item.recipe).length ?? 0,
        browserApp: currentBrowserApp(),
        printIsNative: printIsNative(),
      },
      // The Google app's stand-in for print() throws. Still inside the tap,
      // which is what lets the app open Safari, where the same cards lay out
      // and print from the first print of a new tab (lib/printHandoff).
      handOff: (summary) => {
        if (summary.endedBy !== "threw" || !isIOSPrinter() || !items) return false;
        openInSafari(
          printHandoffUrl(
            packPrintHandoff(items, projectMeta.meta, handoffPhotosRef.current, handoffPassRef.current),
            window.location.origin,
          ),
        );
        return true;
      },
    });
  }
  /**
   * `deferred`: this call is not running inside the cook's click — a print
   * queued while the layout measured, or the `print=1` auto-print. Must stay
   * free of `await` before `printNow`, or a real click loses its gesture too.
   */
  async function handlePrint({ deferred = false }: { deferred?: boolean } = {}) {
    // The press spinner (see `pressPrint`) is for a click that prints;
    // `printNow` turns it back on in this same task when that is what happens.
    releasePrintPress();
    if (cookbookPurchaseBusy || proBusy) return;
    // Nothing on the deck: the next step is a recipe, not a blank print.
    if (nothingToPrint && !cookbookMode) {
      onNothingToPrint?.();
      return;
    }
    // With no recipes there is nothing to measure, so the layout never reports
    // ready and this waited forever: Buy & download on a brand-new book span and
    // never reached sign-in or checkout (2026-11-08). A book can be bought
    // first and filled after.
    if (!printLayoutReady && recipeCount > 0) {
      // Remember it and let the effect below fire once the layout settles,
      // instead of turning them away — the button shows a spinner meanwhile.
      setPrintPending(true);
      return;
    }
    setPrintPending(false);
    const gate = purchaseGate({
      // Consult the freshly-written unlock marker, not just the React-state
      // `cookbookLocked`: the purchase continuation below re-runs handlePrint
      // synchronously, before the `projectUnlocked` state has re-rendered, so
      // the closed-over `cookbookLocked` is still true. Without this second
      // check the re-run would re-enter the purchase and recurse forever.
      cookbookLocked: cookbookLocked && !isCookbookProjectUnlocked(cookbookProjectId),
      proLocked,
    });
    if (gate === "unlock-cookbook" && (downloadSellsStudio || bookOrStudio)) {
      // A completed Studio purchase re-runs this (useProCheckout resumes
      // Download), and Studio clears the lock.
      openProUpgradeDialog(STUDIO_TRIGGERS.download);
      return;
    }
    if (gate === "unlock-cookbook") {
      buyBookAndDownload();
      return;
    }
    if (gate === "unlock-pro") {
      // A real Pro upsell screen, unlike the cookbook's single-purchase
      // straight-to-checkout flow — Pro unlocks many things at once, so it
      // earns a dialog instead of firing checkout on the spot. The button
      // itself never reveals this in its label (always "Print") — pressing
      // it is what decides whether the job goes straight through or opens
      // this. See components/ProUpgradeDialog.tsx.
      track("pro_feature_encountered", {
        feature: proLockFeature(),
        source: "print_button",
      });
      openProUpgradeDialog("print_button");
      return;
    }
    // An unlocked cookbook export lands on the "Print your cookbook" screen,
    // where the format is chosen at download time (the $19.99 unlocks every
    // format forever). Plain cards print immediately, as before.
    if (cookbookMode) {
      openCookbookPrintDialog();
      return;
    }
    // A deck handed over from an app opens in a new Safari tab, whose first
    // print needs no tap: that is the whole point of sending it here.
    if (deferred && printNeedsLiveGesture() && !arrivedByHandoff) {
      // Safari would meet a print fired from here with its "blocked from
      // automatically printing" alert, or silently drop it. The cards are
      // ready now, so say so and let the next tap print them for real.
      setToastTone("info");
      setToastMessage("Your cards are ready. Tap Print.");
      return;
    }
    printNow();
  }
  /**
   * The cook's own press of a Print button (the header's, its menu's, the
   * phone bar's). The first one may open "Have more recipes to print?"
   * instead, whose "Print this recipe" calls `handlePrint` inside its own
   * click. Resumes and auto-prints call `handlePrint` and are never asked.
   */
  async function printFromButton() {
    if (!cookbookMode && !printBlocked && !proBusy && !cookbookPurchaseBusy && offerMoreBeforePrint(proLocked)) {
      releasePrintPress();
      return;
    }
    await handlePrint();
  }
  function openCookbookPrintDialog() {
    track("cookbook_print_options_shown", { preset: activePreset.id });
    track("cookbook_ready_shown", { freshPurchase: cookbookJustPurchased });
    setShowCookbookPrintDialog(true);
  }
  // Always the current `handlePrint`, for the auto-print effect below.
  //
  // That effect fires exactly once, on a 350ms timer, and `handlePrint` is a
  // fresh closure every render over eight changing values. Listing it as a
  // dependency — what the lint rule asks for — actively breaks the feature:
  // the effect re-runs on the very next render, its cleanup clears the pending
  // timeout, and `autoPrintAttemptedRef` (already true by then) stops it
  // rescheduling, so the print dialog never opens at all. Reading the latest
  // function off a ref instead means the effect depends only on the conditions
  // that should actually re-trigger it, and still calls the current closure.
  const handlePrintRef = useRef(handlePrint);
  useEffect(() => {
    handlePrintRef.current = handlePrint;
  });
  // Fire a print queued while the layout was still measuring, or by a finished
  // checkout (useProCheckout), the moment it's ready. No recipes means nothing
  // to measure, as in `handlePrint`: an empty book must not wait forever.
  // Guarded on `printPending` so it only runs for a click that's
  // actually waiting, and `handlePrint` clears the flag as it proceeds so this
  // fires once, not on every subsequent settle.
  useEffect(() => {
    if (printPending && (printLayoutReady || recipeCount === 0) && !proBusy && !cookbookPurchaseBusy) {
      void handlePrintRef.current({ deferred: true });
    }
  }, [printPending, printLayoutReady, recipeCount, proBusy, cookbookPurchaseBusy]);

  /**
   * Buy this one book, then download it. Also the "buy just this cookbook"
   * choice in Studio's dialog for a book started before Studio.
   */
  function buyBookAndDownload() {
    // No interstitial paywall dialog — a click on Export goes straight to
    // checkout, which states the price and collects the email itself (same
    // shape as the Pro branch below). A completed purchase re-runs
    // handlePrint, which now clears the gate and exports. Signed out, the
    // hook asks for sign-in instead of opening checkout.
    void purchaseCookbookAndContinue((freshPurchase) => {
      if (freshPurchase) setCookbookJustPurchased(true);
      // Buying a book is asking us to keep it.
      //
      // Saving is otherwise something a cook asks for by pressing Save, and
      // that is right for a book they are still deciding about — but nobody
      // pays $19.99 for a copy that lives in one browser.
      if (freshPurchase && cookPilotUser) void handleSaveProject();
      void handlePrint();
    });
  }

  return { handlePrint, printFromButton, handlePrintRef, pressPrint, warmPrint, buyBookAndDownload };
}
