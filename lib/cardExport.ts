"use client";

import type { ProjectMeta } from "@/lib/project";
import { assemblePrintProject, bookSettingsFromMeta, type PrintLayoutSettings } from "@/lib/printProjects";
import { JUST_BOUGHT_RETRY_DELAYS_MS } from "@/lib/entitlementLag";
import type { ProLockReason } from "@/lib/recipePrinterPurchases";
import type { ExportOutput } from "@/types/export";
import type { PrintProject, Section } from "@/types/recipe";

/**
 * Downloads recipe cards as a file: PDF, PNG or JPG.
 *
 * Rendered on the server from the same `/export` page as a cookbook's PDF, so
 * the file is the preview rather than a second drawing of it (see
 * docs/cookbook-pdf-export.md). Open to everyone; `/api/card-export` applies
 * the same Pro locks a print does, from the caller's own entitlements.
 */

/** The project's own settings minus the upload list: the photo pickers'
    memory, which no card draws, and in a book from before photos went to
    Storage it can hold whole base64 images, enough to pass the route's size
    limit. */
function cardSettingsFromMeta(meta: ProjectMeta) {
  const { uploadedPhotos: _pickerMemory, ...settings } = bookSettingsFromMeta(meta);
  return settings;
}

/** The deck as a download sends it: the layout on screen and every one of the
    project's own settings (`BOOK_SETTING_KEYS`), the way a save and the
    cookbook export build theirs. A hand-picked list here once left out each
    card's own text sizes and photo crops, so the file came out unlike the
    deck. `/api/card-export` keeps what a card draws. */
export function cardDownloadProject({
  sections,
  meta,
  layout,
}: {
  sections: Section[];
  meta: ProjectMeta;
  layout: PrintLayoutSettings;
}): PrintProject {
  return assemblePrintProject({
    id: "card-export",
    ownerUid: "",
    sections,
    itemPlacements: meta.itemPlacements,
    settings: { ...layout, ...cardSettingsFromMeta(meta) },
  });
}

export class CardExportError extends Error {
  /** The server says this deck needs Pro. The print page already checks the
      same locks before asking, so this is the two disagreeing. */
  readonly needsPro: boolean;
  readonly reasons: ProLockReason[];
  readonly status?: number;
  /** The route's reason (`CardExportFailureReason`), or one of the browser's
      own: `photo_prep` (photos couldn't be made reachable first), `network`
      (the request itself failed) and `no_answer` (no readable reply). */
  readonly reason?: string;
  /** The renderer's own status, when it answered with a failure. */
  readonly rendererStatus?: number;

  constructor(
    message: string,
    options: { status?: number; needsPro?: boolean; reasons?: ProLockReason[]; reason?: string; rendererStatus?: number } = {},
  ) {
    super(message);
    this.name = "CardExportError";
    this.status = options.status;
    this.reason = options.reason;
    this.rendererStatus = options.rendererStatus;
    this.needsPro = options.needsPro ?? false;
    this.reasons = options.reasons ?? [];
  }
}

/** Long edge of a browser-local photo sent inline, and its JPEG quality. A
    card photo prints a few inches wide; this is 300 dpi at over five. */
const INLINE_PHOTO_EDGE = 1600;
const INLINE_PHOTO_QUALITY = 0.85;

