"use client";

/**
 * Downloading (the `print-button` feature, docs/print-architecture.md; roadmap
 * Initiative 1, A-3): recipe cards as a PDF, a cookbook as a PDF or a print
 * service's files, the cover it renders for that, and the project the
 * renderer is sent. Print itself stays with lib/printAttempt and the page for
 * now. Moved out of the page unchanged.
 */
import { recordFinishedPrint } from "@/lib/soloPrintCount";
import { type PreparedCookbookPages, CookbookPdfError, cookbookExportFailure, cookbookPdfFileName, downloadPreparedFile, prepareCookbookCover, prepareCookbookPages } from "@/lib/cookbookPdfExport";
import type { CoverSheetSpec } from "@/types/export";
import { isRecipeEntry } from "@/lib/bookPages";
import { buildSections, type ProjectMeta } from "@/lib/project";
import { assemblePrintProject, PrintLayoutSettings, projectContentFromMeta } from "@/lib/printProjects";
import { CardExportError, cardDownloadProject, downloadCards } from "@/lib/cardExport";
import { cookbookSkippedPhotosMessage, skippedPhotosMessage } from "@/lib/exportSkippedPhotos";
import type { ExportOutput } from "@/types/export";
import { PRINT_ACTION_LABEL, PrintPrimaryAction } from "@/lib/printPrimaryAction";
import { getCookbookPreset } from "@/lib/cookbookPresets";
import { coverStepAfterInterior } from "@/lib/coverWrap";
import { track } from "@/lib/analytics";
import { ICON_SIZE, DownloadIcon, SpinnerIcon } from "@/components/icons";
import type { CookbookPresetId, PrintProject, Section } from "@/types/recipe";
import { withoutEmptyPhotos } from "@/lib/bookPhotos";
import { PageSheet } from "@/lib/usePrintSheets";
import { User } from "firebase/auth";
import { useEffect, useRef } from "react";
import { useCookbookExportStore, usePrintJobStore, usePrintOutputStore, useProjectMetaStore, useToastStore } from "@/app/print/state/stores";

export interface ExportActionsDeps {
  proLocked: boolean;
  proLockFeature: () => "batch_print" | "card_size" | "font_size" | "theme";
  openProUpgradeDialog: (trigger: string) => void;
  choosePrintPrimary: (action: PrintPrimaryAction) => void;
  sections: Section[];
  currentLayoutSettings: () => PrintLayoutSettings;
  revenueCatUserId: string | null;
  /** The browser's read of the account has Pro (live RevenueCat, so true the
      moment a purchase clears, before the server's mirror catches up). */
  browserHasPro: boolean;
  /** A purchase is in flight: the only time the download half is disabled. */
  printBusy: boolean;
  /** Pressed with nothing on the deck: open Add recipe instead. */
  onNothingToPrint?: () => void;
  sheets: PageSheet[];
  cookbookAccessReady: () => Promise<boolean>;
  /** The plan downloads every book, in the browser: a refused download is
      the webhook catching up. */
  downloadsEveryBook: boolean;
  cookbookProjectId: string;
  cookPilotUser: User | null;
}

