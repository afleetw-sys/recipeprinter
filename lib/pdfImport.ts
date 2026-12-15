// ─────────────────────────────────────────────────────────────────────────────
// PDF import: turns a PDF into what CookPilot's photo parser already reads.
//
// This is not a parser. CookPilot does all the reading (see CLAUDE.md). A PDF
// arrives here in one of two shapes, and each goes to `parseRecipeFromImages`
// the way it already accepts input:
//
// - A PDF with real text in it (a saved web page, an exported recipe, a typed
//   document) sends that text as `ocrText`. CookPilot starts at its
//   deterministic text parser, so there is no OCR or vision call: faster and
//   cheaper than a photo, and nothing is misread.
// - A scanned PDF (pages that are pictures) is rendered page by page to JPEGs,
//   sized like a photo import, and goes down the photo path.
//
// pdf.js is loaded only when someone picks a PDF. The legacy build carries
// polyfills (Promise.withResolvers and friends) for browsers older than the
// modern build supports; a browser that still can't load it gets a message,
// not a broken page.
//
// Browser-only.
// ─────────────────────────────────────────────────────────────────────────────

import { ImportError } from "@/lib/parser";
import type { ImportFailureCode } from "@/types/recipe";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
type PdfLoadingTask = ReturnType<PdfJs["getDocument"]>;
type PdfDocument = Awaited<PdfLoadingTask["promise"]>;
type PdfPage = Awaited<ReturnType<PdfDocument["getPage"]>>;

/** Shared with /api/pdf-link, so a linked PDF and a chosen one have one size cap. */
export { MAX_PDF_FILE_BYTES } from "@/lib/pdfLink";
/** CookPilot refuses `ocrText` over 40,000 characters. */
const MAX_PDF_TEXT_CHARS = 40_000;
/** A recipe saved from a site runs a few pages, comments included. Past this it's a book. */
const MAX_TEXT_PAGES = 12;
/** Scanned pages go as photos, so they share the photo import's limit. */
const MAX_SCANNED_PAGES = 4;
/** Fewer real characters than this across the pages read means the PDF is a scan. */
const MIN_TEXT_CHARS = 80;
/** Same long edge and quality as a photo import (lib/imageImport), for the same reason: legible body text. */
const PAGE_LONG_EDGE = 2048;
const PREVIEW_LONG_EDGE = 640;
const JPEG_QUALITY = 0.82;

export function isPdf(file: File): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

/**
 * The PDF behind a link, fetched by /api/pdf-link (the browser can't fetch
 * another site's file). Read from there exactly as a chosen PDF is.
 */
export async function fetchLinkedPdf(url: string): Promise<File> {
  let response: Response;
  try {
    response = await fetch("/api/pdf-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
  } catch {
    throw new ImportError(
      "The connection dropped before we got the PDF. Check your signal and try again.",
      "network",
    );
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: unknown; failure?: unknown } | null;
    throw new ImportError(
      typeof body?.error === "string"
        ? body.error
        : "We couldn't open the PDF from that link. Download it, then choose it in the Photo tab.",
      typeof body?.failure === "string" ? (body.failure as ImportFailureCode) : "unknown",
      { errorDetail: `pdf-link ${response.status}` },
    );
  }
  const blob = await response.blob();
  return new File([blob], "linked.pdf", { type: "application/pdf" });
}

export type PdfImportInput =
  | { kind: "text"; ocrText: string; preview?: string; pageCount: number }
  | { kind: "pages"; images: string[]; pageCount: number };

let pdfjsPromise: Promise<PdfJs> | null = null;

function loadPdfJs(): Promise<PdfJs> {
  pdfjsPromise ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    // Written as `new Worker(new URL(...))` so webpack bundles the worker as
    // a module chunk of its own. A bare `new URL(...)` workerSrc emits the
    // file as a plain asset, which Next's minifier then fails to parse.
    // One worker serves every PDF for the life of the page.
    pdfjs.GlobalWorkerOptions.workerPort ??= new Worker(
      new URL("pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url),
      { type: "module" },
    );
    return pdfjs;
  });
  // A failed load (offline, or a browser that can't parse the bundle) may
  // succeed on the next pick, so it isn't remembered.
  pdfjsPromise.catch(() => {
    pdfjsPromise = null;
  });
  return pdfjsPromise;
}

