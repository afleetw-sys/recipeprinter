"use client";

/**
 * Spending a redeemed gift cookbook, and the Cookbook ready dialog (the
 * `cookbook` feature, docs/print-architecture.md). Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx). Its one effect tells monthly Studio's reminder a book's pages were downloaded, so it can open once this dialog closes.
 */
import { useEffect } from "react";
import { CookbookReadyDialog } from "@/components/CookbookReadyDialog";
import { StudioDoneReminder, type StudioDoneChoice } from "@/components/StudioDoneReminder";
import { downloadPreparedFile } from "@/lib/cookbookPdfExport";
import { isRecipeEntry } from "@/lib/bookPages";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { track } from "@/lib/analytics";
import { GiftCreditChoice } from "@/lib/useCookbookPurchase";
import { CookbookPresetId } from "@/types/recipe";
import { CoverSheetSpec } from "@/types/export";
import { CookbookPreset } from "@/lib/cookbookPresets";
import { useCookbookExportStore, usePageDialogsStore, usePrintJobStore } from "@/app/print/state/stores";

export interface CookbookReadyDialogsProps {
  giftCreditPrompt: { credits: number; } | null;
  answerGiftCreditPrompt: (choice: GiftCreditChoice) => void;
  exportCookbookAs: (presetId: CookbookPresetId, photoFinish?: "standard" | "edge", singleFile?: boolean) => Promise<void>;
  downloadCookbookCover: (coverSheet?: CoverSheetSpec) => Promise<void>;
  activePreset: CookbookPreset;
  /** Monthly Studio's reminder after a download (features/upgrade/studioGate.ts). */
  studioDone: {
    open: boolean;
    busy: boolean;
    /** Studio added to Pro Annual (lib/studioAddon.ts). */
    addon?: boolean;
    downloaded: () => void;
    readyClosed: () => void;
    choose: (choice: StudioDoneChoice) => void;
  };
}

export function CookbookReadyDialogs({ giftCreditPrompt, answerGiftCreditPrompt, exportCookbookAs, downloadCookbookCover, activePreset, studioDone }: CookbookReadyDialogsProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { showCookbookPrintDialog, cookbookJustPurchased, setShowCookbookPrintDialog, setCookbookJustPurchased, setCookPilotLoginReason, setShowCookPilotLogin } = usePageDialogsStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { dispatchExport, cookbookExport } = useCookbookExportStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { items } = usePrintJobStore();
  const downloadedPages = Boolean(cookbookExport.lastExport);
  useEffect(() => {
    if (downloadedPages) studioDone.downloaded();
    // studioDone is rebuilt each render; only a new download matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [downloadedPages]);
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
          studioDone.readyClosed();
        }}
        onExport={(presetId, photoFinish, singleFile) =>
          void exportCookbookAs(presetId, photoFinish, singleFile)
        }
        lastExport={cookbookExport.lastExport}
        awaitingCover={cookbookExport.coverPending}
        onDownloadCover={(coverSheet) => void downloadCookbookCover(coverSheet)}
        onDownloadFile={(file) => {
          downloadPreparedFile(file);
          if (file.role !== "cover") studioDone.downloaded();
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
      <StudioDoneReminder open={studioDone.open} busy={studioDone.busy} addon={studioDone.addon} onChoose={studioDone.choose} />
    </>
  );
}
