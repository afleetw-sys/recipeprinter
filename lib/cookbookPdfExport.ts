"use client";

import { getCookbookPreset, type CookbookPreset } from "@/lib/cookbookPresets";
import {
  COVER_WRAP_ENABLED,
  coverWrapGeometry,
  coverWrapGeometryFromSheet,
} from "@/lib/coverWrap";
import type { CoverSheetSpec, ExportMode } from "@/types/export";
import type { CookbookPresetId, PrintProject } from "@/types/recipe";
import { JUST_BOUGHT_RETRY_DELAYS_MS } from "@/lib/entitlementLag";

/**
 * Downloads a cookbook as a finished PDF.
 *
 * The whole point of this path is that nobody sees a print dialog. `window.
 * print()` always opens one and no browser lets a page choose "Save as PDF"
 * for someone, so the export used to be an instruction ("choose Save as PDF, and
 * whatever you do don't send it to a printer") that people could simply not
 * follow — and a cookbook sent to a desktop printer comes out rescaled on every
 * page, because the design bleeds to the sheet edge and printers reserve an
 * unprintable margin. Rendering server-side removes the choice, and with it the
 * failure.
 */
export class CookbookPdfError extends Error {
  /** The export was refused because we can't confirm who's asking. The caller
      offers a sign-in button rather than showing this as a plain failure —
      buying while signed out is supported, so this is a real customer with a
      real purchase that currently exists only in their browser. */
  readonly needsAuth: boolean;
  /** True when there was no session at all (offer "Create free account"), false
      when there was one and it didn't hold up (offer "Sign in"). */
  readonly needsAccount: boolean;
  /** Where it failed, for `cookbook_export_failed`. The message is copy for the
      cook and can change; this is what an alert can count on. */
  readonly stage: CookbookExportFailureStage;
  /** The route's HTTP status, when the failure was an answer from it. */
  readonly status?: number;

  constructor(
    message: string,
    options: { stage: CookbookExportFailureStage; status?: number; needsAuth?: boolean; needsAccount?: boolean },
  ) {
    super(message);
    this.name = "CookbookPdfError";
    this.stage = options.stage;
    this.status = options.status;
    this.needsAuth = options.needsAuth ?? false;
    this.needsAccount = options.needsAccount ?? false;
  }
}

/**
 * - `sign_in`: the route wants an account or a sign-in (`needsAuth`). The cook
 *   can fix this, so it is not by itself a sign that anything broke.
 * - `session`: signed in, yet the route refused the token even after a refresh.
 * - `server`: any other non-OK answer from the route, the renderer included.
 * - `invalid_response`: an OK answer without a usable download URL.
 * - `photos`: a browser-local photo could not be uploaded before rendering.
 * - `no_cover`: a cover was asked for on a format that has none.
 * - `connection`: the wait for the render was cut short (a hidden phone page,
 *   a dropped network) and its status could not be read back before the
 *   deadline.
 * - `unexpected`: anything that was not a CookbookPdfError, e.g. the request
 *   never reaching the route at all.
 */
export type CookbookExportFailureStage =
  | "sign_in"
  | "session"
  | "server"
  | "invalid_response"
  | "photos"
  | "no_cover"
  | "connection"
  | "unexpected";

/** What `cookbook_export_failed` records about a caught export error. Never the
    message: it can quote the route's error body. */
export function cookbookExportFailure(
  error: unknown,
): { stage: CookbookExportFailureStage; status?: number; errorName?: string } {
  // The error's NAME (TypeError, Error), never its message: two of Maggie's
  // exports failed in exactly 15 s as `unexpected` with nothing else to go on
  // (2026-12-16).
  if (!(error instanceof CookbookPdfError)) {
    const errorName = error instanceof Error ? error.name : typeof error;
    return { stage: "unexpected", errorName };
  }
  return error.status === undefined ? { stage: error.stage } : { stage: error.stage, status: error.status };
}

