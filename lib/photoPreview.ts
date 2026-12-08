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

// A Firebase Storage download URL (production or the emulator): the object's
// encoded path after `/o/`, then the query.
const STORAGE_OBJECT = /^(https?:\/\/[^/]+\/v0\/b\/[^/]+\/o\/)([^?#]+)(?:[?#].*)?$/;

/**
 * The preview's URL for a photo URL, or null when the photo has none (not one
 * of our uploads, or uploaded before previews).
 */
export function previewUrlFor(url: string | undefined | null): string | null {
  if (!url) return null;
  const match = STORAGE_OBJECT.exec(url);
  if (!match) return null;
  const path = decodeURIComponent(match[2]);
  if (!path.startsWith("recipeprinter/photos/") || !path.endsWith(HAS_PREVIEW_SUFFIX)) return null;
  return `${match[1]}${encodeURIComponent(previewPathFor(path))}?alt=media`;
}

/** True inside a miniature (PageRail's and MobilePagesPanel's thumbnails). */
export const PhotoPreviewContext = createContext(false);

export function useWantsPhotoPreview(): boolean {
  return useContext(PhotoPreviewContext);
}

// Previews that failed to load once in this visit aren't asked for again.
const failedPreviews = new Set<string>();

/**
 * The `src` to draw `url` with here: its preview inside a miniature when it
 * has one, otherwise undefined (keep the original).
 */
export function previewSrc(wantsPreview: boolean, url: string | undefined): string | undefined {
  if (!wantsPreview) return undefined;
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