/** A browser-local photo as a `data:` URL small enough to travel in the request. */
async function inlinePhoto(url: string): Promise<string> {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const scale = Math.min(1, INLINE_PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", INLINE_PHOTO_QUALITY);
}

/**
 * The deck with every photo somewhere the renderer can reach.
 *
 * The renderer is a server: a `blob:` URL means nothing to it. An account's
 * photos go to Storage, as a save would send them. Signed out there is no
 * Storage to send them to (only an account stores a photo), so they travel
 * inside the request, shrunk to what a card can show.
 */
async function withReachablePhotos(project: PrintProject): Promise<PrintProject> {
  const { hasAccountSession, isLocalImage, mapProjectPhotoUrls, materializeProjectPhotos } = await import(
    "@/lib/photoStorage"
  );
  if (hasAccountSession()) {
    const { photos } = await materializeProjectPhotos({
      sections: project.sections,
      itemPlacements: project.itemPlacements,
    });
    return { ...project, ...photos };
  }
  return mapProjectPhotoUrls(project, (url) => (isLocalImage(url) ? inlinePhoto(url) : url));
}

async function accountIdToken(): Promise<string | null> {
  try {
    const { getFirebaseAuth } = await import("@/lib/firebase/client");
    const user = getFirebaseAuth().currentUser;
    return user && !user.isAnonymous ? await user.getIdToken() : null;
  } catch {
    return null;
  }
}

/** "Lemon-Pasta" from the deck's first recipe, or a plain name for several. */
export function cardExportFileName(project: PrintProject): string {
  const recipes = project.sections.flatMap((section) => section.items).filter((item) => item.recipe);
  if (recipes.length !== 1) return "Recipe cards";
  return recipes[0].recipe?.title?.trim() || "Recipe card";
}

type CardExportReply = {
  error?: string;
  reason?: string;
  rendererStatus?: number;
  needsPro?: boolean;
  reasons?: ProLockReason[];
  downloadUrl?: string;
  fileName?: string;
  skippedPhotos?: string[];
};

export async function downloadCards({
  project,
  output,
  revenueCatUserId,
  browserHasPro = false,
}: {
  project: PrintProject;
  output: ExportOutput;
  /** Signed out, a purchase belongs to the browser's anonymous RevenueCat id. */
  revenueCatUserId: string | null;
  /** The browser's own read says this customer has Pro (RevenueCat's live
      answer, as straight after buying). The route reads only the webhook's
      mirror, which lands later, so a Pro refusal is asked again for a while
      before it's believed. Without it a refusal is shown at once. */
  browserHasPro?: boolean;
}): Promise<{ skippedPhotos: string[] }> {
  let ready: PrintProject;
  try {
    ready = await withReachablePhotos(project);
  } catch (error) {
    console.warn("RecipePrinter: could not prepare photos for a card download", error);
    throw new CardExportError("We couldn't prepare your photos. Check your connection and try again.", {
      reason: "photo_prep",
    });
  }
  const ask = async (): Promise<{ response: Response; body: CardExportReply | null }> => {
    const idToken = await accountIdToken();
    let response: Response;
    try {
      response = await fetch("/api/card-export", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(idToken ? { authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          output,
          fileName: cardExportFileName(ready),
          project: ready,
          ...(idToken ? {} : { customerId: revenueCatUserId }),
        }),
      });
    } catch (error) {
      console.warn("RecipePrinter: a card download got no answer", error);
      throw new CardExportError("The download couldn't be made. Try again in a moment.", { reason: "network" });
    }
    return { response, body: (await response.json().catch(() => null)) as CardExportReply | null };
  };
  let { response, body } = await ask();
  // Pro in the browser, refused by the server: the webhook's mirror hasn't
  // caught up with a purchase yet. Keep asking, as a just-bought cookbook does
  // (lib/cookbookPdfExport.ts), rather than telling someone who just paid that
  // the download needs Pro. The server still decides every time.
  if (browserHasPro && response.status === 403 && body?.needsPro) {
    for (const delay of JUST_BOUGHT_RETRY_DELAYS_MS) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      ({ response, body } = await ask());
      if (!(response.status === 403 && body?.needsPro)) break;
    }
  }
  if (!response.ok || !body?.downloadUrl) {
    throw new CardExportError(body?.error ?? "The download couldn't be made. Try again in a moment.", {
      status: response.status,
      needsPro: Boolean(body?.needsPro),
      reasons: body?.reasons,
      reason: typeof body?.reason === "string" ? body.reason.slice(0, 40) : body ? undefined : "no_answer",
      rendererStatus: typeof body?.rendererStatus === "number" ? body.rendererStatus : undefined,
    });
  }
  // Handed to the browser's own download manager. The name that lands is the
  // file's own Content-Disposition, set by the renderer: `download` is not
  // honoured across origins, and Storage is always another origin.
  const link = document.createElement("a");
  link.href = body.downloadUrl;
  link.download = body.fileName ?? "";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Recipes whose photo was left off because the renderer couldn't load it.
  return { skippedPhotos: Array.isArray(body.skippedPhotos) ? body.skippedPhotos : [] };
}
