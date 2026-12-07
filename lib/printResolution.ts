"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Whether a photo has enough pixels for the size it prints at.
 *
 * Pages are laid out at real size (96 CSS px to the inch, see
 * lib/printGeometry), so a photo's layout box in CSS px is its printed size.
 * Photos fill their box with `object-fit: cover`, then any zoom magnifies
 * that: the photo's pixels per printed inch follow from those three.
 *
 * Pixels are all this can know. A blurry, noisy or heavily compressed photo
 * with plenty of pixels passes, and so does a small image that was enlarged
 * before it was uploaded.
 */

const CSS_PX_PER_INCH = 96;

/** Below this many pixels per printed inch a photo starts to look soft. */
export const SOFT_BELOW_DPI = 150;

/** What the size we suggest prints at: comfortably sharp, and reachable by
    any phone photo at our 2560px storage cap on a full page. */
export const SHARP_DPI = 200;

/** Where a photo sits: in a recipe page's header, or filling a page. */
export type PhotoSpot = "in-page" | "full-page";

export interface PrintResolution {
  /** The photo's own address, as the page has it. */
  src: string;
  spot: PhotoSpot;
  /** Pixels per printed inch. */
  dpi: number;
  soft: boolean;
  /** The smallest photo, in pixels, that prints sharp in this spot. */
  needWidth: number;
  needHeight: number;
}

export function printResolution({
  src,
  spot,
  naturalWidth,
  naturalHeight,
  boxWidth,
  boxHeight,
  zoom = 1,
}: {
  src: string;
  spot: PhotoSpot;
  naturalWidth: number;
  naturalHeight: number;
  /** The photo's box on the page, in CSS px, before any zoom. */
  boxWidth: number;
  boxHeight: number;
  zoom?: number;
}): PrintResolution | null {
  if (!naturalWidth || !naturalHeight || !boxWidth || !boxHeight) return null;
  const magnify = Math.max(zoom, 1);
  // `cover` scales the photo until it fills both sides of the box, so the
  // tighter side decides how far each of its pixels is stretched.
  const cssPerPixel = Math.max(boxWidth / naturalWidth, boxHeight / naturalHeight) * magnify;
  const dpi = CSS_PX_PER_INCH / cssPerPixel;
  // A photo fills a box sharply once it is this many pixels on BOTH sides;
  // rounded up to a whole hundred, which is easier to read and to check.
  const need = (box: number) => Math.ceil(((box / CSS_PX_PER_INCH) * magnify * SHARP_DPI) / 100) * 100;
  return {
    src,
    spot,
    dpi: Math.round(dpi),
    soft: dpi < SOFT_BELOW_DPI,
    needWidth: need(boxWidth),
    needHeight: need(boxHeight),
  };
}

// ── What the photo dialog says ───────────────────────────────────────────────

/** What to tell the cook about a photo that may print soft. Shown only in the
    photo dialog, never over the photo on the page. */
export function softPhotoMessage(resolution: Pick<PrintResolution, "needWidth" | "needHeight">): string {
  const size = `${resolution.needWidth.toLocaleString()} × ${resolution.needHeight.toLocaleString()} pixels`;
  return `This photo may print blurry at this size. For a sharp print, use one at least ${size}.`;
}

// ── What every photo on the page measured, for the photo dialog ──────────────

const measured = new Map<string, Map<symbol, PrintResolution>>();
const listeners = new Set<() => void>();

function publish(src: string, token: symbol, value: PrintResolution | null) {
  let bySrc = measured.get(src);
  if (value) {
    if (!bySrc) measured.set(src, (bySrc = new Map()));
    bySrc.set(token, value);
  } else if (bySrc) {
    bySrc.delete(token);
    if (bySrc.size === 0) measured.delete(src);
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The lowest resolution a photo is drawn at in one kind of spot right now,
    or null when it isn't drawn there. Per spot, because the same photo can
    sit in one recipe's header and fill another's page. */
function worstFor(src: string | undefined, spot: PhotoSpot): PrintResolution | null {
  if (!src) return null;
  let worst: PrintResolution | null = null;
  measured.get(src)?.forEach((value) => {
    if (value.spot === spot && (!worst || value.dpi < worst.dpi)) worst = value;
  });
  return worst;
}

export function useMeasuredPrintResolution(src: string | undefined, spot: PhotoSpot): PrintResolution | null {
  return useSyncExternalStore(
    subscribe,
    () => worstFor(src, spot),
    () => null,
  );
}

function sameResolution(a: PrintResolution | null, b: PrintResolution | null) {
  return a === b || Boolean(a && b && a.src === b.src && a.spot === b.spot && a.dpi === b.dpi && a.needWidth === b.needWidth && a.needHeight === b.needHeight);
}

/**
 * Measures one photo on the page. Hand the returned ref to the `<img>`; pass
 * its zoom. Re-measures when the photo loads or its box changes size.
 */
export function usePrintResolution(spot: PhotoSpot, zoom = 1): [(image: HTMLImageElement | null) => void, PrintResolution | null] {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [resolution, setResolution] = useState<PrintResolution | null>(null);

  useEffect(() => {
    if (!image) {
      setResolution(null);
      return;
    }
    const measure = () => {
      const next = printResolution({
        src: image.getAttribute("src") ?? "",
        spot,
        naturalWidth: image.naturalWidth,
        naturalHeight: image.naturalHeight,
        boxWidth: image.offsetWidth,
        boxHeight: image.offsetHeight,
        zoom,
      });
      setResolution((previous) => (sameResolution(previous, next) ? previous : next));
    };
    const clear = () => setResolution(null);
    if (image.complete) measure();
    image.addEventListener("load", measure);
    image.addEventListener("error", clear);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(image);
    return () => {
      image.removeEventListener("load", measure);
      image.removeEventListener("error", clear);
      observer?.disconnect();
    };
  }, [image, spot, zoom]);

  useEffect(() => {
    if (!resolution?.src) return;
    const token = Symbol(resolution.src);
    publish(resolution.src, token, resolution);
    return () => publish(resolution.src, token, null);
  }, [resolution]);

  return [setImage, resolution];
}
