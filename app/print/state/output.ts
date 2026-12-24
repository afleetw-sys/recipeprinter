"use client";

/**
 * The `Output` store (docs/print-architecture.md): Print, the cookbook export
 * and the card download, their progress and their errors.
 *
 * Print here is mechanics only, moved out of the page unchanged: the press
 * spinner, the attempt (lib/printAttempt.ts, which this wraps and never
 * reinterprets: CLAUDE.md, "Print runs on recorded browser behaviour"), the
 * whole deck drawn for the snapshot, the PDF's name, Firestore paused around
 * `print()`, and `beforeprint` / `afterprint`. What to print, what to report
 * and what follows a print stay the page's, handed in.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { PointerEvent as ReactPointerEvent } from "react";
import { track } from "@/lib/analytics";
import type { CookbookPdfProgress, PreparedCookbookPages, PreparedPdfFile } from "@/lib/cookbookPdfExport";
import { pauseFirestoreForPrint, resumeFirestoreAfterPrint } from "@/lib/firebase/printPause";
import { runPrintAttempt, type PrintAttempt, type PrintAttemptSummary } from "@/lib/printAttempt";
import { watchPrintLoadState } from "@/lib/printLoadState";
import type { BrowserApp } from "@/lib/browserApp";
import type { CookbookPresetId, PrintCardSize, RecipePrintTemplate } from "@/types/recipe";

/** Every photo in the printed deck, loaded now rather than when scrolled to:
    a print snapshot doesn't scroll. */
function loadDeckPhotosNow() {
  document
    // The two-to-a-sheet pages (TwoUpPrintPages) are a second drawing of
    // the same cards, and they are what prints when they are on.
    .querySelectorAll<HTMLImageElement>('#recipe-page-deck img[loading="lazy"], .rp-twoup img[loading="lazy"]')
    .forEach((img) => {
      img.loading = "eager";
    });
}

/** What `print_attempt` says about the job, beside the attempt's own summary. */
export interface PrintReport {
  template: RecipePrintTemplate;
  cardSize: PrintCardSize;
  showPhoto: boolean;
  doubleSided: boolean;
  twoPerSheet: boolean;
  recipeCount: number;
  browserApp: BrowserApp;
  printIsNative: boolean;
}

export interface PrintRequest {
  /** The PDF's name (the browser seeds "Save as PDF" from the title), or null
      to leave the title alone. */
  title: string | null;
  /** What `print_attempt` says about the job. */
  report: PrintReport;
  /** Called when the attempt ends, still inside the tap: answers whether the
      print was handed to Safari (lib/printHandoff). */
  handOff: (summary: PrintAttemptSummary) => boolean;
}

/**
 * The output's state and actions without its effects. `usePrintOutput` is
 * this plus `usePrintOutputLifecycle`; the print page's provider holds them
 * apart so the effects run ahead of the page's (app/print/state/stores.tsx).
 */
