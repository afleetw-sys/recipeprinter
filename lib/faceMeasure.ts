import type { RecipeFace } from "@/lib/recipeCardLayout";

// Shared DOM-measurement primitives for the print card faces. Extracted from
// RecipeFaceMeasurer so the correction loop AND the measurement harness
// (app/print/harness) read overflow the exact same way — the harness's
// "does this face clip?" verdict is only trustworthy if it measures overflow
// with the identical geometry the live corrector uses.

export const OVERFLOW_TOLERANCE_PX = 1;

export const INGREDIENT_ITEM_SELECTOR = ".recipe-card__ingredients li";
export const INSTRUCTION_ITEM_SELECTOR = ".recipe-card__method li";
/** A block after the steps (`RecipeFace.tail`), moved whole like a step. */
export const TAIL_ITEM_SELECTOR = ".recipe-card__tail-item";

export function blankStackedFace(): RecipeFace {
  return blankFace("stacked");
}

/** An empty face in this layout: where the measurer moves lines that don't fit
    onto a face that doesn't exist yet. A side-by-side recipe's next page stays
    side by side. */
export function blankFace(layout: RecipeFace["layout"]): RecipeFace {
  return { ingredients: [], instructions: [], layout };
}

export function isEmptyFace(face: RecipeFace): boolean {
  return face.ingredients.length === 0 && face.instructions.length === 0 && !face.tail?.length;
}

// Positive = overflowing by this many px, negative = this much real slack.
// Deliberately *not* `cardEl.scrollHeight` vs `minHeight`: the footer is
// `position: absolute; bottom: ...`, anchored near the card's bottom
// regardless of how much content sits above it, so the whole card's
// scrollHeight always reads close to minHeight whether or not the content
// actually fills that space — real for detecting overflow (content that
// pushes past the footer's position genuinely extends scrollHeight further),
// structurally blind to slack (an under-filled face still measures "full"
// because the footer is still sitting right where it always sits).
//
// `.cols` itself is *also* a `flex: 1` child of the card (see globals.css),
// so it has exactly the same problem: it always stretches to fill the space
// between the header and the card's bottom edge regardless of how much (or
// how little) is actually inside it, and `scrollHeight` reports that
// stretched box, not the content. A face with little or no content — most
// visibly one with zero ingredients/instructions, which a previous reflow
// pass can genuinely produce — then measures as "full" (and can even read as
// mildly *overflowing*, since the flex-allocated box runs a few px past the
// footer's actual position) even though there's nothing rendered in it at
// all, which used to send the reflow loop into a spiral: it would try to
// relieve that phantom overflow, find nothing left to pop, and land the
// whole recipe permanently stranded off the first page. Measuring the real
// bottom edge of `.cols`' own children instead — 0 when it has none — reads
// the actual content honestly regardless of how the flex box around it is
// sized.
// The real content leaves whose bottom edge represents actual ink on the
// face: section labels ("Ingredients"/"Steps"), group subtitles, and the
// ingredient/step lines themselves. Deliberately NOT `.cols`' direct children
// (the `<section>`/column wrappers): those are flex boxes that stretch to fill
// the card, so an under-filled face's wrapper still reaches near the card
// bottom even though its few lines of text sit up top — measuring the wrapper
// reported phantom overflow (≈ the footer's height) on nearly-empty faces.
// Measuring the leaves reads the true content bottom regardless of how the
// flex boxes around them are sized.
const CONTENT_LEAF_SELECTOR =
  ".recipe-card__ingredients li, .recipe-card__method li, .recipe-card__label, .recipe-card__section-title, .recipe-card__tail-item";

// `useWideColumns` measures its chunks by rendering a hidden copy of every
// item into `.recipe-card__section-groups--probe` (absolutely positioned at
// `left: -9999px`). That copy still has real geometry and its `li`s match the
// selectors above, so any measurement that doesn't exclude it is reading the
// probe instead of the printed content — and the probe is a single tall stack
// of every chunk, so it is both taller than a settled two-column section and
// ordered *before* the real items in the DOM. That corrupted overflow
// readings and, because `takeLeadingItems` indexes from the front, meant the
// pull was sizing items from probe geometry rather than where they'd land.
const PROBE_CONTAINER_SELECTOR = ".recipe-card__section-groups--probe";

function isProbeContent(el: Element): boolean {
  return el.closest(PROBE_CONTAINER_SELECTOR) !== null;
}

function realContentElements(root: ParentNode, selector: string): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((el) => !isProbeContent(el));
}

