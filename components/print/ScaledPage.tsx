"use client";

import { memo, useEffect, useState, type CSSProperties } from "react";
import {
  RecipeCardFace,
  BistroCheckerSpine,
  DividerFace,
  CoverFace,
  TableOfContentsFace,
  type CoverCardInlineEdit,
  type DividerCardInlineEdit,
  type RecipeCardInlineEdit,
  type TableOfContentsInlineEdit,
  type PrintCardSize,
  type RecipePrintTemplate,
} from "@/components/RecipeCardPrint";
import type {
  PageSheet,
  SheetSlot,
  ImageSheetSlot,
} from "@/lib/usePrintSheets";
import { photoGridLayout } from "@/lib/photoGrid";
import { startFocalDrag } from "@/lib/focalDrag";
import {
  IMAGE_ZOOM_MAX,
  IMAGE_ZOOM_MIN,
  IMAGE_ZOOM_STEP,
  IMAGE_ZOOM_STEPS,
  clampImageZoom,
} from "@/lib/imageZoom";
import { ZoomControl } from "@/components/print/ZoomControl";
import { PhotoPlaceholder } from "@/components/print/PhotoPlaceholder";
import { markImageAvailable, markImageUnavailable } from "@/lib/imageFailure";
import { fallBackFromPreview, previewSrc, useWantsPhotoPreview } from "@/lib/photoPreview";
import { PAGE_DIMS } from "@/lib/printGeometry";
import { usePrintResolution } from "@/lib/printResolution";
import { recipeTextDirection } from "@/lib/recipeHeadings";
import {
  getCookbookPreset,
  presetCardDims,
  presetCardVars,
} from "@/lib/cookbookPresets";
import type { CookbookPresetId } from "@/types/recipe";
import { fontScaleVars, type FontScale } from "@/lib/fontScale";
import {
  ElementPageProvider,
  pageAddressForSlot,
  elementProps,
  pageElements,
  PAGE_FOOT_ADDRESS,
  usePhotoFocus,
  collagePhotoElement,
  type PageLooks,
  type SetElementStyle,
} from "@/lib/pageLooks";
import { photoScaleVars, type PhotoScale } from "@/lib/photoScale";
import { useQuietTheme } from "@/lib/bookTheme";
import { extraPrinted } from "@/lib/recipeFields";
import { useFieldSwitches } from "@/lib/recipeFieldsContext";

/**
 * A physical sheet rendered at true page size, scaled down by `scale` on
 * screen. Every face for every slot is always in the DOM — for print (via
 * `@media print` un-scaling it) that's the whole point. On screen, though,
 * browsing still happens one recipe at a time like it always has:
 * `data-preview-hidden` (a screen-only rule) hides the whole front/back group
 * that isn't `activeSide` — otherwise its declared page-sized height still
 * pushes the flex column taller even with its cards individually hidden,
 * shoving the side you want to see out of the scaler's clipped viewport —
 * and, within whichever group is showing, hides every card except the one
 * matching `activeSlotIndex`. One tree, so preview and print can't drift
 * apart even though they show different amounts of it at once.
 *
 * A NEGATIVE `activeSlotIndex` turns all of that off and shows every face at
 * once — see `showAllFaces` below, and the note on the prop.
 */