export function useExportActions({ proLocked, proLockFeature, openProUpgradeDialog, choosePrintPrimary, sections, currentLayoutSettings, revenueCatUserId, browserHasPro, printBusy, onNothingToPrint, sheets, cookbookAccessReady, cookbookProjectId, cookPilotUser, downloadsEveryBook }: ExportActionsDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { cardDownloadBusy, setCardDownloadBusy, downloadPending, setDownloadPending } = usePrintOutputStore();
  /** The file Download stopped on, for a purchase from its dialog to make. */
  const stoppedOutputRef = useRef<ExportOutput | null>(null);
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { dispatchExport } = useCookbookExportStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { items } = usePrintJobStore();
  const projectMeta = useProjectMetaStore();
  const { setToastTone, setToastMessage, showErrorToast } = useToastStore();
  /**
   * The cards as a file, from the arrow on Print.
   *
   * A download is a print that lands in a folder, so it meets the same Pro
   * gate first (`/api/card-export` applies it again where the browser cannot
   * change it). Upgrading from there makes the file, as Print prints (the
   * effect below). A sign-in that reloads the page forgets which file it was,
   * and leaves Download one press away.
   */
  async function handleDownloadCards(output: ExportOutput) {
    if (cardDownloadBusy) return;
    if (!items?.length) {
      onNothingToPrint?.();
      return;
    }
    if (proLocked) {
      track("pro_feature_encountered", { feature: proLockFeature(), source: "download_button" });
      stoppedOutputRef.current = output;
      openProUpgradeDialog("download_button");
      return;
    }
    const recipeCount = items.filter((item) => item.recipe).length;
    choosePrintPrimary(output);
    setCardDownloadBusy(true);
    try {
      const { skippedPhotos } = await downloadCards({
        project: cardDownloadProject({ sections, meta: projectMeta.meta, layout: currentLayoutSettings() }),
        output,
        revenueCatUserId,
        browserHasPro,
      });
      track("card_download_started", { output, recipeCount });
      // Counts toward Add more's "Print the rest all at once" (lib/soloPrintCount).
      recordFinishedPrint(items);
      const skippedMessage = skippedPhotosMessage(skippedPhotos);
      if (skippedMessage) {
        track("card_download_photos_skipped", { output, count: skippedPhotos.length });
        setToastTone("info");
        setToastMessage(skippedMessage);
      }
    } catch (error) {
      const failure = error instanceof CardExportError ? error : null;
      track("card_download_failed", {
        output,
        ...(failure?.status === undefined ? {} : { status: failure.status }),
        ...(failure?.reason === undefined ? {} : { reason: failure.reason }),
        ...(failure?.rendererStatus === undefined ? {} : { rendererStatus: failure.rendererStatus }),
      });
      showErrorToast(failure?.message ?? "The download couldn't be made. Try again in a moment.");
    } finally {
      setCardDownloadBusy(false);
    }
  }
  useEffect(() => {
    if (!downloadPending || proLocked || printBusy) return;
    setDownloadPending(false);
    const output = stoppedOutputRef.current;
    stoppedOutputRef.current = null;
    if (output) void handleDownloadCards(output);
    // Fires once, when the purchase reaches the page; `handleDownloadCards`
    // is this render's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [downloadPending, proLocked, printBusy]);
  /** The split button's main half when the last thing used was a download. */
  function renderDownloadPrimary(output: ExportOutput, className: string) {
    return (
      <button
        type="button"
        className={className}
        disabled={printBusy || cardDownloadBusy}
        onClick={() => void handleDownloadCards(output)}
      >
        {cardDownloadBusy ? <SpinnerIcon size={ICON_SIZE.md} /> : <DownloadIcon size={ICON_SIZE.md} />}
        Download {PRINT_ACTION_LABEL[output]}
      </button>
    );
  }
  /**
   * Chosen a format on the "Save your cookbook" screen: render it server-side
   * and hand back the finished file.
   *
   * This used to flip on the format's print geometry and fire `window.print()`,
   * which meant the export's correctness depended on the cook picking "Save as
   * PDF" in a dialog we cannot influence — send it to a printer instead and
   * every page comes back rescaled, because the book bleeds to the sheet edge
   * and printers reserve an unprintable margin. There is no dialog now and
   * nothing to pick. The dialog stays open so another format is one click away.
   */
  async function exportCookbookAs(
    presetId: CookbookPresetId,
    photoFinish: "standard" | "edge" = "standard",
    singleFile = false,
  ) {
    projectMeta.setCookbookPreset(presetId);
    track("cookbook_preset_selected", { preset: presetId });
    // A chapter photo page still waiting for its photo (a book of the cook's
    // own photos) is set to None rather than holding up the download:
    // printed, it would be a placeholder, and the cook asked for the book. The
    // book changes to match, so the screen shows what was printed. A recipe
    // never waits like this: one with no photo already shows none.
    const cleared = withoutEmptyPhotos(projectMeta.meta, sheets);
    if (cleared.sectionIds.length > 0) {
      track("cookbook_export_cleared_empty_photos", {
        preset: presetId,
        count: cleared.sectionIds.length,
      });
      for (const id of cleared.sectionIds) projectMeta.updateSection(id, { artPhotoMode: "none" });
    }
    const project = currentExportProject(cleared.meta);
    if (!project) return;
    dispatchExport({ type: "export_started", presetId });
    try {
      // A partner's book is unlocked on screen at once; the server's unlock, which the PDF
      // renderer checks, may still be on its way.
      if (!(await cookbookAccessReady())) throw new Error("Cookbook unlock isn't ready");
      const pages = await prepareCookbookPages(
        project,
        presetId,
        cookbookPdfFileName(projectMeta.meta.cover?.title, presetId),
        (progress) => dispatchExport({ type: "progress", progress }),
        photoFinish,
        singleFile,
        { accountDownloadsEveryBook: downloadsEveryBook },
      );
      // A real, cook-initiated download the instant the interior is ready —
      // not bundled with a cover that doesn't exist yet. Lulu (and every other
      // printer) only states the real spine width after seeing this file, so
      // a hardcover's cover waits for that number rather than being rendered
      // from our own estimate right now. A spiral book's cover has no spine
      // and follows straight after (`coverStepAfterInterior`).
      downloadPreparedFile(pages.file);
      dispatchExport({ type: "interior_downloaded", presetId, file: pages.file });
      track("cookbook_export_ready", {
        preset: presetId,
        files: 1,
        recipeCount: items?.filter(isRecipeEntry).length ?? 0,
        ...(cookbookProjectId ? { cookbookId: cookbookProjectId } : {}),
      });
      track("cookbook_export_download_started", { preset: presetId, role: "pages" });
      // Photos that could not leave this browser are left out rather than
      // stopping the book (lib/cookbookPdfExport `materializeBookPhotos`).
      const skippedMessage = cookbookSkippedPhotosMessage(pages.skippedPhotos);
      if (skippedMessage && pages.skippedPhotos) {
        track("cookbook_export_photos_skipped", {
          preset: presetId,
          count: pages.skippedPhotos.count,
          recipeCount: pages.skippedPhotos.recipeTitles.length,
          reasons: pages.skippedPhotos.reasons.join(","),
        });
        setToastTone("info");
        setToastMessage(skippedMessage);
      }
      const coverStep = coverStepAfterInterior(getCookbookPreset(presetId), pages.coversInline);
      if (coverStep !== "none") dispatchExport({ type: "cover_awaited", pages });
      // A spiral book's cover is one size, so it follows the interior with
      // nothing to ask. Left pending until it lands, so a failure still offers
      // the cover's own Download button to try again.
      if (coverStep === "download") await renderCookbookCover(pages);
    } catch (error) {
      track("cookbook_export_failed", { preset: presetId, role: "pages", ...cookbookExportFailure(error) });
      dispatchExport({
        type: "export_failed",
        error: error instanceof CookbookPdfError ? error.message : "The cookbook couldn't be exported. Try again.",
        needsAuth: error instanceof CookbookPdfError && error.needsAuth,
        needsAccount: error instanceof CookbookPdfError && error.needsAccount,
      });
    } finally {
      dispatchExport({ type: "settled" });
    }
  }
  async function renderCookbookCover(pages: PreparedCookbookPages, coverSheet?: CoverSheetSpec) {
    const presetId = pages.preset;
    dispatchExport({ type: "cover_started", presetId });
    try {
      const cover = await prepareCookbookCover(pages, coverSheet, (progress) => dispatchExport({ type: "progress", progress }), { accountDownloadsEveryBook: downloadsEveryBook });
      if (!cover) throw new CookbookPdfError("This format doesn't require a separate cover.", { stage: "no_cover" });
      downloadPreparedFile(cover);
      dispatchExport({ type: "cover_downloaded", presetId, files: [pages.file, cover] });
      track("cookbook_export_download_started", { preset: presetId, role: "cover" });
    } catch (error) {
      track("cookbook_export_failed", { preset: presetId, role: "cover", ...cookbookExportFailure(error) });
      dispatchExport({
        type: "cover_failed",
        error:
          error instanceof CookbookPdfError
            ? `Your interior pages PDF downloaded, but the cover couldn't be prepared. ${error.message}`
            : "Your interior pages PDF downloaded, but the cover couldn't be prepared. Try again.",
      });
    } finally {
      dispatchExport({ type: "settled" });
    }
  }
  /**
   * The book, as the renderer needs it. Deliberately `assemblePrintProject` —
   * the same builder the autosave uses — so the exported PDF is assembled from
   * exactly the object that gets saved, and the two can't describe different
   * books. Unlike `currentProject` it does not require being signed in: someone
   * who paid for a cookbook should not meet a sign-in wall on the way to
   * downloading it.
   */
  function currentExportProject(meta: ProjectMeta = projectMeta.meta): PrintProject | null {
    // A book with no recipes yet still downloads: its cover and front pages
    // are the book so far (Amelia, 2026-12-11). This used to return nothing,
    // and Download did nothing at all.
    if (!items) return null;
    /**
     * Two fields the SAVE carries and a render must not, dropped here by name
     * rather than by having been forgotten — which is what they were before
     * this read `projectContentFromMeta` alongside the save.
     *
     * `stashedCookbook` is an entire second book. The renderer never draws it,
     * and sending it means uploading every set-aside recipe over two hops to
     * print a book that does not contain them (the same reasoning
     * `coverWrapProject` gives for stripping it again).
     *
     * `projectTitle` is the library's name for this project, not the book's.
     * What goes on the cover is the cover's own title, which is what `title`
     * below passes.
     */
    const { stashedCookbook: _setAside, projectTitle: _libraryName, ...fromMeta } =
      projectContentFromMeta(meta, currentLayoutSettings());
    return assemblePrintProject({
      ...fromMeta,
      id: cookbookProjectId,
      ownerUid: cookPilotUser?.uid ?? "",
      title: fromMeta.cover?.title,
      sections: meta === projectMeta.meta ? sections : buildSections(items, meta),
      // This export IS the book, whatever the live view is set to. A cook who
      // switched to recipe cards and then exported the stashed book still gets
      // a book.
      kind: "cookbook",
      settings: { ...fromMeta.settings, cookbookMode: true },
    });
  }

  return { renderCookbookCover, renderDownloadPrimary, handleDownloadCards, exportCookbookAs };
}
