"use client";

import { createContext, useContext } from "react";

/**
 * Small copies of uploaded photos, for the places that draw a page as a
 * miniature: the desktop rail and the phone's Pages view.
 *
 * Photos are stored up to 2560 px (lib/coverPhoto) because that is what a
 * full-bleed page needs on paper. A thumbnail draws the same photo around
 * 150 px wide, so every miniature on screen used to download and decode a
 * print-size photo (a 175-recipe book: 9 MB of photos before anything was
 * touched, most of it for the rail; docs/perf-audit-2026-12).
 *
 * An upload now stores a preview beside the original and says so in the
 * original's name (`….p.jpg` has `….p.preview.jpg` next to it). The preview's
 * address is worked out from the original's, so nothing new is saved in a book
 * and a book opened on an older build still shows its photos. Photo reads are
 * open by path (storage.rules), so the preview needs no token of its own.
 *
 * Only miniatures ask for previews. The page in the deck, print and the PDF
 * always use the original, and a photo without a preview (any photo uploaded
 * before this, every imported photo) is drawn from the original as before.
 */

/** Long edge of a preview, in pixels: a rail or Pages-view miniature at 3x. */
export const PREVIEW_MAX_DIMENSION = 640;

/** The name ending of an original that has a preview stored beside it. */
export const HAS_PREVIEW_SUFFIX = ".p.jpg";
const PREVIEW_SUFFIX = ".p.preview.jpg";

/** The storage path of the preview for an original stored at `path`. */
export function previewPathFor(path: string): string {
  return path.endsWith(HAS_PREVIEW_SUFFIX) ? path.slice(0, -HAS_PREVIEW_SUFFIX.length) + PREVIEW_SUFFIX : path;
}

/**
 * Photos uploaded before previews have one too, once
 * scripts/photo-storage-backfill.mjs has run on this environment's bucket (it
 * writes `….jpg` → `….preview.jpg`). Set per environment, after that run: on
 * before it, every older photo's miniature would ask for a preview that isn't
 * there yet and fall back to the original one request later.
 */
const OLDER_PHOTOS_HAVE_PREVIEWS = process.env.NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED === "1";
const OLDER_PHOTO = /^recipeprinter\/photos\/users\/.+\.jpg$/;

// A Firebase Storage download URL (production or the emulator): the object's
// encoded path after `/o/`, then the query.
const STORAGE_OBJECT = /^(https?:\/\/[^/]+\/v0\/b\/[^/]+\/o\/)([^?#]+)(\?[^#]*)?/;

/**
 * The name of the query parameter, on an original's download URL, that holds
 * its preview's own download token. Recorded at upload (lib/photoStorage); the
 * Storage server ignores parameters it doesn't know, so the link still opens
 * the original on every build.
 */
export const PREVIEW_TOKEN_PARAM = "previewToken";

/**
 * The download token to ask for a preview with. Production Storage enforces App
 * Check, which a plain `<img>` request can't satisfy, so a read without a token
 * is refused (401): a preview is readable only through a download token, like
 * its original. Only a secret already kept beside the original is used: the
 * preview's own token recorded at upload, or else the original's own token,
 * which scripts/photo-storage-backfill.mjs adds to the preview for photos
 * uploaded before uploads recorded one. Clients can't set a token themselves
 * ("Not allowed to set custom metadata for firebaseStorageDownloadTokens").
 */
function previewToken(query: string | undefined): string | null {
  const params = new URLSearchParams(query ?? "");
  return params.get(PREVIEW_TOKEN_PARAM) || params.get("token") || null;
}

function previewUrl(base: string, previewPath: string, query: string | undefined): string {
  const token = previewToken(query);
  return `${base}${encodeURIComponent(previewPath)}?alt=media${token ? `&token=${encodeURIComponent(token)}` : ""}`;
}

/**
 * The preview's URL for a photo URL, or null when the photo has none (not one
 * of our uploads, or uploaded before previews).
 */
export function previewUrlFor(url: string | undefined | null): string | null {
  return previewOf(url, OLDER_PHOTOS_HAVE_PREVIEWS);
}

function previewOf(url: string | undefined | null, olderPhotos: boolean): string | null {
  if (!url) return null;
  const match = STORAGE_OBJECT.exec(url);
  if (!match) return null;
  const path = decodeURIComponent(match[2]);
  if (path.startsWith("recipeprinter/photos/") && path.endsWith(HAS_PREVIEW_SUFFIX)) {
    return previewUrl(match[1], previewPathFor(path), match[3]);
  }
  if (olderPhotos && OLDER_PHOTO.test(path) && !path.endsWith(".preview.jpg")) {
    return previewUrl(match[1], path.replace(/\.jpg$/, ".preview.jpg"), match[3]);
  }
  return null;
}

/**
 * Every stored object that goes when the photo at `url` is deleted: the photo
 * and its preview, if it may have one. An older photo's preview is included
 * whether or not this build asks for it (the switch above): the backfill may
 * have made one, and left behind it would still open with the deleted photo's
 * token. Deleting a preview that was never made is a harmless not-found.
 */
export function photoObjectsToDelete(url: string): string[] {
  const preview = previewOf(url, true);
  return preview ? [url, preview] : [url];
}

/**
 * Where a photo is being drawn, when it isn't a page the cook sees at full
 * size: `"preview"` inside a miniature (PageRail's and MobilePagesPanel's
 * thumbnails), `"measure"` inside the hidden copies that measure a recipe's
 * page split (RecipeFaceMeasurer).
 *
 * A measuring copy never needs the photo at all. A photo's box is sized by the
 * theme, not by the file, so the split comes out the same with a blank pixel
 * in its place (compared page by page in 3 themes and 3 photo layouts,
 * docs/perf-audit-2026-12; the layout harness already measures with a
 * placeholder). Those copies are hidden but sit in the view, so before this
 * every photo in a book downloaded at full size while it was measured.
 */
export type PhotoSource = false | "preview" | "measure";
export const PhotoPreviewContext = createContext<PhotoSource>(false);

export function useWantsPhotoPreview(): PhotoSource {
  return useContext(PhotoPreviewContext);
}

/** A blank pixel: what a measuring copy draws in a photo's place. */
export const MEASURE_PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

// Previews that failed to load once in this visit aren't asked for again.
const failedPreviews = new Set<string>();

/**
 * The `src` to draw `url` with here: a blank pixel in a measuring copy, its
 * preview inside a miniature when it has one, otherwise undefined (keep the
 * original).
 */
export function previewSrc(source: PhotoSource, url: string | undefined): string | undefined {
  if (!source || !url) return undefined;
  if (source === "measure") return MEASURE_PLACEHOLDER;
  const preview = previewUrlFor(url);
  return preview && !failedPreviews.has(preview) ? preview : undefined;
}

/**
 * An image error on a preview: go back to the original rather than show the
 * photo as unavailable. Returns false when it wasn't a preview.
 */
export function fallBackFromPreview(image: HTMLImageElement, original: string | undefined): boolean {
  const current = image.getAttribute("src") ?? "";
  if (!original || current === original || previewUrlFor(original) !== current) return false;
  failedPreviews.add(current);
  image.src = original;
  return true;
}