// A plain CSS length ("1.6in", "150px") read off a custom property, in CSS px.
// Keep-out values are written as simple lengths for exactly this reason.
function customLengthPx(el: HTMLElement, name: string): number {
  const match = getComputedStyle(el).getPropertyValue(name).trim().match(/^(-?[\d.]+)(in|px)$/);
  if (!match) return 0;
  const value = parseFloat(match[1]);
  return match[2] === "in" ? value * 96 : value;
}

/**
 * The card's bottom keep-out corner, if its template declares one: art that
 * stands taller than the rest of the card's foot but only across part of its
 * width (Garden's tomatoes over its low hills, Halloween's headstone). A line
 * of content whose box reaches into that corner's columns has to stop above
 * the corner's top; everything else runs down to the card's normal limit.
 * Declared in CSS as `--recipe-card-keepout-w` / `--recipe-card-keepout-h`,
 * measured from the card's bottom edge and its right edge, or its left edge
 * when `--recipe-card-keepout-side` is `left`. Returns null when there is
 * none, which keeps every other template measuring exactly as before.
 */
function keepOutCorner(cardEl: HTMLElement): { left: number; right: number; top: number } | null {
  // The cook's art size (lib/artScale.ts) grows the art in its corner, so the
  // corner it keeps clear grows with it. Plain number, set on the page root.
  const art = parseFloat(getComputedStyle(cardEl).getPropertyValue("--recipe-art-scale")) || 1;
  const w = customLengthPx(cardEl, "--recipe-card-keepout-w") * art;
  const h = customLengthPx(cardEl, "--recipe-card-keepout-h") * art;
  if (w <= 0 || h <= 0) return null;
  const rect = cardEl.getBoundingClientRect();
  const scale = screenScale(cardEl);
  const top = rect.bottom - h * scale;
  return getComputedStyle(cardEl).getPropertyValue("--recipe-card-keepout-side").trim() === "left"
    ? { left: rect.left, right: rect.left + w * scale, top }
    : { left: rect.right - w * scale, right: rect.right, top };
}

/** The boxes of a leaf's rendered lines (and inline pieces), in screen px.
    Falls back to the leaf's own box where ranges give nothing (jsdom). */
function lineRects(leaf: HTMLElement): DOMRect[] {
  const range = leaf.ownerDocument.createRange();
  range.selectNodeContents(leaf);
  const rects = typeof range.getClientRects === "function" ? Array.from(range.getClientRects()) : [];
  return rects.length > 0 ? rects.filter((r) => r.width > 0 && r.height > 0) : [leaf.getBoundingClientRect()];
}

/**
 * Screen px per CSS px for this card. Every rect here is in screen px, which a
 * transformed ancestor (the preview's `.recipe-page-scaler`) scales, while
 * computed styles (padding, margins, custom lengths) stay in CSS px. Anything
 * that combines the two has to convert one into the other first, or it is only
 * right at a scale of 1.
 */
function screenScale(el: HTMLElement): number {
  return el.offsetWidth > 0 ? el.getBoundingClientRect().width / el.offsetWidth : 1;
}

export function colsOverflowPx(cardEl: HTMLElement): number {
  const cols = cardEl.querySelector<HTMLElement>(".recipe-card__cols");
  if (!cols) return 0;
  return overflowWithinPx(cardEl, cols, cols.getBoundingClientRect().top);
}

/**
 * One column's own overflow: how far the lowest line of the ingredients (or
 * the steps) runs past the card's limit, read exactly as `colsOverflowPx`
 * reads the whole face. Side by side, the two columns end at different
 * heights, and the measurer has to know which one is over (and how much room
 * the shorter one has) to move the right lines. 0 when the face has no such
 * column; negative is that column's slack.
 */
export function sectionOverflowPx(cardEl: HTMLElement, sectionSelector: ".recipe-card__ingredients" | ".recipe-card__method"): number {
  const cols = cardEl.querySelector<HTMLElement>(".recipe-card__cols");
  const section = realContentElements(cardEl, sectionSelector)[0];
  if (!cols || !section) return 0;
  return overflowWithinPx(cardEl, section, cols.getBoundingClientRect().top);
}

