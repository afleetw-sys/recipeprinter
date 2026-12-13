/**
 * What the page was still loading when Print was pressed, for `print_attempt`.
 *
 * Mac Safari holds its print dialog while anything is loading (recorded), and
 * on 2026-12-12 a Windows Chrome press waited 25s for its dialog with
 * `print()` returning at once, 13s after a fresh page load. Whether Chrome
 * waits for loading too is not recorded yet; this says, for every slow press,
 * whether the page was still loading and what finished during the wait.
 *
 * Telemetry only: it reads the page and never changes what Print does.
 */

export interface PrintLoadState {
  /** `document.readyState` at the press. "complete" means the load event had fired. */
  readyState: DocumentReadyState;
  /** How long the document had been open at the press. */
  pageAgeMs: number;
  /** Images with a source that had not finished loading at the press. */
  pendingImages: number;
  /** When the load event fired, ms after the press. Null if it had already, or never did. */
  loadEventMs: number | null;
  /**
   * The last few resources to finish after the press, latest first, as
   * "host initiatorType +Nms" (N = ms after the press it finished). No paths
   * or queries: photo URLs can carry tokens.
   */
  loadsDuringWait: string[];
}

export function watchPrintLoadState(win: Window = window): () => PrintLoadState {
  const doc = win.document;
  const perf = win.performance;
  const pressAt = perf.now();
  const readyState = doc.readyState;
  const pendingImages = Array.from(doc.images).filter((img) => (img.currentSrc || img.src) && !img.complete).length;
  let loadEventMs: number | null = null;
  const onLoad = () => {
    loadEventMs = Math.round(perf.now() - pressAt);
  };
  if (readyState !== "complete") win.addEventListener("load", onLoad, { once: true });

  return () => {
    win.removeEventListener("load", onLoad);
    let loadsDuringWait: string[] = [];
    try {
      loadsDuringWait = (perf.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter((entry) => entry.responseEnd > pressAt)
        .sort((a, b) => b.responseEnd - a.responseEnd)
        .slice(0, 4)
        .map((entry) => {
          let host = "?";
          try {
            host = new URL(entry.name).host;
          } catch {
            /* a data: or odd URL */
          }
          return `${host} ${entry.initiatorType} +${Math.round(entry.responseEnd - pressAt)}ms`;
        });
    } catch {
      /* no Resource Timing */
    }
    return {
      readyState,
      pageAgeMs: Math.round(pressAt),
      pendingImages,
      loadEventMs,
      loadsDuringWait,
    };
  };
}
