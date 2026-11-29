import type { CookbookPresetId, PrintProject } from "@/types/recipe";

/**
 * What the PDF renderer needs to draw a book, and nothing else.
 *
 * It is a `PrintProject` because that shape ALREADY carries exactly this —
 * sections with their recipes, cover/back cover/dedication, per-recipe page
 * placements, and every print setting — and `assemblePrintProject` already
 * builds one from the live workspace. Inventing a second export-only shape
 * would mean a second thing to keep in sync with the layout engine.
 *
 * Sent as a POST body rather than resolved server-side from a project id, so
 * exporting works signed out. Someone who has paid for a book should not meet
 * a sign-in wall on the way to downloading it.
 */
/**
 * A cover wrap's exact dimensions, as the print service states them.
 *
 * Present when the cook has copied the numbers off their printer's upload page.
 * These override everything we would otherwise derive, because the spine and
 * the fold-over depend on the exact paper and binder and only the printer
 * knows them (see `coverWrapGeometryFromSheet`).
 */
export interface CoverSheetSpec {
  widthIn: number;
  heightIn: number;
  spineWidthIn: number;
}

export interface ExportPayload {
  project: PrintProject;
  /** Physical format to render at — trim size and bleed. */
  preset: CookbookPresetId;
  /** Whether full-page interior photos run through the trim edge or sit inside
      a white margin. The sheet still includes printer-required bleed either
      way; cover wraps always remain full bleed. */
  photoFinish?: "standard" | "edge";
  /** The wrap size the printer asked for, when they told us. `cover-wrap` only. */
  coverSheet?: CoverSheetSpec;
  /**
   * Which half of the book to draw.
   *
   * A case-bound hardcover is TWO files: the interior block, and a cover wrap
   * (back | spine | front on one flat sheet) whose width depends on the page
   * count. Print-on-demand services reject a cover bound into the interior, so
   * they cannot be one render. Absent = `interior`, keeping every existing
   * caller and the spiral preset unchanged.
   */
  mode?: ExportMode;
  /**
   * Keep the front and back covers in the interior even though the preset
   * normally ships them as a separate wrap, so the whole book is ONE file.
   *
   * For a book with no print service named (printing at home, or "not sure
   * yet"): nobody is going to upload a wrap, and two files for one book is a
   * puzzle. A print-service export never sets this; Lulu and Blurb reject a
   * cover bound into the pages. Interior only.
   */
  coversInline?: boolean;
  /**
   * Interior page count, needed only for `cover-wrap` — the spine's thickness
   * is a function of it (see lib/coverWrap.ts). Passed in rather than derived
   * here because the interior render is what actually knows the final count.
   */
  pageCount?: number;
  /**
   * The file format. PNG and JPG are one picture per card (per page at Full
   * Page), zipped by the renderer when there is more than one. Recipe cards
   * only: `/api/card-export` sets it, `/api/cookbook-pdf` never does.
   */
  output?: ExportOutput;
  /**
   * Leave off the "Printed with RecipePrinter" line, a Pro benefit (see
   * `.recipe-print-page--pro` in print.css). Set by `/api/card-export` from
   * the caller's own entitlements, never taken from the browser.
   */
  brandHidden?: boolean;
  /**
   * A photo the renderer cannot load is left off its recipe instead of failing
   * the render, and the recipe is named back (`__RP_EXPORT_SKIPPED_PHOTOS__`).
   * Recipe cards only: `/api/card-export` sets it, a cookbook never does, so a
   * printed book still refuses to go out with a blank where a photo was.
   */
  skipUnavailablePhotos?: boolean;
}

export type ExportMode = "interior" | "cover-wrap";

/** What a download comes back as. Absent = `pdf`, which is every cookbook. */
export type ExportOutput = "pdf" | "png" | "jpg";

declare global {
  interface Window {
    /** Injected by the renderer before navigation (`evaluateOnNewDocument`), so
        it is present on the very first render and there is no round trip. */
    __RP_EXPORT__?: ExportPayload;
    /** Escape hatch for driving the route by hand in a browser, and for tests. */
    __rpExportSetPayload?: (payload: ExportPayload) => void;
    /** Flipped once fonts are loaded and the measured layout has settled and
        painted. The renderer waits on this before asking for the PDF —
        screenshotting a book mid-measurement is how you get half-empty pages. */
    __RP_EXPORT_READY__?: boolean;
    /** Set instead of READY when required photos did not decode. The renderer
        treats this as a failed render, never as a successful partial book. */
    __RP_EXPORT_ERROR__?: string;
    /** Titles of the recipes whose photo was left off because it could not be
        loaded (`skipUnavailablePhotos`). Read by the renderer once ready. */
    __RP_EXPORT_SKIPPED_PHOTOS__?: string[];
  }
}