function overflowWithinPx(cardEl: HTMLElement, root: HTMLElement, colsTop: number): number {
  const footer = cardEl.querySelector<HTMLElement>(".recipe-card__footer");
  const corner = keepOutCorner(cardEl);
  let contentBottom = colsTop;
  // How far the lowest line reaching into the keep-out corner runs past the
  // corner's top (it only matters when positive).
  let cornerOverrun = Number.NEGATIVE_INFINITY;
  for (const leaf of realContentElements(root, CONTENT_LEAF_SELECTOR)) {
    const rect = leaf.getBoundingClientRect();
    contentBottom = Math.max(contentBottom, rect.bottom);
    if (corner && rect.right > corner.left && rect.left < corner.right && rect.bottom > corner.top) {
      // Read the lines, not the box: a step that wraps around the art (Fall's
      // pumpkins) keeps its full-width box while its lines beside the art
      // stop short of it.
      for (const line of lineRects(leaf)) {
        if (line.right > corner.left && line.left < corner.right) cornerOverrun = Math.max(cornerOverrun, line.bottom - corner.top);
      }
    }
  }
  // Several templates (and every 6x4 card, regardless of template) hide the
  // footer entirely via `display: none` when it has no source link to show
  // — it still matches the selector, but its rect collapses to 0/0/0/0,
  // which isn't a real "the footer starts at the top of the viewport"
  // position. Falling back to the card's own padded bottom edge in that case
  // (same as when the selector matches nothing at all) is what the footer's
  // position would've reserved anyway, had it been rendered.
  const footerRect = footer?.getBoundingClientRect();
  const footerTop =
    footerRect && (footerRect.width > 0 || footerRect.height > 0)
      ? footerRect.top
      : cardEl.getBoundingClientRect().bottom -
        (parseFloat(getComputedStyle(cardEl).paddingBottom) || 0) * screenScale(cardEl);
  // A line running into the keep-out corner is overflow like any other. But
  // the corner only counts once something is actually in it: slack is read
  // against the normal limit, because the next line pulled up lands wherever
  // the layout puts it (a lone first step goes in the left column, nowhere
  // near the corner), and one that does land in the corner reads as overflow
  // here on the next pass and is pushed back.
  const overflow = contentBottom - footerTop;
  return cornerOverrun > 0 ? Math.max(overflow, cornerOverrun) : overflow;
}

// Real, printed items only — never the hidden column-measurement probe (see
// `PROBE_CONTAINER_SELECTOR`). The order matters as much as the values: these
// heights are indexed from the front by the pull and from the back by the pop,
// so including the probe's copies both doubled the list and put non-printing
// geometry at index 0.
export function realItemHeights(cardEl: HTMLElement, selector: string): number[] {
  return realContentElements(cardEl, selector).map((el) => el.getBoundingClientRect().height);
}

export interface FaceMeasureDetail {
  /** Positive = overflowing by this many px (same value as colsOverflowPx). */
  overflowPx: number;
  /** The vertical space the `.cols` content is allowed to occupy on this face. */
  availableHeightPx: number;
  /** Tallest single ingredient/instruction line on the face. */
  tallestItemPx: number;
  /** Height of this face's FIRST content line — what it would cost the
      previous face to pull it up. Drives the avoidable-underfill check. */
  firstItemPx: number;
  /** True when this face's first line is a step rather than an ingredient. */
  firstItemIsInstruction: boolean;
  /** Height (incl. margins) of the section label that first line sits under —
      the extra cost a face pays to receive it if it has no such section yet. */
  firstItemLabelPx: number;
  hasIngredients: boolean;
  hasInstructions: boolean;
}

/**
 * Height of a section's label ("INGREDIENTS" / "STEPS"), margins included.
 *
 * Exported because it is a COST as well as a measurement: a face that gains
 * its first ingredient or step also gains this label, and the pull in
 * RecipeFaceMeasurer has to charge it against the slack it is spending. That
 * calculation used to carry its own copy of these four lines — which is the
 * one thing this module exists to prevent, since a corrector measuring a
 * label differently from the harness makes the harness's verdict meaningless.
 *
 * `sectionSelector` is the section wrapper (`.recipe-card__ingredients` or
 * `.recipe-card__method`); the label is found inside it.
 */
export function labelHeightPx(cardEl: HTMLElement, sectionSelector: string): number {
  const label = cardEl.querySelector<HTMLElement>(`${sectionSelector} .recipe-card__label`);
  if (!label) return 0;
  const style = getComputedStyle(label);
  return (
    label.getBoundingClientRect().height +
    ((parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0)) * screenScale(cardEl)
  );
}

