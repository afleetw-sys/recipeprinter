"use client";

import {
  createContext,
  useContext,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { startFocalDrag } from "@/lib/focalDrag";
import { clampImageZoom } from "@/lib/imageZoom";
import { markImageAvailable, markImageUnavailable } from "@/lib/imageFailure";
import { fallBackFromPreview, previewSrc, useWantsPhotoPreview } from "@/lib/photoPreview";
import type { SheetSlot } from "@/lib/usePrintSheets";

/**
 * How the cook has styled each page, one record per page whatever its kind.
 *
 * Every page is drawn from its data (a recipe, a cover, a chapter) by its
 * theme. A page look is a layer on top, the way a design tool keeps a style
 * per frame and per element: each page has a stable address (`cover`,
 * `recipe:<id>`, `section:<id>`, `page:<id>`, `toc`), and its `PageLook` holds
 * what the cook changed about it. Today that is only its elements' own styles
 * (`elements`: a recipe's steps, a cover's title, each with a text size).
 *
 * Why one record per page: a page-level property used to mean a new field on
 * whichever type that page happened to be stored in (CoverConfig, Section,
 * RecipePagePlacement, QueueItem.pageContent), and threading it through each
 * one's save, load, export and drawing. Here it is one property on one record,
 * saved and opened with the rest of the book's settings, and every page kind
 * reads it the same way.
 *
 * Addresses, not positions: a recipe's id and an element's name survive
 * reordering, editing and re-importing, which an index would not. A deleted
 * page leaves its record behind, which draws nothing; anything that counts
 * looks (the Pro check) prunes first with `prunePageLooks`.
 *
 * MOVING AN EXISTING FIELD IN (a chapter's photo, a cover's layout): an open
 * tab still running the previous release keeps its code across client-side
 * navigation, reads the field where it used to be and autosaves without
 * this record. So a field that moves keeps being WRITTEN to its old place as
 * well for a release or two, and is READ from here when here has it and from
 * the old place otherwise. Then an older tab's save, which drops `pageLooks`
 * entirely, leaves a book the new code still reads correctly. Only once no
 * older release can be open does the old field stop being written.
 */
export type { PageLook, PageLooks } from "@/types/recipe";
import type { PageLook, PageLooks } from "@/types/recipe";
import {
  cleanLook,
  CHAPTERS_ADDRESS,
  elementScale,
  type ElementStyle,
  type PageElementStyles,
  type RecipeElement,
  RECIPES_ADDRESS,
  recipePageAddress,
} from "@/lib/pageLookRules";
export {
  MIN_TEXT_SIZE,
  MAX_TEXT_SIZE,
  cleanTextSize,
  RECIPES_ADDRESS,
  CHAPTERS_ADDRESS,
  PAGE_FOOT_ADDRESS,
  MAX_PAGE_FOOT_SIZE,
  REPEATED_PART_ADDRESSES,
  normalizePageLooks,
  prunePageLooks,
  hasNonNormalTextSize,
  recipePageAddress,
  elementScale,
  partScaleOf,
} from "@/lib/pageLookRules";
export type { ElementStyle, PageElementStyles, RecipeElement } from "@/lib/pageLookRules";

/** The book-wide address a page's own sizes sit over, if any. */
function everyPageAddress(page: string): string | undefined {
  if (page.startsWith("recipe:")) return RECIPES_ADDRESS;
  if (page.startsWith("section:")) return CHAPTERS_ADDRESS;
  return undefined;
}

/**
 * Parts that were one and are now several, oldest first. A book sized before
 * the split still has the old name: each new part reads it until it has a
 * size of its own, so the book prints as it did, and the first change to any
 * of them splits it for good (`withElementStyle`). Nothing draws an old name.
 *
 * - "details" was a recipe's time and servings with its link, until each got
 *   a size of its own ("facts", "source").
 * - "facts" and "byline" were each a line's labels and values together, until
 *   a label could be sized apart from its value (Amelia, 2026-12-15: sizing
 *   "Contributor" sized the name with it). "details" splits into "facts"
 *   first, so a book that old splits all the way down.
 */
const LEGACY_PARTS: ReadonlyArray<readonly [legacy: string, parts: readonly string[]]> = [
  ["details", ["facts", "source"]],
  ["facts", ["facts-values", "facts-labels"]],
  ["byline", ["byline-values", "byline-labels"]],
];

function splitLegacy(elements: PageElementStyles | undefined): PageElementStyles | undefined {
  let split = elements;
  for (const [legacy, parts] of LEGACY_PARTS) {
    const old = split?.[legacy];
    if (!split || !old) continue;
    const { [legacy]: _legacy, ...rest } = split;
    split = { ...rest };
    for (const name of parts) split[name] = { ...old, ...rest[name] };
  }
  return split;
}

/** One page's elements as the app draws them: a recipe page's own sizes over
    the book-wide ones for every recipe (`RECIPES_ADDRESS`), a chapter page's
    over every chapter's (`CHAPTERS_ADDRESS`). */
export function pageElements(looks: PageLooks | undefined, page: string | undefined): PageElementStyles | undefined {
  if (!page) return undefined;
  const own = splitLegacy(looks?.[page]?.elements as PageElementStyles | undefined);
  const address = everyPageAddress(page);
  const everyPage = address ? splitLegacy(looks?.[address]?.elements as PageElementStyles | undefined) : undefined;
  if (!everyPage) return own;
  const merged: PageElementStyles = { ...everyPage };
  for (const [name, style] of Object.entries(own ?? {})) merged[name] = { ...merged[name], ...style };
  return merged;
}



/** Only the page's own sizes, without the book-wide ones under them: what
    the text bar shows as the page's choice. */
export function ownPageElements(looks: PageLooks | undefined, page: string | undefined): PageElementStyles | undefined {
  return page ? splitLegacy(looks?.[page]?.elements as PageElementStyles | undefined) : undefined;
}



/** Puts one page's look back, dropping it when it's empty. */
function withLook(looks: PageLooks | undefined, page: string, look: PageLook): PageLooks | undefined {
  const next: PageLooks = { ...(looks ?? {}) };
  const cleaned = cleanLook(look);
  if (cleaned) next[page] = cleaned;
  else delete next[page];
  return Object.keys(next).length > 0 ? next : undefined;
}

/** Merges `patch` into one element's style. A property set to `undefined`
    goes back to following the book. */
export function withElementStyle(
  looks: PageLooks | undefined,
  page: string,
  element: string,
  patch: { [K in keyof ElementStyle]?: ElementStyle[K] | undefined },
): PageLooks | undefined {
  const stored = looks?.[page] ?? {};
  // A size from before its parts had their own (LEGACY_PARTS): split it
  // first, so changing one leaves the others where they were.
  const look = stored.elements ? { ...stored, elements: splitLegacy(stored.elements as PageElementStyles) } : stored;
  const merged: Record<string, unknown> = { ...(look.elements?.[element] ?? {}) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete merged[key];
    else merged[key] = value;
  }
  return withLook(looks, page, { ...look, elements: { ...look.elements, [element]: merged } });
}


export function sectionPageAddress(sectionId: string): string {
  return `section:${sectionId}`;
}

export function ownPageAddress(pageId: string): string {
  return `page:${pageId}`;
}

/** The book's single pages, whose addresses never change. */
export const FIXED_PAGE_ADDRESSES = ["cover", "backCover", "dedication", "toc"] as const;

/** Which page address a sheet slot draws. A chapter's opener and its facing
    caption page share their chapter's address; their elements don't overlap. */
export function pageAddressForSlot(slot: SheetSlot | null | undefined): string | undefined {
  if (!slot) return undefined;
  switch (slot.kind) {
    case "recipe":
      return recipePageAddress(slot.recipeId);
    case "divider":
      return sectionPageAddress(slot.id);
    case "section-photo":
      return sectionPageAddress(slot.sectionId);
    case "cover":
      return slot.side === "front" ? "cover" : slot.side === "back" ? "backCover" : "dedication";
    case "toc":
      return "toc";
    case "blank":
      return slot.pageId ? ownPageAddress(slot.pageId) : undefined;
    default:
      return undefined;
  }
}

/** A recipe page's elements' text sizes, as drawn at the book's Text size
    (`elementScale`), for its pagination budget. */
export function recipeTextSizes(
  looks: PageLooks | undefined,
  recipeId: string,
  bookScale: number,
): Partial<Record<RecipeElement, number>> | undefined {
  const elements = pageElements(looks, recipePageAddress(recipeId));
  if (!elements) return undefined;
  const out: Partial<Record<RecipeElement, number>> = {};
  for (const [name, style] of Object.entries(elements)) {
    if (style.textSize !== undefined || style.partScale !== undefined) {
      out[name as RecipeElement] = elementScale(style, bookScale);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The text size a recipe's first page-split guess is made at: the biggest of
    its body elements, so a recipe with Biggest steps is guessed long. The
    measurer corrects the guess either way; a long guess only pulls content
    back, which is cheaper than pushing it out. */
export function recipeBudgetScale(
  bookScale: number,
  sizes: Partial<Record<RecipeElement, number>> | undefined,
): number {
  if (!sizes) return bookScale;
  return Math.max(sizes.ingredients ?? bookScale, sizes.steps ?? bookScale, sizes.notes ?? bookScale);
}

/** The text size the shrink-to-fit floor protects: the smallest of a recipe's
    body elements, so a face holding Smallest steps can never be shrunk below
    the smallest type Normal allows. */
export function recipeFloorScale(
  bookScale: number,
  sizes: Partial<Record<RecipeElement, number>> | undefined,
): number {
  if (!sizes) return bookScale;
  return Math.min(sizes.ingredients ?? bookScale, sizes.steps ?? bookScale, sizes.notes ?? bookScale);
}

/** A stable string for memo keys: the same styles always give the same key. */
export function pageStylesKey(elements: PageElementStyles | undefined): string {
  if (!elements) return "";
  return Object.keys(elements)
    .sort()
    .map((name) => `${name}=${elements[name].textSize ?? ""}/${elements[name].partScale ?? ""}`)
    .join(",");
}

/**
 * The scale variables an element with a size of its own carries. Its own
 * size multiplies the book's Text size (`--recipe-book-font-scale`, set by
 * `fontScaleVars`), so Text size still moves it. `--recipe-part-scale` is the
 * plain number, for the size control to read back. An old absolute size is
 * drawn as it always was.
 */
export function partScaleVars(style: ElementStyle | undefined): CSSProperties | undefined {
  if (style?.partScale !== undefined) {
    return {
      "--recipe-font-scale": `calc(var(--recipe-book-font-scale, 1) * ${style.partScale})`,
      "--recipe-part-scale": style.partScale,
    } as CSSProperties;
  }
  if (style?.textSize !== undefined) return { "--recipe-font-scale": style.textSize } as CSSProperties;
  return undefined;
}

/**
 * A list's headings sit inside the list on the page, so with no size of their
 * own they'd be drawn at the list's. They're sized apart: an unsized heading
 * is at the book's Text size, whatever its list is at, so sizing a part never
 * moves another the cook hasn't sized (Amelia, 2026-12-21). Its part scale is
 * 1 too, so its size dropdown reads its Default as the book's, not the list's.
 */
const SIZED_APART = new Set(["ingredients-headings", "steps-headings"]);
function ownSizeOnly(name: string): CSSProperties | undefined {
  if (!SIZED_APART.has(name)) return undefined;
  return {
    "--recipe-font-scale": "var(--recipe-book-font-scale, 1)",
    "--recipe-part-scale": 1,
  } as CSSProperties;
}

/** Writes one element's style on one page (the project's `setElementStyle`). */
export type SetElementStyle = (
  page: string,
  element: string,
  patch: { [K in keyof ElementStyle]?: ElementStyle[K] | undefined },
) => void;

interface ElementPageValue {
  page?: string;
  elements?: PageElementStyles;
  /** Present on the page being edited in the deck: lets a photo on it be
      dragged to a new crop (`usePhotoFocus`). Never in the export or the rail. */
  setStyle?: SetElementStyle;
  /** The page is the one being edited in the deck, so words that have no
      field of their own (an added page's lines, a caption, the contents
      entries) can be clicked to bring up the text bar. Never in the export
      or the rail. */
  targets?: boolean;
}

const ElementPageContext = createContext<ElementPageValue>({});

/** Around one page's face: which page it is and its elements' styles. */
export function ElementPageProvider({
  page,
  looks,
  targets = false,
  photoDrag = false,
  setStyle,
  children,
}: {
  page: string | undefined;
  looks: PageLooks | undefined;
  targets?: boolean;
  /** Its photos drag to a new crop without the page being the focused one:
      both halves of the spread in front of the cook. A press on the facing
      page's photo did nothing until a click had focused that half (Amelia,
      2026-12-04). `setStyle` is only ever the photo drag's. */
  photoDrag?: boolean;
  setStyle?: SetElementStyle;
  children: ReactNode;
}) {
  return (
    <ElementPageContext.Provider
      value={{ page, elements: pageElements(looks, page), targets, setStyle: targets || photoDrag ? setStyle : undefined }}
    >
      {children}
    </ElementPageContext.Provider>
  );
}

export interface ElementProps {
  "data-element": string;
  "data-element-page"?: string;
  style?: CSSProperties;
  tabIndex?: number;
}

/**
 * What an element carries: its name and page (which the text bar reads off
 * the field being edited), and its style as CSS. A text size becomes the
 * element's own `--recipe-font-scale`: every size inside it is written against
 * that variable (print.css re-declares the card's role sizes on
 * `[data-element]` so they pick it up there too), so the whole element follows.
 *
 * Returns a function so a face reads the context once and its render helpers
 * can mark any element. `style` is merged in for elements that carry one;
 * `target` marks words the cook can't type into but can still style.
 */
export function useElements(): (name: string, style?: CSSProperties, target?: boolean) => ElementProps {
  const { page, elements, targets } = useContext(ElementPageContext);
  return (name, style, target) => elementProps(page, elements, name, style, Boolean(target && targets));
}

/** The same, for a page drawn outside a face (a chapter's caption page). */
export function elementProps(
  page: string | undefined,
  elements: PageElementStyles | undefined,
  name: string,
  style?: CSSProperties,
  /** Words with no field: focusable on click, so the text bar finds them. */
  target = false,
): ElementProps {
  const merged = { ...style, ...(partScaleVars(elements?.[name]) ?? ownSizeOnly(name)) } as CSSProperties;
  return {
    "data-element": name,
    ...(page ? { "data-element-page": page } : {}),
    ...(Object.keys(merged).length > 0 ? { style: merged } : {}),
    ...(target ? { tabIndex: -1 } : {}),
  };
}

/**
 * The element a collage's photo crops as: the first is the page's `base`
 * element (a single photo and a collage of one are the same photo, and the
 * photo picker saves every pick as a collage), the rest `base2`, `base3`...
 * Each crop is kept with its own picture (`focusFor`), so reordering the
 * collage starts a moved photo centred rather than wearing another's crop.
 */
export function collagePhotoElement(base: string, index: number): string {
  return index === 0 ? base : `${base}${index + 1}`;
}

/**
 * Where a photo's crop for one layout is kept: In page ("card") and
 * Background frame the photo in different shapes, so the same crop shows a
 * different slice in each (Amelia, 2026-12-21: each layout remembers its own).
 * The page's one crop (`name`) stays the crop of a layout that has none of its
 * own yet, and the one every release before this reads.
 */
export function layoutPhotoElement(name: string, layout: string): string {
  return `${name}@${layout}`;
}

/**
 * Where a new crop of a photo in `layout` is written: the layout's own, and
 * the page's one crop too, so the one crop is always the latest. A layout not
 * cropped yet starts from it, and a release from before layouts kept their
 * own (or this one reverted) draws what the cook last made.
 */
export function photoCropElements(name: string, layout: string | undefined): string[] {
  return layout ? [layoutPhotoElement(name, layout), name] : [name];
}

/** A photo's crop: its focal point in percent and its zoom (1 is the cover fit). */
export interface PhotoCropValue {
  focusX: number;
  focusY: number;
  zoom: number;
}

/**
 * The crop a photo is drawn with in `layout`: the layout's own crop when it
 * has one made on this photo, else the page's one crop when that was made on
 * this photo (or on no photo in particular, the oldest), else centred.
 */
export function photoCropFor(
  elements: PageElementStyles | undefined,
  name: string,
  url: string | undefined,
  layout: string | undefined,
): PhotoCropValue {
  const own = layout ? elements?.[layoutPhotoElement(name, layout)] : undefined;
  if (own && url && own.focusFor === url && (own.focusX !== undefined || own.zoom !== undefined)) {
    return { focusX: own.focusX ?? 50, focusY: own.focusY ?? 50, zoom: own.zoom && own.zoom > 1 ? own.zoom : 1 };
  }
  const style = elements?.[name];
  const forThis = !style?.focusFor || style.focusFor === url;
  const placed = forThis && style?.focusX !== undefined && style.focusY !== undefined;
  return {
    focusX: placed ? style!.focusX! : 50,
    focusY: placed ? style!.focusY! : 50,
    zoom: forThis && style?.zoom && style.zoom > 1 ? style.zoom : 1,
  };
}

/**
 * A photo zoomed `zoom` times about its focal point (x%, y%): the scale, and
 * the insets that clip it back to its own box (print.css, `[data-photo-zoom]`).
 * A point p of the unscaled box lands at o + zoom·(p − o), so what stays
 * inside the box is o·(1 − 1/zoom) in from the left and (W − o)·(1 − 1/zoom)
 * in from the right, and the same down the other axis.
 */
export function zoomStyle(x: number, y: number, zoom: number): CSSProperties {
  const cut = 1 - 1 / zoom;
  const pct = (value: number) => `${Math.round(value * cut * 1000) / 1000}%`;
  return {
    transform: `scale(${zoom})`,
    transformOrigin: `${x}% ${y}%`,
    ["--photo-zoom" as string]: String(zoom),
    ["--photo-zoom-left" as string]: pct(x),
    ["--photo-zoom-right" as string]: pct(100 - x),
    ["--photo-zoom-top" as string]: pct(y),
    ["--photo-zoom-bottom" as string]: pct(100 - y),
  };
}

/** What a photo `<img>` carries for its crop (`usePhotoFocus`). */
export interface PhotoFocusProps {
  /** Only inside a miniature, for a photo with a stored preview
      (lib/photoPreview): replaces the original as the image's source. */
  src?: string;
  style: CSSProperties;
  draggable: false;
  "data-photo-drag"?: "true";
  "data-photo-zoom"?: "true";
  /** Where the crop is kept, so the photo dialog can find this photo on the
      deck and edit its crop in the same shape (app/print/page.tsx). */
  "data-photo-page"?: string;
  "data-photo-element"?: string;
  onLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError: (event: SyntheticEvent<HTMLImageElement>) => void;
  onPointerDown?: (event: ReactPointerEvent<HTMLImageElement>) => void;
}

/**
 * How far the picture moves on screen across the whole 0-100 focal range, on
 * each axis, for a cover-fit photo zoomed `zoom` times about its focal point;
 * or null when it has nowhere to move. With box width W and overhang O (both
 * unzoomed), the picture's left edge sits at x·W − zoom·x·(O + W), so the
 * span is zoom·(O + W) − W: just O at zoom 1. Read on screen, so the deck's
 * own page scale is already in it.
 */
export function photoTravel(image: HTMLImageElement, zoom: number): { x: number; y: number } | null {
  const rect = image.getBoundingClientRect();
  const z = zoom > 1 ? zoom : 1;
  const w = rect.width / z;
  const h = rect.height / z;
  if (!image.naturalWidth || !image.naturalHeight || !w || !h) return null;
  const ratio = image.naturalWidth / image.naturalHeight / (w / h);
  const fits = Math.abs(Math.log(ratio)) <= 0.015;
  const overX = fits || ratio < 1 ? 0 : w * (ratio - 1);
  const overY = fits || ratio > 1 ? 0 : h * (1 / ratio - 1);
  const x = z * (overX + w) - w;
  const y = z * (overY + h) - h;
  return x < 1 && y < 1 ? null : { x, y };
}

/**
 * Drag to reposition, for every photo on every page: covers, the dedication,
 * the back cover, a chapter's photo and its full page, a recipe's photo. The
 * crop is the element's own style (`focusX`/`focusY`), so it prints, exports
 * and saves with the page's other choices, and is only read back for the photo
 * it was made on (`focusFor`).
 *
 * The drag is on the page being edited only, and only with a mouse or pen: on
 * a phone a press on the page scrolls the deck (Amelia, 2026-12-03: desktop).
 * A press that moves is a drag, not a click, so it never opens the photo
 * dialog (PrintDeck's PHOTO_CLICK_SLOP); one that doesn't still does. A photo
 * that fits its box exactly has nowhere to move, so a press on it is left
 * alone. `data-photo-drag` gives the grab cursor on a mouse (print.css).
 */
export function usePhotoFocus(): (name: string, url: string | undefined, layout?: string) => PhotoFocusProps {
  const { page, elements, setStyle } = useContext(ElementPageContext);
  const wantsPreview = useWantsPhotoPreview();
  return (name, url, layout) => {
    // `layout`: where a cover's or chapter's photo sits ("card", "background"),
    // which keeps a crop of its own (`photoCropFor`).
    const { focusX: x, focusY: y, zoom } = photoCropFor(elements, name, url, layout);
    const editable = Boolean(setStyle && page && url);
    const preview = previewSrc(wantsPreview, url);
    return {
      ...(preview ? { src: preview } : {}),
      style: {
        ...(x === 50 && y === 50 ? {} : { objectPosition: `${x}% ${y}%` }),
        // Zoom magnifies about the point the cook framed; the box clips it
        // (print.css, `[data-photo-zoom]`).
        ...(zoom > 1 ? zoomStyle(x, y, zoom) : {}),
      },
      draggable: false,
      ...(zoom > 1 ? { "data-photo-zoom": "true" as const } : {}),
      ...(page ? { "data-photo-page": page, "data-photo-element": name } : {}),
      ...(editable ? { "data-photo-drag": "true" as const } : {}),
      onLoad: (event) => markImageAvailable(event.currentTarget),
      onError: (event) => {
        if (!fallBackFromPreview(event.currentTarget, url)) markImageUnavailable(event.currentTarget, url);
      },
      onPointerDown: editable
        ? (event) => {
            if (event.pointerType === "touch" || event.button !== 0) return;
            const travel = photoTravel(event.currentTarget, zoom);
            if (!travel) return;
            startFocalDrag(
              event,
              { x, y },
              (point) => {
                for (const element of photoCropElements(name, layout)) {
                  setStyle!(page!, element, { focusX: Math.round(point.x), focusY: Math.round(point.y), focusFor: url });
                }
              },
              travel,
            );
          }
        : undefined,
    };
  };
}
