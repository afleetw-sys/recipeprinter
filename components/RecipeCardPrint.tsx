"use client";

import { contentsLineText } from "@/lib/book/contentsHeading";
import { cleanSourceUrl } from "@/lib/sourceUrl";
import {
  DEFAULT_PRINTED_WORDS,
  DEFAULT_RECIPE_HEADINGS,
  recipeCardWords,
  headingIsDefault,
  recipeHeading,
  recipeTextDirection,
  type RecipeHeadingKind,
  type RecipeLabelKind,
  DEFAULT_RECIPE_LABELS,
  recipeLabel,
} from "@/lib/recipeHeadings";
import {
  Fragment,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { RichText } from "@/components/RichText";
import { ICON_SIZE, XIcon } from "@/components/icons";
import { composeNote } from "@/lib/recipeNote";
import { isNoteHeading, noteAsParagraph, noteLineText, noteLines, softBreaksAsNewlines } from "@/lib/noteLines";
import { SAMPLE_LINES } from "@/lib/bookPageSamples";
import { collagePhotoElement, useElements, usePhotoFocus } from "@/lib/pageLooks";
import { InlineRichField, type CaretRange } from "@/components/InlineRichField";
import { photoGridLayout } from "@/lib/photoGrid";
import { useWideColumns } from "@/lib/measureHeights";
import {
  buildColumnChunks,
  getRecipeFaces,
  ingredientText,
  metaParts,
  factOven,
  factTime,
  MIN_INGREDIENTS_FOR_COLUMNS,
  recipeNeedsBackSide,
  sectionGroups,
  sourceLabel,
  type ColumnChunk,
  type RecipeCardEditTarget,
  type RecipeCardInlineEdit,
  type RecipeFace,
  type RecipeFaces,
} from "@/lib/recipeCardLayout";
import { GiftCardDesign } from "@/components/gift/GiftCardDesign";
import type {
  CardSectionLayout,
  CoverConfig,
  PrintCardSize,
  Recipe,
  RecipePrintTemplate,
  SlotPhotoMode,
} from "@/types/recipe";
import { markImageAvailable, markImageUnavailable } from "@/lib/imageFailure";
import { chapterIntroFromRecipes } from "@/lib/chapterIntro";
import { SUPPER_UTENSILS } from "@/lib/themeAccent";
import { SUPPER_UTENSIL_PATHS, SUPPER_UTENSIL_VIEWBOX } from "@/components/print/supperUtensilPaths";
import { useStudioAccess, useStudioFieldGate } from "@/components/print/StudioFieldGate";
import { useThemeArt } from "@/lib/themeArt";
import { usePrintResolution } from "@/lib/printResolution";
import { coverPhotoPlacement, useQuietTheme } from "@/lib/bookTheme";
import {
  RECIPE_FIELDS,
  bylineFields,
  fieldShown,
  onSameLine,
  isWriteIn,
  type BylineField,
  fieldValue,
  notePieces,
  OPEN_NOTE_KEY,
  tailFields,
  headerParts,
  type HeaderPart,
  extraPrinted,
} from "@/lib/recipeFields";
import { useBookHeadings, useBookWords, useFieldSwitches } from "@/lib/recipeFieldsContext";
import { PROMO_CREDIT_TEXT, usePromoCredit } from "@/lib/promoCredit";
import { listStyle } from "@/lib/recipeLists";

// Layout-budget engine (the character-cost heuristics that decide what fits on
// a front/back face) lives in lib/recipeCardLayout.ts — this file re-exports
// its public surface so existing imports from "@/components/RecipeCardPrint"
// keep working unchanged.
export {
  getRecipeFaces,
  recipeNeedsBackSide,
  type RecipeCardEditTarget,
  type RecipeCardInlineEdit,
  type RecipeFace,
  type RecipeFaces,
};

// Printable recipe layouts. Compact cards keep readable text and move overflow
// to a second side instead of squeezing the whole recipe smaller and smaller.

// What a card IS now lives below this file: the type names in types/recipe.ts
// (which needs them for `PrintProjectSettings`) and the option tables in
// lib/printTemplates.ts. This file draws cards; it no longer defines the
// vocabulary the rest of the app describes them with, because doing so made the
// bottom layer of the app depend on a 2,100-line React component.
//
// Re-exported here so the twenty-odd modules that import these from
// "@/components/RecipeCardPrint" keep working unchanged.
export type { CardSectionLayout, PrintCardSize, RecipePrintTemplate } from "@/types/recipe";
export { PRINT_CARD_SIZE_OPTIONS, RECIPE_PRINT_TEMPLATE_OPTIONS } from "@/lib/printTemplates";

/** The `.recipe-print-preview--*` class for a card size — applied by anything
    rendering a card (preview AND the off-screen measurer) so measurement matches
    what prints. Stays here: it is a class name, not vocabulary. */
export function previewSizeClass(size: PrintCardSize): string {
  return `recipe-print-preview--${size}`;
}


// Bistro's checker spine, as explicit vector rects.
//
// This was a tiled CSS `background-image`, then an SVG `<pattern>` — and the
// pattern was still wrong, just less obviously: Chrome's PDF backend serializes
// every *shader* as a rasterized image and picks 72 DPI, and it makes no
// distinction between a CSS tile and an SVG pattern fill. Measured on a real
// export, this spine reached the PDF as an 18×738 bitmap on EVERY page. Two
// rects per row instead, so the checks are real vector geometry and there is no
// image on the page at all. (`CounterCheckerBand` below has always drawn its
// teeth this way — that is what its "real vector rects" note is about.)
//
// A `transform: scale()` on an ancestor flattens vector to a bitmap regardless,
// which is why a SPIRAL book (a real ~1.03 fill scale) draws the spine a second
// time at page level, OUTSIDE the transform, via `className="recipe-card-page__
// spine"` (see the `.rp-coil` rules in print.css). Hardcover's transform is
// dropped, so its in-card spine is crisp as-is.
//
// The tile is emitted in inches on the rects; `--bistro-check` in the CSS sizes
// the STRIP, and the two have to agree — keep them in step.
const BISTRO_CHECK_IN = 0.24;
// 48 rows covers the tallest page the spine runs down (a 10.75in card is 45);
// the SVG viewport clips whatever is left over.
const BISTRO_CHECK_ROWS = 48;

export function BistroCheckerSpine({
  className = "recipe-card__checker",
  checkIn = BISTRO_CHECK_IN,
}: { className?: string; checkIn?: number } = {}) {
  const half = checkIn / 2;
  return (
    <div className={className} aria-hidden>
      <svg width="100%" height="100%" focusable="false">
        <rect width="100%" height="100%" fill="#f8fffe" />
        {Array.from({ length: BISTRO_CHECK_ROWS }, (_, row) => (
          <g key={row}>
            {/* Top-right and bottom-left of each tile — the checker offset. */}
            <rect x={`${half}in`} y={`${row * checkIn}in`} width={`${half}in`} height={`${half}in`} fill="#1479c9" />
            <rect x="0" y={`${row * checkIn + half}in`} width={`${half}in`} height={`${half}in`} fill="#1479c9" />
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Pantry's ruled lines: spacing, and enough rows to cover the tallest sheet. */
const PANTRY_RULE_SPACING_IN = 0.1875;
const PANTRY_RULE_ROWS = 72;
/** A hairline is 1px; SVG has no `calc`, so the offset is that in inches. */
const HAIRLINE_IN = 1 / 96;

/**
 * Pantry's notepaper rules, as explicit rects.
 *
 * This was a tiled `linear-gradient` on the card, and it cost the whole page:
 * Chrome's PDF backend serializes every shader — a CSS tiled background and an
 * SVG `<pattern>` fill alike — as a rasterized image at 72 DPI. On an 8.75in
 * sheet that is a 630px-wide bitmap swallowing the page, text included, which
 * is both visibly soft in print and what a print service reports as "images
 * with resolution less than 200 PPI".
 *
 * One rect per rule instead, which stays vector. Exactly the fix bistro's
 * checker spine and cover band already carry, for exactly the same reason.
 *
 * Drawn for the tallest sheet we print and clipped by the card, so it does not
 * need to know which preset it is on.
 */
export function PantryRuleLines({
  className = "recipe-card__pantry-rules",
}: { className?: string } = {}) {
  return (
    <div className={className} aria-hidden>
      <svg width="100%" height="100%" focusable="false" preserveAspectRatio="none">
        {Array.from({ length: PANTRY_RULE_ROWS }, (_, row) => (
          <rect
            key={row}
            x="0"
            y={`${(row + 1) * PANTRY_RULE_SPACING_IN - HAIRLINE_IN}in`}
            width="100%"
            height="1"
            fill="rgba(89, 104, 115, 0.08)"
          />
        ))}
      </svg>
    </div>
  );
}

// Bistro's cover band — coral and paper stripes along the top edge.
//
// Explicit rects, one per stripe. NOT an SVG `<pattern>`, and not the tiled
// `repeating-linear-gradient` this started as: Chrome's PDF backend serializes
// every *shader* — a CSS tiled background and an SVG pattern fill alike — as a
// rasterized image, and it picks 72 DPI. That is why the band printed visibly
// blocky on the cover, the first page anyone opens. Measured on a real export:
// as a pattern it landed in the PDF as a 594×24 image; as the rects below it is
// vector, and there is no image on the page at all.
//
// This is what `CounterCheckerBand` below has always done, and the reason its
// comment says "real vector rects" — the distinction that matters is rects vs
// shader, not SVG vs CSS.
//
// 20 stripes covers the widest cover a preset scales to (8.5in at 0.6in per
// tile is 15); the rest is clipped by the band's own `overflow: hidden`.
const BISTRO_BAND_STRIPES = 20;
const BISTRO_BAND_TILE_IN = 0.6;
const BISTRO_BAND_STRIPE_IN = 0.3;

export function BistroCoverBandArt() {
  return (
    <svg className="recipe-card__cover-band-art" width="100%" height="100%" focusable="false">
      {/* Paper under the whole band, then the coral stripes over it — the same
          0.3in-on, 0.3in-off rhythm the gradient drew. */}
      <rect width="100%" height="100%" fill="var(--recipe-bg)" />
      {Array.from({ length: BISTRO_BAND_STRIPES }, (_, i) => (
        <rect
          key={i}
          x={`${i * BISTRO_BAND_TILE_IN}in`}
          width={`${BISTRO_BAND_STRIPE_IN}in`}
          height="100%"
          fill="var(--recipe-accent)"
        />
      ))}
    </svg>
  );
}

// Same reasoning as `BistroCheckerSpine` above: real vector rects instead of
// the tiled CSS `background-image` gradient this used to be, which printed
// crisply on screen but got pre-rasterized to a fixed, low DPI bitmap by
// Chrome's print/PDF pipeline — the exact bug that made bistro's spine
// blocky before it was switched to SVG. 60 teeth comfortably covers the
// widest card (11in letter) at 0.16in per tooth; any extra is clipped by the
// container's own `overflow: hidden`, sized to the card by CSS.
// The band's three horizontal zones (top teeth, solid middle, bottom teeth)
// are equal thirds, not a thick solid core with thin teeth — an earlier
// version made the solid third 3x taller than the teeth, which read as a much
// heavier bar. (The theme picker now renders this real card shrunk down, so
// there's no separate mockup to keep this in sync with.)
const COUNTER_BAND_TEETH = 60;
const COUNTER_BAND_TOOTH = 0.16;
const COUNTER_BAND_THIRD = 0.08;
const COUNTER_BAND_COLOR = "#2f2f2f";

/* Bold and italic as letters, the way every editor draws them, in the same
   letterform as the title's AA / Aa case switch. */
export function BoldGlyph() {
  return (
    <span className="recipe-card__line-kind-glyph recipe-card__line-kind-glyph--bold" aria-hidden>
      B
    </span>
  );
}

export function ItalicGlyph() {
  return (
    <span className="recipe-card__line-kind-glyph recipe-card__line-kind-glyph--italic" aria-hidden>
      I
    </span>
  );
}

function CounterCheckerBand() {
  const teeth = Array.from({ length: COUNTER_BAND_TEETH }, (_, i) => i);
  return (
    <div className="recipe-card__counter-band" aria-hidden>
      <svg width="100%" height="100%" focusable="false">
        <rect
          x="0"
          y={`${COUNTER_BAND_THIRD}in`}
          width="100%"
          height={`${COUNTER_BAND_THIRD}in`}
          fill={COUNTER_BAND_COLOR}
        />
        {teeth.map((i) => (
          <rect
            key={`top-${i}`}
            x={`${i * COUNTER_BAND_TOOTH}in`}
            y="0"
            width={`${COUNTER_BAND_TOOTH / 2}in`}
            height={`${COUNTER_BAND_THIRD}in`}
            fill={COUNTER_BAND_COLOR}
          />
        ))}
        {teeth.map((i) => (
          <rect
            key={`bottom-${i}`}
            x={`${COUNTER_BAND_TOOTH / 2 + i * COUNTER_BAND_TOOTH}in`}
            y={`${COUNTER_BAND_THIRD * 2}in`}
            width={`${COUNTER_BAND_TOOTH / 2}in`}
            height={`${COUNTER_BAND_THIRD}in`}
            fill={COUNTER_BAND_COLOR}
          />
        ))}
      </svg>
    </div>
  );
}

// Quilt's strip: the artist's tile (green-checks.svg / red-checks.svg) stacked
// down the left edge, green then rust. Drawn here rather than as <img>s so it
// stays vector in print (see the Bistro spine above), in the tile's own units:
// 164 square, gold frame 14.67 thick. Tiles overlap by one frame so neighbours
// share a single gold bar, as in the artwork.
//
// The strip holds a whole number of tiles, never a clipped last one: one SVG
// per card size, each with the tile count that fills that card's height, and
// the CSS sets the strip width at which that count is square.
const QUILT_TILE = 164;
const QUILT_FRAME = 14.6722;
const QUILT_PITCH = QUILT_TILE - QUILT_FRAME;
/** Tiles down a 3.75in 4x6 card and a 10.75in Letter page. */
const QUILT_ROWS_CARD = 7;
const QUILT_ROWS_LETTER = 15;
const QUILT_DIAMONDS =
  "M143.053 51.3522L112.486 20.7852L81.9192 51.3522L51.3522 20.7852L20.7852 51.3522L51.3522 81.9192L20.7852 112.486L51.3522 143.053L81.9192 112.486L112.486 143.053L143.053 112.486L112.486 81.9192L143.053 51.3522ZM112.486 81.9192L81.9192 112.486L51.3522 81.9192L81.9192 51.3522L112.486 81.9192Z";

function QuiltTiles({ rows, className }: { rows: number; className: string }) {
  const height = QUILT_PITCH * rows + QUILT_FRAME;
  return (
    <svg
      className={className}
      width="100%"
      height="100%"
      viewBox={`0 0 ${QUILT_TILE} ${height}`}
      preserveAspectRatio="none"
      focusable="false"
    >
      <rect width={QUILT_TILE} height={height} fill="#C5A34B" />
      {Array.from({ length: rows }, (_, row) => (
        <g key={row} transform={`translate(0 ${row * QUILT_PITCH})`}>
          <rect
            x={QUILT_FRAME}
            y={QUILT_FRAME}
            width={QUILT_TILE - QUILT_FRAME * 2}
            height={QUILT_TILE - QUILT_FRAME * 2}
            fill="#F4DDA2"
          />
          <path fillRule="evenodd" d={QUILT_DIAMONDS} fill={row % 2 === 0 ? "#668031" : "#8C370D"} />
        </g>
      ))}
    </svg>
  );
}

function QuiltStrip() {
  return (
    <div className="recipe-card__quilt" aria-hidden>
      <QuiltTiles rows={QUILT_ROWS_CARD} className="recipe-card__quilt-tiles recipe-card__quilt-tiles--card" />
      <QuiltTiles rows={QUILT_ROWS_LETTER} className="recipe-card__quilt-tiles recipe-card__quilt-tiles--letter" />
    </div>
  );
}

// Market: a thin teal bar across the top and a row of the artist's cut-paper
// groceries along the foot. The row is one image (public/images/market-band.svg),
// assembled from public/images/groceries at the mockup's scale, two runs of
// the eight evenly spaced, so it prints as vector and keeps its spacing at any
// card width.
function MarketArt({ edgeOnly = false }: { edgeOnly?: boolean }) {
  return (
    <>
      <div className="recipe-card__market-bar" aria-hidden />
      {!edgeOnly && (
        // eslint-disable-next-line @next/next/no-img-element -- fixed decorative vector art, not a photo to optimize
        <img className="recipe-card__market-band" src="/images/market-band.svg" alt="" aria-hidden />
      )}
    </>
  );
}

// Garden's foot: a sage band of hills across the bottom and a vine of
// tomatoes in the corner. Both are the artist's own SVGs, drawn as images so
// they print as vector.
function GardenArt() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative vector art, not a photo to optimize */}
      <img className="recipe-card__garden-band" src="/images/garden-cityscape.svg" alt="" aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
      <img className="recipe-card__garden-tomatoes" src="/images/garden-tomatoes.svg" alt="" aria-hidden />
    </>
  );
}

// Poster: a colour band across the top, a white frame with a heavy black
// border over it, and the title on a tab of the band's colour. The colour takes
// turns by recipe, like Supper's utensil. It is chosen on the card itself
// (`data-poster-color`, set in RecipeCardFace), not by this decoration, so a
// surface that skips decorations (the page rail's thumbnails) still paints the
// tab the recipe's colour. The colours live in print.css
// (`[data-poster-color="N"]`); adding one is a CSS rule plus bumping this count.
const POSTER_COLOR_COUNT = 10;

function posterColor(recipeIndex: number): number {
  return ((recipeIndex % POSTER_COLOR_COUNT) + POSTER_COLOR_COUNT) % POSTER_COLOR_COUNT;
}

function PosterArt() {
  return (
    <>
      <div className="recipe-card__poster-band" aria-hidden />
      <div className="recipe-card__poster-frame" aria-hidden />
    </>
  );
}

// Christmas: the artist's Santa hats in the foot's corner. One plain image
// (public/images/christmas-hats-inset.png, 3000px across the card, the four
// hats 0.1in inside the cut lines on a 4x6), each hat placed
// and turned as the artist set it; the linen stock is the card's background in
// print.css. A PNG, not the SVG it was: that drew each hat as a pattern fill,
// and Chrome's PDF turns a pattern into a coarse bitmap, so the hats printed
// as blurred blocks. A plain image goes into the PDF at its own resolution.
function ChristmasHats() {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fixed decorative art, not a photo to optimize
    <img className="recipe-card__christmas-hats" src="/images/christmas-hats-inset.png" alt="" aria-hidden />
  );
}

// Fall: the artist's two falling leaves in the top-left corner and a pile of
// pumpkins and maple leaves in the bottom-right, each image drawn to sit flush
// in its corner (public/images/leaves.png, pumpkins.png).
function FallArt() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative art, not a photo to optimize */}
      <img className="recipe-card__fall-leaves" src="/images/leaves.png" alt="" aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative art, not a photo to optimize */}
      <img className="recipe-card__fall-pumpkins" src="/images/pumpkins.png" alt="" aria-hidden />
    </>
  );
}

// Halloween: the artist's headstone and jack-o'-lantern in the bottom-left
// corner (public/images/halloween-pumpkin.png). The reaching hand is not here:
// it sits beside the steps, which wrap around it (`.recipe-card__method` in
// print.css), so it is layout, not an overlay.
function HalloweenArt() {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- fixed decorative art, not a photo to optimize
    <img className="recipe-card__halloween-grave" src="/images/halloween-pumpkin.png" alt="" aria-hidden />
  );
}