function ScaledPageBody({
  sheet,
  isLastSheet,
  activeSlotIndex,
  activeSide,
  scale,
  size,
  template,
  doubleSided,
  revealSourceUrl = false,
  showDescription,
  showCutLines,
  showDecoration = true,
  cookbookMode = false,
  showEmptyFields = false,
  inlineEdit,
  dividerEdit,
  coverEdit,
  imageEdit,
  tocKicker,
  tocTitle,
  tocEdit,
  gutterSide = "none",
  preset,
  fontScale,
  photoScale,
  pageLooks,
  elementTargets = false,
  photoDrag = false,
  setElementStyle,
  sampleLines = false,
}: {
  sheet: PageSheet;
  isLastSheet: boolean;
  /** Which slot on this sheet is the one being looked at; every other card is
      hidden on screen. Negative means "none of them is THE one — show them
      all", which is what the export route wants (see `showAllFaces`). */
  activeSlotIndex: number;
  activeSide: "front" | "back";
  scale: number;
  size: PrintCardSize;
  template: RecipePrintTemplate;
  doubleSided: boolean;
  /** Draw the source-link field even where the recipe's own resolved setting
      (`slot.showSourceUrl`) has it off: the editor's field reveal, which
      has to show the empty slot a link would be typed into. Never set by the
      export or the rail. */
  revealSourceUrl?: boolean;
  showDescription: boolean;
  cookbookMode?: boolean;
  /** Reveal the fields a recipe does not have yet — see RecipeCardPrint. */
  showEmptyFields?: boolean;
  showCutLines: boolean;
  /** False for the rail thumbnails, whose ~1/11 scale renders the templates'
      decorative motifs sub-pixel — print.css paints a flat stand-in instead.
      See `TemplateDecoration` in components/RecipeCardPrint.tsx. */
  showDecoration?: boolean;
  inlineEdit?: RecipeCardInlineEdit;
  /** The opener's own edit wiring (`DividerCardInlineEdit`, handed straight to
      `DividerFace`) plus what only this component needs: which section it
      belongs to, and the photo controls it renders around the card. Spelling
      the card's half out again here is how the two drifted the last time one
      of them changed. */
  dividerEdit?: DividerCardInlineEdit & {
    sectionId: string;
    photoUrl?: string;
    recipeImages?: string[];
    onPhotoChange?: (url: string | undefined) => void;
    /** Unified placement (None/In-page/Full-page/Photo grid) + grid curation, so
        the opener picker is the same dialog as the recipe one, plus the cover's
        multi-select grid. */
    placement?: string;
    placementOptions?: Array<{ id: string; label: string; hint?: string }>;
    onPlacementChange?: (id: string) => void;
    gridActive?: boolean;
    gridImages?: string[];
    onGridChange?: (urls: string[]) => void;
    onSelectGrid?: () => void;
    onExitGrid?: () => void;
    gridMax?: number;
  };
  /** As `dividerEdit`: the card's own wiring, plus the side this one is for. */
  coverEdit?: CoverCardInlineEdit & {
    side: "front" | "back" | "dedication";
  };
  /** Present when the focused full-page image-spread photo is being edited —
      enables drag-to-reposition, persisting the object-position focal point. */
  imageEdit?: {
    focusX: number;
    focusY: number;
    onChange: (focusX: number, focusY: number) => void;
    /** Zoom past the cover fit (1 = none), and its setter. Present means the
        photo can be zoomed as well as dragged. */
    zoom?: number;
    onZoomChange?: (zoom: number) => void;
  };
  tocKicker?: string;
  tocTitle?: string;
  tocEdit?: TableOfContentsInlineEdit;
  /** Which edge carries the binding gutter, used only when an export applies a
      format (verso→right, recto→left, single/cover→none). */
  gutterSide?: "left" | "right" | "none";
  /** The book's print format. In cookbook mode the page IS this preset's sheet
      — see `presetCardDims`. Ignored outside cookbook mode, where a card is a
      card and the paper it prints on is the print dialog's business. */
  preset?: CookbookPresetId;
  /** The cook's text size, on every page. */
  fontScale?: FontScale;
  /** The cook's photo size, on recipe pages only. */
  photoScale?: PhotoScale;
  /** Sizes of single parts of pages (lib/pageLooks.tsx). */
  pageLooks?: PageLooks;
  /** This is the deck's page being edited: words with no field of their own
      can be clicked for the text bar's Size. Never the export or the rail. */
  elementTargets?: boolean;
  /** Photos drag without `elementTargets`: a page of the spread in front of
      the cook that isn't the focused half (`ElementPageProvider`). */
  photoDrag?: boolean;
  /** Writes a part's own style, for the photos dragged to a new crop on the
      page being edited (`usePhotoFocus`). Only with `elementTargets`. */
  setElementStyle?: SetElementStyle;
  /** The book starts its optional lines with sample text (lib/bookPageSamples). */
  sampleLines?: boolean;
}) {
  // The footer's page number and chapter name, at the size Customize theme
  // set for every page (PAGE_FOOT_ADDRESS). Their scale is always written, 1
  // at Default, so the book's Text size above them never reaches them (it
  // never has) and the size dropdown reads the scale they are drawn at.
  const pageFootProps = (name: "folio" | "runhead") => ({
    "data-element": name,
    "data-element-page": PAGE_FOOT_ADDRESS,
    // Its own book scale of 1 too, so the size control reads its size against
    // Normal rather than the book's Text size it never follows.
    style: {
      "--recipe-font-scale":
        pageLooks?.[PAGE_FOOT_ADDRESS]?.elements?.[name]?.partScale ?? pageLooks?.[PAGE_FOOT_ADDRESS]?.elements?.[name]?.textSize ?? 1,
      "--recipe-book-font-scale": 1,
    } as CSSProperties,
  });
  // A cookbook page is the preset's real sheet, on screen exactly as in the
  // file — so the preview cannot show a page shape the book does not have (see
  // `presetCardDims`). A plain card project keeps its own fixed page.
  const bookPreset = getCookbookPreset(preset);
  const quietTheme = useQuietTheme();
  const fieldSwitches = useFieldSwitches();
  const photoFocus = usePhotoFocus();
  const wantsPhotoPreview = useWantsPhotoPreview();
  const dims = cookbookMode ? presetCardDims(bookPreset) : PAGE_DIMS[size];
  const cardVars = cookbookMode
    ? (presetCardVars(bookPreset) as CSSProperties)
    : undefined;
  // The text size reaches every page of a book, not just its recipes: the
  // cover, contents, chapter openers and the pages a cook adds grow with it
  // too, each keeping its own size relative to the rest. Photo size stays a
  // recipe-page setting.
  const bookPageVars = {
    ...cardVars,
    ...fontScaleVars(fontScale),
  } as CSSProperties;
  const heroSlot =
    sheet.layoutKind === "image"
      ? sheet.slots.find((slot): slot is ImageSheetSlot => slot?.kind === "image")
      : undefined;
  const imageSource = heroSlot?.imageUrl;
  // Whether the full-page photo has enough pixels for the page, at the zoom it
  // prints at (the same zoom the render below uses). The photo dialog reads it.
  const [heroPhotoRef] = usePrintResolution(
    "full-page",
    clampImageZoom(imageEdit?.zoom ?? heroSlot?.zoom ?? 1),
  );
  const [imageCanReposition, setImageCanReposition] = useState(false);
  useEffect(() => {
    setImageCanReposition(false);
  }, [imageSource]);
  // Pinch (and ctrl/⌘ + wheel, which is the same event) zooms the full-page
  // photo. Bound natively rather than through React's `onWheel`, because React
  // registers wheel PASSIVELY at the root — a passive listener cannot
  // preventDefault, and without that a pinch zooms the whole browser page
  // instead of the picture. A plain wheel is left alone so the deck still
  // scrolls with the photo under the pointer.
  /**
   * A pinch anywhere on the deck zooms the DECK, photo included.
   *
   * This used to intercept ctrl/⌘+wheel over a full-page picture and zoom the
   * picture instead, stopping the event before the deck saw it. It was an
   * honest attempt at "whatever is under the pointer wins", and it made the
   * gesture mean two different things a few hundred pixels apart — pinch over
   * the page and the book scales, drift onto the photo and the book stops
   * while the photo grows inside it. On a page that IS a photo, the boundary
   * was invisible.
   *
   * The photo keeps its own zoom, on the Photo zoom stepper below, where it is
   * labelled and reversible. The trackpad now only ever means the artboard.
   */
  const onZoomChange = imageEdit?.onZoomChange;

  // "No card is THE card — draw them all." The export route asks for this
  // (`activeSlotIndex={-1}`), because a PDF wants every face on the sheet, not
  // the one a cook happens to be looking at.
  //
  // This has to be an explicit case rather than falling out of the comparisons
  // below, and that is the whole bug it fixes: `slotIndex !== activeSlotIndex`
  // is true for EVERY slot when `activeSlotIndex` is -1, so "match nothing"
  // hid everything instead of nothing. The exported cards still PRINTED —
  // `[data-preview-hidden]` is screen-only, and `page.pdf()` renders in print
  // media — but the renderer loads the page in SCREEN media and waits there
  // while the layout measures itself, and a `display: none` card measures 0.
  // `useWideColumns` bails on a zero width and leaves its split unset, so every
  // wide section fell back to one column in the file while `RecipeFaceMeasurer`
  // (`visibility: hidden`, so it has a real box) had already paginated the book
  // for the two-column layout the preview shows. The book was laid out for one
  // shape and printed in another, which is exactly how content ran off the
  // bottom of a page that fit on screen.
  const showAllFaces = activeSlotIndex < 0;

  const anySlot =
    sheet.slots.find((slot): slot is SheetSlot => slot !== null) ?? null;
  if (!anySlot) return null;

  // Cookbook print-format geometry is applied only at EXPORT time, never on
  // screen: the book always PREVIEWS at plain Letter, and the chosen format is a
  // pure export concern (see the `.rp-exporting` print-only rules + the deck's
  // export vars in app/print/page.tsx / print.css). Each page still carries the
  // static `--book-*` / `rp-bind-*` hooks so an export has something to act on;
  // they're inert until a format is being exported. `--page-w/-h` stay Letter.
  const gutterClass = !cookbookMode
    ? ""
    : gutterSide === "left"
      ? "rp-bind-left"
      : gutterSide === "right"
        ? "rp-bind-right"
        : "";
  // Base class (paper bleed + binding side) plus the per-page bucket: `safe`
  // scales text into the margins; `art` fills the sheet so covers/photos bleed.
  const presetBaseClass = cookbookMode
    ? `recipe-print-preview--book-preset ${gutterClass}`
    : "";
  const presetSafeClass = cookbookMode ? "recipe-print-preview--book-safe" : "";
  const presetArtClass = cookbookMode ? "recipe-print-preview--book-art" : "";

  // ── Image-spread facing photo ────────────────────────────────────────────
  // A full-bleed photo alone on a letter page, facing the recipe's card page.
  if (sheet.layoutKind === "image") {
    const imageSlot = sheet.slots.find(
      (slot): slot is ImageSheetSlot => slot?.kind === "image",
    );
    if (!imageSlot) return null;
    // The live zoom: the cook's while editing, otherwise whatever the slot
    // carries — so preview, print and export all crop identically.
    const zoom = clampImageZoom(imageEdit?.zoom ?? imageSlot.zoom ?? 1);
    // A photo that exactly fits its page has no crop to drag around — until it
    // is zoomed in, which creates that travel. So zoom decides this too.
    const repositionable = Boolean(
      imageEdit && (imageCanReposition || zoom > IMAGE_ZOOM_MIN),
    );
    return (
      <div
        className="recipe-page-scaler"
        style={
          {
            "--page-scale": scale,
            "--page-w": `${dims.w}px`,
            "--page-h": `${dims.h}px`,
          } as CSSProperties
        }
      >
        <div className="recipe-page-scaler__inner">
          <div
            className={`recipe-print-preview recipe-print-preview--letter ${presetBaseClass} ${presetArtClass}`}
            style={bookPageVars}
            data-double-sided="false"
          >
            <div
              className={`recipe-card-set recipe-card-set--letter recipe-template--${template}`}
            >
              <div
                className={`recipe-card-page recipe-card-page--front recipe-card-page--image ${
                  isLastSheet ? "recipe-card-page--no-break" : ""
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={heroPhotoRef}
                  referrerPolicy="no-referrer"
                  className={`recipe-image-spread__photo ${
                    repositionable
                      ? "recipe-image-spread__photo--draggable"
                      : ""
                  }`}
                  src={previewSrc(wantsPhotoPreview, imageSlot.imageUrl) ?? imageSlot.imageUrl}
                  alt=""
                  draggable={false}
                  loading="lazy"
                  decoding="async"
                  style={{
                    objectPosition: `${imageEdit?.focusX ?? imageSlot.focusX ?? 50}% ${
                      imageEdit?.focusY ?? imageSlot.focusY ?? 50
                    }%`,
                    // Zoom magnifies about the same point the cook dragged to,
                    // so zooming in closes on what they framed rather than on
                    // the middle of the page.
                    ...(zoom > 1
                      ? {
                          transform: `scale(${zoom})`,
                          transformOrigin: `${imageEdit?.focusX ?? imageSlot.focusX ?? 50}% ${
                            imageEdit?.focusY ?? imageSlot.focusY ?? 50
                          }%`,
                        }
                      : null),
                  }}
                  onLoad={(event) => {
                    const image = event.currentTarget;
                    markImageAvailable(image);
                    if (!image.naturalWidth || !image.naturalHeight) {
                      setImageCanReposition(false);
                      return;
                    }
                    const imageAspect =
                      image.naturalWidth / image.naturalHeight;
                    const frameAspect = dims.w / dims.h;
                    const cropRatio = Math.max(
                      imageAspect / frameAspect,
                      frameAspect / imageAspect,
                    );
                    // Ignore tiny rounding/aspect differences that technically
                    // crop a sliver but don't create useful drag travel.
                    setImageCanReposition(cropRatio > 1.015);
                  }}
                  onError={(event) => {
                    if (fallBackFromPreview(event.currentTarget, imageSlot.imageUrl)) return;
                    setImageCanReposition(false);
                    markImageUnavailable(event.currentTarget, imageSlot.imageUrl);
                  }}
                  onPointerDown={
                    repositionable && imageEdit
                      ? (event) =>
                          startFocalDrag(
                            event,
                            { x: imageEdit.focusX, y: imageEdit.focusY },
                            (point) =>
                              imageEdit.onChange(
                                Math.round(point.x),
                                Math.round(point.y),
                              ),
                          )
                      : undefined
                  }
                />
                <span className="photo-unavailable-message">
                  Photo unavailable
                </span>
                {repositionable && (
                  <span className="recipe-image-spread__hint no-print">
                    {/* Just the drag. Pinching stopped zooming the photo when a
                        pinch became one thing everywhere on the deck, and the
                        hint outlived it — offering a gesture that now does
                        something else entirely. Photo zoom is the stepper. */}
                    Drag to reposition
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
        {/* Rendered OUTSIDE the scaled page — a sibling of the transformed
            __inner, not a descendant — so it keeps its true screen size and a
            clean hit region. Counter-scaling this control back up from inside the
            page transform left its clickable area out of sync with its painted
            box (and behaved differently across browsers). `.recipe-page-scaler`
            is sized to the on-screen page, so a plain top-right offset hugs the
            photo's corner. */}
        {/* Zoom, in the photo's own bottom corner and OUTSIDE the scaled page
            (see the note above the Photo control): buttons that are transform-
            scaled get hit regions that don't match what's painted. Pinch does
            the same job on a trackpad; this is the part you can find without
            knowing that. */}
        {onZoomChange && (
          <ZoomControl
            className="recipe-image-spread__zoom"
            compact
            label="Photo zoom"
            value={zoom}
            min={IMAGE_ZOOM_MIN}
            max={IMAGE_ZOOM_MAX}
            presets={IMAGE_ZOOM_STEPS}
            presetNote={(step) => (step === IMAGE_ZOOM_MIN ? "Fit" : undefined)}
            onStep={(direction) =>
              onZoomChange(clampImageZoom(zoom + direction * IMAGE_ZOOM_STEP))
            }
            onSet={(next) => onZoomChange(clampImageZoom(next))}
          />
        )}
      </div>
    );
  }

  // ── Section opener facing photo / grid ───────────────────────────────────
  // A full-page photo (or curated collage) alone on a letter page, facing its
  // chapter opener — the section-level counterpart to an image-spread. Reuses
  // the image-spread photo frame and the cover collage grid so section art and
  // cover art share one styling system. Its photo drags to a new crop like
  // every other page's (`usePhotoFocus`, the chapter's "artPhoto").
  if (anySlot.kind === "section-photo") {
    const gridLayout =
      anySlot.mode === "grid"
        ? photoGridLayout(anySlot.gridImages?.length ?? 0)
        : null;
    return (
      <div
        className="recipe-page-scaler"
        style={
          {
            "--page-scale": scale,
            "--page-w": `${dims.w}px`,
            "--page-h": `${dims.h}px`,
          } as CSSProperties
        }
      >
        <div className="recipe-page-scaler__inner">
          <div
            className={`recipe-print-preview recipe-print-preview--letter ${presetBaseClass} ${presetArtClass}`}
            style={bookPageVars}
            data-double-sided="false"
          >
            <div
              className={`recipe-card-set recipe-card-set--letter recipe-template--${template}`}
            >
              <div
                className={`recipe-card-page recipe-card-page--front recipe-card-page--image ${
                  isLastSheet ? "recipe-card-page--no-break" : ""
                }`}
              >
                {anySlot.mode === "photo" && anySlot.photoUrl ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      referrerPolicy="no-referrer"
                      className="recipe-image-spread__photo"
                      src={anySlot.photoUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      {...photoFocus("artPhoto", anySlot.photoUrl)}
                    />
                    <span className="photo-unavailable-message">
                      Photo unavailable
                    </span>
                  </>
                ) : anySlot.mode === "grid" && gridLayout ? (
                  <div
                    className="recipe-card__cover-photo recipe-card__cover-photo--grid"
                    style={
                      {
                        "--cover-grid-cols": gridLayout.columns,
                      } as CSSProperties
                    }
                    aria-hidden
                  >
                    {(anySlot.gridImages ?? []).map((url, index) => (
                      <span
                        key={`${url}-${index}`}
                        className={`recipe-card__cover-grid-cell ${
                          gridLayout.firstSpans && index === 0
                            ? "recipe-card__cover-grid-img--wide"
                            : ""
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          referrerPolicy="no-referrer"
                          src={url}
                          alt=""
                          className="recipe-card__cover-grid-img"
                          {...photoFocus(collagePhotoElement("artPhoto", index), url)}
                        />
                        <span className="photo-unavailable-message">
                          Photo unavailable
                        </span>
                      </span>
                    ))}
                  </div>
                ) : anySlot.mode !== "none" && !anySlot.caption?.trim() ? (
                  // An image page added before its photo: hold the place, as a
                  // recipe's full page does. Screen only; clicking it opens the
                  // page's photo picker (PHOTO_SURFACES in PrintDeck).
                  <PhotoPlaceholder />
                ) : null}
                {anySlot.caption?.trim() && (
                  <p
                    {...elementProps(
                      pageAddressForSlot(anySlot),
                      pageElements(pageLooks, pageAddressForSlot(anySlot)),
                      "caption",
                      undefined,
                      elementTargets,
                    )}
                    className={`recipe-card__chapter-photo-caption ${
                      anySlot.mode === "none"
                        ? "recipe-card__chapter-photo-caption--plain"
                        : ""
                    }`}
                  >
                    {anySlot.caption}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // A blank: a real printed leaf with nothing on it, there so a pair of pages
  // lies open together (see `closeSpreadGaps` in lib/usePrintSheets.tsx). It
  // has to render as a PAGE — an empty sheet that drew nothing would simply not
  // be in the file, which is the opposite of what it is for.
  if (anySlot.kind === "blank") {
    // A page the cook added is one of the book's own themed pages, drawn by the
    // same face as the dedication: the theme's paper, and whatever words or
    // photo they put on it. Empty, it is a blank page that matches the book.
    // It prints as cover art does, the whole sheet, bled. A blank closing a
    // spread gap (no `pageId`) stays plain.
    const ownPage = Boolean(anySlot.pageId);
    return (
      <div
        className="recipe-page-scaler"
        style={
          {
            "--page-scale": scale,
            "--page-w": `${dims.w}px`,
            "--page-h": `${dims.h}px`,
          } as CSSProperties
        }
      >
        <div className="recipe-page-scaler__inner">
          <div
            className={`recipe-print-preview recipe-print-preview--${size} ${presetBaseClass} ${ownPage ? presetArtClass : presetSafeClass}`}
            style={bookPageVars}
            data-double-sided="false"
          >
            <div
              className={`recipe-card-set recipe-card-set--${size} recipe-template--${template}`}
            >
              <div
                className={`recipe-card-page recipe-card-page--front ${
                  isLastSheet ? "recipe-card-page--no-break" : ""
                }`}
              >
                {ownPage && (
                  <CoverFace
                    cover={{ title: "", template, ...anySlot.pageContent }}
                    side="dedication"
                    template={template}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Divider and cover sheets are always a single slot, single-sided, on their
  // own dedicated page — render the whole sheet as one face rather than the
  // front/back card-page structure below, which only recipes need.
  if (
    anySlot.kind === "divider" ||
    anySlot.kind === "cover" ||
    anySlot.kind === "toc"
  ) {
    // A cover/back is art-dominant (fill the sheet, bleed the artwork); a TOC or
    // text divider is text-dominant (scale into the safe area over bleeding
    // paper).
    const bucketClass =
      anySlot.kind === "cover" ? presetArtClass : presetSafeClass;
    return (
      <div
        className="recipe-page-scaler"
        style={
          {
            "--page-scale": scale,
            "--page-w": `${dims.w}px`,
            "--page-h": `${dims.h}px`,
          } as CSSProperties
        }
      >
        <div className="recipe-page-scaler__inner">
          <div
            className={`recipe-print-preview recipe-print-preview--${size} ${presetBaseClass} ${bucketClass}`}
            style={bookPageVars}
            data-double-sided="false"
          >
            <div
              className={`recipe-card-set recipe-card-set--${size} recipe-template--${template}`}
            >
              <div
                className={`recipe-card-page recipe-card-page--front ${isLastSheet ? "recipe-card-page--no-break" : ""}`}
              >
                {anySlot.kind === "divider" ? (
                  <DividerFace
                    template={template}
                    title={anySlot.displayTitle}
                    recipeTitles={anySlot.recipeTitles}
                    chapterNumber={anySlot.chapterNumber}
                    showChapterNumber={anySlot.showChapterNumber}
                    subtitle={anySlot.subtitle}
                    cardPhotoMode={anySlot.cardPhotoMode}
                    cardPhotoUrl={anySlot.cardPhotoUrl}
                    cardGridImages={anySlot.cardGridImages}
                    cardPhotoPlacement={anySlot.cardPhotoPlacement}
                    intro={anySlot.intro}
                    showEmptyFields={showEmptyFields}
                    sampleLines={sampleLines}
                    inlineEdit={
                      dividerEdit?.sectionId === anySlot.id
                        ? dividerEdit
                        : undefined
                    }
                  />
                ) : anySlot.kind === "toc" ? (
                  <TableOfContentsFace
                    entries={anySlot.entries}
                    kicker={tocKicker}
                    title={tocTitle}
                    continued={anySlot.continued}
                    inlineEdit={tocEdit}
                  />
                ) : (
                  <CoverFace
                    cover={anySlot.cover}
                    side={anySlot.side}
                    template={template}
                    showDecoration={showDecoration}
                    showEmptyFields={showEmptyFields}
                    sampleLines={sampleLines}
                    inlineEdit={
                      coverEdit?.side === anySlot.side ? coverEdit : undefined
                    }
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // The very last physical page of the whole print job shouldn't request a
  // page break after itself — otherwise the print pipeline can add a
  // trailing blank page. Rather than lean on a CSS `:last-child` selector to
  // work out which page that is (which depends on the print engine
  // correctly matching a structural pseudo-selector — not something we've
  // been able to rely on), the page that's actually last is passed down and
  // marked directly: the back group if this sheet prints one, else the front.
  const lastGroupIsBack = isLastSheet && sheet.backGroupNeeded;
  const lastGroupIsFront = isLastSheet && !sheet.backGroupNeeded;

  return (
    <div
      className="recipe-page-scaler"
      style={
        {
          "--page-scale": scale,
          "--page-w": `${dims.w}px`,
          "--page-h": `${dims.h}px`,
        } as CSSProperties
      }
    >
      <div className="recipe-page-scaler__inner">
        <div
          className={`recipe-print-preview recipe-print-preview--${size} ${presetBaseClass} ${presetSafeClass} ${
            showCutLines ? "recipe-print-preview--cut-lines" : ""
          }`}
          style={{
            ...cardVars,
            ...fontScaleVars(fontScale),
            ...photoScaleVars(photoScale),
          }}
          data-double-sided={doubleSided ? "true" : "false"}
        >
          <div
            className={`recipe-card-set recipe-card-set--${size} recipe-template--${template}`}
          >
            <div
              className={`recipe-card-page recipe-card-page--front ${
                lastGroupIsFront ? "recipe-card-page--no-break" : ""
              }`}
              data-preview-hidden={
                !showAllFaces && activeSide !== "front" ? "true" : undefined
              }
              // A page a recipe runs onto: its card draws only the theme's
              // edge, so the page furniture drops to where the art was.
              // Every recipe page of a quiet book is one too (lib/bookTheme).
              data-edge-only={
                cookbookMode &&
                sheet.slots.some(
                  (slot) =>
                    slot?.kind === "recipe" && (slot.isContinuation || quietTheme),
                )
                  ? "true"
                  : undefined
              }
              // A right-to-left recipe's corner art moves to the other side, so
              // the book furniture over it changes (print.css, "Right-to-left
              // corner art").
              data-dir={
                cookbookMode
                  ? recipeTextDirection(
                      sheet.slots.find((slot) => slot?.kind === "recipe")
                        ?.recipe?.language,
                    )
                  : undefined
              }
            >
              {/* Book furniture, so it prints only in a book. Every sheet is
                  numbered in both modes — the strip below the deck says which
                  page you are on for recipe cards too — but a stack of cards is
                  not paginated: they get cut apart, stuck to a fridge, handed to
                  someone. A folio in the corner of one is furniture from a
                  different object. Numbering stopped implying a book when it was
                  decoupled from the contents, and this is the other half of that
                  change: the sheet knows its number, the page decides whether to
                  print it.

                  A photo page has a number and still shows nothing — a full-bleed
                  picture with a numeral over it is not a book, it's a mistake.
                  `layoutKind` is what makes it a photo page. */}
              {cookbookMode &&
                sheet.pageNumber !== undefined &&
                !sheet.layoutKind && (
                  <>
                    {/* Each goes when the book switches it off (Amelia,
                        2026-12-21: nothing printed is forced on anyone). */}
                    {sheet.runningHeader && extraPrinted(fieldSwitches, "runningHeader") && (
                      <div className="recipe-book-runhead" aria-hidden {...pageFootProps("runhead")}>
                        {sheet.runningHeader}
                      </div>
                    )}
                    {extraPrinted(fieldSwitches, "pageNumbers") && (
                      <div className="recipe-book-folio" aria-hidden {...pageFootProps("folio")}>
                        {sheet.pageNumber}
                      </div>
                    )}
                  </>
                )}
              {/* Page-level copy of bistro's checker spine, drawn OUTSIDE the
                  transform-scaled card so a spiral export doesn't rasterize the
                  vector (see print.css `.rp-coil …__spine`). Shown only at spiral
                  export; the in-card spine covers screen + hardcover. */}
              {template === "bistro" && cookbookMode && (
                <BistroCheckerSpine className="recipe-card-page__spine" />
              )}
              {sheet.slots.map((slot, slotIndex) =>
                // `slot` is only ever null here in principle (this branch's
                // one recipe slot is always filled by the time a sheet
                // exists) — kept as a guard rather than assumed. Blank cards
                // are only for the back side, to keep a duplex job's
                // physical page count in sync (see `backGroupNeeded`), not
                // for the front.
                slot && slot.kind === "recipe" ? (
                  <ElementPageProvider
                    key={`front-${slotIndex}`}
                    page={pageAddressForSlot(slot)}
                    looks={pageLooks}
                    targets={elementTargets}
                    photoDrag={photoDrag}
                    setStyle={setElementStyle}
                  >
                    <RecipeCardFace
                      recipe={slot.recipe}
                      ingredients={slot.front.ingredients}
                      instructions={slot.front.instructions}
                      tail={slot.front.tail}
                      side="front"
                      showHeader={!slot.isContinuation}
                      layout={slot.front.layout}
                      contentScale={slot.front.contentScale}
                      titleFit={slot.front.titleFit}
                      hasBackFace={slot.hasBack}
                      showImage={slot.showPhoto}
                      photoAbove={slot.photoAbove}
                      photoOnFacingPage={slot.hidePhoto}
                      showSourceUrl={slot.showSourceUrl || revealSourceUrl}
                      showDescription={showDescription}
                      continued={slot.isContinuation}
                      template={template}
                      showDecoration={showDecoration}
                      recipeIndex={slot.styleIndex ?? slot.queueIndex}
                      cookbookMode={cookbookMode}
                      showEmptyFields={showEmptyFields}
                      previewHidden={
                        !showAllFaces &&
                        (slotIndex !== activeSlotIndex ||
                          activeSide !== "front")
                      }
                      inlineEdit={
                        activeSide === "front" && slotIndex === activeSlotIndex
                          ? inlineEdit
                          : undefined
                      }
                    />
                  </ElementPageProvider>
                ) : null,
              )}
            </div>
            {sheet.backGroupNeeded && (
              <div
                className={`recipe-card-page recipe-card-page--back ${
                  lastGroupIsBack ? "recipe-card-page--no-break" : ""
                }`}
                data-preview-hidden={
                  !showAllFaces && activeSide !== "back" ? "true" : undefined
                }
              >
                {sheet.slots.map((slot, slotIndex) => {
                  if (!slot || slot.kind !== "recipe") return null;

                  return slot.back ? (
                    <ElementPageProvider
                      key={`back-${slotIndex}`}
                      page={pageAddressForSlot(slot)}
                      looks={pageLooks}
                      targets={elementTargets}
                    photoDrag={photoDrag}
                    setStyle={setElementStyle}
                    >
                      <RecipeCardFace
                        recipe={slot.recipe}
                        ingredients={slot.back.ingredients}
                        instructions={slot.back.instructions}
                        tail={slot.back.tail}
                        side="back"
                        showHeader={false}
                        layout={slot.back.layout}
                        // Draws no link (no header here): says where the
                        // promo line goes (lib/promoCredit.tsx).
                        showSourceUrl={slot.showSourceUrl}
                        contentScale={slot.back.contentScale}
                        titleFit={slot.back.titleFit}
                        hasBackFace={slot.hasBack}
                        template={template}
                        showDecoration={showDecoration}
                        recipeIndex={slot.styleIndex ?? slot.queueIndex}
                        cookbookMode={cookbookMode}
                        showEmptyFields={showEmptyFields}
                        continued
                        previewHidden={
                          !showAllFaces &&
                          (slotIndex !== activeSlotIndex ||
                            activeSide !== "back")
                        }
                        inlineEdit={
                          activeSide === "back" && slotIndex === activeSlotIndex
                            ? inlineEdit
                            : undefined
                        }
                      />
                    </ElementPageProvider>
                  ) : (
                    <RecipeCardFace
                      key={`back-blank-${slotIndex}`}
                      recipe={slot.recipe}
                      ingredients={[]}
                      instructions={[]}
                      side="back"
                      showHeader={false}
                      layout="standard"
                      hasBackFace={false}
                      template={template}
                      blank
                    />
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

type ScaledPageProps = Parameters<typeof ScaledPageBody>[0];

export const ScaledPage = memo(function ScaledPage(props: ScaledPageProps) {
  // Every page reads its own parts' sizes; a sheet holding several recipe
  // cards gives each card its own below.
  const first = props.sheet.slots.find(Boolean) ?? null;
  return (
    <ElementPageProvider
      page={pageAddressForSlot(first)}
      looks={props.pageLooks}
      targets={props.elementTargets}
      photoDrag={props.photoDrag}
      setStyle={props.setElementStyle}
    >
      <ScaledPageBody {...props} />
    </ElementPageProvider>
  );
});