/**
 * The page's text in reading order, one printed line per line. Ingredients and
 * steps are told apart by line, so the line breaks matter more than spacing:
 * a new line starts wherever pdf.js marks one or the baseline moves.
 */
async function pageText(page: PdfPage): Promise<string> {
  const content = await page.getTextContent();
  let text = "";
  let lastY: number | null = null;
  for (const item of content.items) {
    if (!("str" in item)) continue;
    const y = item.transform[5];
    if (lastY !== null && Math.abs(y - lastY) > Math.max(2, item.height * 0.5) && !text.endsWith("\n")) {
      text += "\n";
    } else if (text && !text.endsWith("\n") && !text.endsWith(" ") && item.str && !item.str.startsWith(" ")) {
      text += " ";
    }
    text += item.str;
    if (item.hasEOL) text += "\n";
    lastY = y;
  }
  return text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function renderPage(page: PdfPage, longEdge: number): Promise<string> {
  const base = page.getViewport({ scale: 1 });
  const scale = longEdge / Math.max(base.width, base.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  await page.render({ canvas, viewport, background: "#ffffff" }).promise;
  const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

async function openPdf(file: File): Promise<{ doc: PdfDocument; task: PdfLoadingTask }> {
  let pdfjs: PdfJs;
  try {
    pdfjs = await loadPdfJs();
  } catch {
    throw new ImportError(
      "This browser can't open PDFs here. Try a screenshot of the recipe, or update your browser.",
      "decode_failed",
    );
  }
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    return { doc: await task.promise, task };
  } catch (err) {
    void task.destroy();
    if (err instanceof Error && err.name === "PasswordException") {
      throw new ImportError(
        "That PDF is password protected. Open it, save a copy without the password, then choose that.",
        "decode_failed",
      );
    }
    throw new ImportError("We couldn't open that PDF. Try saving it again, or use a screenshot of the recipe.", "decode_failed");
  }
}

/**
 * Reads a PDF into the input CookPilot's photo parser takes: its text when it
 * has some, otherwise its first pages as photos. `onPreview` gets a small image
 * of page one as soon as there is one, for the import placeholder.
 */
export async function readPdfForImport(
  file: File,
  onPreview?: (dataUrl: string) => void,
): Promise<PdfImportInput> {
  const { doc, task } = await openPdf(file);
  try {
    const first = await doc.getPage(1);
    const preview = onPreview ? await renderPage(first, PREVIEW_LONG_EDGE).catch(() => undefined) : undefined;
    if (preview) onPreview?.(preview);

    const pages: string[] = [];
    let chars = 0;
    for (let n = 1; n <= Math.min(doc.numPages, MAX_TEXT_PAGES); n += 1) {
      const text = await pageText(n === 1 ? first : await doc.getPage(n));
      pages.push(text);
      chars += text.length;
      if (chars >= MAX_PDF_TEXT_CHARS) break;
    }
    const ocrText = pages.filter(Boolean).join("\n\n").slice(0, MAX_PDF_TEXT_CHARS).trim();
    if (ocrText.replace(/\s/g, "").length >= MIN_TEXT_CHARS) {
      return { kind: "text", ocrText, preview, pageCount: doc.numPages };
    }

    const images: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_SCANNED_PAGES); n += 1) {
      images.push(await renderPage(n === 1 ? first : await doc.getPage(n), PAGE_LONG_EDGE));
    }
    return { kind: "pages", images, pageCount: doc.numPages };
  } catch (err) {
    if (err instanceof ImportError) throw err;
    throw new ImportError("We couldn't read that PDF. Try saving it again, or use a screenshot of the recipe.", "decode_failed");
  } finally {
    // Ends the document and its worker.
    void task.destroy();
  }
}