// Winter: a snowflake top-left, a cluster of flakes top-right and a waving
// snowman bottom-right, each drawn to sit in its corner as she placed it
// (public/images/winter-*.svg). Plain vector paths in one flat colour, no
// patterns or embedded rasters, so they print sharp in Chrome and Firefox.
function WinterArt() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative art, not a photo to optimize */}
      <img className="recipe-card__winter-flakes-left" src="/images/winter-flakes-left.svg" alt="" aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative art, not a photo to optimize */}
      <img className="recipe-card__winter-flakes-right" src="/images/winter-flakes-right.svg" alt="" aria-hidden />
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative art, not a photo to optimize */}
      <img className="recipe-card__winter-snowman" src="/images/winter-snowman.svg" alt="" aria-hidden />
    </>
  );
}

// Supper: a deep red rounded frame with a utensil set into its bottom edge.
// The utensil takes turns down the list (fork, spoon, knife) by the recipe's
// place in it, so every face of one recipe carries the same one. Each one is
// the bottom strip of the artist's frame: a patch of the card's paper that
// opens the gap in the line, and the utensil as an inline SVG path
// (components/print/supperUtensilPaths.ts) filled with the theme's accent. Both
// colours come from the card in print.css, so a white background whitens the
// patch and a picked accent (lib/themeAccent.ts) recolours the utensil. The
// frame itself is CSS, drawn at the artwork's proportions so it fits any card
// shape.
function SupperFrame({ index = 0 }: { index?: number }) {
  // Taking turns unless the cook chose one for every recipe (lib/themeArt.tsx).
  const chosen = useThemeArt().utensil;
  const utensil = chosen ?? SUPPER_UTENSILS[((index % 3) + 3) % 3];
  return (
    <>
      <div className="recipe-card__supper-frame" aria-hidden />
      <span className="recipe-card__supper-utensil" data-utensil={utensil} aria-hidden>
        <span className="recipe-card__supper-utensil-patch" />
        <svg
          className="recipe-card__supper-utensil-mark"
          viewBox={SUPPER_UTENSIL_VIEWBOX}
          preserveAspectRatio="none"
          aria-hidden
        >
          <path fillRule="evenodd" clipRule="evenodd" d={SUPPER_UTENSIL_PATHS[utensil]} />
        </svg>
      </span>
    </>
  );
}

/**
 * The template's decorative layer — the one part of a card that is pure
 * ornament, and by far the most expensive: bistro's checker spine is 240 SVG
 * nodes per face.
 *
 * `show={false}` drops it entirely, for the two places that render a full card
 * but never display this layer:
 *   - RecipeFaceMeasurer, which is `visibility: hidden` and only ever reads
 *     `.recipe-card__cols` geometry (see lib/faceMeasure.ts) — decoration is
 *     absolutely positioned and contributes nothing to what it measures.
 *   - the rail thumbnails, drawn at ~1/11 scale where a 0.24in motif lands
 *     under a pixel; print.css paints a flat stand-in there instead.
 * Both used to pay full price for a layer neither one shows. Measured on a
 * 60-recipe project in Bistro, that was 36,660 of 55,967 total DOM nodes.
 *
 * Centralized here rather than repeated at each of the faces below so
 * "which templates have a decorative layer" is stated once.
 *
 * In a cookbook, which pages carry it follows each page's job, so a book does
 * not repeat the same art on every page:
 *   - a recipe's first page carries all of it;
 *   - a page a recipe runs onto keeps only the theme's EDGE (`edgeOnly`): the
 *     spine, frame, strip, ruled paper or top bar that holds the recipe
 *     together as one piece. The illustrations (Garden's hills and tomatoes,
 *     Christmas's hats, Market's groceries, Fall's and Halloween's art) stay on
 *     the first page;
 *   - the opening page, the contents and the chapter openers carry none, so
 *     their faces don't render this at all;
 *   - the back cover carries all of it, as the book's closing page.
 * Recipe cards are not a book: every face of a card keeps everything.
 * lib/bookPageDecoration.test.tsx holds the rule for every theme.
 */
function TemplateDecoration({
  template,
  show = true,
  edgeOnly = false,
  recipeIndex = 0,
}: {
  template?: RecipePrintTemplate;
  show?: boolean;
  /** Draw only the theme's edge, not its illustration. See above. */
  edgeOnly?: boolean;
  /** The recipe's place in the list, for decorations that vary by recipe. */
  recipeIndex?: number;
}) {
  if (!show) return null;
  if (template === "bistro") return <BistroCheckerSpine />;
  if (template === "counter") return <CounterCheckerBand />;
  if (template === "pantry") return <PantryRuleLines />;
  if (template === "garden") return edgeOnly ? null : <GardenArt />;
  if (template === "quilt") return <QuiltStrip />;
  if (template === "market") return <MarketArt edgeOnly={edgeOnly} />;
  if (template === "supper") return <SupperFrame index={recipeIndex} />;
  if (template === "poster") return <PosterArt />;
  if (template === "christmas") return edgeOnly ? null : <ChristmasHats />;
  if (template === "fall") return edgeOnly ? null : <FallArt />;
  if (template === "halloween") return edgeOnly ? null : <HalloweenArt />;
  if (template === "winter") return edgeOnly ? null : <WinterArt />;
  return null;
}

/** The plain-text offset of a DOM position inside `root`: what the field,
    which renders the same marked-up text, counts as the same place. */
function plainTextOffset(root: Node, node: Node, offset: number): number {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(node, offset);
  return range.toString().length;
}

/** The element whose text the field will hold: a step's number is a sibling
    of its text, not part of it. */
function editTextRoot(event: ReactMouseEvent): HTMLElement {
  const host = event.currentTarget as HTMLElement;
  return host.querySelector<HTMLElement>("[data-edit-text]") ?? host;
}

function caretFromClick(event: ReactMouseEvent): CaretRange | null {
  const root = editTextRoot(event);
  // A drag that ended here: keep what it selected, when all of it is text of
  // this one field. A drag across several lines belongs to the line toolbar
  // (lib/lineSelection), and its click never lands on a single line anyway.
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    if (root.contains(range.startContainer) && root.contains(range.endContainer)) {
      return {
        start: plainTextOffset(root, range.startContainer, range.startOffset),
        end: plainTextOffset(root, range.endContainer, range.endOffset),
      };
    }
  }
  // `caretRangeFromPoint` is the WebKit/Blink spelling; Firefox has
  // `caretPositionFromPoint`. Neither is required for correctness — without
  // one the caret goes to the end of the field, which is still a reasonable
  // place to start typing.
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  let node: Node | null = null;
  let offset = 0;
  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(event.clientX, event.clientY);
    if (range) {
      node = range.startContainer;
      offset = range.startOffset;
    }
  } else {
    const position = doc.caretPositionFromPoint?.(event.clientX, event.clientY);
    if (position) {
      node = position.offsetNode;
      offset = position.offset;
    }
  }
  if (!node || node.nodeType !== Node.TEXT_NODE || !root.contains(node)) return null;
  const at = plainTextOffset(root, node, offset);
  return { start: at, end: at };
}

/**
 * Opens a book page's line (a cover's, a chapter opener's) with the caret
 * where the click that opened it landed (`caretFromClick`), or at its end,
 * never at its start: words that print are the cook's to add to, not a hint
 * to type over. The "+" menu's select-all (PrintDeck `openAddedLine`) runs
 * after this and still wins for a line it just put back.
 */
function placeOpenedCaret(field: HTMLTextAreaElement, pending: { current: CaretRange | null }) {
  const range = pending.current;
  pending.current = null;
  const end = field.value.length;
  field.setSelectionRange(Math.min(range?.start ?? end, end), Math.min(range?.end ?? end, end));
}

/** A face's lines grouped by section, where a face that picks up in the middle
    of a section carries on under the heading the face before it printed: its
    first group has no heading of its own. A section that starts on this face
    keeps its heading. Printing it again on a card's back read as the heading
    twice (Amelia, 2026-12-11); a cook who wants it there can type it in. */
/** Each chunk's section id, as one array that stays the same while the pattern does. */
function useSectionPattern(chunks: ReadonlyArray<{ groupId: number }>): number[] {
  const pattern = chunks.map((chunk) => chunk.groupId).join(",");
  return useMemo(() => (pattern ? pattern.split(",").map(Number) : []), [pattern]);
}

function faceSectionGroups<T extends { section?: string }>(lines: T[], all: readonly T[] | undefined) {
  const groups = sectionGroups(lines);
  const first = groups[0];
  const at = first?.title && all ? all.indexOf(first.items[0]) : -1;
  if (at <= 0 || (all![at - 1]?.section?.trim() || undefined) !== first.title) return groups;
  return [{ ...first, title: undefined }, ...groups.slice(1)];
}