// Richer measurement used by the harness's failure categorization: alongside
// the overflow, it reports how much room the face's content had and the height
// of its single tallest line. A face that overflows where the tallest line
// alone already exceeds the available height is an *unbreakable-oversized*
// item (no split can rescue it — it needs smaller type), which is a different
// problem from a *repackable* overflow that a better packer can fix.
export function faceMeasureDetail(cardEl: HTMLElement): FaceMeasureDetail {
  const overflowPx = colsOverflowPx(cardEl);
  const cols = cardEl.querySelector<HTMLElement>(".recipe-card__cols");
  const footer = cardEl.querySelector<HTMLElement>(".recipe-card__footer");
  let availableHeightPx = 0;
  if (cols) {
    const colsTop = cols.getBoundingClientRect().top;
    const footerRect = footer?.getBoundingClientRect();
    const footerTop =
      footerRect && (footerRect.width > 0 || footerRect.height > 0)
        ? footerRect.top
        : cardEl.getBoundingClientRect().bottom -
          (parseFloat(getComputedStyle(cardEl).paddingBottom) || 0) * screenScale(cardEl);
    availableHeightPx = footerTop - colsTop;
  }
  const ingredientHeights = realItemHeights(cardEl, INGREDIENT_ITEM_SELECTOR);
  const instructionHeights = realItemHeights(cardEl, INSTRUCTION_ITEM_SELECTOR);
  const itemHeights = [...ingredientHeights, ...instructionHeights, ...realItemHeights(cardEl, TAIL_ITEM_SELECTOR)];
  const tallestItemPx = itemHeights.reduce((max, h) => Math.max(max, h), 0);
  // Ingredients always precede instructions in the flow, so the face's first
  // line is its first ingredient when it has any, else its first step.
  const firstItemPx = ingredientHeights[0] ?? instructionHeights[0] ?? 0;
  const firstItemIsInstruction = ingredientHeights.length === 0 && instructionHeights.length > 0;
  const firstItemLabelPx = labelHeightPx(
    cardEl,
    firstItemIsInstruction ? ".recipe-card__method" : ".recipe-card__ingredients",
  );
  return {
    overflowPx,
    availableHeightPx,
    tallestItemPx,
    firstItemPx,
    firstItemIsInstruction,
    firstItemLabelPx,
    hasIngredients: ingredientHeights.length > 0,
    hasInstructions: instructionHeights.length > 0,
  };
}

// ── Pure, DOM-free invariant checks on a settled page list ─────────────────
// These need no browser — a plain array of faces is enough — so both the
// harness and any future unit test can assert them directly.

export interface FaceInvariantResult {
  /** INV-2: every source item appears exactly once, in original order. */
  complete: boolean;
  /** INV-3: no non-first face is empty. */
  noEmptyFace: boolean;
  /** INV-4: within the flow, all ingredients precede all instructions. */
  ingredientsBeforeInstructions: boolean;
}

// Compares the flattened item indices the faces actually carry against the
// full recipe's item count. `indexOf` maps a placed item back to its position
// in the original array; a correct split visits 0..n-1 exactly once in order.
export function checkPageInvariants(
  pages: RecipeFace[],
  ingredientCount: number,
  instructionCount: number,
  ingredientIndexOf: (item: RecipeFace["ingredients"][number]) => number,
  instructionIndexOf: (item: RecipeFace["instructions"][number]) => number,
  /** What should print after the steps, in order (`RecipeFace.tail`). Every
      piece must appear exactly once, in order, across the faces. */
  tail: readonly string[] = [],
): FaceInvariantResult {
  const ingredientIndices: number[] = [];
  const instructionIndices: number[] = [];
  for (const page of pages) {
    for (const ing of page.ingredients) ingredientIndices.push(ingredientIndexOf(ing));
    for (const step of page.instructions) instructionIndices.push(instructionIndexOf(step));
  }

  const isIdentitySequence = (indices: number[], count: number) =>
    indices.length === count && indices.every((value, i) => value === i);

  const placedTail = pages.flatMap((page) => page.tail ?? []);
  const complete =
    isIdentitySequence(ingredientIndices, ingredientCount) &&
    isIdentitySequence(instructionIndices, instructionCount) &&
    placedTail.length === tail.length &&
    placedTail.every((piece, i) => piece === tail[i]);

  const noEmptyFace = pages.every((page, i) => i === 0 || !isEmptyFace(page));

  // Once any face carries an instruction, no later face may introduce a fresh
  // ingredient — the pop/pull logic (and the future packer) both rely on
  // ingredients fully preceding instructions in the placed flow.
  let seenInstruction = false;
  let ingredientsBeforeInstructions = true;
  for (const page of pages) {
    if (seenInstruction && page.ingredients.length > 0) {
      ingredientsBeforeInstructions = false;
      break;
    }
    if (page.instructions.length > 0) seenInstruction = true;
  }

  return { complete, noEmptyFace, ingredientsBeforeInstructions };
}