export function usePrintOutputState() {
  /** A print we started is under way, until `afterprint` (or no dialog). */
  const printRequestedRef = useRef(false);
  // The document title becomes the browser's default "Save as PDF" filename,
  // so a print is named after what's in it. Stashed here and restored after.
  const previousDocTitleRef = useRef<string | null>(null);
  /** The print under way, from the press until its spinner is done (see
      lib/printAttempt). Null between prints. */
  const printAttemptRef = useRef<PrintAttempt | null>(null);
  /** Between `window.print()` and the verdict above. Shows the button's spinner
      so the wait reads as working rather than as broken. */
  const [printAwaitingBrowser, setPrintAwaitingBrowser] = useState(false);
  // A print the user asked for while the layout was still measuring. Rather
  // than disable the Print button (dead for the ~2s a settings change takes to
  // re-settle) or print the previous layout still on screen, the click is
  // remembered and fired the instant the requested layout is ready — one
  // click, correct result, no "try again".
  const [printPending, setPrintPending] = useState(false);
  /** Pro was just bought from a locked Download: the file they asked for is
      made once the page has the new plan (useExportActions). */
  const [downloadPending, setDownloadPending] = useState(false);
  /**
   * Draw the whole book, not just the window around the reader.
   *
   * The deck renders only the pages near the active slide (see `DECK_WINDOW` in
   * components/print/PrintDeck) — but the deck IS what a browser print
   * captures, so a windowed deck would print placeholders. `beforeprint` is the
   * one hook that fires for BOTH `window.print()` and the user's own ⌘P, and it
   * runs synchronously before the print snapshot, so a `flushSync` there gets
   * every page committed in time.
   */
  const [renderAllPages, setRenderAllPages] = useState(false);
  /** The cards are being made into a file (the arrow on Print). */
  const [cardDownloadBusy, setCardDownloadBusy] = useState(false);

  const restoreTitle = useCallback(() => {
    if (previousDocTitleRef.current !== null) {
      document.title = previousDocTitleRef.current;
      previousDocTitleRef.current = null;
    }
  }, []);

  // ── Show the spinner before the click, not with it ───────────────────────
  //
  // Safari freezes the page from `print()` until its dialog is up, and no
  // browser announces "the dialog is now open". The spinner `printNow` turns
  // on is set in the same task as `print()`, so it is never painted before the
  // freeze: the button looked untouched for the whole wait. The press itself
  // (pointerdown) lands a task before the click, with a frame in between, so
  // turning the spinner on there gets it on screen before the freeze, and it
  // stays up through it. `handlePrint` hands it straight to `printNow` in the
  // same task (React batches the off-then-on, so nothing flickers), or drops
  // it for a click that opens something else. The timer covers a press that
  // never became a click (dragged off the button).
  const printPressTimerRef = useRef<number | null>(null);
  const pressPrint = useCallback((event: ReactPointerEvent, blocked: boolean) => {
    if (event.button !== 0 || blocked) return;
    setPrintAwaitingBrowser(true);
    // Safari will not open the print dialog while any request is loading, and
    // a signed-in page has Firestore's idle stream open for up to a minute.
    // Closing it takes a few ms; doing it here, a task before the click, has it
    // closed by the time `print()` runs. See `pauseFirestoreForPrint`.
    pauseFirestoreForPrint();
    if (printPressTimerRef.current !== null) window.clearTimeout(printPressTimerRef.current);
    printPressTimerRef.current = window.setTimeout(() => {
      printPressTimerRef.current = null;
      if (printAttemptRef.current === null) setPrintAwaitingBrowser(false);
    }, 1_500);
  }, []);
  const releasePrintPress = useCallback(() => {
    // Reopens a task later; `printNow` closes it again in this same task if
    // the click prints, so only a click that opened something else reopens.
    resumeFirestoreAfterPrint();
    if (printPressTimerRef.current !== null) {
      window.clearTimeout(printPressTimerRef.current);
      printPressTimerRef.current = null;
    }
    if (printAttemptRef.current === null) setPrintAwaitingBrowser(false);
  }, []);

  // Draw the whole deck when the pointer heads for Print, so the click itself
  // finds it already drawn (`flushSync` in `printNow` then has nothing to do).
  const warmPrint = useCallback(() => {
    setRenderAllPages(true);
  }, []);
  const coolPrint = useCallback(() => {
    // Not while a print is under way: `afterprint` and the watchdog own that.
    if (printRequestedRef.current) return;
    setRenderAllPages(false);
  }, []);

  const printNow = useCallback(({ title, report, handOff }: PrintRequest) => {
    printRequestedRef.current = true;
    if (title) {
      previousDocTitleRef.current = document.title;
      document.title = title;
    }
    setPrintAwaitingBrowser(true);

    // ── `print()` stays inside the click ────────────────────────────────────
    //
    // Safari only opens the print sheet straight away from inside a click:
    // anywhere else it is "automatic printing", answered with its "trying to
    // print" alert. Nothing may be awaited between the click and `print()`.
    //
    // Only plain cards come through here (a cookbook exports server-side), so
    // rendering every page synchronously is a short stall, not a book.
    // `beforeprint` sets the same flag for the cook's own Ctrl+P; by then it is
    // already true and React bails out, so the work is done once either way.
    flushSync(() => setRenderAllPages(true));
    loadDeckPhotosNow();
    // Safari shows no print dialog while any request is loading (measured
    // 54s -> 0.15s with Firestore closed). Already closed if this came from a
    // pointer press; a keyboard press or a deferred print closes it here.
    pauseFirestoreForPrint();
    let done = false;
    const loadState = watchPrintLoadState();
    const attempt = runPrintAttempt({
      print: () => window.print(),
      onSpinnerOff: (summary) => {
        done = true;
        printAttemptRef.current = null;
        setPrintAwaitingBrowser(false);
        // No print dialog came, so no `afterprint` will put the page back.
        if (summary.afterprintMs === null) {
          printRequestedRef.current = false;
          setRenderAllPages(false);
          restoreTitle();
          resumeFirestoreAfterPrint();
        }
        const handedToSafari = handOff(summary);
        track("print_attempt", { ...report, ...summary, ...loadState(), handedToSafari });
      },
    });
    if (!done) printAttemptRef.current = attempt;
  }, [restoreTitle]);

  // The latest page callback, so the listener is added once and still reads
  // the page as it is when a print closes. The page sets it as it renders.
  const onPrintClosedRef = useRef<() => void>(() => {});


  const output = {
    printRequestedRef,
    onPrintClosedRef,
    printAwaitingBrowser,
    printPending,
    setPrintPending,
    downloadPending,
    setDownloadPending,
    renderAllPages,
    cardDownloadBusy,
    setCardDownloadBusy,
    pressPrint,
    releasePrintPress,
    warmPrint,
    coolPrint,
    printNow,
  };
  const lifecycle = { printAttemptRef, renderAllPages, setRenderAllPages, printRequestedRef, restoreTitle, onPrintClosedRef };
  return [output, lifecycle] as const;
}