export const RecipeCardFace = memo(function RecipeCardFace({
  recipe,
  ingredients,
  instructions,
  tail,
  side,
  showHeader,
  layout,
  hasBackFace,
  previewHidden = false,
  blank = false,
  showImage = false,
  photoAbove = false,
  photoOnFacingPage = false,
  showSourceUrl = false,
  showDescription = true,
  continued = false,
  contentScale,
  titleFit,
  inlineEdit,
  template,
  showDecoration = true,
  recipeIndex = 0,
  cookbookMode = false,
  showEmptyFields = false,
}: {
  recipe: Recipe;
  ingredients: Recipe["ingredients"];
  instructions: Recipe["instructions"];
  /** What prints after the steps on this face (`RecipeFace.tail`): keys of
      the note's pieces (lib/recipeFields.ts `notePieces`). */
  tail?: string[];
  side: "front" | "back";
  showHeader: boolean;
  layout: CardSectionLayout;
  hasBackFace: boolean;
  previewHidden?: boolean;
  blank?: boolean;
  showImage?: boolean;
  /** A cookbook page's photo goes across the top of the page, full width,
      instead of beside the title (`ProjectMeta.photoAbove`). */
  photoAbove?: boolean;
  /** This recipe's photo fills its own facing page (cookbook image-spread), so
      the card must NOT offer an in-card "Add photo" — the photo (and its
      "Change photo" control) live on the image page. */
  photoOnFacingPage?: boolean;
  showSourceUrl?: boolean;
  /** Include the WEBSITE's blurb in the note. The cook's own words show
      either way — see lib/recipeNote.ts. Defaults on, which is how every book
      saved before the checkbox existed reads. */
  showDescription?: boolean;
  continued?: boolean;
  /** Shrink-to-fit factor for this face's content — see `RecipeFace.contentScale`. */
  contentScale?: number;
  /** The title's shrink-to-fit factor — see `RecipeFace.titleFit`. */
  titleFit?: number;
  inlineEdit?: RecipeCardInlineEdit;
  template?: RecipePrintTemplate;
  /** See `TemplateDecoration` — false on surfaces that never show it. */
  showDecoration?: boolean;
  /** The recipe's place in the list (its queue index), for a decoration that
      takes turns by recipe, as Supper's utensil does. */
  recipeIndex?: number;
  /** Cookbook mode: the source link moves up under the title's meta line (so it
      doesn't compete with the page-number folio), and the "Printed with
      RecipePrinter" footer is dropped entirely — even on free templates. */
  cookbookMode?: boolean;
  /** Reveal the fields this recipe does NOT have yet -- an empty ingredient
      list, a missing cook time, no source link. They occupy zero height when
      absent, so unlike text that is already here they cannot be clicked into
      existence; this is the one job that still needs a mode behind it. */
  showEmptyFields?: boolean;
}) {
  const el = useElements();
  const photoFocus = usePhotoFocus();
  const themeArt = useThemeArt();
  const fieldSwitches = useFieldSwitches();
  // The book's own section headings, under any the recipe has (lib/recipeHeadings.ts).
  const bookHeadings = useBookHeadings();
  // And its printed words, "on back", "continued", "Serves" (lib/recipeHeadings.ts).
  const bookWords = useBookWords();
  // "(continued)", "(on back)", "(next page)": off for the whole book when
  // the cook switches them off. A removed heading then leaves nothing.
  const sayContinued = extraPrinted(fieldSwitches, "continued");
  // A quiet book's recipe pages wear only the theme's edge, softened, on every
  // page, the way an older book's continued pages already do (lib/bookTheme).
  const quietTheme = useQuietTheme() && Boolean(cookbookMode);
  const edgeOnly = Boolean(cookbookMode) && (continued || quietTheme);
  const source = sourceLabel(recipe);
  // "Printed from recipeprinter.com" (lib/promoCredit.tsx): on the back of a
  // card whose link shows and that has a back, so it stays clear of the link;
  // otherwise on the front, in the footer. Never in a book.
  const promoCredit = usePromoCredit();
  const promoOnBack = showSourceUrl && Boolean(source) && hasBackFace;
  const promoHere = promoCredit && !cookbookMode && !blank && (promoOnBack ? continued : !continued);
  const promoLine = promoHere ? <span className="recipe-card__promo">{PROMO_CREDIT_TEXT}</span> : null;
  // Cook time and servings the book has switched off (lib/recipeFields.ts)
  // read as missing everywhere on the card, the cookbook facts included.
  const timeOn = fieldShown(fieldSwitches, "time", cookbookMode);
  const servesOn = fieldShown(fieldSwitches, "servings", cookbookMode);
  const ovenOn = fieldShown(fieldSwitches, "oven", cookbookMode);
  const factsRecipe: Recipe =
    timeOn && servesOn && ovenOn
      ? recipe
      : {
          ...recipe,
          ...(timeOn ? {} : { totalTime: undefined, cookTime: undefined, prepTime: undefined }),
          ...(servesOn ? {} : { servings: undefined, yield: undefined }),
          ...(ovenOn ? {} : { ovenTemp: undefined }),
        };
  const meta = metaParts(factsRecipe, bookWords);
  // "This text can be clicked and typed into." True for the active card at all
  // times now -- see `activeInlineEdit`.
  const canEdit = Boolean(inlineEdit);
  // "Show me what isn't here yet." Only ever true while the reveal is on.
  const showEmpty = canEdit && showEmptyFields;
  // A card's time has no label, so a write-in one (a space) shows nothing.
  const metaTime = factTime(factsRecipe).trim();
  const metaServes = factsRecipe.servings ?? factsRecipe.yield;
  // The card's meta line while it is being edited: what is there, and a field
  // while one is open. A line with nothing in it is not drawn at all, not even
  // as a prompt: the card on screen is the card that prints, laid out by the
  // measurer, and a prompt taking room here pushed a full 4x6 card's last
  // lines under its footer. Empty lines are added from the page toolbar's
  // "+" menu instead (`addField`).
  const metaTimeShown = timeOn && (Boolean(metaTime) || editingNow({ kind: "cookTime" }));
  const metaServesShown = servesOn && (Boolean(metaServes) || editingNow({ kind: "servings" }));
  const metaOven = factOven(factsRecipe);
  const metaOvenShown = ovenOn && (Boolean(metaOven) || editingNow({ kind: "ovenTemp" }));
  // Contributor, Source and Category with something in them (or open to type
  // in), and those of them the book prints on the time and servings' line.
  const bylineFacts = bylineFields(fieldSwitches, cookbookMode).filter(
    (field) => fieldValue(recipe, field) || editingNow({ kind: "field", field }),
  );
  const sameLineFacts = bylineFacts.filter((field) => onSameLine(fieldSwitches, field));
  // A recipe with no ingredients at all still gets a slot (an "Add ingredient"
  // prompt) so there is somewhere to start — otherwise an empty recipe could
  // never get past its first field.
  // An empty list ("Ingredients" on a packing list) is started from the "+"
  // menu, which opens a first row; until then it takes no room. Only the old
  // reveal still draws its empty slot.
  const showEmptyIngredients = showEmpty && recipe.ingredients.length === 0;
  const showEmptyInstructions = showEmpty && recipe.instructions.length === 0;
  const hasIngredientsSection = ingredients.length > 0 || showEmptyIngredients;
  const hasInstructionsSection = instructions.length > 0 || showEmptyInstructions;
  const ingredientsOnly = hasIngredientsSection && !hasInstructionsSection;
  const methodOnly = hasInstructionsSection && !hasIngredientsSection;
  const stackedLayout = layout === "stacked";
  const ingredientGroups = faceSectionGroups(ingredients, recipe.ingredients);
  // A back or continued face only continues the steps if some were printed
  // before it. When the whole method moved to this face (it did not fit under
  // the ingredients), it starts here, and "Steps continued" would announce a
  // start the cook never saw.
  const firstStepHere = instructions[0];
  const firstStep = recipe.instructions?.[0];
  const stepsBeganEarlier = Boolean(
    firstStepHere &&
      firstStep &&
      !(firstStepHere === firstStep || (firstStepHere.step === firstStep.step && firstStepHere.text === firstStep.text)),
  );
  const instructionGroups = faceSectionGroups(instructions, recipe.instructions);
  const lastStep = recipe.instructions?.[recipe.instructions.length - 1];
  const lastStepHere = Boolean(lastStep && instructions[instructions.length - 1] === lastStep);
  const ingredientsWide = ingredientsOnly || stackedLayout;
  const methodWide = methodOnly || stackedLayout;
  // Chunks are the placeable units for the two-column split below: a group's
  // title glued to its first item (so it's never stranded alone at the foot
  // of a column), every other item on its own. See `useWideColumns` for why
  // this replaced CSS `column-count`/`column-fill: balance` — that's
  // unreliable specifically on iOS's print rendering path.
  const ingredientChunks = useMemo(
    () => buildColumnChunks(ingredientGroups, (item) => recipe.ingredients.indexOf(item)),
    [ingredientGroups, recipe.ingredients],
  );
  const instructionChunks = useMemo(
    () => buildColumnChunks(instructionGroups, (item) => recipe.instructions.indexOf(item)),
    [instructionGroups, recipe.instructions],
  );
  // A short list stays one column down the left (MIN_INGREDIENTS_FOR_COLUMNS).
  // Each chunk's section, so the split keeps sections together. Keyed on the
  // pattern, not the chunks: those are rebuilt every render, and a new array
  // each time would re-measure the columns on every render.
  const ingredientSections = useSectionPattern(ingredientChunks);
  const instructionSections = useSectionPattern(instructionChunks);
  const ingredientColumns = useWideColumns(
    ingredientsWide && ingredients.length >= MIN_INGREDIENTS_FOR_COLUMNS,
    ingredientChunks.length,
    ingredients,
    ingredientSections,
  );
  const methodColumns = useWideColumns(methodWide, instructionChunks.length, instructions, instructionSections);
  // The photo only rides along on the front face (where the header lives). If
  // the source image 404s or is hotlink-blocked we drop it rather than print a
  // broken-image box.
  const hasImage = Boolean(recipe.image);
  const showPhoto = showHeader && showImage && hasImage;
  // Measured for the photo dialog, which says when it may print blurry.
  const [photoRef] = usePrintResolution("in-page");
  // The photo itself, drawn beside the title or across the top of the page
  // (`photoAbove`): one element either way, so it is measured as it prints.
  const photo = showPhoto ? (
    <span className={`recipe-card__photo ${canEdit ? "recipe-card__photo--editable" : ""}`}>
      {/* No referrer on any recipe photo: sites with hotlink protection
          (Cloudflare/BigScoots and friends) serve the image to a request with
          no Referer but redirect one from our origin to a blocked placeholder. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={photoRef}
        referrerPolicy="no-referrer"
        className="recipe-card__photo-img"
        src={recipe.image}
        alt={recipe.title ? `Photo of ${recipe.title}` : "Recipe photo"}
        loading="lazy"
        decoding="async"
        {...photoFocus("photo", recipe.image)}
      />
      <span className="photo-unavailable-message">Photo unavailable</span>
      {/* Diner frames the photo in a dashed sky-blue box — see
          `.recipe-card__diner-box` in print.css. */}
      {template === "diner" && (
        <svg className="recipe-card__diner-box" aria-hidden focusable="false">
          <rect />
        </svg>
      )}
    </span>
  ) : null;
  // There is no in-card photo affordance any more, in either mode. The page
  // toolbar carries ONE photo button, permanently, for every recipe and chapter
  // opener — so a photo is added, replaced and placed from the same control
  // whether or not the recipe already has one, and the card itself stays a card.
  // It is emphatically not part of the empty-field reveal: the button is always
  // there, so there is no empty slot for the reveal to fill.

  // Shrink-to-fit for content pagination can't rescue (see
  // `RecipeFace.contentScale`). Laid out at `1 / scale` of the normal width and
  // then scaled back down, so text re-wraps at the wider measure and lands at
  // the same visual width — a plain `transform` alone would just shrink the
  // block and leave a gap down the side. Deliberately a transform on the whole
  // content block rather than a smaller font-size: the type scale lives in
  // print.css custom properties that every template overrides, so scaling one
  // number here would silently desynchronise from a template's own sizing.
  const shrinkStyle: CSSProperties | undefined =
    contentScale && contentScale < 1
      ? {
          transform: `scale(${contentScale})`,
          transformOrigin: "top left",
          width: `${100 / contentScale}%`,
        }
      : undefined;

  // A focused page's fields are all live at once (see `toggleShowEmptyFields`
  // in lib/useRecipeInlineEditor.ts for the reveal that goes with them) —
  // there's no separate select-then-edit step, so this only needs to tell the
  // currently-focused field apart from the rest (to know whether to show the
  // shared draft value or the field's live committed value).
  function sameTarget(a: RecipeCardEditTarget | null | undefined, b: RecipeCardEditTarget): boolean {
    if (!a || a.kind !== b.kind) return false;
    if (a.kind === "ingredient" && b.kind === "ingredient") return a.index === b.index;
    if (a.kind === "step" && b.kind === "step") return a.index === b.index;
    if (a.kind === "ingredientSection" && b.kind === "ingredientSection") return a.index === b.index;
    if (a.kind === "instructionSection" && b.kind === "instructionSection") return a.index === b.index;
    if (a.kind === "noteLine" && b.kind === "noteLine") return a.index === b.index;
    if (a.kind === "noteSection" && b.kind === "noteSection") return a.index === b.index;
    if (a.kind === "field" && b.kind === "field") return a.field === b.field;
    if (a.kind === "label" && b.kind === "label") return a.label === b.label;
    return true;
  }

  /**
   * Where the caret should land in the field that is about to mount.
   *
   * A field now appears in response to the click that asks for it, so the
   * click itself can't place a caret in it — it lands at offset 0, and typing
   * after clicking the middle of "2 cups flour" would insert at the front.
   * So the offset is read off the text WHILE IT IS STILL TEXT, and applied
   * once the field exists (see `focusIfEditing`).
   *
   * A range rather than a point, because the click that opens a field can be
   * the end of a drag. The text you selected was still text when you selected
   * it; swapping it for a field threw the selection away and left a caret, so
   * you had to select it all over again in the field.
   */
  const pendingCaret = useRef<{ target: RecipeCardEditTarget; range: CaretRange | null } | null>(null);

  function startEdit(target: RecipeCardEditTarget, value: string, event?: ReactMouseEvent) {
    pendingCaret.current = { target, range: event ? caretFromClick(event) : null };
    inlineEdit?.onFocusTarget(target, value);
  }

  function commitEdit() {
    inlineEdit?.onCommit();
  }

  /**
   * Enter in the middle of a line: the text after the caret becomes the line
   * below, opened with the caret at its START, as in any text editor. Left
   * to itself the new field puts the caret at its end, so typing after a
   * split went after the words just moved down (2026-12-08,
   * components/splitLineCaret.test.tsx). The new line is the next one of the
   * same kind, so its caret is waiting for it, keyed to it, when it mounts.
   */
  function splitLine(target: RecipeCardEditTarget, before: string, after: string) {
    if (target.kind === "ingredient" || target.kind === "step" || target.kind === "noteLine") {
      pendingCaret.current = { target: { kind: target.kind, index: target.index + 1 }, range: { start: 0, end: 0 } };
    }
    inlineEdit?.onSplitLine(target, before, after);
  }

  /** This field is open in the editor right now. */
  function editingNow(target: RecipeCardEditTarget): boolean {
    return Boolean(canEdit && inlineEdit && sameTarget(inlineEdit.editingTarget, target));
  }

  /** The caret (or selection) the opening click computed for this field.
      `InlineRichField` focuses and places its own caret, so unlike
      `focusIfEditing` there is no element here to hand it to.
      Read, not consumed: this runs during render, and a render can happen
      twice (dev's StrictMode does it every time) before the field mounts and
      reads its prop. Clearing it here handed the mounted field nothing. It is
      keyed to the field it was taken for instead, so a line made by a split
      never picks up the click that opened the line before it. */
  function takePendingCaret(target: RecipeCardEditTarget): CaretRange | null {
    const pending = pendingCaret.current;
    return pending && sameTarget(pending.target, target) ? pending.range : null;
  }

  function renderCookbookDescription() {
    if (!cookbookMode || !showHeader) return null;
    // "+" opening the description on its own while it still prints with the
    // note: it opens here, where it is, and the note joins it again after.
    if (editingNow({ kind: "field", field: "description" })) {
      return renderFieldParagraph("description", "recipe-card__headnote");
    }
    const target: RecipeCardEditTarget = { kind: "description" };
    // A field only while it is the one being edited. A note runs to several
    // lines more often than anything else on the card, and `rows` counts hard
    // newlines rather than wrapped ones — a permanently-mounted textarea would
    // print the first line and hide the rest behind `overflow: hidden`.
    if (canEdit && inlineEdit && sameTarget(inlineEdit.editingTarget, target)) {
      return (
        <InlineRichField
          elementProps={el("notes")}
          className={`recipe-card__inline-textarea recipe-card__headnote recipe-card__inline-rich${composeNote(recipe.description, recipe.note, showDescription) ? "" : " recipe-card__inline-input--new"}`}
          ariaLabel="Recipe notes"
          value={inlineEdit.value}
          caret={takePendingCaret(target)}
          onCommit={(next) => inlineEdit.onCommit(next)}
          onCancel={() => inlineEdit.onCancel()}
        />
      );
    }
    // The website's blurb and the cook's own words, stacked — the settings
    // checkbox decides whether the first half is in. Composed here rather than
    // stored joined so unticking the box cannot take anything away that the
    // cook wrote (see lib/recipeNote.ts).
    const noteText = composeNote(recipe.description, recipe.note, showDescription);
    if (noteText) {
      return (
        <p
          {...el("notes")}
          className={`recipe-card__headnote ${canEdit ? "recipe-card__headnote--editable" : ""}`}
          onClick={canEdit ? (event) => startEdit(target, noteText, event) : undefined}
        >
          {/* One paragraph here, so a note's section titles print as its
              plain lines (lib/noteLines.ts). */}
          <RichText text={noteAsParagraph(noteText)} />
        </p>
      );
    }
    // Nothing written: nothing drawn (see the meta line). The "+" menu adds one.
    return null;
  }

  /**
   * The words before a fact's value ("Serves", "Source"...), the recipe's own
   * (lib/recipeHeadings.ts `recipeLabel`). On the card being edited a click on
   * them edits them, apart from the value: renamed ("Makes"), or emptied to
   * leave the value alone. A removed label draws nothing, not even a gap, and
   * comes back from "+".
   *
   * A label is its own part (`element`) for the text bar, apart from its value:
   * sizing "Contributor" left the name alone only once they were two parts
   * (Amelia, 2026-12-15; lib/recipeCardLabelSizes.test.tsx).
   */
  function factLabel(kind: RecipeLabelKind, className: string, element: "facts-labels" | "byline-labels") {
    const target: RecipeCardEditTarget = { kind: "label", label: kind };
    const text = recipeLabel(recipe, kind, bookWords);
    if (canEdit && inlineEdit && sameTarget(inlineEdit.editingTarget, target)) {
      return (
        <input
          {...el(element)}
          ref={focusIfEditing(target)}
          className={`recipe-card__inline-input ${className} recipe-card__label-field`}
          dir="auto"
          value={inlineEdit.value}
          placeholder="No label"
          aria-label={`${DEFAULT_RECIPE_LABELS[kind]} label`}
          onChange={(event) => inlineEdit.onValueChange(event.target.value)}
          onBlur={commitEdit}
          onKeyDown={handleEditKeyDown}
        />
      );
    }
    if (!text) return null;
    const editable = canEdit && inlineEdit;
    return (
      <span
        {...el(element)}
        className={`${className}${editable ? " recipe-card__label-editable" : ""}`}
        onClick={editable ? () => startEdit(target, text) : undefined}
      >
        {text}
      </span>
    );
  }

  function renderCookbookFacts() {
    if (!cookbookMode) return null;
    // A label while the card is being edited, so its label text hands the
    // click to the value field inside it.
    // A value that is only a space prints its label alone (`WRITE_IN`).
    const time = factTime(factsRecipe);
    const servings = factsRecipe.servings ?? factsRecipe.yield;
    // A fact with nothing in it is not drawn (see the meta line), except as
    // its field while the "+" menu has it open: the same field as editing
    // one that's there, only empty, not the boxed prompt other added lines
    // open as.
    const timeOpen = timeOn && editingNow({ kind: "cookTime" });
    const servingsOpen = servesOn && editingNow({ kind: "servings" });
    const oven = factOven(factsRecipe);
    const ovenOpen = ovenOn && editingNow({ kind: "ovenTemp" });
    if (!time && !timeOpen && !servings && !servingsOpen && !oven && !ovenOpen && sameLineFacts.length === 0) return null;

    return (
      <div className="recipe-card__facts" aria-label="Recipe details">
        {(time || timeOpen) && (
          // On the card being edited the label and the value are each their
          // own target (Amelia, 2026-11-21): "Cook time" renames or goes, the
          // value is the time.
          <span
            className={`recipe-card__fact ${canEdit && inlineEdit ? "recipe-card__fact--editable" : ""}`}
            data-reveal-only={time ? undefined : "true"}
          >
            {factLabel("time", "recipe-card__fact-label", "facts-labels")}
            {canEdit && inlineEdit ? (
              <input
                {...el("facts-values")}
                ref={focusIfEditing({ kind: "cookTime" })}
                className="recipe-card__inline-input recipe-card__fact-value"
                dir="auto"
                value={
                  sameTarget(inlineEdit.editingTarget, { kind: "cookTime" })
                    ? inlineEdit.value
                    : time
                }
                placeholder="Add time"
                aria-label="Cook time"
                onFocus={() =>
                  startEdit(
                    { kind: "cookTime" },
                    recipe.totalTime || recipe.cookTime || recipe.prepTime || "",
                  )
                }
                onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                onBlur={commitEdit}
                onKeyDown={handleEditKeyDown}
              />
            ) : (
              <strong {...el("facts-values")} {...writeIn(time)} className="recipe-card__fact-value">{time}</strong>
            )}
          </span>
        )}
        {(servings || servingsOpen) && (
          <span
            className={`recipe-card__fact ${canEdit && inlineEdit ? "recipe-card__fact--editable" : ""}`}
            data-reveal-only={servings ? undefined : "true"}
          >
            {factLabel("servings", "recipe-card__fact-label", "facts-labels")}
            {canEdit && inlineEdit ? (
              <input
                {...el("facts-values")}
                ref={focusIfEditing({ kind: "servings" })}
                className="recipe-card__inline-input recipe-card__fact-value"
                dir="auto"
                value={
                  sameTarget(inlineEdit.editingTarget, { kind: "servings" })
                    ? inlineEdit.value
                    : servings
                      ? String(servings)
                      : ""
                }
                placeholder="Add count"
                aria-label="Servings"
                onFocus={() =>
                  startEdit(
                    { kind: "servings" },
                    recipe.servings === undefined ? "" : String(recipe.servings),
                  )
                }
                onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                onBlur={commitEdit}
                onKeyDown={handleEditKeyDown}
              />
            ) : (
              <strong {...el("facts-values")} {...writeIn(servings)} className="recipe-card__fact-value">{String(servings)}</strong>
            )}
          </span>
        )}
        {(oven || ovenOpen) && (
          <span
            className={`recipe-card__fact ${canEdit && inlineEdit ? "recipe-card__fact--editable" : ""}`}
            data-reveal-only={oven ? undefined : "true"}
          >
            {factLabel("oven", "recipe-card__fact-label", "facts-labels")}
            {canEdit && inlineEdit ? (
              <input
                {...el("facts-values")}
                ref={focusIfEditing({ kind: "ovenTemp" })}
                className="recipe-card__inline-input recipe-card__fact-value"
                dir="auto"
                value={sameTarget(inlineEdit.editingTarget, { kind: "ovenTemp" }) ? inlineEdit.value : oven}
                placeholder="Add temperature"
                aria-label="Oven temperature"
                onFocus={() => startEdit({ kind: "ovenTemp" }, recipe.ovenTemp ?? "")}
                onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                onBlur={commitEdit}
                onKeyDown={handleEditKeyDown}
              />
            ) : (
              <strong {...el("facts-values")} {...writeIn(oven)} className="recipe-card__fact-value">{oven}</strong>
            )}
          </span>
        )}
        {sameLineFacts.map((field) => renderBylineFact(field, "facts"))}
      </div>
    );
  }

  /**
   * Description or Notes as a field of its own: the paragraph a cookbook's
   * headnote is, holding one of its two halves. Clicked into like the
   * headnote; nothing drawn when empty, unless "+" has it open.
   */
  function renderFieldParagraph(field: "description" | "note", className: string) {
    const target: RecipeCardEditTarget = { kind: "field", field };
    // The book's "website description" box still leaves the blurb out where
    // the theme hasn't been told otherwise; a cook who switched Description on
    // asked for it.
    const value =
      field === "description" && !showDescription && fieldSwitches?.description === undefined
        ? ""
        : fieldValue(recipe, field);
    if (canEdit && inlineEdit && sameTarget(inlineEdit.editingTarget, target)) {
      return (
        <InlineRichField
          elementProps={el(field)}
          className={`recipe-card__inline-textarea ${className} recipe-card__inline-rich${value ? "" : " recipe-card__inline-input--new"}`}
          ariaLabel={RECIPE_FIELDS[field].name}
          value={inlineEdit.value}
          caret={takePendingCaret(target)}
          onCommit={(next) => inlineEdit.onCommit(next)}
          onCancel={() => inlineEdit.onCancel()}
        />
      );
    }
    if (!value) return null;
    return (
      <p
        {...el(field)}
        className={`${className} ${canEdit ? "recipe-card__headnote--editable" : ""}`}
        onClick={canEdit ? (event) => startEdit(target, value, event) : undefined}
      >
        <RichText text={value} />
      </p>
    );
  }

  /** Contributor, Source and Category, one labelled fact each, the way a
      cookbook's cook time and servings are. Words until clicked, then a field
      only while it is the one being typed in, as the title is: a name runs
      long, and a single-line input cannot wrap, so a long Source ran on
      behind the photo (a customer, 2026-12-07;
      e2e/byline-beside-photo.spec.ts). */
  function renderByline() {
    const facts = bylineFacts.filter((field) => !onSameLine(fieldSwitches, field));
    if (facts.length === 0) return null;
    return (
      <div className="recipe-card__facts recipe-card__byline">
        {facts.map((field) => renderBylineFact(field, "byline"))}
      </div>
    );
  }

  /** A value left as a space (`WRITE_IN`): its label prints alone, and the
      blank keeps room to click into and to write in by hand. */
  function writeIn(value: unknown) {
    return isWriteIn(value) ? { "data-write-in": "" } : {};
  }

  /**
   * One of Contributor, Source and Category: on the byline's own line, or on
   * the same line as the time and servings (`onSameLine`, Amelia 2026-12-15),
   * where it takes that line's look and size: a cookbook's facts row, or a
   * card's meta line ("45 min · Serves 8 · Contributor Grandma Jo"). Either
   * way the line wraps, so a fact with no room beside the time drops under it.
   */
  function renderBylineFact(field: BylineField, on: "byline" | "facts" | "meta") {
    const target: RecipeCardEditTarget = { kind: "field", field };
    const value = fieldValue(recipe, field);
    const labels = on === "byline" ? "byline-labels" : "facts-labels";
    const values = on === "byline" ? "byline-values" : "facts-values";
    const meta = on === "meta";
    const editing = Boolean(inlineEdit && editingNow(target));
    const valueNode =
      inlineEdit && editing ? (
        <textarea
          {...el(values)}
          ref={focusIfEditing(target)}
          className={`recipe-card__inline-textarea ${meta ? "recipe-card__inline-input--meta" : "recipe-card__fact-value"}`}
          rows={1}
          dir="auto"
          value={inlineEdit.value}
          placeholder={`Add ${RECIPE_FIELDS[field].name.toLowerCase()}`}
          aria-label={RECIPE_FIELDS[field].name}
          onChange={(event) => inlineEdit.onValueChange(event.target.value)}
          onBlur={commitEdit}
          onKeyDown={handleEditKeyDown}
        />
      ) : meta ? (
        <span {...el(values)} {...writeIn(value)} onClick={canEdit ? (event) => startEdit(target, value, event) : undefined}>
          {value}
        </span>
      ) : (
        <strong
          {...el(values)}
          {...writeIn(value)}
          className="recipe-card__fact-value"
          onClick={canEdit ? (event) => startEdit(target, value, event) : undefined}
        >
          {value}
        </strong>
      );
    if (meta) {
      const labelShown = recipeLabel(recipe, field, bookWords) || editingNow({ kind: "label", label: field });
      return (
        <bdi key={field} className="recipe-card__meta-serves recipe-card__fact--byline">
          {canEdit && inlineEdit
            ? factLabel(field, "recipe-card__inline-input--meta recipe-card__meta-label", "facts-labels")
            : recipeLabel(recipe, field, bookWords) && <span {...el(labels)}>{recipeLabel(recipe, field, bookWords)}</span>}
          {labelShown ? " " : null}
          {valueNode}
        </bdi>
      );
    }
    return (
      <span
        key={field}
        className={`recipe-card__fact recipe-card__fact--byline ${canEdit && inlineEdit ? "recipe-card__fact--editable" : ""}`}
      >
        {factLabel(field, "recipe-card__fact-label", labels)}
        {valueNode}
      </span>
    );
  }

  /**
   * What prints after the steps on this face: the pieces of the note the page
   * split put here (`RecipeFace.tail`), read back as its lines, under "Notes"
   * on the face that has its first piece. Each piece is its own element, so
   * the measurer can move it on alone and a long note runs over as many pages
   * as it needs.
   *
   * The lines are the note's as steps are the method's (lib/noteLines.ts):
   * clicking one opens that line alone, Enter starts the next, and a line can
   * be a section title. The open line is drawn on the face that has its
   * first piece, and its pieces on later faces step aside. A blank line just
   * made has no pieces yet, so it opens after the line before it (or before
   * the line after it). A note just opened from nothing opens on the face the
   * page split gave its blank line (`OPEN_NOTE_KEY`): the front when it has
   * room, else the face after it, never under a full front's footer.
   */
  function renderTail() {
    const here = new Set(tail ?? []);
    const lines = noteLines(recipe.note);
    const allPieces = notePieces(recipe.note ?? "");
    const target = inlineEdit?.editingTarget;
    const editing =
      canEdit && inlineEdit && target && (target.kind === "noteLine" || target.kind === "noteSection") ? target : null;
    const opening = allPieces.length === 0 && tailFields(recipe, fieldSwitches, cookbookMode)[0] === OPEN_NOTE_KEY;
    const hostsLine = (line: number): boolean => {
      if (opening) return here.has(OPEN_NOTE_KEY);
      const own = allPieces.filter((piece) => piece.paragraph === line);
      if (own.length > 0) return here.has(own[0].key);
      const before = allPieces.filter((piece) => piece.paragraph < line).pop();
      if (before) return here.has(before.key);
      const after = allPieces.find((piece) => piece.paragraph > line);
      if (after) return here.has(after.key);
      return showHeader;
    };
    const editHere = editing ? hostsLine(editing.index) : false;
    const first = allPieces[0];
    const startsHere =
      here.has(OPEN_NOTE_KEY) ||
      (first !== undefined && here.has(first.key) && !(editing && editing.index === first.paragraph && !editHere)) ||
      (editHere && (first === undefined || editing!.index <= first.paragraph));
    // "Notes" where they start; "Notes (continued)" on a face they carry on to,
    // as the steps say where they pick up again.
    // Renamed or removed on the card like Ingredients and Steps.
    const label = sectionLabel(
      "notesHeading",
      !startsHere && sayContinued ? (
        <span className="recipe-card__continued-inline" lang={cardWords.lang}>
          {cardWords.note(cardWords.continued)}
        </span>
      ) : null,
      null,
    );

    // This face's lines, in order: the pieces it was given, grouped by the
    // line they're part of, and the line being typed in where it belongs.
    const rows = new Map<number, typeof allPieces>();
    for (const piece of allPieces) {
      if (!here.has(piece.key) || (editing && piece.paragraph === editing.index)) continue;
      rows.set(piece.paragraph, [...(rows.get(piece.paragraph) ?? []), piece]);
    }
    if (editing && editHere) rows.set(editing.index, rows.get(editing.index) ?? []);
    const order = Array.from(rows.keys()).sort((a, b) => a - b);

    // Listed, each line of the note is an item. Its marker goes with its
    // first piece, so the rest of an item carried on to the next face sits
    // under it unmarked, and an item's number is its place in the whole note,
    // section titles not counted, so numbering carries on there instead of
    // starting again. The markers are the theme's own: a number is the steps'
    // number badge, beside the text the way a step's is, and a bullet is the
    // ingredients' bullet (print.css), so a card has one list design.
    const list = listStyle(recipe, "note");
    const listClass = `recipe-card__tail-text${list ? ` recipe-card__tail-text--list recipe-card__tail-text--${list}` : ""}`;
    // The blank line of a note just opened, where no one is typing in it (the
    // measurer, or the face that isn't the open one): its room is held, so the
    // page split places it as it places the open line, but nothing shows.
    if (rows.size === 0) {
      if (!here.has(OPEN_NOTE_KEY)) return null;
      return (
        <div className="recipe-card__tail" aria-hidden style={{ visibility: "hidden" }}>
          {label}
          <p className={listClass}>
            <span className="recipe-card__tail-item">{"\u00a0"}</span>
          </p>
        </div>
      );
    }
    const numberOf = (line: number) =>
      allPieces.find((piece) => piece.paragraph === line)?.number ??
      allPieces.filter((piece) => piece.paragraph < line && !piece.heading).reduce((n, piece) => Math.max(n, piece.number), 0) + 1;

    return (
      <div className="recipe-card__tail">
        {label}
        {order.map((line) => {
          const pieces = rows.get(line)!;
          const raw = lines[line] ?? "";
          const heading = editing && editing.index === line ? editing.kind === "noteSection" : isNoteHeading(raw);
          const lineTarget: RecipeCardEditTarget = { kind: heading ? "noteSection" : "noteLine", index: line };
          const open = editing !== null && editing.index === line;

          if (heading) {
            if (open) {
              return (
                <span key={`note-${line}`} {...el("note")} className="recipe-card__section-title-edit recipe-card__tail-heading-edit">
                  <textarea
                    ref={focusIfEditing(lineTarget)}
                    className="recipe-card__inline-textarea recipe-card__section-title recipe-card__tail-heading"
                    rows={1}
                    value={inlineEdit!.value}
                    aria-label="Notes section title"
                    onChange={(event) => inlineEdit!.onValueChange(event.target.value)}
                    onBlur={commitEdit}
                    onKeyDown={(event) => handleEditKeyDown(event, lineTarget)}
                  />
                </span>
              );
            }
            return (
              <h3
                key={`note-${line}`}
                {...el("note")}
                className={`recipe-card__section-title recipe-card__tail-heading recipe-card__tail-item${canEdit ? " recipe-card__section-title--editable" : ""}`}
                onClick={canEdit ? () => startEdit(lineTarget, noteLineText(raw)) : undefined}
              >
                <RichText text={pieces[0]?.text ?? noteLineText(raw)} />
              </h3>
            );
          }

          const marked = open || pieces[0]?.index === 0;
          const marker =
            list === "number" ? (
              // Carried over from the last face, the badge holds its place
              // unseen, so the text sits where the first face's does.
              <span
                className={`recipe-card__step-number recipe-card__tail-marker${marked ? "" : " recipe-card__tail-marker--held"}`}
                aria-hidden
              >
                {numberOf(line)}
              </span>
            ) : list === "bullet" && marked ? (
              <span className="recipe-card__tail-marker recipe-card__tail-marker--bullet" aria-hidden />
            ) : null;

          if (open) {
            const field = (
              <InlineRichField
                className="recipe-card__inline-textarea recipe-card__inline-textarea--line recipe-card__inline-rich"
                ariaLabel="Note"
                value={inlineEdit!.value}
                caret={takePendingCaret(lineTarget)}
                onCommit={(next) => inlineEdit!.onCommit(next)}
                onCancel={() => inlineEdit!.onCancel()}
                onSplit={(before, after) => splitLine(lineTarget, before, after)}
                softBreaks
              />
            );
            return (
              <div key={`note-${line}`} {...el("note")} className={listClass}>
                {marker}
                {list === "number" ? <span className="recipe-card__tail-body">{field}</span> : field}
              </div>
            );
          }

          const words = pieces.map((piece) => (
            <span key={piece.key} className="recipe-card__tail-item">
              <RichText text={softBreaksAsNewlines(piece.text)} />
            </span>
          ));
          return (
            <p
              key={`note-${line}`}
              {...el("note")}
              className={`${listClass} ${canEdit ? "recipe-card__headnote--editable" : ""}`}
              onClick={canEdit ? (event) => startEdit(lineTarget, raw, event) : undefined}
            >
              {marker}
              {list === "number" ? <span className="recipe-card__tail-body">{words}</span> : words}
            </p>
          );
        })}
      </div>
    );
  }

  function handleEditKeyDown(
    event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    target?: RecipeCardEditTarget,
  ) {
    if (event.key === "Escape") {
      event.preventDefault();
      inlineEdit?.onCancel();
      event.currentTarget.blur();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      // Ingredients/steps split at the cursor instead of committing the
      // whole field, so Enter behaves like it does in any text editor.
      if (inlineEdit && target && (target.kind === "ingredient" || target.kind === "step")) {
        const el = event.currentTarget;
        const cursor = el.selectionStart ?? el.value.length;
        splitLine(target, el.value.slice(0, cursor), el.value.slice(cursor));
        return;
      }
      // A notes section title is a line of its own, so Enter starts the line
      // under it, as it does at the end of any note.
      if (inlineEdit && target?.kind === "noteSection") {
        inlineEdit.onInsertNote(target.index + 1);
        return;
      }
      event.currentTarget.blur();
    }
  }

  // A freshly-inserted blank line has nothing for the user to have clicked
  // (it didn't exist a moment ago), so it never picks up real browser focus
  // on its own — this ref callback claims it once, the moment its element
  // mounts. `.focus()` on an already-focused element is a no-op, so reusing
  // this on every render (including while the user types) is safe.
  function focusIfEditing(target: RecipeCardEditTarget) {
    return (el: HTMLInputElement | HTMLTextAreaElement | null) => {
      if (el && inlineEdit && sameTarget(inlineEdit.editingTarget, target) && document.activeElement !== el) {
        el.focus();
        // Put the caret where the click was, or at the end when the browser
        // couldn't tell us — never at 0, which is the one place the person
        // was definitely not pointing.
        const pending = pendingCaret.current;
        const caret =
          (pending && sameTarget(pending.target, target) ? pending.range : null) ??
          { start: el.value.length, end: el.value.length };
        pendingCaret.current = null;
        try {
          el.setSelectionRange(caret.start, caret.end);
        } catch {
          // Some input types refuse setSelectionRange; focus alone is enough.
        }
      }
    };
  }

  function insertIngredientAt(index: number, section?: string) {
    inlineEdit?.onInsertIngredient(index, section);
  }

  function insertStepAt(index: number, section?: string) {
    inlineEdit?.onInsertStep(index, section);
  }

  // The between-row action appears only after its row has hover/focus. This
  // preserves exact insertion without making the whole gap a click target.
  function addLine(
    kind: "ingredient" | "step",
    index: number,
    variant: "between" | "empty" = "between",
    section?: string,
  ) {
    if (!canEdit || !inlineEdit) return null;
    const label = kind === "ingredient" ? "Add ingredient" : "Add step";
    return (
      <button
        type="button"
        className={`recipe-card__add-line no-print ${
          variant === "empty" ? "recipe-card__add-line--empty" : ""
        }`}
        aria-label={label}
        /**
         * `onMouseDown` with `preventDefault`, not `onClick`.
         *
         * A click blurs the field first, which commits the row being edited and
         * clears the editor's in-progress state — so the insert then ran against
         * whichever of those two updates React had applied, and the row above
         * came back duplicated. Holding focus removes the race entirely: the
         * insert reads the live edit, writes it, and puts the caret in the new
         * blank row itself.
         */
        onMouseDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (kind === "ingredient") insertIngredientAt(index, section);
          else insertStepAt(index, section);
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="recipe-card__add-line-text">{variant === "empty" ? `+ ${label}` : "+ Add below"}</span>
      </button>
    );
  }

  /**
   * The "Ingredients" / "Steps" label over a list, which the cook can rename
   * or remove on this recipe (see lib/recipeHeadings.ts).
   *
   * Removed, it takes no room at all, on the card and in the measurer that
   * paginates it (which draws this same face), so a removed heading's line
   * goes back to the list. The one thing that outlives it is `suffix`, the
   * "(continued on back)" note, because that still has to be said. While the
   * reveal is on it comes back as a muted copy of the default, and clicking
   * that opens the default in the field: keep it, or type something else.
   */
  // The card's own words ("Ingredients", "on back") in the recipe's
  // language, or ours with `lang="en"` when lib/recipeHeadings doesn't have
  // it.
  const cardWords = recipeCardWords(recipe.language, bookWords);

  // How the ingredients and steps are marked (lib/recipeLists.ts). Their
  // default is each list's own look in every theme, drawn as ever. Numbered
  // ingredients wear the theme's step number, and bulleted steps a dot in
  // that same place, so either stays the theme's. A list's number is its row
  // in the whole list, blank section rows not counted, so it keeps counting
  // on the next card or page.
  const ingredientStyle = listStyle(recipe, "ingredients");
  const stepStyle = listStyle(recipe, "steps");
  const ingredientNumber = (index: number) =>
    recipe.ingredients.slice(0, index + 1).filter((each) => !isEmptyRow(ingredientText(each))).length;
  const ingredientMarker = (index: number) =>
    ingredientStyle === "number" ? (
      <span className="recipe-card__step-number recipe-card__ingredient-number">{ingredientNumber(index)}</span>
    ) : null;
  const stepMarker = (number: number) =>
    stepStyle === "number" ? (
      <span className="recipe-card__step-number">{number}</span>
    ) : stepStyle === "bullet" ? (
      <span className="recipe-card__step-number recipe-card__step-number--bullet" aria-hidden />
    ) : null;

  /** A list's headings, its own "Ingredients" and the section headings in
      it, are an element of their own, sized apart from the lines: at the
      book's Text size until the cook gives them one (lib/pageLooks.tsx). */
  function headingsElement(kind: Exclude<RecipeHeadingKind, "notesHeading"> | "ingredientSection" | "instructionSection") {
    return kind === "ingredientsHeading" || kind === "ingredientSection" ? "ingredients-headings" : "steps-headings";
  }

  function sectionLabel(kind: RecipeHeadingKind, suffix: ReactNode, addButton: ReactNode) {
    const target: RecipeCardEditTarget = { kind };
    // Notes' heading has no size of its own, and stays the paragraph it has
    // always been, so the foot prints as before.
    const notes = kind === "notesHeading";
    const headings = notes ? {} : el(headingsElement(kind));
    const H2 = notes ? "p" : "h2";
    const heading = recipeHeading(recipe, kind, bookHeadings);
    // A removed heading brought back opens on the book's word, if it has one.
    const defaultHeading = bookHeadings?.[kind] ?? cardWords[kind];
    const defaultLang = bookHeadings?.[kind] ? undefined : cardWords.lang;
    // A cook's own heading (or the book's) is in whatever they typed, so it
    // inherits the recipe's language.
    const headingLang = headingIsDefault(recipe, kind, bookHeadings) ? defaultLang : undefined;
    if (canEdit && inlineEdit && sameTarget(inlineEdit.editingTarget, target)) {
      return (
        <H2 {...headings} className="recipe-card__label">
          <textarea
            ref={focusIfEditing(target)}
            className="recipe-card__inline-textarea recipe-card__label-input"
            rows={1}
            value={inlineEdit.value}
            aria-label={`${DEFAULT_RECIPE_HEADINGS[kind]} heading`}
            onChange={(event) => inlineEdit.onValueChange(event.target.value)}
            onBlur={commitEdit}
            onKeyDown={handleEditKeyDown}
          />
        </H2>
      );
    }
    if (!heading) {
      if (showEmpty && canEdit) {
        return (
          <H2
            {...headings}
            className="recipe-card__label recipe-card__label--empty"
            lang={defaultLang}
            onClick={() => startEdit(target, defaultHeading)}
          >
            <span className="recipe-card__label-inline">
              {defaultHeading}
              {suffix}
              {addButton}
            </span>
          </H2>
        );
      }
      return suffix ? (
        <H2 {...headings} className="recipe-card__label">
          <span className="recipe-card__label-inline">
            {suffix}
            {addButton}
          </span>
        </H2>
      ) : null;
    }
    return (
      <H2
        {...headings}
        className={`recipe-card__label ${canEdit ? "recipe-card__label--editable" : ""}`}
        lang={headingLang}
        onClick={canEdit ? () => startEdit(target, heading) : undefined}
      >
        <span className="recipe-card__label-inline">
          {heading}
          {suffix}
          {addButton}
        </span>
      </H2>
    );
  }

  function sectionTitle(
    kind: "ingredientSection" | "instructionSection",
    index: number,
    title: string,
  ) {
    const headings = el(headingsElement(kind));
    if (!canEdit || !inlineEdit) {
      return <h3 {...headings} className="recipe-card__section-title">{title}</h3>;
    }
    const target: RecipeCardEditTarget = { kind, index };
    const isEditingThis = sameTarget(inlineEdit.editingTarget, target);
    // Unlike ingredient/step lines (real fields the whole time edit mode is
    // on), this one only becomes a real <input> while it's the active field.
    // Mounting a permanent field here — even one whose box is pixel-
    // identical to the <h3> it replaces — is exactly the kind of structural
    // change `useWideColumns`' measurement re-runs on, so it's avoidable
    // churn to mount one for every idle title. Kept on-demand for that
    // reason, not because it would break the column split itself.
    if (!isEditingThis) {
      return (
        <h3
          {...headings}
          className="recipe-card__section-title recipe-card__section-title--editable"
          data-line-kind={kind}
          data-line-index={index}
          onClick={() => startEdit(target, title)}
        >
          {title}
          {addLine(kind === "ingredientSection" ? "ingredient" : "step", index, "between", title)}
        </h3>
      );
    }
    return (
      /* Still a heading being edited, and the toolbar's line-kind switch is
         what turns it back into a line — the conversion stays two-way, it just
         happens in the bar rather than in a control pinned over the card. */
      <span {...headings} className="recipe-card__section-title-edit">
        <textarea
          ref={focusIfEditing(target)}
          className="recipe-card__inline-textarea recipe-card__section-title"
          rows={1}
          value={inlineEdit.value}
          aria-label="Section title"
          onChange={(event) => inlineEdit.onValueChange(event.target.value)}
          onBlur={commitEdit}
          onKeyDown={handleEditKeyDown}
        />
      </span>
    );
  }

  /**
   * A blank row is how a section with nothing in it yet is stored (see
   * `promoteLineToSection`): the heading, then this. It draws nothing at all,
   * here, in the measurement probe and in print alike, so the section is just
   * its heading; the heading's own "+ Add below" fills it (`insertIngredientAt`
   * reuses the blank row rather than adding another).
   */
  function isEmptyRow(text: string): boolean {
    return !text.trim();
  }

  function renderIngredientItem(ing: Recipe["ingredients"][number], index: number): ReactNode {
    const target: RecipeCardEditTarget = { kind: "ingredient", index };
    const text = ingredientText(ing);
    const isEditingThis = inlineEdit && sameTarget(inlineEdit.editingTarget, target);
    if (isEmptyRow(text) && !isEditingThis) return null;
    const displayValue = isEditingThis ? inlineEdit!.value : text;
    // The click target is the <li>; the words are wrapped (`data-edit-text`,
    // a block, so it lays out exactly as the bare text did) so the hover ring
    // is drawn round what can be changed, not the bullet beside it. The
    // measurement probe wraps them the same way (`renderIngredientProbeItem`),
    // so it measures what prints.
    return (
      <li
        key={index}
        className={`recipe-card__editable-line ${canEdit ? "recipe-card__editable-line--editable" : ""}`}
        /* What a drag across several lines reads itself back from — see
           lib/lineSelection. Only the card being edited carries these, so a
           selection anywhere else on the page finds nothing to delete. */
        data-line-kind={canEdit ? "ingredient" : undefined}
        data-line-index={canEdit ? index : undefined}
        onClick={canEdit && !isEditingThis ? (event) => startEdit(target, text, event) : undefined}
      >
        {ingredientMarker(index)}
        {canEdit && inlineEdit && isEditingThis ? (
          <InlineRichField
            className="recipe-card__inline-textarea recipe-card__inline-textarea--line recipe-card__inline-rich"
            ariaLabel="Ingredient"
            value={displayValue}
            caret={takePendingCaret(target)}
            onCommit={(next) => inlineEdit.onCommit(next)}
            onCancel={() => inlineEdit.onCancel()}
            onSplit={(before, after) => splitLine(target, before, after)}
          />
        ) : (
          <span className="recipe-card__line-text" data-edit-text>
            <RichText text={text} />
          </span>
        )}
        {!isEditingThis && addLine("ingredient", index + 1)}
      </li>
    );
  }

  // View-mode-only rendering used solely for the hidden measurement probe
  // (see `useWideColumns`) — never a live textarea, so there's no risk of a
  // second ref/focus target fighting the real, visible one for the same
  // underlying item while it's actively being edited.
  function renderIngredientProbeItem(ing: Recipe["ingredients"][number]): ReactNode {
    if (isEmptyRow(ingredientText(ing))) return null;
    // The probe draws the REAL formatting, not the stripped text: bold is wider
    // than body, and that width is exactly what this is measuring.
    return (
      <li className="recipe-card__editable-line">
        {ingredientMarker(recipe.ingredients.indexOf(ing))}
        <span className="recipe-card__line-text">
          <RichText text={ingredientText(ing)} />
        </span>
      </li>
    );
  }

  function renderInstructionItem(step: Recipe["instructions"][number], index: number): ReactNode {
    const target: RecipeCardEditTarget = { kind: "step", index };
    const isEditingThis = inlineEdit && sameTarget(inlineEdit.editingTarget, target);
    if (isEmptyRow(step.text) && !isEditingThis) return null;
    const displayValue = isEditingThis ? inlineEdit!.value : step.text;
    // An empty section's blank row (`isEmptyRow`) is not a step, so it
    // takes no number: the steps after it count on from the one before.
    const emptyBefore = (recipe.instructions ?? []).slice(0, index).filter((each) => !each.text.trim()).length;
    return (
      <li
        key={`${step.step}-${step.text.slice(0, 24)}`}
        className={`recipe-card__editable-line ${canEdit ? "recipe-card__editable-line--editable" : ""}`}
        data-line-kind={canEdit ? "step" : undefined}
        data-line-index={canEdit ? index : undefined}
        onClick={canEdit && !isEditingThis ? (event) => startEdit(target, step.text, event) : undefined}
      >
        {stepMarker(step.step - emptyBefore)}
        {canEdit && inlineEdit && isEditingThis ? (
          <InlineRichField
            className="recipe-card__inline-textarea recipe-card__inline-textarea--line recipe-card__inline-rich"
            ariaLabel="Step"
            value={displayValue}
            caret={takePendingCaret(target)}
            onCommit={(next) => inlineEdit.onCommit(next)}
            onCancel={() => inlineEdit.onCancel()}
            onSplit={(before, after) => splitLine(target, before, after)}
          />
        ) : (
          <span data-edit-text>
            <RichText text={step.text} />
          </span>
        )}
        {!isEditingThis && addLine("step", index + 1)}
      </li>
    );
  }

  // See `renderIngredientProbeItem` — view-mode-only, measurement probe use only.
  function renderInstructionProbeItem(step: Recipe["instructions"][number]): ReactNode {
    if (isEmptyRow(step.text)) return null;
    return (
      <li className="recipe-card__editable-line">
        {stepMarker(step.step)}
        <span>
          <RichText text={step.text} />
        </span>
      </li>
    );
  }

  // Renders one column's slice of chunks (see `buildColumnChunks`), grouping
  // consecutive same-group chunks back into `.recipe-card__section-group`
  // wrappers. A group whose title-bearing chunk landed in the *other*
  // column renders here title-less — it's a continuation, not a new section.
  function renderChunkGroups<T>(
    chunks: ColumnChunk<T>[],
    renderItem: (item: T, index: number) => ReactNode,
    titleKind: "ingredientSection" | "instructionSection",
    ListTag: "ul" | "ol",
  ): ReactNode {
    const blocks: ReactNode[] = [];
    let openGroupId: number | null = null;
    let items: ReactNode[] = [];
    let title: string | undefined;
    let titleIndex = 0;

    function flush() {
      if (items.length === 0) return;
      blocks.push(
        <div className="recipe-card__section-group" key={`group-${openGroupId}`}>
          {title !== undefined && sectionTitle(titleKind, titleIndex, title)}
          <ListTag>{items}</ListTag>
        </div>,
      );
      items = [];
      title = undefined;
    }

    chunks.forEach((chunk) => {
      if (openGroupId !== null && chunk.groupId !== openGroupId) flush();
      openGroupId = chunk.groupId;
      if (chunk.groupTitle !== undefined) {
        title = chunk.groupTitle;
        titleIndex = chunk.index;
      }
      items.push(renderItem(chunk.item, chunk.index));
    });
    flush();

    return blocks;
  }

  // The footer's link is at the link's size (Source). The room kept
  // clear above the footer grows with it (see `--recipe-card-footer-reserve`
  // in print.css), so a bigger link never runs under the steps.
  const linkScale = el("source").style?.["--recipe-font-scale" as keyof CSSProperties];
  const cardStyle = {
    ...(titleFit && titleFit < 1 ? { "--recipe-title-fit": titleFit } : {}),
    ...(linkScale !== undefined ? { "--recipe-card-footer-link-scale": linkScale } : {}),
  } as CSSProperties;

  if (blank) {
    return (
      <article
        aria-hidden
        className="recipe-card recipe-card--back recipe-card--blank recipe-card--duplex-spacer"
        data-preview-hidden="true"
      />
    );
  }

  if (recipe.giftCard) {
    // A gift card: RecipePrinter's own design, the same on every theme, on
    // the card's cut lines and size.
    return (
      <article
        className={`recipe-card recipe-card--${side} recipe-card--gift`}
        data-preview-hidden={previewHidden ? "true" : undefined}
      >
        <GiftCardDesign face={recipe.giftCard} />
      </article>
    );
  }

  const tailBlock = renderTail();

  /** One part of the header, as the theme places it (lib/recipeFields.ts). */
  function renderHeaderPart(part: HeaderPart) {
    switch (part) {
      case "title":
        return (
          <>
            {/* A real field only while it IS the field being edited — the same
                on-demand swap `sectionTitle` makes, and for the same two
                reasons. A permanently-mounted textarea is structural churn
                `useWideColumns` re-measures on, and it has to PRINT: `rows` is
                computed from hard newlines, so a title that wraps would be
                clipped by `overflow: hidden` on paper. The <h1> is what prints,
                every time. */}
            {canEdit && inlineEdit && sameTarget(inlineEdit.editingTarget, { kind: "title" }) ? (
              <textarea
                {...el("title")}
                ref={focusIfEditing({ kind: "title" })}
                className="recipe-card__inline-textarea recipe-card__title"
                rows={1}
                value={inlineEdit.value}
                aria-label="Recipe title"
                onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                onBlur={commitEdit}
                onKeyDown={handleEditKeyDown}
              />
            ) : recipe.titleRemoved ? (
              // Deleted on the page: nothing prints. While the page shows what
              // can be put back, a muted copy of the name opens it again.
              showEmpty && canEdit ? (
                <h1
                  {...el("title")}
                  className="recipe-card__title recipe-card__title--empty"
                  onClick={(event) => startEdit({ kind: "title" }, recipe.title, event)}
                >
                  {recipe.title}
                </h1>
              ) : null
            ) : (
              <h1
                {...el("title")}
                className={`recipe-card__title ${canEdit ? "recipe-card__title--editable" : ""}`}
                onClick={canEdit ? (event) => startEdit({ kind: "title" }, recipe.title, event) : undefined}
              >
                {recipe.title}
              </h1>
            )}
          </>
        );
      case "headnote":
        return (
          <>
            {/* Cookbook pages use an editorial header hierarchy: title,
                description, then cook time and servings. Plain recipe cards
                remain title → meta with no description added. */}
            {renderCookbookDescription()}
          </>
        );
      case "description":
        return renderFieldParagraph("description", "recipe-card__headnote recipe-card__description");
      case "byline":
        return renderByline();
      case "details":
        return (
          <>
            {/* The one field group that stays behind the reveal. Read mode
                joins cook time and servings into a single "20 min · 4" string
                while the editor splits them into two inputs, so there is no
                version of this that is directly clickable without permanently
                showing both slots — including the empty one. */}
            {/* Cook time and servings, one field each — the same per-field
                rule the cookbook's facts follow. A value you can see is a value
                you can click into; only a MISSING one waits for the reveal.
                This used to swap the whole joined "20 min · Serves 4" line for
                two inputs the moment the reveal came on, which meant the reveal
                had something to do on every recipe, even one with nothing
                missing. */}
            {cookbookMode ? (
              renderCookbookFacts()
            ) : canEdit &&
              inlineEdit &&
              (metaTimeShown || metaServesShown || metaOvenShown || sameLineFacts.length > 0) ? (
              <p className="recipe-card__meta recipe-card__meta--editable-targets">
                {metaTimeShown && (
                  <input
                    {...el("facts-values")}
                    ref={focusIfEditing({ kind: "cookTime" })}
                    className="recipe-card__inline-input recipe-card__inline-input--meta"
                    dir="auto"
                    value={
                      sameTarget(inlineEdit.editingTarget, { kind: "cookTime" })
                        ? inlineEdit.value
                        : metaTime
                    }
                    placeholder="Add time"
                    aria-label="Cook time"
                    onFocus={() =>
                      startEdit(
                        { kind: "cookTime" },
                        recipe.totalTime || recipe.cookTime || recipe.prepTime || "",
                      )
                    }
                    onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                    onBlur={commitEdit}
                    onKeyDown={handleEditKeyDown}
                  />
                )}
                {metaTimeShown && metaServesShown && (
                  <span {...el("facts-values")} aria-hidden data-reveal-only={metaTime && metaServes ? undefined : "true"}>
                    {" · "}
                  </span>
                )}
                {/* "Serves" is the field's label, not part of its value, so
                    it stays put while the count is typed, as it does in a
                    cookbook's facts, and is edited on its own: renamed
                    ("Makes") or removed, leaving the bare count. */}
                {metaServesShown && (
                  <span className="recipe-card__meta-serves">
                    {factLabel("servings", "recipe-card__inline-input--meta recipe-card__meta-label", "facts-labels")}
                    {recipeLabel(recipe, "servings", bookWords) || editingNow({ kind: "label", label: "servings" }) ? " " : null}
                    <input
                      {...el("facts-values")}
                      ref={focusIfEditing({ kind: "servings" })}
                      className="recipe-card__inline-input recipe-card__inline-input--meta"
                      dir="auto"
                      value={
                        sameTarget(inlineEdit.editingTarget, { kind: "servings" })
                          ? inlineEdit.value
                          : metaServes
                            ? String(metaServes)
                            : ""
                      }
                      placeholder="Add count"
                      aria-label="Servings"
                      onFocus={() =>
                        startEdit(
                          { kind: "servings" },
                          recipe.servings === undefined ? "" : String(recipe.servings),
                        )
                      }
                      onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                      onBlur={commitEdit}
                      onKeyDown={handleEditKeyDown}
                    />
                  </span>
                )}
                {(metaTimeShown || metaServesShown) && metaOvenShown && (
                  <span
                    {...el("facts-values")}
                    aria-hidden
                    data-reveal-only={(metaTime || metaServes) && metaOven ? undefined : "true"}
                  >
                    {" · "}
                  </span>
                )}
                {/* "Oven" is a label like "Serves": renamed or removed on
                    its own, while only the temperature is typed here. */}
                {metaOvenShown && (
                  <span className="recipe-card__meta-serves">
                    {factLabel("oven", "recipe-card__inline-input--meta recipe-card__meta-label", "facts-labels")}
                    {recipeLabel(recipe, "oven", bookWords) || editingNow({ kind: "label", label: "oven" }) ? " " : null}
                    <input
                      {...el("facts-values")}
                      ref={focusIfEditing({ kind: "ovenTemp" })}
                      className="recipe-card__inline-input recipe-card__inline-input--meta"
                      dir="auto"
                      value={sameTarget(inlineEdit.editingTarget, { kind: "ovenTemp" }) ? inlineEdit.value : metaOven}
                      placeholder="Add temperature"
                      aria-label="Oven temperature"
                      onFocus={() => startEdit({ kind: "ovenTemp" }, recipe.ovenTemp ?? "")}
                      onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                      onBlur={commitEdit}
                      onKeyDown={handleEditKeyDown}
                    />
                  </span>
                )}
                {sameLineFacts.map((field, index) => (
                  <Fragment key={field}>
                    {(metaTimeShown || metaServesShown || metaOvenShown || index > 0) && (
                      <span {...el("facts-values")} aria-hidden>
                        {" · "}
                      </span>
                    )}
                    {renderBylineFact(field, "meta")}
                  </Fragment>
                ))}
              </p>
            ) : (
              // Each bit isolated, so "35 min" stays "35 min" on a right-to-left
              // card and only the order of the bits mirrors.
              (meta.length > 0 || sameLineFacts.length > 0) && (
                <p className="recipe-card__meta">
                  {meta.map((bit, index) => (
                    <Fragment key={bit.value}>
                      {/* The dot stays with the bit before it, so a wrapped
                          line never starts with one. */}
                      {index > 0 && <span {...el("facts-values")}>{"\u00a0· "}</span>}
                      {/* "Serves" and "4" are sized apart, as they are while
                          edited: the label is the labels' part. */}
                      <bdi>
                        {bit.label && <span {...el("facts-labels")}>{bit.label}</span>}
                        {bit.label && " "}
                        <span {...el("facts-values")} {...writeIn(bit.value)}>{bit.value}</span>
                      </bdi>
                    </Fragment>
                  ))}
                  {sameLineFacts.map((field, index) => (
                    <Fragment key={field}>
                      {(meta.length > 0 || index > 0) && <span {...el("facts-values")}>{"\u00a0· "}</span>}
                      {renderBylineFact(field, "meta")}
                    </Fragment>
                  ))}
                </p>
              )
            )}
          </>
        );
      case "source":
        return (
          <>
            {/* Cookbook mode: the source link lives here, right under the meta
                line, instead of in the footer where it competes with the page
                folio. Same content/edit target as the footer version below. */}
            {cookbookMode && showSourceUrl && showHeader && (
              // Editable in place when there is a link; its prompt when there
              // is not, on the card being edited only.
              // "A link" is what prints (`source`), not any text in the field: the
              // measurer lays out the read-only card, so showing more here grows
              // the footer past the space pagination left for it.
              canEdit && inlineEdit && (source || editingNow({ kind: "sourceUrl" })) ? (
                <input
                  {...el("source")}
                  ref={focusIfEditing({ kind: "sourceUrl" })}
                  className={`recipe-card__inline-input recipe-card__source-line${source ? "" : " recipe-card__inline-input--new"}`}
                  dir="auto"
                  value={
                    sameTarget(inlineEdit.editingTarget, { kind: "sourceUrl" })
                      ? inlineEdit.value
                      : source ?? ""
                  }
                  placeholder="Add link"
                  aria-label="Source link"
                  onFocus={() => startEdit({ kind: "sourceUrl" }, cleanSourceUrl(recipe.sourceUrl) ?? "")}
                  onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                  onBlur={commitEdit}
                  onKeyDown={handleEditKeyDown}
                />
              ) : (
                source && <p {...el("source")} className="recipe-card__source-line">{source}</p>
              )
            )}
          </>
        );
    }
  }

  return (
    <article
      className={`recipe-card recipe-card--${side} ${
        continued ? "recipe-card--continued" : ""
      } ${edgeOnly ? "recipe-card--edge-only" : ""} ${showPhoto ? "recipe-card--with-photo" : ""}`}
      data-quiet-theme={quietTheme ? "true" : undefined}
      data-has-back={hasBackFace ? "true" : undefined}
      data-preview-hidden={previewHidden ? "true" : undefined}
      data-poster-color={template === "poster" ? (themeArt.posterColor ?? posterColor(recipeIndex)) : undefined}
      /* A cookbook page carries a page number and chapter name in its foot.
         Themes with art there hold the recipe higher to make room for them,
         and the measurer renders with the same flag, so it measures the same
         page the book prints. */
      data-in-book={cookbookMode ? "true" : undefined}
      /* The recipe's own language, when CookPilot was sure of it, so screen
         readers voice it and the browser picks the right glyphs and
         hyphenation. The card's own words follow it too: see `cardWords`.
         A right-to-left recipe mirrors the card's text and columns; theme art
         stays put (see "Right-to-left recipes" in app/print/print.css). */
      lang={recipe.language}
      dir={recipeTextDirection(recipe.language)}
      style={Object.keys(cardStyle).length > 0 ? cardStyle : undefined}
    >
      <div className="recipe-card__accent" aria-hidden />
      <TemplateDecoration
        template={template}
        // A quiet book's recipe pages carry no art; its chapter openers do.
        show={showDecoration && !quietTheme}
        edgeOnly={edgeOnly}
        recipeIndex={recipeIndex}
      />
      {showHeader ? (
        <header
          className={`recipe-card__header ${
            showPhoto ? (photoAbove ? "recipe-card__header--photo-above" : "recipe-card__header--with-photo") : ""
          }`}
        >
          {showPhoto && photoAbove && photo}
          <div className="recipe-card__headline">
            {headerParts(fieldSwitches, cookbookMode).map((part) => (
              <Fragment key={part}>{renderHeaderPart(part)}</Fragment>
            ))}
          </div>
          {showPhoto && !photoAbove && photo}
        </header>
      ) : null}

      <div
        className={`recipe-card__cols ${
          !hasIngredientsSection ? "recipe-card__cols--single" : ""
        } ${ingredientsOnly ? "recipe-card__cols--ingredients-only" : ""} ${
          methodOnly ? "recipe-card__cols--method-only" : ""
        } ${stackedLayout ? "recipe-card__cols--stacked" : ""}${tailBlock ? " recipe-card__cols--with-tail" : ""}`}
        style={shrinkStyle}
      >
        {hasIngredientsSection && (
          <section
            {...el("ingredients")}
            data-reveal-only={ingredientGroups.length === 0 ? "true" : undefined}
            className={`recipe-card__ingredients ${ingredientsWide ? "recipe-card__ingredients--wide" : ""}${
              ingredientStyle === "bullet" ? "" : ` recipe-card__ingredients--list-${ingredientStyle ?? "none"}`
            }`}
            ref={ingredientsWide ? ingredientColumns.sectionRef : undefined}
          >
            {sectionLabel("ingredientsHeading", null, ingredientGroups.length > 0 && addLine("ingredient", 0))}
            {ingredientGroups.length === 0 ? (
              showEmptyIngredients && (
                <div className="recipe-card__section-groups">
                  <div className="recipe-card__section-group">
                    <ul>
                      <li className="recipe-card__editable-line">{addLine("ingredient", 0, "empty")}</li>
                    </ul>
                  </div>
                </div>
              )
            ) : ingredientsWide ? (
              <>
                <div
                  aria-hidden
                  className="recipe-card__section-groups recipe-card__section-groups--probe"
                  ref={ingredientColumns.probeRef}
                >
                  {ingredientChunks.map((chunk, i) => (
                    <div key={i} ref={ingredientColumns.itemRef(i)}>
                      {chunk.groupTitle !== undefined && (
                        <h3 {...el("ingredients-headings")} className="recipe-card__section-title">{chunk.groupTitle}</h3>
                      )}
                      <ul>{renderIngredientProbeItem(chunk.item)}</ul>
                    </div>
                  ))}
                </div>
                {ingredientColumns.splitIndex === null ? (
                  <div className="recipe-card__section-groups">
                    {renderChunkGroups(ingredientChunks, renderIngredientItem, "ingredientSection", "ul")}
                  </div>
                ) : (
                  <div className="recipe-card__section-groups recipe-card__section-groups--columns">
                    <div className="recipe-card__section-groups-column">
                      {renderChunkGroups(
                        ingredientChunks.slice(0, ingredientColumns.splitIndex),
                        renderIngredientItem,
                        "ingredientSection",
                        "ul",
                      )}
                    </div>
                    <div className="recipe-card__section-groups-column">
                      {renderChunkGroups(
                        ingredientChunks.slice(ingredientColumns.splitIndex),
                        renderIngredientItem,
                        "ingredientSection",
                        "ul",
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="recipe-card__section-groups">
                {ingredientGroups.map((group, groupIndex) => (
                  <div
                    className="recipe-card__section-group"
                    key={`${group.title ?? "ingredients"}-${groupIndex}`}
                  >
                    {group.title &&
                      sectionTitle("ingredientSection", recipe.ingredients.indexOf(group.items[0]), group.title)}
                    <ul>{group.items.map((ing) => renderIngredientItem(ing, recipe.ingredients.indexOf(ing)))}</ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {hasInstructionsSection && (
          <section
            {...el("steps")}
            data-reveal-only={instructionGroups.length === 0 ? "true" : undefined}
            className={`recipe-card__method ${methodWide ? "recipe-card__method--wide" : ""}${
              stepStyle === "number" ? "" : ` recipe-card__method--list-${stepStyle ?? "none"}`
            }`}
            ref={methodWide ? methodColumns.sectionRef : undefined}
          >
            {sectionLabel(
              "stepsHeading",
              // Only while the steps really do carry on: a face can have a back
              // that holds nothing but the end of the notes.
              !sayContinued ? (
                ""
              ) : side === "front" && hasBackFace && !continued && !lastStepHere ? (
                // A cookbook continues on the NEXT LEAF, never on the back of
                // this one (see `continueOnBack` in lib/usePrintSheets.tsx —
                // duplex is the recipe-card path only), so "on back" sent the
                // cook looking at the wrong side of the page.
                <span className="recipe-card__continued-inline" lang={cardWords.lang}>
                  {cardWords.note(cookbookMode ? cardWords.nextPage : cardWords.onBack)}
                </span>
              ) : (side === "back" || continued) && stepsBeganEarlier ? (
                <span className="recipe-card__continued-inline" lang={cardWords.lang}>
                  {cardWords.note(cardWords.continued)}
                </span>
              ) : (
                ""
              ),
              instructionGroups.length > 0 && addLine("step", 0),
            )}
            {instructionGroups.length === 0 ? (
              showEmptyInstructions && (
                <div className="recipe-card__section-groups">
                  <div className="recipe-card__section-group">
                    <ol>
                      <li className="recipe-card__editable-line">{addLine("step", 0, "empty")}</li>
                    </ol>
                  </div>
                </div>
              )
            ) : methodWide ? (
              <>
                <div
                  aria-hidden
                  className="recipe-card__section-groups recipe-card__section-groups--probe"
                  ref={methodColumns.probeRef}
                >
                  {instructionChunks.map((chunk, i) => (
                    <div key={i} ref={methodColumns.itemRef(i)}>
                      {chunk.groupTitle !== undefined && (
                        <h3 {...el("steps-headings")} className="recipe-card__section-title">{chunk.groupTitle}</h3>
                      )}
                      <ol>{renderInstructionProbeItem(chunk.item)}</ol>
                    </div>
                  ))}
                </div>
                {methodColumns.splitIndex === null ? (
                  <div className="recipe-card__section-groups">
                    {renderChunkGroups(instructionChunks, renderInstructionItem, "instructionSection", "ol")}
                  </div>
                ) : (
                  <div className="recipe-card__section-groups recipe-card__section-groups--columns">
                    <div className="recipe-card__section-groups-column">
                      {renderChunkGroups(
                        instructionChunks.slice(0, methodColumns.splitIndex),
                        renderInstructionItem,
                        "instructionSection",
                        "ol",
                      )}
                    </div>
                    <div className="recipe-card__section-groups-column">
                      {renderChunkGroups(
                        instructionChunks.slice(methodColumns.splitIndex),
                        renderInstructionItem,
                        "instructionSection",
                        "ol",
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="recipe-card__section-groups">
                {instructionGroups.map((group, groupIndex) => (
                  <div className="recipe-card__section-group" key={`${group.title ?? "steps"}-${groupIndex}`}>
                    {group.title &&
                      sectionTitle("instructionSection", recipe.instructions.indexOf(group.items[0]), group.title)}
                    <ol>
                      {group.items.map((step) =>
                        renderInstructionItem(step, recipe.instructions.indexOf(step)),
                      )}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {tailBlock}
      </div>

      {/* No footer in cookbook mode: the "Printed with RecipePrinter" brand is
          dropped for a bound book (even on free templates), and the source link
          has moved up under the meta line above. */}
      {/* A back carrying the promo line gets a footer of that line alone. */}
      {!cookbookMode && continued && promoLine ? (
        <footer className="recipe-card__footer">{promoLine}</footer>
      ) : !cookbookMode && (
        <footer className="recipe-card__footer">
          {inlineEdit?.onRemoveBranding ? (
            // Looks like any other line you can click into; the click opens
            // the upgrade dialog, since printing without it is a Pro benefit.
            <span
              className="recipe-card__footer-brand recipe-card__footer-brand--editable"
              role="button"
              tabIndex={0}
              onClick={inlineEdit.onRemoveBranding}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                inlineEdit.onRemoveBranding?.();
              }}
            >
              Printed with RecipePrinter
            </span>
          ) : (
            <span className="recipe-card__footer-brand">Printed with RecipePrinter</span>
          )}
          {showSourceUrl && showHeader && (
            canEdit && inlineEdit && (source || editingNow({ kind: "sourceUrl" })) ? (
              <input
                {...el("source")}
                ref={focusIfEditing({ kind: "sourceUrl" })}
                className={`recipe-card__inline-input recipe-card__footer-source${source ? "" : " recipe-card__inline-input--new"}`}
                dir="auto"
                value={
                  sameTarget(inlineEdit.editingTarget, { kind: "sourceUrl" })
                    ? inlineEdit.value
                    : source ?? ""
                }
                placeholder="Add link"
                aria-label="Source link"
                onFocus={() => startEdit({ kind: "sourceUrl" }, cleanSourceUrl(recipe.sourceUrl) ?? "")}
                onChange={(event) => inlineEdit.onValueChange(event.target.value)}
                onBlur={commitEdit}
                onKeyDown={handleEditKeyDown}
              />
            ) : (
              source && <span {...el("source")} className="recipe-card__footer-source">{source}</span>
            )
          )}
          {promoLine}
        </footer>
      )}
    </article>
  );
});

export interface DividerCardInlineEdit {
  /**
   * The chapter title, unlike the two lines under it, is owned by the deck
   * rather than by this card.
   *
   * Renaming a chapter re-packs the whole book — the grouping, the folios, the
   * contents page — so the in-progress text lives in a throttled buffer up
   * there (see `editSectionTitle`) and only the settled value reaches project
   * meta. `titleValue` is that buffer, live only while `titleEditing`, which is
   * also how "Add chapter" opens the new opener's title with nobody clicking
   * it.
   */
  titleEditing: boolean;
  /** The chapter was just made: its title opens with the whole name selected,
      so typing replaces "New chapter" instead of adding to it. */
  titleSelected?: boolean;
  titleValue: string;
  onTitleOpen: () => void;
  onTitleChange: (value: string) => void;
  onTitleCommit: () => void;
  onTitleCancel: () => void;
  /** The two lines under the title. These write straight through: neither one
      changes how the book is packed. */
  subtitle?: string;
  onSubtitleChange?: (value: string) => void;
  intro?: string;
  onIntroChange?: (value: string) => void;
}

// A section divider is always exactly one physical page — no ingredients/
// instructions budget to split. Its three lines are edited the way a recipe's
// and a cover's are: click the text, and that one line becomes a field. Each
// field shares its typography class with the element it replaces (plus the
// shared `.recipe-card__inline-input` reset, see its comment in globals.css) so
// the box is pixel-identical — editing swaps the element, not the layout.
// Spelled-out chapter ordinal for the opener eyebrow ("Chapter Two"), falling
// back to the numeral past what's spelled so it never reads "Chapter undefined".
const CHAPTER_WORDS = [
  "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve",
];
function chapterWord(n: number): string {
  return CHAPTER_WORDS[n - 1] ?? String(n);
}

/**
 * What an empty line shows: "Add author", the placeholder of the field it
 * opens into, in a box drawn like that field (print.css, the same on a book
 * page and a recipe card).
 */
function FieldPromptLabel({ placeholder }: { placeholder: string }) {
  return <span className="recipe-card__field-prompt-text">{placeholder}</span>;
}

/**
 * Marks the prompt the page toolbar's "+" menu is about to open. The line was
 * taken off and is coming back for the cook to type into; left empty, it goes
 * back under the "+" rather than staying on the page as a prompt. Read once,
 * on the press that opens it (`takeAdded`).
 */
function takeAdded(event: ReactMouseEvent<HTMLElement>): boolean {
  const added = event.currentTarget.dataset.added === "true";
  delete event.currentTarget.dataset.added;
  return added;
}

/**
 * The × on an optional line's prompt: takes the line off the page. On the
 * mouse press, stopped there, because the prompt itself opens its field on a
 * press (the chapter opener's) or a click (a cover's).
 */
function FieldRemoveButton({ noun, onRemove }: { noun: string; onRemove: () => void }) {
  const label = `Remove ${noun.replace(/^Add /, "")}`;
  return (
    <button
      type="button"
      className="recipe-card__field-remove no-print"
      aria-label={label}
      title={label}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.stopPropagation();
        onRemove();
      }}
    >
      <XIcon size={ICON_SIZE.sm} />
    </button>
  );
}

/**
 * A book page's line as the cook typed it. Its field is a textarea, which
 * keeps every Return; the page shows the same lines, so a dedication written
 * in paragraphs prints in paragraphs rather than running together.
 */
function withLineBreaks(text: string): ReactNode {
  if (!text.includes("\n")) return text;
  return text.split("\n").map((line, index) => (
    <Fragment key={index}>
      {index > 0 && <br />}
      {line}
    </Fragment>
  ));
}

export const DividerFace = memo(function DividerFace({
  title,
  chapterNumber = 1,
  showChapterNumber = false,
  subtitle,
  cardPhotoMode = "none",
  cardPhotoUrl,
  cardGridImages,
  cardPhotoPlacement = "background",
  intro,
  recipeTitles,
  previewHidden = false,
  inlineEdit,
  showEmptyFields = false,
  sampleLines = false,
  template,
}: {
  /** The book's theme, for the art a quiet book shows here (lib/bookTheme). */
  template?: RecipePrintTemplate;
  title: string;
  chapterNumber?: number;
  showChapterNumber?: boolean;
  subtitle?: string;
  /** The card's own photo slot — independent of the facing/art page, which
      this component never draws (see `ScaledPage`'s `section-photo` branch). */
  cardPhotoMode?: SlotPhotoMode;
  cardPhotoUrl?: string;
  cardGridImages?: string[];
  /** In page ("card") or filling the page ("background"), as the front
      cover's photo goes (`Section.cardPhotoPlacement`). */
  cardPhotoPlacement?: "card" | "background";
  intro?: string;
  /** Titles of the recipes filed under this chapter, in book order — what the
      default intro names when the cook hasn't written one. */
  recipeTitles?: string[];
  previewHidden?: boolean;
  inlineEdit?: DividerCardInlineEdit;
  /** Reveal the opener lines nobody has written yet — see RecipeCardPrint. */
  showEmptyFields?: boolean;
  /** The book starts its optional lines with sample text (see CoverFace). */
  sampleLines?: boolean;
}) {
  const el = useElements();
  const photoFocus = usePhotoFocus();
  const themeArt = useThemeArt();
  // A quiet book shows its theme's full art here, where a chapter starts, in
  // place of on every recipe page (lib/bookTheme). An older book's openers
  // never carried it, and still don't.
  const quietTheme = useQuietTheme();
  // Where the click that opens a line landed in it (`placeOpenedCaret`).
  const openerCaret = useRef<CaretRange | null>(null);
  // A chapter just made opens its title with "New chapter" selected, so the
  // first key replaces it. Once, when the field opens: the page clears
  // `titleSelected` on the first edit, so a redraw while typing doesn't take
  // the selection back.
  const titleFieldRef = useRef<HTMLTextAreaElement | null>(null);
  const titleSelected = Boolean(inlineEdit?.titleEditing && inlineEdit.titleSelected);
  useEffect(() => {
    if (titleSelected) titleFieldRef.current?.select();
  }, [titleSelected]);
  const canEdit = Boolean(inlineEdit);
  // A chapter's name is Studio's: without it the title still opens the Studio
  // dialog when clicked, but doesn't look editable.
  const chaptersOpen = useStudioAccess().has("chapters");
  const showEmpty = canEdit && showEmptyFields;
  // Which of the two straight-through lines is open, if any. Local for the same
  // reason a cover's is: they write through `onChange` with no buffer to share
  // with the deck, so the only question here is "which of these is a field
  // right now". The title is not in this set — the deck owns it, see
  // `DividerCardInlineEdit`.
  const [editingField, setEditingField] = useState<"subtitle" | "intro" | null>(null);
  // The line the "+" menu just put back, if it is the one open (`takeAdded`).
  const [addedField, setAddedField] = useState<"subtitle" | "intro" | null>(null);
  /**
   * What the opener's intro line says when the cook has not written one: the
   * recipes filed under this chapter, named.
   *
   * Recomputed rather than stored — the chapter's recipe list is rebuilt on
   * every pack, so moving a recipe re-words the opener it left and the one it
   * joined without a second source of truth to keep synchronized. A cook who
   * types their own intro keeps it; this is only the default, and it stands in
   * as the field's prompt so they can see exactly what would print if they
   * leave it alone.
   */
  const derivedIntro = useMemo(() => chapterIntroFromRecipes(recipeTitles), [recipeTitles]);
  // `""` is a description the cook removed: it prints nothing, and neither the
  // read-mode fallback nor the field's prompt may quietly bring the recipes'
  // names back. Only an intro that was never written (`undefined`) follows them.
  const introRemoved = (inlineEdit?.intro ?? intro) === "";

  /**
   * Move the caret between this page's lines.
   *
   * On `mousedown` with `preventDefault`, and closing the other field itself
   * rather than letting a blur do it — the same technique, for the same reason,
   * as `addLine` above. Committing a chapter rename re-packs the whole book, so
   * a blur that lands one would re-render this card out from under the click
   * that caused it: the title closed and the line you aimed at never opened.
   * Nothing here waits for the `click` half of the gesture.
   */
  function openTitleField() {
    setEditingField(null);
    inlineEdit?.onTitleOpen();
  }

  function openField(name: "subtitle" | "intro") {
    if (inlineEdit?.titleEditing) inlineEdit.onTitleCommit();
    setEditingField(name);
  }

  function fieldOpener(open: () => void) {
    return (event: ReactMouseEvent) => {
      // Where the press landed in the words, read while they are still words.
      openerCaret.current = caretFromClick(event);
      // Also stops the text-selection drag a mousedown on a paragraph starts,
      // which would otherwise leave the words highlighted behind the field.
      event.preventDefault();
      open();
    };
  }

  /**
   * One line under the chapter title: text you can click into, a field while
   * you are in it, and — when there is nothing written and nothing to click —
   * a prompt that only appears under the reveal. The cover's `coverField` in
   * the same three states, and for the same reason: an opener is a page of
   * writing, and a page of writing should not need a mode.
   */
  function openerField({
    name,
    value,
    removed = true,
    placeholder,
    ariaLabel,
    onChange,
    className,
    rows = 1,
    fallback,
  }: {
    name: "subtitle" | "intro";
    value: string;
    /** Taken off the page (`""`). A line that is not shows its prompt with a
        × to remove it, the same as a cover's lines (see CoverFace's
        `coverField`). The intro never prompts: left alone it prints the
        chapter's recipes, so it is never empty unless removed. */
    removed?: boolean;
    placeholder: string;
    ariaLabel: string;
    onChange: (value: string) => void;
    className: string;
    rows?: number;
    /** Read-mode stand-in for a line that is never blank on the page even when
        nobody has typed it (the intro prints the recipes' names). */
    fallback?: string;
  }) {
    if (canEdit && editingField === name) {
      return (
        // autoFocus is safe here precisely because this mounts on the click
        // that asks for it, rather than sitting there for every idle opener.
        <textarea
          {...el(name)}
          autoFocus
          rows={rows}
          className={`recipe-card__inline-textarea ${className}${value ? "" : " recipe-card__inline-input--new"}`}
          value={value}
          placeholder={placeholder}
          aria-label={ariaLabel}
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) => placeOpenedCaret(event.currentTarget, openerCaret)}
          onBlur={() => close()}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
            }
          }}
        />
      );
    }
    // Put back by the "+" menu and left empty: back under the "+".
    function close() {
      if (addedField === name && !value.trim()) onChange("");
      setAddedField(null);
      setEditingField(null);
    }
    // Never written, in a book that starts with sample lines: its sample
    // (lib/bookPageSamples.ts). The description has none: left alone it
    // already prints the chapter's recipes.
    const sample = sampleLines && !removed && !value ? SAMPLE_LINES[name] : undefined;
    const text = value || sample || fallback || "";
    if (text) {
      return (
        <p
          {...el(name)}
          className={`${className} ${canEdit ? "recipe-card__opener-field--editable" : ""}`}
          data-field-line={name}
          onMouseDown={
            canEdit
              ? fieldOpener(() => {
                  // Editing the sample starts from its words (see CoverFace).
                  if (sample) onChange(sample);
                  openField(name);
                })
              : undefined
          }
        >
          {withLineBreaks(text)}
        </p>
      );
    }
    // Off the page with nothing in it: no prompt; the "+" menu puts it back.
    if (SAMPLE_LINES[name] !== undefined) return null;
    if (!canEdit || (removed && !showEmpty)) return null;
    return (
      <p
        {...el(name)}
        className={`${className} recipe-card__opener-field--empty`}
        data-field-prompt={name}
        onMouseDown={(event) => {
          setAddedField(takeAdded(event) ? name : null);
          fieldOpener(() => openField(name))(event);
        }}
      >
        <FieldPromptLabel placeholder={placeholder} />
        {removed ? null : <FieldRemoveButton noun={placeholder} onRemove={() => onChange("")} />}
      </p>
    );
  }

  const cardImages = (cardGridImages ?? []).filter(Boolean);
  const cardGridLayout = cardPhotoMode === "grid" ? photoGridLayout(cardImages.length) : null;
  const hasCardPhoto =
    (cardPhotoMode === "photo" && Boolean(cardPhotoUrl)) ||
    (cardPhotoMode === "grid" && cardImages.length > 0);
  // Background (`cardPhotoPlacement` "background", and every chapter photo
  // before there was a choice): the photo fills the whole page and the text
  // (title, subtitle, intro) overlays it, the way a book cover's does. This
  // does NOT depend on whether the title happens to be filled in: the layout
  // never shifts between a banded and a full-bleed arrangement as the cook
  // types or clears the title, only the gradient below does. In page keeps
  // the photo in the opener's band, above the words, on the theme's own page.
  const cardPhotoFull = hasCardPhoto && cardPhotoPlacement !== "card";
  // "In page" is the cover's "In page" (`.recipe-card__cover-inset`): the
  // theme's own opener, its art kept, with the photo the cover's size under the
  // words. It used to be a full-width band across the top, so the same choice
  // made a different kind of page on the cover and on the chapter opener.
  const cardPhotoInset = hasCardPhoto && !cardPhotoFull;
  // Each layout keeps its own crop of the photo (lib/pageLooks `photoCropFor`).
  const chapterPhotoLayout = cardPhotoFull ? "background" : "card";
  // While the title's live edit buffer is open it's the one the cook is
  // actually looking at (see `DividerCardInlineEdit`'s own note on why title
  // is buffered) — react to IT for the gradient below, not to the throttled
  // write that lands a moment later.
  const effectiveTitle = inlineEdit?.titleEditing ? inlineEdit.titleValue : title;
  // The scrim earns its place only when there's BOTH a photo and text to
  // protect — an image with nothing printing over it, or text with no photo
  // behind it, needs no overlay. Intro counts unless explicitly removed
  // (undefined still falls back to the derived line, which prints); reveal
  // mode counts too, since a still-empty field shows a placeholder the scrim
  // needs to sit behind.
  const cardBodyHasText =
    Boolean(effectiveTitle.trim()) ||
    Boolean((inlineEdit?.subtitle ?? subtitle ?? "").trim()) ||
    // A subtitle never written shows its sample (see `openerField`).
    (sampleLines && (inlineEdit?.subtitle ?? subtitle) === undefined) ||
    !introRemoved ||
    showChapterNumber ||
    showEmpty ||
    // An untouched subtitle's prompt is on the page being edited.
    (canEdit && (inlineEdit?.subtitle ?? subtitle) === undefined);

  const chapterPhoto = (
    <>
      {cardPhotoMode === "photo" && cardPhotoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img referrerPolicy="no-referrer" src={cardPhotoUrl} alt="" className="recipe-card__chapter-image" {...photoFocus("photo", cardPhotoUrl, chapterPhotoLayout)} />
      ) : cardPhotoMode === "grid" && cardGridLayout ? (
        <div
          className="recipe-card__cover-photo recipe-card__cover-photo--grid recipe-card__chapter-photo--grid"
          style={{ "--cover-grid-cols": cardGridLayout.columns } as CSSProperties}
        >
          {cardImages.map((url, index) => (
            <span
              key={`${url}-${index}`}
              className={`recipe-card__cover-grid-cell ${
                cardGridLayout.firstSpans && index === 0 ? "recipe-card__cover-grid-img--wide" : ""
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img referrerPolicy="no-referrer" src={url} alt="" className="recipe-card__cover-grid-img" {...photoFocus(collagePhotoElement("photo", index), url, chapterPhotoLayout)} />
              <span className="photo-unavailable-message">Photo unavailable</span>
            </span>
          ))}
        </div>
      ) : null}
      <span className="photo-unavailable-message">Photo unavailable</span>
    </>
  );

  return (
    <article
      className={`recipe-card recipe-card--divider recipe-card--chapter${hasCardPhoto ? " recipe-card--chapter-with-photo" : ""}${cardPhotoFull ? " recipe-card--chapter-photo-full" : ""}${cardPhotoInset ? " recipe-card--chapter-photo-inset" : ""}`}
      data-chapter-text={cardPhotoFull && !cardBodyHasText ? "none" : undefined}
      data-preview-hidden={previewHidden ? "true" : undefined}
      data-quiet-theme={quietTheme ? "true" : undefined}
      // Poster's band takes the chapter's turn, as its recipes' do.
      data-poster-color={
        quietTheme && template === "poster"
          ? (themeArt.posterColor ?? posterColor(chapterNumber - 1))
          : undefined
      }
    >
      {!cardPhotoInset && (
        <div className="recipe-card__chapter-photo" aria-hidden>
          {chapterPhoto}
        </div>
      )}
      {/* The chapter opener's photo is changed from the page toolbar, like
          every other page's. */}
      <div className="recipe-card__chapter-frame" aria-hidden />
      {/* An older book's opener has no `TemplateDecoration`: its photo is its
          decoration. A quiet book's carries the theme's full art; a photo
          still replaces it (print.css, "A photo replaces the theme's
          decoration"). */}
      <TemplateDecoration template={template} show={quietTheme} recipeIndex={chapterNumber - 1} />
      <div className="recipe-card__chapter-body">
        <span className="recipe-card__chapter-ornament" aria-hidden />
        {showChapterNumber && (
          <p className="recipe-card__chapter-eyebrow">Chapter {chapterWord(chapterNumber)}</p>
        )}
        {inlineEdit?.titleEditing ? (
          <textarea
            {...el("title")}
            ref={titleFieldRef}
            autoFocus
            rows={1}
            className="recipe-card__inline-textarea recipe-card__divider-title"
            value={inlineEdit.titleValue}
            aria-label="Chapter title"
            // Blur closes it, like every other field on the page. It used to
            // stay open through a blur because it WAS the page's edit mode, and
            // clicking the photo picker would otherwise have ended it; now
            // there is no mode to lose, and the throttled write behind
            // `onTitleChange` has already saved what was typed either way.
            onChange={(event) => inlineEdit.onTitleChange(event.target.value)}
            onBlur={inlineEdit.onTitleCommit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                inlineEdit.onTitleCommit();
              }
              if (event.key === "Escape") inlineEdit.onTitleCancel();
            }}
          />
        ) : title.trim() ? (
          <h1
            {...el("title")}
            className={`recipe-card__divider-title ${canEdit && chaptersOpen ? "recipe-card__opener-field--editable" : ""}`}
            onMouseDown={canEdit ? fieldOpener(openTitleField) : undefined}
          >
            {title}
          </h1>
        ) : showEmpty ? (
          // A cleared title (see `Section.titleOverride`) still needs a way
          // back — same "Add X, Y, Z" reveal as subtitle/description (the
          // toolbar's missing-fields button, listed there ahead of them), not
          // a standalone placeholder that shows whether or not the page's
          // other fields are revealed. Never shown outside an editable
          // context (export, print, rail thumbnails) — an actual printed
          // page prints nothing here.
          <h1
            {...el("title")}
            className="recipe-card__divider-title recipe-card__opener-field--empty"
            onMouseDown={fieldOpener(openTitleField)}
          >
            <FieldPromptLabel placeholder="Add title" />
          </h1>
        ) : null}
        {openerField({
          name: "subtitle",
          value: inlineEdit?.subtitle ?? subtitle ?? "",
          removed: (inlineEdit?.subtitle ?? subtitle) === "",
          placeholder: "Add subtitle",
          ariaLabel: "Section subtitle",
          className: "recipe-card__chapter-subtitle",
          onChange: (value) => inlineEdit?.onSubtitleChange?.(value),
        })}
        {openerField({
          name: "intro",
          // Opening the auto line puts its words IN the field. As a placeholder
          // they were only a picture of text: the box opened empty, so there was
          // nothing to select and delete, and no way to reach "removed". Left
          // unchanged they are never written back (nothing is stored until an
          // edit happens), so the line keeps following the chapter's recipes;
          // emptying the field is what removes it.
          value: inlineEdit?.intro ?? intro ?? (editingField === "intro" ? derivedIntro : ""),
          // While untouched the prompt is the line that would actually print,
          // not a generic "write something here" — an untouched description is a
          // decision, so show its result rather than hiding it until the cook
          // clicks away. Once it has been removed nothing prints, so the prompt
          // is a plain invitation like every other empty field. The way back to
          // the recipes' names lives in the page toolbar, with the rest of the
          // app's chrome: a control in here would be drawn at the card's print
          // scale, which is a third of a legible size.
          placeholder: introRemoved ? "Add description" : derivedIntro,
          ariaLabel: "Chapter description",
          className: "recipe-card__chapter-intro",
          // Two rows, unlike the lines above it: `field-sizing: content` grows
          // the box to the text (or the prompt) where it is supported and
          // ignores `rows` entirely, and where it isn't, the derived line's two
          // lines are what has to fit.
          rows: 2,
          fallback: introRemoved ? undefined : derivedIntro,
          onChange: (value) => inlineEdit?.onIntroChange?.(value),
        })}
        {cardPhotoInset && (
          // Inside the words' block, as the cover's sits inside its lockup, so
          // the two move as one and the themes' clearances for their foot art
          // keep it clear too.
          <div className="recipe-card__chapter-photo recipe-card__chapter-photo--inset" aria-hidden>
            {chapterPhoto}
          </div>
        )}
      </div>
    </article>
  );
});

export interface CoverCardInlineEdit {
  cover: CoverConfig;
  onChange: (cover: CoverConfig) => void;
  /** Candidate cover photos (the book's recipe images) offered in edit mode. */
  recipeImages?: string[];
}

/**
 * The spine panel of a hardcover case wrap.
 *
 * A hardcover's cover is one flat sheet — back | spine | front — so the spine
 * is a real printed surface, not decoration. It was missing entirely: the
 * export emitted the front cover as a lone trim-size page, which is not a file
 * any case binder can use.
 *
 * It matches the theme by construction rather than by a parallel set of rules:
 * the paper element and `TemplateDecoration` are the SAME ones the front and
 * back covers use, so a spine can never drift from the covers it sits between
 * when a template changes. Only the geometry is spine-specific, and that comes
 * from `lib/coverWrap.ts`.
 *
 * Type runs bottom-to-top, the convention for English-language hardcovers, so
 * the title reads correctly when the book lies face-up on a table.
 *
 * A thin book gets a blank spine: below `MIN_TITLED_SPINE_IN` there is no room
 * for legible type between the hinges, and printers reject or silently mangle
 * type that crowds them. Blank is the correct output there, not smaller text.
 */
export const SpineFace = memo(function SpineFace({
  cover,
  template,
  spineWidthIn,
  showTitle,
  showDecoration = true,
}: {
  cover: CoverConfig;
  /** Authoritative over the template captured in an older cover draft, exactly
      as `CoverFace` treats it. */
  template?: RecipePrintTemplate;
  /** Physical spine width in inches, from `coverWrapGeometry`. */
  spineWidthIn: number;
  /** False when the spine is too thin to carry type — see `spineFitsTitle`. */
  showTitle: boolean;
  showDecoration?: boolean;
}) {
  const resolved = template ?? cover.template;
  return (
    <div
      className="recipe-card recipe-card--cover recipe-card--spine"
      style={{ ["--rp-spine-w" as string]: `${spineWidthIn}in` }}
      aria-hidden
    >
      <div className="recipe-card__cover-photo recipe-card__cover-photo--paper" aria-hidden />
      {/* Bistro's decoration is itself a spine-like strip down the page edge —
          on a panel this narrow it would read as a stripe of noise rather than
          a motif, so it sits out here exactly as it does on the back cover. */}
      <TemplateDecoration template={resolved} show={showDecoration && resolved !== "bistro"} />
      {showTitle && (
        <div className="recipe-card__spine-text">
          <span className="recipe-card__spine-title">{cover.title}</span>
          {cover.author && <span className="recipe-card__spine-author">{cover.author}</span>}
        </div>
      )}
    </div>
  );
});

export const CoverFace = memo(function CoverFace({
  cover,
  side,
  template,
  previewHidden = false,
  inlineEdit,
  showDecoration = true,
  showEmptyFields = false,
  sampleLines = false,
}: {
  cover: CoverConfig;
  side: "front" | "back" | "dedication";
  /** The active preview template. This is authoritative over the template
      captured in an older cover draft so decoration cannot persist across a
      theme change. */
  template?: RecipePrintTemplate;
  previewHidden?: boolean;
  /** See `TemplateDecoration` — false on surfaces that never show it. */
  showDecoration?: boolean;
  /** Reveal the cover lines nobody has written yet — see RecipeCardPrint. */
  showEmptyFields?: boolean;
  /** The book starts its optional lines with sample text (lib/bookPageSamples):
      a line never written shows, and prints, its sample. Off for an older book,
      where such a line is taken off, and for a page the cook added. */
  sampleLines?: boolean;
  inlineEdit?: CoverCardInlineEdit;
}) {
  const el = useElements();
  const photoFocus = usePhotoFocus();
  const quietTheme = useQuietTheme();
  // Where the click that opens a line landed in it (`placeOpenedCaret`).
  const coverCaret = useRef<CaretRange | null>(null);
  const canEdit = Boolean(inlineEdit);
  const showEmpty = canEdit && showEmptyFields;
  // Cover lines are Studio's: a locked one asks as you click in.
  const askStudio = useStudioFieldGate();
  // Without Studio the lines still open the Studio dialog when clicked, but
  // never look editable: no hover ring, and no prompts for lines to add.
  const coverOpen = useStudioAccess().has("cover");
  const draft = inlineEdit?.cover ?? cover;
  // Which cover field is open, if any. Local because a cover writes straight
  // through `onChange` — there is no editing target to share with the deck, only
  // "which of these lines is a field right now".
  const [editingField, setEditingField] = useState<string | null>(null);
  // The line the "+" menu just put back, if it is the one open (`takeAdded`).
  const [addedField, setAddedField] = useState<string | null>(null);

  function set(patch: Partial<CoverConfig>) {
    inlineEdit?.onChange({ ...draft, ...patch });
  }

  // A page the cook made themselves: their own image edge to edge, or nothing.
  // No theme, no band, no words. It wears the side's classes so it is sized and
  // printed as the page it stands in for, and `data-cover-mode="photo"` so the
  // export's photo-finish rules (the home-printer inset) treat its image as
  // they treat any cover photo.
  if (draft.pageType) {
    const own = draft.pageType === "image" ? draft.pageImageUrl : undefined;
    const sideClass =
      side === "front"
        ? "recipe-card--cover-front"
        : side === "dedication"
          ? "recipe-card--cover-back recipe-card--cover-dedication"
          : "recipe-card--cover-back";
    return (
      <article
        className={`recipe-card recipe-card--cover ${sideClass} recipe-card--own-page`}
        data-cover-mode={own ? "photo" : "none"}
        data-cover-text="none"
        data-own-page={draft.pageType}
        data-preview-hidden={previewHidden ? "true" : undefined}
      >
        {own ? (
          <div className="recipe-card__cover-photo" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img referrerPolicy="no-referrer" src={own} alt="" className="recipe-card__cover-image" {...photoFocus("photo", own)} />
            <span className="photo-unavailable-message">Photo unavailable</span>
          </div>
        ) : draft.pageType === "image" ? (
          <p className="recipe-card__own-page-empty no-print">Choose an image for this page.</p>
        ) : null}
      </article>
    );
  }

  /**
   * One cover line: text you can click into, a field while you are in it, and
   * when nothing is written, its prompt.
   *
   * The prompt shows on the page being edited until the line is removed: a
   * book's optional lines (a signature, an edition) are there to be filled in
   * or taken off, not hidden behind an "Add" the cook has to think of. The
   * prompt's × removes the line (`""`), which is also what emptying it does;
   * a removed line comes back under the toolbar's "Add …" (the reveal). A
   * prompt never prints (print.css).
   */
  function coverField({
    name,
    value,
    removed,
    placeholder,
    ariaLabel,
    onChange,
    className,
    rows = 1,
    fallback,
    as: Tag = "p",
  }: {
    name: string;
    value: string;
    /** Taken off the page (`""`), as opposed to never written. */
    removed: boolean;
    placeholder: string;
    ariaLabel: string;
    onChange: (value: string) => void;
    className: string;
    rows?: number;
    /** Read-mode stand-in for a field that reads fine empty (the dedication
        heading prints as "Dedication" whether or not anyone typed it). */
    fallback?: string;
    as?: "p" | "h1";
  }) {
    if (canEdit && editingField === name) {
      return (
        // autoFocus is safe here precisely because this mounts on the click
        // that asks for it, rather than sitting there for every idle cover.
        <textarea
          {...el(name)}
          autoFocus
          rows={rows}
          className={`recipe-card__inline-textarea ${className}${value ? "" : " recipe-card__inline-input--new"}`}
          value={value}
          placeholder={placeholder}
          aria-label={ariaLabel}
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) => placeOpenedCaret(event.currentTarget, coverCaret)}
          onBlur={() => close()}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
            }
          }}
        />
      );
    }
    // Put back by the "+" menu and left empty: back under the "+".
    function close() {
      if (addedField === name && !value.trim()) onChange("");
      setAddedField(null);
      setEditingField(null);
    }
    // Never written, in a book that starts with sample lines: its sample, on
    // the page and in print (lib/bookPageSamples.ts).
    const sample = sampleLines && !removed && !value ? SAMPLE_LINES[name] : undefined;
    const text = value || sample || fallback || "";
    if (text) {
      return (
        <Tag
          {...el(name, undefined, !canEdit)}
          className={`${className} ${canEdit && coverOpen ? "recipe-card__cover-field--editable" : ""}`}
          data-field-line={name}
          onClick={
            canEdit
              ? (event) => {
                  if (!askStudio("cover")) return;
                  coverCaret.current = caretFromClick(event);
                  // Editing sample words starts from them, as the cook's own:
                  // deleting them all is what takes the line off.
                  if (sample) onChange(sample);
                  setEditingField(name);
                }
              : undefined
          }
        >
          {withLineBreaks(text)}
          {/* Rewording a line is Studio's, but taking one off never is
              (Amelia, 2026-12-21: nothing printed is forced on anyone). A
              line only reads fine empty when it has no stand-in. */}
          {canEdit && !coverOpen && !fallback && (
            <FieldRemoveButton noun={placeholder} onRemove={() => onChange("")} />
          )}
        </Tag>
      );
    }
    // An optional line with nothing in it is off the page: no "Add …" prompt
    // and no ×. The page toolbar's "+" menu puts it back. Only a title, which
    // has no sample, still comes back through the reveal.
    if (SAMPLE_LINES[name] !== undefined) return null;
    if (!canEdit || !coverOpen || (removed && !showEmpty)) return null;
    return (
      <Tag
        {...el(name)}
        className={`${className} recipe-card__cover-field--empty`}
        data-field-prompt={name}
        onClick={(event) => {
          if (!askStudio("cover")) return;
          setAddedField(takeAdded(event) ? name : null);
          setEditingField(name);
        }}
      >
        <FieldPromptLabel placeholder={placeholder} />
        {removed ? null : (
          <FieldRemoveButton noun={placeholder} onRemove={() => onChange("")} />
        )}
      </Tag>
    );
  }
  /** A line nobody has written or removed, showing its sample text. */
  const prompts = (...lines: (string | undefined)[]) =>
    sampleLines && lines.some((line) => line === undefined);

  // A page with no words: "none" takes away the box the words sit in, with
  // everything there for them (print.css). An In page photo is drawn inside
  // that box, so a page with one keeps the box and loses only what was for
  // the words ("photo"); marking it "none" hid the photo the cook had just
  // added to an emptied page.
  const coverTextMark = (textEmpty: boolean, photoInPage: boolean) =>
    textEmpty ? (photoInPage ? "photo" : "none") : undefined;

  // A photo "in the page" (CoverConfig.photoPlacement "card"): under the
  // words, on the theme's own designed page, rather than behind them. The same
  // for the front cover, the back cover and the dedication (Amelia,
  // 2026-11-29), so a choice made on one reads the same on the others.
  const coverInset = (mode: "grid" | "photo" | "none", images: string[], imageUrl: string | undefined) => {
    if (mode === "none") return null;
    const { columns, firstSpans } = photoGridLayout(images.length);
    return (
      <div
        className={`recipe-card__cover-inset ${mode === "grid" ? "recipe-card__cover-photo--grid" : ""}`}
        style={mode === "grid" ? ({ "--cover-grid-cols": columns } as CSSProperties) : undefined}
        aria-hidden
      >
        {mode === "grid" ? (
          images.slice(0, 6).map((image, index) => (
            <span
              key={`${image}-${index}`}
              className={`recipe-card__cover-grid-cell ${firstSpans && index === 0 ? "recipe-card__cover-grid-img--wide" : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img referrerPolicy="no-referrer" src={image} alt="" className="recipe-card__cover-grid-img" {...photoFocus(collagePhotoElement("photo", index), image, "card")} />
              <span className="photo-unavailable-message">Photo unavailable</span>
            </span>
          ))
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img referrerPolicy="no-referrer" src={imageUrl} alt="" className="recipe-card__cover-inset-image" {...photoFocus("photo", imageUrl, "card")} />
            <span className="photo-unavailable-message">Photo unavailable</span>
          </>
        )}
      </div>
    );
  };

  // Dedication: a quiet front-matter page — a short, centered dedication
  // line, on the template's own paper by default or over a chosen photo/
  // collage. The photo sits BEHIND the words, like a front cover's own photo
  // layout, rather than replacing them: choosing one is a background choice,
  // not an instruction to delete what was written. Each line (heading, body,
  // signature) clears independently, the same way a back cover's already do —
  // an emptied line simply prints nothing, whether or not a photo is set.
  if (side === "dedication") {
    const dedicationGridImages = (draft.gridImages ?? []).filter(Boolean);
    const dedicationLayout =
      draft.layout ??
      (dedicationGridImages.length > 0 ? "collage" : draft.imageUrl ? "photo" : "typographic");
    const dedicationPhotoMode =
      dedicationLayout === "collage" && dedicationGridImages.length > 0
        ? "grid"
        : dedicationLayout === "photo" && draft.imageUrl
          ? "photo"
          : "none";
    // Behind the words unless the cook put it in the page: a dedication
    // always drew it behind, so one made before keeps that.
    const dedicationInCard = dedicationPhotoMode !== "none" && draft.photoPlacement === "card";
    const dedicationMode = dedicationInCard ? "none" : dedicationPhotoMode;
    const { columns: dedicationGridColumns, firstSpans: dedicationGridFirstSpans } =
      photoGridLayout(dedicationGridImages.length);
    // Same reasoning as the back cover's own `backTextEmpty` (see below): a
    // plate with nothing on it is an empty box floating over the photo, not
    // a lockup with nothing to read. Missed on the first pass, which only
    // wired this attribute up for the plain back cover, not the opening page
    // that shares its plate CSS.
    const dedicationTextEmpty =
      ![draft.title, draft.blurb, draft.author].some((line) => line?.trim()) &&
      !showEmpty &&
      !prompts(draft.blurb, draft.author) &&
      editingField === null;

    return (
      <article
        className="recipe-card recipe-card--cover recipe-card--cover-back recipe-card--cover-dedication"
        data-cover-mode={dedicationMode}
        data-cover-photo={dedicationInCard ? "card" : undefined}
        data-quiet-theme={quietTheme ? "true" : undefined}
        data-cover-text={coverTextMark(dedicationTextEmpty, dedicationInCard)}
        data-preview-hidden={previewHidden ? "true" : undefined}
      >
        {dedicationMode === "none" ? (
          <div className="recipe-card__cover-photo recipe-card__cover-photo--paper" aria-hidden />
        ) : (
          <div
            className={`recipe-card__cover-photo ${dedicationMode === "grid" ? "recipe-card__cover-photo--grid" : ""}`}
            style={
              dedicationMode === "grid"
                ? ({ "--cover-grid-cols": dedicationGridColumns } as CSSProperties)
                : undefined
            }
            aria-hidden
          >
            {dedicationMode === "grid" &&
              dedicationGridImages.slice(0, 6).map((image, index) => (
                <span
                  key={`${image}-${index}`}
                  className={`recipe-card__cover-grid-cell ${
                    dedicationGridFirstSpans && index === 0 ? "recipe-card__cover-grid-img--wide" : ""
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img referrerPolicy="no-referrer" src={image} alt="" className="recipe-card__cover-grid-img" {...photoFocus(collagePhotoElement("photo", index), image, "background")} />
                  <span className="photo-unavailable-message">Photo unavailable</span>
                </span>
              ))}
            {dedicationMode === "photo" && (
              // eslint-disable-next-line @next/next/no-img-element
              <img referrerPolicy="no-referrer" src={draft.imageUrl} alt="" className="recipe-card__cover-image" {...photoFocus("photo", draft.imageUrl, "background")} />
            )}
            {dedicationMode === "photo" && <span className="photo-unavailable-message">Photo unavailable</span>}
          </div>
        )}
        {/* No `TemplateDecoration`: the opening page keeps only the cover
            band, the quiet accent at its top, like the front of any book,
            and the front cover's frame on the themes that have one
            (Heirloom, Keepsake). */}
        <div className="recipe-card__cover-frame" aria-hidden />
        <div className="recipe-card__cover-band" aria-hidden>
          {(template ?? draft.template) === "bistro" && <BistroCoverBandArt />}
        </div>
        <div className="recipe-card__cover-back-content">
          {coverField({
            name: "dedication-heading",
            value: draft.title,
            removed: !draft.title,
            // No fallback: a heading cleared on purpose prints nothing, the
            // same as the body and signature below it. Only a page that has
            // never been touched carries real text here (toggleDedication
            // seeds it), so this never surprises a fresh page with blankness.
            placeholder: "Add heading",
            ariaLabel: "Opening page heading",
            className: "recipe-card__cover-dedication-label",
            onChange: (value) => set({ title: value }),
          })}
          {coverField({
            name: "dedication-text",
            value: draft.blurb ?? "",
            removed: draft.blurb === "",
            placeholder: "Add message",
            ariaLabel: "Dedication",
            className: "recipe-card__cover-blurb recipe-card__cover-dedication-text",
            rows: 3,
            onChange: (value) => set({ blurb: value }),
          })}
          {coverField({
            name: "dedication-signature",
            value: draft.author ?? "",
            removed: draft.author === "",
            placeholder: "Add signature",
            ariaLabel: "Dedication signature",
            className: "recipe-card__cover-from recipe-card__cover-dedication-sign",
            onChange: (value) => set({ author: value }),
          })}
          {dedicationInCard && coverInset(dedicationPhotoMode, dedicationGridImages, draft.imageUrl)}
        </div>
      </article>
    );
  }

  // Back cover: a quiet closing page on the template's own paper — a short
  // blurb and a "from the kitchen of" line, centered. No photo/scrim.
  // Back cover: same photo system as the front — a collage, a single photo,
  // or (no photos) the template's own paper — behind the same two lines it
  // always had (a closing blurb, a "from the kitchen of" credit). `coverMode`
  // and the empty-text hiding work exactly like the front cover's; see the
  // comments down there for why.
  if (side === "back") {
    const backGridImages = (draft.gridImages ?? []).filter(Boolean);
    const backLayout =
      draft.layout ??
      (backGridImages.length > 0 ? "collage" : draft.imageUrl ? "photo" : "typographic");
    const backPhotoMode =
      backLayout === "collage" && backGridImages.length > 0
        ? "grid"
        : backLayout === "photo" && draft.imageUrl
          ? "photo"
          : "none";
    // As the dedication: behind the words unless put in the page.
    const backInCard = backPhotoMode !== "none" && draft.photoPlacement === "card";
    const backCoverMode = backInCard ? "none" : backPhotoMode;
    const { columns: backGridColumns, firstSpans: backGridFirstSpans } =
      photoGridLayout(backGridImages.length);
    const backTextEmpty =
      ![draft.blurb, draft.author].some((line) => line?.trim()) &&
      !showEmpty &&
      !prompts(draft.blurb, draft.author) &&
      editingField === null;

    return (
      <article
        className="recipe-card recipe-card--cover recipe-card--cover-back"
        data-cover-mode={backCoverMode}
        data-cover-photo={backInCard ? "card" : undefined}
        data-quiet-theme={quietTheme ? "true" : undefined}
        data-cover-text={coverTextMark(backTextEmpty, backInCard)}
        data-preview-hidden={previewHidden ? "true" : undefined}
      >
        <div
          className={`recipe-card__cover-photo ${backCoverMode === "grid" ? "recipe-card__cover-photo--grid" : ""} ${backCoverMode === "none" ? "recipe-card__cover-photo--paper" : ""}`}
          style={
            backCoverMode === "grid"
              ? ({ "--cover-grid-cols": backGridColumns } as CSSProperties)
              : undefined
          }
          aria-hidden
        >
          {backCoverMode === "grid" &&
            backGridImages.slice(0, 6).map((image, index) => (
              <span
                key={`${image}-${index}`}
                className={`recipe-card__cover-grid-cell ${
                  backGridFirstSpans && index === 0 ? "recipe-card__cover-grid-img--wide" : ""
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img referrerPolicy="no-referrer" src={image} alt="" className="recipe-card__cover-grid-img" {...photoFocus(collagePhotoElement("photo", index), image, "background")} />
                <span className="photo-unavailable-message">Photo unavailable</span>
              </span>
            ))}
          {backCoverMode === "photo" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img referrerPolicy="no-referrer" src={draft.imageUrl} alt="" className="recipe-card__cover-image" {...photoFocus("photo", draft.imageUrl, "background")} />
          )}
          {backCoverMode === "photo" && <span className="photo-unavailable-message">Photo unavailable</span>}
        </div>
        {/* No bottom-weighted scrim here (unlike the front cover) — the back
            cover's text sits centered, not anchored to a title lockup at the
            bottom, so a gradient tuned for that spot would leave the middle
            of the page under-darkened. A plate behind the centered text (see
            print.css) does the same legibility job for every theme, not just
            the paper ones. */}
        <TemplateDecoration
          template={template ?? draft.template}
          show={showDecoration && (template ?? draft.template) !== "bistro"}
        />
        {/* The front cover's frame (Heirloom's and Keepsake's), so the back
            cover and dedication are dressed like the cover they belong to
            rather than plain paper. Hidden on every other theme. */}
        <div className="recipe-card__cover-frame" aria-hidden />
        <div className="recipe-card__cover-band" aria-hidden>
          {(template ?? draft.template) === "bistro" && <BistroCoverBandArt />}
        </div>
        <div className="recipe-card__cover-back-content">
          {coverField({
            name: "back-blurb",
            value: draft.blurb ?? "",
            removed: draft.blurb === "",
            placeholder: "Add closing line",
            ariaLabel: "Back cover blurb",
            className: "recipe-card__cover-blurb",
            rows: 3,
            onChange: (value) => set({ blurb: value }),
          })}
          {coverField({
            name: "back-credit",
            value: draft.author ?? "",
            removed: draft.author === "",
            placeholder: "Add credit",
            ariaLabel: "Back cover credit",
            className: "recipe-card__cover-from",
            onChange: (value) => set({ author: value }),
          })}
          {backInCard && coverInset(backPhotoMode, backGridImages, draft.imageUrl)}
        </div>
      </article>
    );
  }

  // Front cover: a photo collage (default), a single photo, or — when there are
  // no photos — a photo-free typographic cover on the template's paper. Never a
  // placeholder fill. `coverMode` drives the styling (scrim + white lockup over
  // photos; template-colored lockup on paper when there's no photo).
  const gridImages = (draft.gridImages ?? []).filter(Boolean);
  const requestedLayout = draft.layout ??
    (gridImages.length > 0 ? "collage" : draft.imageUrl ? "photo" : "typographic");
  const photoMode =
    requestedLayout === "collage" && gridImages.length > 0
      ? "grid"
      : requestedLayout === "photo" && draft.imageUrl
        ? "photo"
        : "none";
  // A photo "in the card" sits under the words on the theme's own designed
  // page, so the page is styled as a cover with no photo behind it (paper,
  // frame, the theme's art) and the picture is drawn in the lockup instead.
  const photoInCard = photoMode !== "none" && coverPhotoPlacement(draft, quietTheme) === "card";
  const coverMode = photoInCard ? "none" : photoMode;
  // Responsive collage: columns + banner adapt to the photo count so any number
  // (2, 3, 5, …) fills the frame with no empty cells. Shared with section grids.
  const { columns: gridColumns, firstSpans: gridFirstSpans } = photoGridLayout(gridImages.length);
  // A cover with nothing written on it has no text to read, so nothing that
  // exists for the text is left standing: the scrim that darkens the photo, the
  // plate that backs it, its rule and its ornament (see `data-cover-text` in
  // print.css). Not while the fields are revealed or one is open, when the empty
  // lines have to be there to be typed into.
  const insetPhoto = photoInCard ? coverInset(photoMode, gridImages, draft.imageUrl) : null;
  const coverTextEmpty =
    ![draft.title, draft.subtitle, draft.author, draft.edition].some((line) => line?.trim()) &&
    !showEmpty &&
    !prompts(draft.subtitle, draft.author, draft.edition) &&
    editingField === null;

  return (
    <article
      className="recipe-card recipe-card--cover recipe-card--cover-front"
      data-cover-mode={coverMode}
      data-cover-photo={photoInCard ? "card" : undefined}
      data-quiet-theme={quietTheme ? "true" : undefined}
      data-cover-text={coverTextMark(coverTextEmpty, photoInCard)}
      data-preview-hidden={previewHidden ? "true" : undefined}
    >
      <div
        className={`recipe-card__cover-photo ${coverMode === "grid" ? "recipe-card__cover-photo--grid" : ""}`}
        style={coverMode === "grid" ? ({ "--cover-grid-cols": gridColumns } as CSSProperties) : undefined}
        aria-hidden
      >
        {coverMode === "grid" &&
          gridImages.slice(0, 6).map((image, index) => (
            <span
              key={`${image}-${index}`}
              className={`recipe-card__cover-grid-cell ${
                gridFirstSpans && index === 0 ? "recipe-card__cover-grid-img--wide" : ""
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img referrerPolicy="no-referrer" src={image} alt="" className="recipe-card__cover-grid-img" {...photoFocus(collagePhotoElement("photo", index), image, "background")} />
              <span className="photo-unavailable-message">Photo unavailable</span>
            </span>
          ))}
        {coverMode === "photo" && (
          // eslint-disable-next-line @next/next/no-img-element
          <img referrerPolicy="no-referrer" src={draft.imageUrl} alt="" className="recipe-card__cover-image" {...photoFocus("photo", draft.imageUrl, "background")} />
        )}
        {coverMode === "photo" && <span className="photo-unavailable-message">Photo unavailable</span>}
      </div>
      <div className="recipe-card__cover-scrim" aria-hidden />
      <div className="recipe-card__cover-band" aria-hidden>
          {(template ?? draft.template) === "bistro" && <BistroCoverBandArt />}
        </div>
      {/* The cover's photo is changed from the page toolbar, like every other
          page's — not from a button floating on the artwork. */}
      {/* Decorative hooks the per-theme CSS turns on (frames/ornaments for
          Heirloom, Keepsake, etc.); hidden by default on photo-forward themes. */}
      <div className="recipe-card__cover-frame" aria-hidden />
      <TemplateDecoration
        template={template ?? draft.template}
        show={showDecoration && (template ?? draft.template) !== "bistro"}
      />
      <div className="recipe-card__cover-content">
        <span className="recipe-card__cover-ornament" aria-hidden />
        {coverField({
          name: "cover-kicker",
          value: draft.subtitle ?? "",
          removed: draft.subtitle === "",
          placeholder: "Add subtitle",
          ariaLabel: "Cover kicker",
          className: "recipe-card__cover-subtitle",
          onChange: (value) => set({ subtitle: value }),
        })}
        {coverField({
          name: "cover-title",
          value: draft.title,
          removed: !draft.title,
          placeholder: "Add title",
          ariaLabel: "Cover title",
          className: "recipe-card__cover-title",
          as: "h1",
          onChange: (value) => set({ title: value }),
        })}
        <div className="recipe-card__cover-rule" aria-hidden />
        {/* Whatever they typed, verbatim — no forced "Compiled by" prefix. */}
        {coverField({
          name: "cover-byline",
          value: draft.author ?? "",
          removed: draft.author === "",
          placeholder: "Add author",
          ariaLabel: "Cover byline",
          className: "recipe-card__cover-author",
          onChange: (value) => set({ author: value }),
        })}
        {coverField({
          name: "cover-edition",
          value: draft.edition ?? "",
          removed: draft.edition === "",
          placeholder: "Add edition",
          ariaLabel: "Cover edition or year",
          className: "recipe-card__cover-edition",
          onChange: (value) => set({ edition: value }),
        })}
        {insetPhoto}
      </div>
    </article>
  );
});

export interface TableOfContentsEntry {
  kind: "chapter" | "recipe";
  title: string;
  pageNumber?: number;
  chapterNumber?: number;
  /** This chapter heading is a repeat at the top of a contents page whose
      recipes carried over from the page before. */
  continued?: boolean;
}

export interface TableOfContentsInlineEdit {
  kicker: string;
  title: string;
  onKickerChange: (value: string) => void;
  onTitleChange: (value: string) => void;
}

// The contents page: chapters as headings, recipes indented beneath with dot
// leaders and the printed page they land on. The heading is editable; the
// entries themselves are generated from the sheet order in usePrintSheets and
// are never hand-maintained (a note in the page's toolbar says so).
export const TableOfContentsFace = memo(function TableOfContentsFace({
  entries,
  kicker,
  title,
  continued = false,
  previewHidden = false,
  inlineEdit,
}: {
  entries: TableOfContentsEntry[];
  kicker?: string;
  title?: string;
  /** A contents page after the first. It repeats neither the heading nor the
      editing affordances — it is the same list, still running. */
  continued?: boolean;
  previewHidden?: boolean;
  inlineEdit?: TableOfContentsInlineEdit;
}) {
  const el = useElements();
  const bookWords = useBookWords();
  const canEdit = Boolean(inlineEdit);
  // Which of the two headings is open, if any — local for the same reason a
  // cover's is: they write straight through `onKickerChange`/`onTitleChange`,
  // so the only question here is which one is a field right now.
  const [editingField, setEditingField] = useState<"kicker" | "title" | null>(null);
  // On mousedown with `preventDefault`, like a chapter opener's lines: these
  // write to project meta, which re-packs the book, so a `click` that had to
  // survive a re-render of this card would sometimes not arrive.
  const openHeading = (name: "kicker" | "title") => (event: ReactMouseEvent) => {
    event.preventDefault();
    setEditingField(name);
  };
  // "" once the cook clears a line: then it isn't printed (see
  // lib/book/contentsHeading).
  const kickerText = inlineEdit ? inlineEdit.kicker : contentsLineText("kicker", kicker);
  const titleText = inlineEdit ? inlineEdit.title : contentsLineText("title", title);
  // The heading is set once, on the first page; a continuation just says so
  // quietly and gives the rest of the page to the list. Only in the cook's
  // own label: one they cleared stays cleared here too. "continued" is the
  // book's word for it (lib/recipeHeadings.ts), and goes when the book
  // switches it off (lib/recipeFields `PrintedExtraId`) or removes the word.
  const continuedWord = bookWords?.continued ?? DEFAULT_PRINTED_WORDS.continued;
  const sayContinued = extraPrinted(useFieldSwitches(), "continued") && Boolean(continuedWord);
  const heading =
    continued && kickerText ? (
      <p {...el("kicker")} className="recipe-card__toc-kicker recipe-card__toc-kicker--continued">
        {sayContinued ? `${kickerText} ${continuedWord}` : kickerText}
      </p>
    ) : null;
  return (
    <article
      className="recipe-card recipe-card--toc"
      data-preview-hidden={previewHidden ? "true" : undefined}
    >
      {/* No `TemplateDecoration`: the contents is type alone. */}
      <div className="recipe-card__toc-content">
        {heading}
        {/* Click the words to change them, as on every other page. A line
            the cook clears is gone until the page toolbar puts it back, like
            any cleared line in a book. The entries below them are generated
            and are not editable. */}
        {continued ? null : canEdit && editingField === "kicker" ? (
          <textarea
            {...el("kicker")}
            autoFocus
            rows={1}
            className="recipe-card__inline-textarea recipe-card__toc-kicker"
            value={inlineEdit?.kicker ?? ""}
            placeholder="Contents"
            aria-label="Contents label"
            onChange={(event) => inlineEdit?.onKickerChange(event.target.value)}
            onBlur={() => setEditingField(null)}
            onKeyDown={(event) => {
              if (event.key === "Escape" || event.key === "Enter") {
                event.preventDefault();
                setEditingField(null);
              }
            }}
          />
        ) : !kickerText ? null : (
          <p
            {...el("kicker")}
            className={`recipe-card__toc-kicker ${canEdit ? "recipe-card__opener-field--editable" : ""}`}
            onMouseDown={canEdit ? openHeading("kicker") : undefined}
          >
            {kickerText}
          </p>
        )}
        {continued ? null : canEdit && editingField === "title" ? (
          <textarea
            {...el("title")}
            autoFocus
            rows={1}
            className="recipe-card__inline-textarea recipe-card__toc-title"
            value={inlineEdit?.title ?? ""}
            placeholder="What's inside"
            aria-label="Contents heading"
            onChange={(event) => inlineEdit?.onTitleChange(event.target.value)}
            onBlur={() => setEditingField(null)}
            onKeyDown={(event) => {
              if (event.key === "Escape" || event.key === "Enter") {
                event.preventDefault();
                setEditingField(null);
              }
            }}
          />
        ) : !titleText ? null : (
          <h1
            {...el("title")}
            className={`recipe-card__toc-title ${canEdit ? "recipe-card__opener-field--editable" : ""}`}
            onMouseDown={canEdit ? openHeading("title") : undefined}
          >
            {titleText}
          </h1>
        )}
        {entries.length === 0 && !continued && (
          // Screen only: a book with nothing in it yet still shows where its
          // contents go. Never printed, so an empty book prints a clean page.
          <p className="recipe-card__toc-empty no-print">
            Your recipes and chapters will be listed here as you add them.
          </p>
        )}
        {/* The entries are generated, so there is nothing to type here, but
            they are a part with a size of their own like any other: clicking
            them focuses the list, which brings up the text bar's Size. */}
        <ol
          {...el("entries", undefined, true)}
          className="recipe-card__toc-list"
          aria-label="Contents entries"
        >
          {entries.map((entry, index) =>
            entry.kind === "chapter" ? (
              <li
                key={`c-${index}`}
                className={`recipe-card__toc-chapter${
                  entry.continued ? " recipe-card__toc-chapter--continued" : ""
                }`}
              >
                <span className="recipe-card__toc-chapter-name">
                  {entry.title}
                  {entry.continued && sayContinued && (
                    <span className="recipe-card__toc-chapter-continued"> ({continuedWord})</span>
                  )}
                </span>
                {entry.pageNumber !== undefined && (
                  <span className="recipe-card__toc-pg">{entry.pageNumber}</span>
                )}
              </li>
            ) : (
              <li key={`r-${index}`} className="recipe-card__toc-recipe">
                <span className="recipe-card__toc-recipe-name">{entry.title}</span>
                <span className="recipe-card__toc-leader" aria-hidden />
                {entry.pageNumber !== undefined && (
                  <span className="recipe-card__toc-pg">{entry.pageNumber}</span>
                )}
              </li>
            ),
          )}
        </ol>
      </div>
    </article>
  );
});