/**
 * The signed-in caller's Firebase ID token, if there is one.
 *
 * The export route verifies this against Google and then reads the unlock
 * document as that user, so a browser that merely claims to have paid gets
 * nothing. Loaded lazily: `lib/cookbookPdfExport` is reachable from the print
 * page, and pulling `firebase/auth` eagerly is what put the auth SDK on pages
 * that had no account on them.
 */
async function currentIdToken(forceRefresh = false): Promise<string | null> {
  try {
    const { getFirebaseAuth } = await import("@/lib/firebase/client");
    const user = getFirebaseAuth().currentUser;
    return user ? await user.getIdToken(forceRefresh) : null;
  } catch {
    // No Firebase configured, or no session to read. The route answers with the
    // sign-in prompt, which is the right thing to show either way.
    return null;
  }
}

/** One render request. `sheet` overrides the preset's fixed size, which is how
    a cover wrap (whose width depends on page count) gets rendered at all. */
interface RenderRequest {
  project: PrintProject;
  preset: CookbookPresetId;
  mode?: ExportMode;
  photoFinish?: "standard" | "edge";
  pageCount?: number;
  sheet?: { widthIn: number; heightIn: number };
  /** The wrap the printer asked for, passed through so the page can lay its
      panels out against the same numbers the sheet is cut to. */
  coverSheet?: CoverSheetSpec;
  /** One file with the covers in it — see `ExportPayload.coversInline`. */
  coversInline?: boolean;
  /** What the cook will actually see in their downloads folder. The renderer
      sets this as the finished file's Content-Disposition — the HTML anchor
      `download` attribute a browser would otherwise use is not reliably
      honored cross-origin (Storage's domain, not this app's), which is
      exactly where the file now lives. See exportStorage.ts in CookPilot. */
  fileName?: string;
}

/**
 * The book with its contents taken out, for the cover-wrap render.
 *
 * A wrap is three panels — back, spine, front — and `CoverWrapDocument` reads
 * nothing but `cover`, `backCover` and `settings.template`. It short-circuits
 * before the layout pipeline entirely, so not one recipe is ever drawn. Sending
 * the whole book anyway meant a hardcover uploaded every recipe TWICE, over two
 * hops each time (browser → this app's function → the renderer), to draw a
 * cover we had already sent once.
 *
 * Subtractive rather than an allowlist, deliberately. Listing the fields the
 * wrap needs would silently drop the next one somebody adds to it; removing the
 * three fields that hold the recipes cannot, because everything else still
 * travels. `sections` is the book, `itemPlacements` is per-recipe layout, and
 * `stashedCookbook` is an entire second book kept beside the first.
 */
export function coverWrapProject(project: PrintProject): PrintProject {
  return { ...project, sections: [], itemPlacements: undefined, stashedCookbook: undefined };
}