type PrintOutputLifecycle = ReturnType<typeof usePrintOutputState>[1];

/**
 * The output's three effects, unchanged and in their order: report a print
 * left mid-way on unmount, load every deck photo when the whole book is drawn,
 * and the `beforeprint`/`afterprint` listeners. They are the only print
 * listeners added at mount (lib/printAttempt adds its own at each press).
 */
export function usePrintOutputLifecycle({ printAttemptRef, renderAllPages, setRenderAllPages, printRequestedRef, restoreTitle, onPrintClosedRef }: PrintOutputLifecycle) {
  useEffect(
    () => () => {
      // Leaving mid-print still says how it went.
      printAttemptRef.current?.leave();
      resumeFirestoreAfterPrint();
    },
    // A ref: unmount only.
    [printAttemptRef],
  );
  useEffect(() => {
    if (renderAllPages) loadDeckPhotosNow();
  }, [renderAllPages]);
  useEffect(() => {
    function handleBeforePrint() {
      // Also fires late, after a tap on Safari's "blocked from automatically
      // printing" alert, which is why it re-renders the deck.
      // Synchronous on purpose: window.print() does not yield, so a normal
      // state update would not have committed before the snapshot is taken.
      //
      // This is now the Ctrl+P path rather than the usual one. Our own Print
      // button renders the full deck BEFORE it calls `print()`, so the spinner
      // can be on screen while that happens (see `printNow`) — by the time this
      // runs the flag is already true and React bails out of the update, so the
      // book is rendered once, not twice. What this still owns is the print
      // nobody asked us about: a cook pressing Ctrl+P gives us no click to hang
      // the preparation off, and a windowed deck would print placeholders.
      flushSync(() => setRenderAllPages(true));
      // Past Safari's wait-for-the-network check, so Firestore can reconnect
      // and send anything queued while the Print button had it closed.
      resumeFirestoreAfterPrint();
    }
    function handleAfterPrint() {
      setRenderAllPages(false);
      resumeFirestoreAfterPrint();
      // Chrome on macOS sometimes doesn't hand keyboard/mouse focus back to
      // the page once a native panel (the OS "system dialog" print sheet,
      // reached via Print -> Advanced) closes - the tab looks normal but
      // stops receiving input until something forces a refocus. A reload
      // does it, which is why "refresh a few times" was the only fix a cook
      // found; asking the window to refocus itself here is the same fix
      // without losing their place.
      window.focus();
      if (!printRequestedRef.current) return;
      printRequestedRef.current = false;
      // Undo the filename override once the print dialog closes.
      restoreTitle();
      onPrintClosedRef.current();
    }
    window.addEventListener("beforeprint", handleBeforePrint);
    window.addEventListener("afterprint", handleAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", handleBeforePrint);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
    // Added once. The refs and the setter are stable, and `restoreTitle` only
    // reads a ref, so the first render's serves; listing it would re-add the
    // listeners on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function usePrintOutput({ onPrintClosed }: { onPrintClosed: () => void }) {
  const [output, lifecycle] = usePrintOutputState();
  output.onPrintClosedRef.current = onPrintClosed;
  usePrintOutputLifecycle(lifecycle);
  return output;
}

/** A cookbook export, from choosing a format to its last file. */
export interface CookbookExportState {
  /** The format rendering server-side, if any. */
  exportingPreset: CookbookPresetId | null;
  progress: CookbookPdfProgress;
  /** Files downloaded so far for the current export: the interior as soon as
      it's ready, the cover after. Drives the dialog's "done" state. */
  lastExport: { presetId: CookbookPresetId; files: PreparedPdfFile[] } | null;
  /** Set the moment the interior downloads for a wrap-required format,
      cleared once the cover downloads too. Its presence is what puts the
      dialog into "enter the cover size the printer gave you back" instead of
      rendering a cover from our own estimate: a printer only states the real
      spine after seeing the interior. */
  coverPending: PreparedCookbookPages | null;
  error: string | null;
  /** The export was refused for want of an account, not because it broke, so
      the dialog offers a sign-in button beside the message. */
  needsAuth: boolean;
  /** No session at all (offer to create one) vs a session that didn't hold up. */
  needsAccount: boolean;
}

export const NO_COOKBOOK_EXPORT: CookbookExportState = {
  exportingPreset: null,
  progress: "preparing",
  lastExport: null,
  coverPending: null,
  error: null,
  needsAuth: false,
  needsAccount: false,
};

export type CookbookExportEvent =
  | { type: "export_started"; presetId: CookbookPresetId }
  | { type: "progress"; progress: CookbookPdfProgress }
  | { type: "interior_downloaded"; presetId: CookbookPresetId; file: PreparedPdfFile }
  | { type: "cover_awaited"; pages: PreparedCookbookPages }
  | { type: "export_failed"; error: string; needsAuth: boolean; needsAccount: boolean }
  | { type: "cover_started"; presetId: CookbookPresetId }
  | { type: "cover_downloaded"; presetId: CookbookPresetId; files: PreparedPdfFile[] }
  | { type: "cover_failed"; error: string }
  /** The render finished, either way. */
  | { type: "settled" }
  /** The dialog closed, or the cook chose another format. */
  | { type: "result_cleared" };

/** Each step of a cookbook export, as the page used to set it field by field. */
export function cookbookExportReducer(state: CookbookExportState, event: CookbookExportEvent): CookbookExportState {
  switch (event.type) {
    case "export_started":
      return { ...state, needsAuth: false, needsAccount: false, error: null, exportingPreset: event.presetId, progress: "preparing", lastExport: null, coverPending: null };
    case "progress":
      return { ...state, progress: event.progress };
    case "interior_downloaded":
      return { ...state, lastExport: { presetId: event.presetId, files: [event.file] } };
    case "cover_awaited":
      return { ...state, coverPending: event.pages };
    case "export_failed":
      return { ...state, error: event.error, needsAuth: event.needsAuth, needsAccount: event.needsAccount };
    case "cover_started":
      return { ...state, error: null, exportingPreset: event.presetId, progress: "rendering-cover" };
    case "cover_downloaded":
      return { ...state, lastExport: { presetId: event.presetId, files: event.files }, coverPending: null };
    case "cover_failed":
      return { ...state, error: event.error };
    case "settled":
      return { ...state, exportingPreset: null };
    case "result_cleared":
      return { ...state, lastExport: null, coverPending: null, error: null };
  }
}

export function useCookbookExport() {
  return useReducer(cookbookExportReducer, NO_COOKBOOK_EXPORT);
}
