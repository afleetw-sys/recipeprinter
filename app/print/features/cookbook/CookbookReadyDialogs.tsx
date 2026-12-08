"use client";

/**
 * Spending a redeemed gift cookbook, and the Cookbook ready dialog (the
 * `cookbook` feature, docs/print-architecture.md). Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import { CookbookReadyDialog } from "@/components/CookbookReadyDialog";
import { downloadPreparedFile } from "@/lib/cookbookPdfExport";
import { isRecipeEntry } from "@/lib/bookPages";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { track } from "@/lib/analytics";
import { GiftCreditChoice } from "@/lib/useCookbookPurchase";
import { Dispatch, SetStateAction } from "react";
import { CookbookPresetId } from "@/types/recipe";
import { CoverSheetSpec } from "@/types/export";
import { CookbookPreset } from "@/lib/cookbookPresets";
import { usePrintJobStore } from "@/app/print/state/stores";
import { useCookbookExportStore } from "@/app/print/state/stores";

export interface CookbookReadyDialogsProps {
  giftCreditPrompt: { credits: number; } | null;
  answerGiftCreditPrompt: (choice: GiftCreditChoice) => void;
  showCookbookPrintDialog: boolean;
  cookbookJustPurchased: boolean;
  setShowCookbookPrintDialog: Dispatch<SetStateAction<boolean>>;
  setCookbookJustPurchased: Dispatch<SetStateAction<boolean>>;
  exportCookbookAs: (presetId: CookbookPresetId, photoFinish?: "standard" | "edge", singleFile?: boolean) => Promise<void>;
  downloadCookbookCover: (coverSheet?: CoverSheetSpec) => Promise<void>;
  activePreset: CookbookPreset;
  setCookPilotLoginReason: Dispatch<SetStateAction<"default" | "purchase" | "save">>;
  setShowCookPilotLogin: Dispatch<SetStateAction<boolean>>;
}

export function CookbookReadyDialogs({ giftCreditPrompt, answerGiftCreditPrompt, showCookbookPrintDialog, cookbookJustPurchased, setShowCookbookPrintDialog, setCookbookJustPurchased, exportCookbookAs, downloadCookbookCover, activePreset, setCookPilotLoginReason, setShowCookPilotLogin }: CookbookReadyDialogsProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { dispatchExport, cookbookExport } = useCookbookExportStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { items } = usePrintJobStore();
  return (
    <>
      {/* A redeemed gift cookbook is spent only when the cook says so. The
          left button buys this book as usual and keeps the credit. */}
      <ConfirmDialog
        open={giftCreditPrompt !== null}
        tone="primary"
        autoFocusConfirm
        title="Unlock this book with your gift?"
        description={
          (giftCreditPrompt?.credits ?? 0) > 1
            ? `You were given ${giftCreditPrompt?.credits} cookbooks. One covers this book, so there's nothing to pay. Or pay for this one and keep them for later.`
            : "The cookbook you were given covers this one, so there's nothing to pay. Or pay for this book and keep the gift for another."
        }
        confirmLabel="Use my gift"
        cancelLabel="Pay instead"
        onCancel={() => answerGiftCreditPrompt("pay")}
        onClose={() => answerGiftCreditPrompt("cancel")}
        onConfirm={() => answerGiftCreditPrompt("use")}
      />
      <CookbookReadyDialog
        open={showCookbookPrintDialog}
        justPurchased={cookbookJustPurchased}
        onClose={() => {
          setShowCookbookPrintDialog(false);
          setCookbookJustPurchased(false);
          dispatchExport({ type: "result_cleared" });
        }}
        onExport={(presetId, photoFinish, singleFile) =>
          void exportCookbookAs(presetId, photoFinish, singleFile)
        }
        lastExport={cookbookExport.lastExport}
        awaitingCover={cookbookExport.coverPending}
        onDownloadCover={(coverSheet) => void downloadCookbookCover(coverSheet)}
        onDownloadFile={(file) => {
          downloadPreparedFile(file);
          track("cookbook_export_download_started", {
            preset: activePreset.id,
            role: file.role,
          });
        }}
        onExportAnother={() => dispatchExport({ type: "result_cleared" })}
        recipeCount={items?.filter(isRecipeEntry).length ?? 0}
        exportingPreset={cookbookExport.exportingPreset}
        exportProgress={cookbookExport.progress}
        exportError={cookbookExport.error}
        exportNeedsAuth={cookbookExport.needsAuth}
        exportNeedsAccount={cookbookExport.needsAccount}
        onSignIn={() => {
          track("protect_prompt_clicked", { source: "cookbook_export" });
          setCookPilotLoginReason("purchase");
          setShowCookPilotLogin(true);
        }}
        onPrinterClick={(printer, url) => {
          track("cookbook_printer_clicked", { printer, preset: activePreset.id });
          window.open(url, "_blank", "noopener,noreferrer");
        }}
      />
    </>
  );
}