async function postRender(request: RenderRequest, idToken: string | null, exportId: string): Promise<Response> {
  return fetch("/api/cookbook-pdf", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      // The render's own id, so a page that loses the answer can still ask
      // after the file (`collectDroppedExport`).
      "x-export-id": exportId,
      ...(idToken ? { authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify(request),
  });
}

/**
 * How long a page that lost its render's answer keeps asking after it.
 *
 * A large book renders for minutes, and on a phone the wait is easy to cut
 * short: iOS suspends a page seconds after the cook switches apps or the
 * screen locks, and drops its connection. The renderer carries on regardless
 * (2026-12-16: Maggie's 359-page book finished two minutes after her page had
 * already said it failed). `deadlineMs` sits above the renderer's own 300 s
 * limit, so a render still going is always waited out. `missingMs` is how
 * long "no such export" is believed before the request is taken never to have
 * arrived and is sent once more.
 */
export const DROPPED_EXPORT_TIMING = { pollMs: 4_000, missingMs: 20_000, deadlineMs: 6 * 60_000 };

type ExportStatus =
  | { state: "done"; downloadUrl: string; pageCount: number }
  | { state: "failed"; error?: string; status?: number }
  | { state: "rendering" | "missing" };

function newExportId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Old Safari has no randomUUID; the id only has to be unguessable and unique.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Resolves once the page is on screen: a hidden page's requests are the ones
    iOS drops, so the asking waits for the cook to come back. */
function pageVisible(): Promise<void> {
  if (typeof document === "undefined" || document.visibilityState !== "hidden") return Promise.resolve();
  return new Promise((resolve) => {
    const onChange = () => {
      if (document.visibilityState === "hidden") return;
      document.removeEventListener("visibilitychange", onChange);
      resolve();
    };
    document.addEventListener("visibilitychange", onChange);
  });
}

async function readExportStatus(exportId: string): Promise<ExportStatus | null> {
  try {
    const idToken = await currentIdToken();
    if (!idToken) return null;
    const response = await fetch(`/api/cookbook-pdf?exportId=${encodeURIComponent(exportId)}`, {
      headers: { authorization: `Bearer ${idToken}` },
      cache: "no-store",
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { state?: unknown };
    return typeof body?.state === "string" ? (body as ExportStatus) : null;
  } catch {
    // Dropped again (hidden again, say): the next round asks again.
    return null;
  }
}

/**
 * The render's answer, from its status, after the wait for it was cut short.
 * Returns a route Response only when the request has to be sent once more
 * because it never arrived.
 */
async function collectDroppedExport(
  request: RenderRequest,
  exportId: string,
  startedAt: number,
): Promise<Response | RenderedPdf> {
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  let missingSince: number | null = null;
  let sentAgain = false;
  for (;;) {
    await pageVisible();
    const status = await readExportStatus(exportId);
    if (status?.state === "done") {
      if (typeof status.downloadUrl === "string" && status.downloadUrl && Number.isSafeInteger(status.pageCount) && status.pageCount >= 1) {
        return { downloadUrl: status.downloadUrl, pageCount: status.pageCount };
      }
      throw new CookbookPdfError("We couldn't finish your cookbook PDF. Try again in a moment.", { stage: "invalid_response" });
    }
    if (status?.state === "failed") {
      throw new CookbookPdfError(status.error || "The cookbook couldn't be rendered. Try again in a moment.", {
        stage: "server",
      });
    }
    if (status?.state === "missing") {
      missingSince ??= Date.now();
      if (!sentAgain && Date.now() - missingSince >= DROPPED_EXPORT_TIMING.missingMs) {
        sentAgain = true;
        try {
          return await postRender(request, await currentIdToken(), exportId);
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
          missingSince = null;
        }
      }
    } else {
      missingSince = null;
    }
    if (Date.now() - startedAt >= DROPPED_EXPORT_TIMING.deadlineMs) {
      throw new CookbookPdfError(
        "We lost the connection while your cookbook was being made. Keep this page open and try again.",
        { stage: "connection" },
      );
    }
    await sleep(DROPPED_EXPORT_TIMING.pollMs);
  }
}

/**
 * One render request, collected by its status when the wait for the answer is
 * cut short: a dropped connection, or the route giving up (504) while the
 * renderer carries on. Signed out there is no status to read (the route only
 * answers an account), so a dropped request fails as it always has.
 */
async function sendRender(
  request: RenderRequest,
  idToken: string | null,
  exportId: string,
): Promise<Response | RenderedPdf> {
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await postRender(request, idToken, exportId);
  } catch (error) {
    if (!(error instanceof TypeError) || !idToken) throw error;
    return collectDroppedExport(request, exportId, startedAt);
  }
  if (response.status === 504 && idToken) return collectDroppedExport(request, exportId, startedAt);
  return response;
}

type ErrorBody = { error?: string; needsAuth?: boolean; needsAccount?: boolean };

interface RenderedPdf {
  downloadUrl: string;
  pageCount: number;
}

export type CookbookPdfProgress = "preparing" | "rendering-pages" | "rendering-cover";


async function boughtHereRecently(projectId: string | undefined): Promise<boolean> {
  if (!projectId) return false;
  const { cookbookBoughtHereRecently } = await import("@/lib/cookbookUnlocks");
  return cookbookBoughtHereRecently(projectId);
}

/** What the browser already knows about this account's right to download
    every book: Studio, which the PDF route only sees once the webhook's
    copy of it lands. */
export interface CookbookDownloadAccess {
  accountDownloadsEveryBook?: boolean;
}

async function renderPdf(request: RenderRequest, access: CookbookDownloadAccess = {}): Promise<RenderedPdf> {
  const idToken = await currentIdToken();
  const exportId = newExportId();
  let sent = await sendRender(request, idToken, exportId);
  if (!(sent instanceof Response)) return sent;
  let response = sent;
  let body: ErrorBody = {};

  // A token the server turned away is often just a stale one. Get a fresh one
  // and ask once more before telling anybody anything about their account.
  if (response.status === 401 && idToken) {
    const refreshed = await currentIdToken(true);
    if (refreshed) {
      sent = await sendRender(request, refreshed, exportId);
      if (!(sent instanceof Response)) return sent;
      response = sent;
    }
  }

  // Bought on this device minutes ago, or Studio in the browser, and refused:
  // the webhook's copy hasn't landed yet. Keep asking for a while rather than
  // telling a cook who just paid that their book isn't on their account, as a
  // card download does for Pro (lib/cardExport.ts). The server still decides.
  if (
    response.status === 403 &&
    idToken &&
    (access.accountDownloadsEveryBook || (await boughtHereRecently(request.project.id)))
  ) {
    for (const delay of JUST_BOUGHT_RETRY_DELAYS_MS) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      sent = await sendRender(request, (await currentIdToken()) ?? idToken, exportId);
      if (!(sent instanceof Response)) return sent;
      response = sent;
      if (response.status !== 403) break;
    }
  }

  if (!response.ok) {
    body = await response.json().catch(() => ({}) as ErrorBody);
    // Someone who IS signed in and still gets "sign in again" has been handed a
    // button that opens nothing (the sign-in dialog only exists while nobody is
    // signed in). Say what will actually help instead.
    if (response.status === 401 && idToken) {
      throw new CookbookPdfError(
        "We couldn't confirm your sign-in. Sign out from the account menu, sign back in, and try again.",
        { stage: "session", status: response.status, needsAuth: false, needsAccount: false },
      );
    }
    // Signed in, the sign-in dialog doesn't open, so never offer its button.
    const needsAuth = Boolean(body.needsAuth) && !idToken;
    throw new CookbookPdfError(body.error ?? "The cookbook couldn't be exported.", {
      stage: body.needsAuth ? "sign_in" : "server",
      status: response.status,
      needsAuth,
      needsAccount: needsAuth && Boolean(body.needsAccount),
    });
  }

  // The route no longer hands back the PDF itself — a large hardcover
  // interior can run well past what a single HTTP response is allowed to
  // carry (a real 288-page book came out at 490MB), a ceiling neither this
  // app nor the renderer can configure away. Instead it's a Storage URL. This
  // used to be fetched right here into a Blob — but that meant buffering the
  // WHOLE file in this tab's memory with no progress feedback at all before
  // anything could start, which is worse than the wall it was working around:
  // a real download button hands the transfer to the browser's own download
  // manager, streamed straight to disk, with a real progress bar, for a file
  // that can run past what most memory-buffered approaches handle gracefully
  // anyway. See `triggerDownload` below and downloadPreparedFile.
  const success = (await response.json().catch(() => null)) as
    | {downloadUrl?: unknown; pageCount?: unknown}
    | null;
  const downloadUrl = success?.downloadUrl;
  const pageCount = success?.pageCount;
  if (
    typeof downloadUrl !== "string" ||
    !downloadUrl ||
    typeof pageCount !== "number" ||
    !Number.isSafeInteger(pageCount) ||
    pageCount < 1
  ) {
    throw new CookbookPdfError("We couldn't finish your cookbook PDF. Try again in a moment.", {
      stage: "invalid_response",
      status: response.status,
    });
  }
  return {downloadUrl, pageCount};
}

/** Starts a real browser download — the download manager's own, streamed
    straight to disk, not a Blob buffered in this tab's memory first. The
    `download` attribute is a same-origin nicety only; the filename that
    actually lands (cross-origin, which Storage always is here) comes from
    the object's own Content-Disposition, set server-side at upload time —
    see the `fileName` field on RenderRequest and exportStorage.ts. */
function triggerDownload(url: string, fileName: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export interface PreparedPdfFile {
  name: string;
  downloadUrl: string;
  role: "pages" | "cover";
}

/** The one call every download button in the UI makes — no zip, no bundling.
    Two files (a hardcover's interior and cover) are now two separate,
    cook-initiated clicks rather than one script firing two downloads at
    once, which is what the zip step existed to work around in the first
    place (browsers block an unsolicited SECOND automatic download; they do
    not block two the cook actually clicked for). */
export function downloadPreparedFile(file: PreparedPdfFile): void {
  triggerDownload(file.downloadUrl, file.name);
}

export interface PreparedCookbookPages {
  project: PrintProject;
  preset: CookbookPresetId;
  file: PreparedPdfFile;
  pageCount: number;
  /** The covers are already in `file`, so there is no wrap to make. */
  coversInline?: boolean;
  /** Photos that could not leave this browser and are not in the book. */
  skippedPhotos?: SkippedExportPhotos;
}

/** The photos an export left out because they could not leave this browser. */
export interface SkippedExportPhotos {
  /** Distinct photos left out, from anywhere in the book. */
  count: number;
  /** The recipes that lost their own photo, in book order. Art (a cover, a
      collage, a chapter opener) is counted but has no recipe to name. */
  recipeTitles: string[];
  /** Why their uploads failed (a Storage error code or error name), for telemetry. */
  reasons: string[];
}

const LOCAL_PHOTO = /^(?:blob:|data:)/i;

/**
 * A copy of the book with every browser-local image uploaded, and any that
 * still could not be uploaded left out.
 *
 * Left out, not refused. Until 2026-12-17 one photo that would not upload
 * stopped the whole cookbook with "check your connection", on every press: a
 * cook with 248 photos had the same five refused each time, so no press could
 * ever work. The renderer is on a server and cannot reach a photo held in this
 * browser, so the honest answers were no book or the book without those
 * photos, and the cook is told which recipes lost one.
 *
 * `lib/photoStorage` is loaded lazily for the same reason the auth token above
 * is: it pulls in Firebase Storage, and the export is reachable from a page
 * that may never need it.
 */
async function materializeBookPhotos(
  project: PrintProject,
): Promise<{ project: PrintProject; skipped?: SkippedExportPhotos }> {
  let storage: typeof import("@/lib/photoStorage");
  try {
    storage = await import("@/lib/photoStorage");
  } catch (error) {
    console.warn("RecipePrinter: could not load photo storage before export", error);
    throw new CookbookPdfError(
      "We couldn't prepare your photos for export. Check your connection and try again.",
      { stage: "photos" },
    );
  }
  const { collectProjectPhotoUrls, dropDeadLocalPhotos, hasAccountSession, materializeProjectPhotos } = storage;
  // Signed out, the export route answers with its sign-in prompt whatever
  // the photos are, so nothing is uploaded for a render that will not run:
  // only an account ever stores a photo.
  if (!hasAccountSession()) return { project };
  let materialized = project;
  try {
    // A `blob:` link saved by an earlier visit points at nothing, and no retry
    // changes that: the photo is gone, so the book exports without it rather
    // than not at all (see `dropDeadLocalPhotos`).
    materialized = await dropDeadLocalPhotos(materialized);
    // The renderer is on a server and fetches every image by URL, so a chapter
    // collage or a hero's photo history left holding `blob:` strings renders as
    // a hole in the printed book. Same field list as the save — see
    // `materializeProjectPhotos`.
    const sweep = async (book: PrintProject): Promise<PrintProject> => {
      const { photos } = await materializeProjectPhotos({
        sections: book.sections,
        cover: book.cover,
        backCover: book.backCover,
        dedication: book.dedication,
        frontMatter: book.frontMatter,
        itemPlacements: book.itemPlacements,
        // The cover-wrap render strips this out again (`coverWrapProject`), but
        // the interior carries it, and an export is a document like any other.
        stashedCookbook: book.stashedCookbook,
      });
      // `uploadedRecipeImages` is dropped here on purpose: an export has no queue
      // to point back at, and the save path is what owns that. A book exported
      // without an intervening save pays one upload; the next save settles it.
      return { ...book, ...photos };
    };
    materialized = await sweep(materialized);
    if ((await collectProjectPhotoUrls(materialized)).some((url) => LOCAL_PHOTO.test(url))) {
      // Some uploads were refused, most often with stale credentials in a tab
      // that just woke (2026-12-10: ten photos, then fine on a second press).
      // Fresh credentials and one more pass, before leaving any out.
      const { refreshCredentials } = await import("@/lib/firebase/refreshCredentials");
      await refreshCredentials();
      materialized = await sweep(materialized);
    }
  } catch (error) {
    // The sweep isolates each photo, so this is the walk itself or the
    // credential refresh. Whatever got uploaded is kept; the rest is left out below.
    console.warn("RecipePrinter: photo upload before export did not finish", error);
  }
  return withoutLocalPhotos(materialized, storage);
}

/** The book with every photo still held in this browser taken out, and what went. */
async function withoutLocalPhotos(
  project: PrintProject,
  storage: Pick<typeof import("@/lib/photoStorage"), "mapProjectPhotoUrls" | "localPhotoFailureReason">,
): Promise<{ project: PrintProject; skipped?: SkippedExportPhotos }> {
  const skippedUrls = new Set<string>();
  const skippedItems = new Set<string>();
  const next = await storage.mapProjectPhotoUrls(project, (url, site) => {
    if (!LOCAL_PHOTO.test(url)) return url;
    skippedUrls.add(url);
    if (site.kind === "recipeImage") skippedItems.add(site.itemId);
    return undefined;
  });
  if (skippedUrls.size === 0) return { project };
  const recipeTitles = project.sections.flatMap((section) =>
    section.items
      .filter((item) => skippedItems.has(item.id))
      .map((item) => item.recipe?.title?.trim() || "Untitled recipe"),
  );
  const reasons = Array.from(
    new Set(Array.from(skippedUrls, (url) => storage.localPhotoFailureReason(url) ?? "unknown")),
  );
  console.warn(`RecipePrinter: ${skippedUrls.size} photos left out of the export`, reasons);
  return { project: next, skipped: { count: skippedUrls.size, recipeTitles, reasons } };
}

export async function prepareCookbookPages(
  book: PrintProject,
  preset: CookbookPresetId,
  fileName: string,
  /** Real client-observable milestones only. The renderer does not stream its
      internal layout work, so the UI must not invent finer-grained progress. */
  onProgress?: (progress: CookbookPdfProgress) => void,
  photoFinish: "standard" | "edge" = "standard",
  /** Bind the covers into the pages: one file, no separate cover. Only
      meaningful for a preset that would otherwise ship a wrap. */
  coversInline = false,
  access: CookbookDownloadAccess = {},
): Promise<PreparedCookbookPages> {
  onProgress?.("preparing");
  // The renderer is on the server, so every image in the book has to be a URL
  // it can fetch. A photo the browser is still holding locally (a Paprika
  // import that hasn't been saved yet) is a `blob:` URL that means nothing
  // outside this document — it goes to Storage now, on its way out. Saving a
  // project runs the same sweep; a book exported without an intervening save
  // would otherwise print with holes where its photos are.
  const { project, skipped } = await materializeBookPhotos(book);
  onProgress?.("rendering-pages");
  const inline = coversInline && getCookbookPreset(preset).wrapRequired;
  const interior = await renderPdf({
    project,
    preset,
    fileName,
    photoFinish,
    ...(inline ? { coversInline: true } : {}),
  }, access);
  return {
    project,
    preset,
    file: { name: fileName, downloadUrl: interior.downloadUrl, role: "pages" },
    pageCount: interior.pageCount,
    coversInline: inline,
    ...(skipped ? { skippedPhotos: skipped } : {}),
  };
}

export async function prepareCookbookCover(
  pages: PreparedCookbookPages,
  coverSheet?: CoverSheetSpec,
  onProgress?: (progress: CookbookPdfProgress) => void,
  access: CookbookDownloadAccess = {},
): Promise<PreparedPdfFile | null> {
  const resolved = getCookbookPreset(pages.preset);
  if (!COVER_WRAP_ENABLED || !resolved.wrapRequired || pages.coversInline) return null;
  // Page count drives the spine's thickness, and the renderer is what actually
  // knows it. It validates the PDF page tree against the laid-out sheets, then
  // returns that authoritative count beside the file; the browser never has to
  // decode a potentially 90MB PDF into a string just to rediscover one number.
  const pageCount = pages.pageCount;
  const geometry = coverSheet
    ? coverWrapGeometryFromSheet(resolved, coverSheet)
    : coverWrapGeometry(resolved, pageCount);
  // The pages download has its own button now — this no longer has to race
  // it, so this transition is just "the cover render started."
  onProgress?.("rendering-cover");
  const fileName = coverWrapFileName(pages.project.cover?.title, pages.preset);
  const wrap = await renderPdf({
    // The cover, not the book — see `coverWrapProject`. The page count the
    // spine is sized from was already read off the interior above, so nothing
    // here needs the recipes.
    project: coverWrapProject(pages.project),
    preset: pages.preset,
    mode: "cover-wrap",
    pageCount,
    coverSheet,
    sheet: { widthIn: geometry.sheetWidthIn, heightIn: geometry.sheetHeightIn },
    fileName,
  }, access);
  return {
    name: fileName,
    downloadUrl: wrap.downloadUrl,
    role: "cover",
  };
}

/**
 * A filename someone can find later — the book's own name, plus which format
 * it is.
 *
 * Every format is included with the purchase, so a cook can reasonably export
 * the same book as both. Without the format in the name the second download
 * lands as "Our-Favorite-Recipes (1).pdf", and the one thing that actually
 * distinguishes the two files — the physical book they produce — is the one
 * thing you can't tell without opening them.
 */
export function cookbookPdfFileName(
  title: string | undefined,
  preset: CookbookPresetId,
): string {
  const base = (title ?? "").trim() || "Cookbook";
  const safe = slugPart(base) || "Cookbook";
  const resolved = getCookbookPreset(preset);
  const format = slugPart(resolved.fileLabel);
  return `${safe}-${format}-${trimSizeLabel(resolved)}.pdf`;
}

/** The cover wrap's filename, kept distinct from the interior's so the two
    downloads can't be confused at the print shop's upload form. */
export function coverWrapFileName(
  title: string | undefined,
  preset: CookbookPresetId,
): string {
  return cookbookPdfFileName(title, preset).replace(/\.pdf$/, "-Cover.pdf");
}

/**
 * The book's physical page size, for the filename — "8.5x11", "8x10".
 *
 * A print shop's upload form asks what size the file is before it will accept
 * it, and the answer is not recoverable from "Our-Favorite-Recipes-Spiral.pdf"
 * without opening the file and checking its page setup. Putting the trim in the
 * name means the answer is on screen at the moment it's asked for.
 *
 * Trailing ".0" is dropped so a whole-inch trim reads "8x10", not "8.0x10.0".
 */
export function trimSizeLabel(preset: CookbookPreset): string {
  const dim = (inches: number) => String(Number(inches.toFixed(2)));
  return `${dim(preset.trimWidthIn)}x${dim(preset.trimHeightIn)}`;
}

function slugPart(value: string): string {
  return value
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
}
