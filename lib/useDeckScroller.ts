"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { TOUCH_ZOOM_RANGE, pageOverflowsDeck, zoomFromPinch, zoomFromWheel } from "@/lib/deckZoom";

/** A recipe card's 100% on a desktop, as a share of the window fit. */
const CARD_FIT_SHARE = 0.75;
import type { PrintCardSize } from "@/types/recipe";
import { COMPACT_QUERY } from "@/lib/breakpoints";

const PREVIEW_SELECTOR = ".recipe-page-scaler";
/** Mirrors `scroll-padding-top` on `.recipe-page-deck` in app/print/print.css.
    Reserves room above every card for its floating controls (front/back flip +
    Edit), which would otherwise tuck behind the sticky top bar. */
const DECK_SCROLL_PADDING_TOP = 72;

/** How long after the last pinch event the gesture counts as finished. Long
    enough to ride out the gaps between events in a slow pinch, short enough
    that the settle still feels like part of the same movement. */
const ZOOM_SETTLE_MS = 140;

/**
 * Which layout /print uses: the phone one (a page per screen, the top bar and
 * the bottom bar of tools) or the desktop one (the rail, the deck and the
 * settings panel). Exported because the print page has to ask the same
 * question, and a second copy is a second thing to remember to change.
 *
 * Mouse and trackpad: a window 820px wide or narrower, as always.
 *
 * Touch: chosen by the DEVICE, so it never changes when the tablet is turned
 * over (Amelia, 2026-11-10: a tablet keeps one layout both ways up). A screen
 * whose short side is 1000px or more (the 13-inch iPads, 1024 x 1366) gets
 * the desktop layout, as Safari already treats an iPad as a Mac and most
 * sites and editors give it theirs (Amelia, 2026-11-13). Every smaller screen
 * (phones, the iPad mini, the 11-inch iPads) keeps the phone layout: an
 * 11-inch iPad held upright is 820-834px wide, and there the desktop layout's
 * rail and settings panel left the card about 270px of a screen the phone
 * layout gives it all of, measured in the iPad simulator. `device-width` and
 * `device-height` are the screen's, not the window's, so checking both is the
 * same either way round. A window under 820px is the phone layout on any
 * device: an iPad in Split View is a narrow window.
 *
 * It was "any touch screen up to 1366px" before, which put the desktop layout
 * out of reach of every iPad, the 13-inch included.
 *
 * The query lives in lib/breakpoints.json as `compact`, the app's phone
 * layout. print.css and globals.css spell it out in their phone blocks and its
 * opposite (`expanded`) in their desktop blocks; the design-system audit fails
 * if any copy stops matching.
 */
export const DECK_MOBILE_QUERY = COMPACT_QUERY;

/** Server-safe: false before hydration, where there is no viewport to measure. */
export function isDeckMobile(): boolean {
  return typeof window !== "undefined" && window.matchMedia(DECK_MOBILE_QUERY).matches;
}

/** The deck's side padding, both sides together (print.css). A phone keeps
    a little either side of its page, so the page's edge shows. */
function deckSideRoom(): number {
  return isDeckMobile() ? 24 : 40;
}

/** On a phone, the room above each page for its floating toolbar and the page
    count (print.css), so neither covers the top of the page, the title. */
const MOBILE_PAGE_TOP = 56;

/** And the room below a page whose height is what limits it (a tablet, or a
    short phone): without it the page's foot sat flush on the bottom bar and
    read as running under it. A phone held upright runs out of width first,
    so this never touches it. */
const MOBILE_PAGE_BOTTOM = 16;

/** `isDeckMobile`, kept current as the window crosses the breakpoint. For
    what decides layout in JS rather than a class CSS can switch. */
export function useDeckMobile(): boolean {
  const [mobile, setMobile] = useState(isDeckMobile);
  useEffect(() => {
    const mql = window.matchMedia(DECK_MOBILE_QUERY);
    const update = () => setMobile(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);
  return mobile;
}

/**
 * The element CSS actually snaps for this slide — which differs by mode.
 *
 * A cookbook spread snaps the SLIDE; a recipe card snaps its `.recipe-page-
 * scaler` (see the two `scroll-snap-align: center` rules in print.css). Aiming
 * a programmatic scroll at the wrong one is aiming at a position the browser
 * does not consider a snap point, which it then corrects with a visible jump.
 */
function snapTargetIn(slide: HTMLElement, sheet?: number | null): HTMLElement {
  if (getComputedStyle(slide).scrollSnapAlign !== "none") return slide;
  // A phone's book spread snaps its pages' cells, a screen each (print.css):
  // the one for `sheet` when the jump is to a particular page, else the first.
  const cell =
    (sheet != null
      ? slide.querySelector<HTMLElement>(`.recipe-spread__cell[data-focus-sheet="${sheet}"]`)
      : null) ?? slide.querySelector<HTMLElement>(".recipe-spread__cell");
  if (cell && getComputedStyle(cell).scrollSnapAlign !== "none") return cell;
  return slide.querySelector<HTMLElement>(PREVIEW_SELECTOR) ?? slide;
}

/**
 * Where the browser would rest this slide, computed the way CSS scroll-snap
 * computes it: against the SNAPPORT (the scrollport inset by `scroll-padding`),
 * honouring the target's own `scroll-snap-align`.
 *
 * This used to be hand-rolled as `top - max(72, (clientHeight - height) / 2)`,
 * which ignored `scroll-padding-top: 72px` entirely and so landed every card
 * 36px — half the padding — off the real snap point. `scrollDeckTo` suspends
 * snapping for the animation and restores it on `scrollend` on the premise
 * that "we always scroll to a snap point, so restoring moves nothing"; the
 * premise was false, so restoring moved everything by 36px. That correction,
 * arriving just after the scroll appeared to finish, is the overshoot-then-
 * catch glitch. Deriving the target from the same inputs CSS uses makes the
 * premise true instead of approximately true.
 */
function snapScrollTopFor(deck: HTMLElement, slide: HTMLElement, sheet?: number | null): number {
  const target = snapTargetIn(slide, sheet);
  const deckStyle = getComputedStyle(deck);
  const padTop = parseFloat(deckStyle.scrollPaddingTop) || 0;
  const padBottom = parseFloat(deckStyle.scrollPaddingBottom) || 0;
  const deckRect = deck.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  const top = rect.top - deckRect.top + deck.scrollTop;
  // One value applies to both axes; two are block-then-inline. This deck
  // scrolls in the block axis, so the first value is the one that governs.
  const align = getComputedStyle(target).scrollSnapAlign.split(" ")[0];
  if (align === "start") return top - padTop;
  if (align === "end") return top + rect.height - (deck.clientHeight - padBottom);
  const snapportHeight = deck.clientHeight - padTop - padBottom;
  return top - padTop - (snapportHeight - rect.height) / 2;
}

interface UseDeckScrollerOptions {
  activeNavIndex: number;
  setActiveNavIndex: Dispatch<SetStateAction<number>>;
  navItemsLength: number;
  cardSize: PrintCardSize;
  sheetsLength: number;
  continueOnBack: boolean;
  singleRecipePrintView: boolean;
  pageWidth: number;
  pageHeight: number;
  /** Anything outside this hook that changes how much room the deck has —
      folding a side panel away, for instance. The ResizeObserver alone is not
      enough: collapsing a grid column settles over more than one frame, and the
      observation that lands can be the one taken before the track resolved,
      leaving the scale sized for the old width. Changing this re-measures. */
  layoutKey?: string;
  /** The cook's own zoom, multiplied onto the fit-to-viewport scale. 1 is fit. */
  zoom?: number;
  /** Bounds for the pinch gesture, matching the +/- control's own. */
  zoomRange?: { min: number; max: number };
  /** Set the zoom from a trackpad pinch. Omit to leave the gesture alone. */
  onZoomChange?: (zoom: number) => void;
  /**
   * Told which import card the deck has settled on, or null for a real page.
   *
   * Importing and failed cards are slides like any other, but they sit outside
   * the sheets pipeline and so have no entry in `slideRefs`. Without this the
   * scroll sync could only answer with the nearest PAGE, which meant scrolling
   * onto an error selected the recipe above it and then re-centred on that
   * recipe, carrying the deck back up and away from the thing being read.
   */
  onImportSlideChange?: (importId: string | null) => void;
}

// One pending "restore snapping" cleanup per deck, so back-to-back programmatic
// scrolls don't pile up listeners/timers.
const pendingSnapRestore = new WeakMap<HTMLElement, () => void>();

export function scrollDeckTo(deck: HTMLDivElement, options: ScrollToOptions) {
  if (options.behavior === "smooth") {
    // Mandatory snapping fights a programmatic smooth scroll — it can pull the
    // animation to an intermediate card. So suspend snapping for the duration
    // of the animation and restore it the instant the scroll LANDS.
    //
    // Restoring on landing — rather than on the user's next gesture — is what
    // makes mandatory feel like a single snap: we always scroll to the exact
    // rounded centre, which IS a snap point, so re-enabling snapping finds us
    // already snapped and moves nothing. Turning it back on mid-gesture instead
    // is what made mandatory read as a double snap.
    //
    // "Landed" is watched for, not timed. Safari has no `scrollend`, and the
    // 600ms timer that stood in for it turned snapping back on under any
    // scroll still moving then (a busy or slow device), which pulled the deck
    // back to the page it was leaving. The scroll has landed when it reaches
    // the target, or stops moving (the cook took over, or the browser
    // clamped it), with a cap so snapping can't stay off for good.
    pendingSnapRestore.get(deck)?.();
    deck.style.scrollSnapType = "none";
    // Read by a field that opens on the page being scrolled to
    // (components/InlineRichField.tsx).
    deck.dataset.deckMoving = "true";
    const target = options.top;
    const started = performance.now();
    let frame = 0;
    let last = deck.scrollTop;
    let stillFrames = 0;
    const restore = () => {
      deck.style.scrollSnapType = "";
      delete deck.dataset.deckMoving;
      deck.removeEventListener("scrollend", restore);
      window.cancelAnimationFrame(frame);
      pendingSnapRestore.delete(deck);
    };
    const watch = () => {
      const now = deck.scrollTop;
      stillFrames = now === last ? stillFrames + 1 : 0;
      last = now;
      const arrived = target === undefined || Math.abs(now - target) < 1;
      if (arrived || stillFrames >= 8 || performance.now() - started > 3000) {
        restore();
        return;
      }
      frame = window.requestAnimationFrame(watch);
    };
    pendingSnapRestore.set(deck, restore);
    deck.addEventListener("scrollend", restore, { once: true });
    frame = window.requestAnimationFrame(watch);
  }
  deck.scrollTo(options);
}


/**
 * Owns the print page's scrollable deck: which face (front/back) is showing,
 * the scale that fits each page to the viewport, and scrolling to a given
 * slide. Native CSS scroll-snap owns wheel/touch settling; this hook keeps
 * React state in sync and handles explicit nav clicks.
 * `deckRef`/`slideRefs` are returned for the page to attach to the actual
 * deck and slide DOM nodes it renders.
 */
export function useDeckScroller({
  activeNavIndex,
  setActiveNavIndex,
  onImportSlideChange,
  navItemsLength,
  cardSize,
  sheetsLength,
  continueOnBack,
  singleRecipePrintView,
  pageWidth,
  pageHeight,
  layoutKey,
  zoom = 1,
  zoomRange,
  onZoomChange,
}: UseDeckScrollerOptions) {
  const [canvasSide, setCanvasSide] = useState<"front" | "back">("front");
  /**
   * How much of a page fits this window — the deck's own business, changed by
   * resizing the window, folding a panel away, or switching card size.
   *
   * Held apart from the cook's zoom, which multiplies it, because the two mean
   * different things to the deck: a new FIT is a new layout and the active page
   * should be re-centred in it, while a zoom is someone leaning in on the page
   * they are already looking at and must leave their position alone. Both used
   * to arrive as one `deckScale`, so every zoom notch re-centred the active
   * page and threw away where they were looking.
   */
  const [fitScale, setFitScale] = useState(0.5);
  const deckScale = fitScale * zoom;
  /** Read by the gesture-end callback, which is bound once and must not close
      over a stale scale. */
  const deckScaleRef = useRef(deckScale);
  deckScaleRef.current = deckScale;
  // The deck element, held two ways on purpose. `deckRef` is what the scrolling
  // helpers below read on demand; `deckNode` is the same element as STATE, so an
  // effect that binds a listener to it re-runs when React hands us a different
  // element.
  //
  // That distinction is load-bearing. The print page unmounts its whole editor
  // behind a loading gate (`items === null || projectLoading || cookbookAccess
  // === "loading"` in app/print/page.tsx) — which a signed-in cook passes
  // through more than once on a refresh, as auth resolves and the saved project
  // and its unlock are fetched. Each pass mounts a NEW deck element, while the
  // things these effects watched (page count, card size) stayed put — so the
  // scroll listener went on living on the discarded element. Scrolling then
  // selected nothing at all, while clicking a page in the rail still worked,
  // because that writes the selection directly. Depending on the node itself is
  // what makes a remount re-bind.
  const deckRef = useRef<HTMLDivElement | null>(null);
  const [deckNode, setDeckNode] = useState<HTMLDivElement | null>(null);
  const attachDeck = useCallback((node: HTMLDivElement | null) => {
    deckRef.current = node;
    setDeckNode(node);
  }, []);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  // While we scroll the deck programmatically (after a click), ignore the
  // scroll-driven selection so it doesn't yank the outline back to whichever
  // page is momentarily centred mid-animation.
  const suppressScrollSyncRef = useRef(false);
  /** True between the first wheel event of a pinch and its settle. Declared up
      here because `applyDeckGeometry` below reads it, and a ref declared after
      the callback that uses it only works while nothing calls that callback
      during render. */
  const zoomGestureRef = useRef(false);
  const scrollSyncTimerRef = useRef<number | undefined>(undefined);
  // Content-space center of each slide, cached so the scroll listener can find the
  // closest slide by arithmetic instead of measuring every slide on every
  // frame. Slide positions only change with count / scale / size, never with
  // scroll position, so this is recomputed on those changes (via the dirty
  // flag), not per scroll event — which is what forced a synchronous reflow on
  // every frame of a scroll on large decks.
  const slideCentersRef = useRef<{ top: number; left: number }[]>([]);
  const centersDirtyRef = useRef(true);
  // The deck's total scrollable height when those centers were measured. Any
  // change means the slides moved — pages added, a layout swapped in, art that
  // resized a page — so the cache is stale even though nothing the effects below
  // watch has changed. One property read per scroll event (not per slide) buys
  // a cache that can't silently rot.
  const measuredScrollHeightRef = useRef(0);

  const measureSlideCenters = useCallback(() => {
    const deck = deckRef.current;
    if (!deck) return;
    // The deck swaps its slides for a loading state while a layout is being
    // measured (see `previewMeasuring`). Measuring THEN would cache a center of
    // zero for every slide and clear the dirty flag — and since nothing marks it
    // dirty again when the slides come back, every later scroll would find all
    // centers equidistant and settle on the first one. That is the "scrolling
    // doesn't move the selection, it just sits on the cover" bug. Nothing
    // mounted means nothing to measure: stay dirty and try again next scroll.
    if (!slideRefs.current.some(Boolean)) return;
    measuredScrollHeightRef.current = deck.scrollHeight;
    const deckRect = deck.getBoundingClientRect();
    const { scrollTop, scrollLeft } = deck;
    slideCentersRef.current = slideRefs.current.map((slide) => {
      if (!slide) return { top: 0, left: 0 };
      /**
       * The centre of whatever the browser SNAPS, which is not always the
       * page inside the slide.
       *
       * This used to take the first `.recipe-page-scaler` it found, always.
       * For a recipe card that is right, because the scaler is what carries
       * `scroll-snap-align`. For a cookbook the SLIDE carries it — and a
       * cookbook slide is a spread, so the first scaler in it is the LEFT
       * page, sitting off to one side of the point the browser rests at.
       *
       * The deck then held two different answers to "where does this slide
       * come to rest": this one, used to decide which page you are looking
       * at, and `snapTargetIn`, used to scroll there. Scrolling landed on the
       * browser's answer and the deck read it against its own, which is the
       * scroll going past a page and being pulled back onto it. Cookbooks
       * only, because on a card the two answers are the same element.
       *
       * TOC pages escaped it by having no scaler to find, so they fell to the
       * slide-based branch below, which is the right answer for a cookbook by
       * accident.
       */
      // A phone's stacked spread is two screens, and either one is "on" the
      // spread: its middle is the boundary between them, never further than
      // half a screen from what you are looking at.
      const snapTarget = snapTargetIn(slide);
      const target = snapTarget.classList.contains("recipe-spread__cell") ? slide : snapTarget;
      const rect = target.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          top: rect.top - deckRect.top + scrollTop + rect.height / 2,
          left: rect.left - deckRect.left + scrollLeft + rect.width / 2,
        };
      }
      return {
        top: slide.offsetTop + slide.offsetHeight / 2,
        left: slide.offsetLeft + slide.offsetWidth / 2,
      };
    });
    centersDirtyRef.current = false;
  }, []);

  // Keep the active recipe valid as the page list changes (size / two-sided).
  useEffect(() => {
    setActiveNavIndex((index) => Math.min(index, Math.max(0, navItemsLength - 1)));
  }, [navItemsLength, setActiveNavIndex]);

  // Always start a freshly selected recipe on its front face.
  useEffect(() => {
    setCanvasSide("front");
  }, [activeNavIndex, continueOnBack]);

  /**
   * The deck's own geometry for a given page scale: the pad that rests the
   * first page in the centre, and whether a page has outgrown the window.
   *
   * Its own function because it has two callers that know the scale at
   * different moments. Remeasuring the fit knows it (below), and so does a
   * zoom, which changes the scale without changing anything measurable about
   * the window. It used to live only in the first, so a zoom moved the pages a
   * whole commit before the padding underneath them caught up — and the
   * correction that keeps the page still ran in the gap between, against
   * geometry that was about to change under it.
   */
  const applyDeckGeometry = useCallback(
    (el: HTMLDivElement, scale: number) => {
      // Phones scroll the same vertical stack as the desktop deck (they used
      // to be a sideways filmstrip with its own geometry), so one set of
      // centring rules serves both.
      const availW = el.clientWidth - deckSideRoom();
      const availH = el.clientHeight;
      if (availW <= 0 || availH <= 0) return;
      // Centre the first card inside the SNAPPORT (the viewport inset by
      // `scroll-padding-top` AND `-bottom`), not the raw viewport — the same
      // geometry `snapScrollTopFor` uses. Centring against the raw viewport put
      // the first slide's resting place half the padding away from its own snap
      // point, so it drifted the moment snapping re-engaged. The inset is equal
      // at both ends, so the snapport's centre is the deck's centre and the top
      // inset still guarantees the control clearance.
      const snapportHeight = availH - DECK_SCROLL_PADDING_TOP * 2;
      const mobile = isDeckMobile();
      if (mobile) {
        // A phone pages: a cell the deck's height per page (print.css), set
        // on the canvas so the swipe hint beside the deck can place itself by
        // it too.
        el.parentElement?.style.setProperty("--deck-h", `${availH}px`);
        el.parentElement?.style.setProperty("--deck-page-top", `${MOBILE_PAGE_TOP}px`);
      }
      const topPad = mobile
        ? 0
        : DECK_SCROLL_PADDING_TOP + Math.max(0, (snapportHeight - pageHeight * scale) / 2);
      // Computed analytically from the scale rather than measured post-render,
      // so it is never a frame behind. That makes scrollTop:0 the first slide's
      // own resting position, with no gap above it to overscroll into.
      el.style.setProperty("--deck-top-pad", `${topPad}px`);

      /**
       * Zoomed in far enough that a page no longer fits the window.
       *
       * `scroll-snap-type: y mandatory` is safe while every page fits — that is
       * the assumption written next to it in print.css, and it held until the
       * zoom control arrived and started multiplying the fit. Past fit, a page
       * is bigger than the window it is being snapped inside, and scrolling to
       * look at the bottom of one gets pulled to the next snap point instead:
       * asking for 600 landed at 843. Someone who has zoomed in is examining
       * ONE page, not flicking between them, so the deck stops snapping until
       * they zoom back out. Free scroll also brings back the scrollbars and the
       * 20px of slack at the edges (see print.css) — a page too big for the
       * window has to be pannable.
       *
       * BOTH axes, and the width half is what a book needs. Fitting a two-page
       * spread is width-bound: it fills the deck exactly at 100%, and the very
       * next notch hangs over both edges while the page still clears the
       * snapport vertically. Asking about height alone left that whole stretch
       * of zoom snapped and scrollbar-less — the deck pulling back to centre a
       * spread you were trying to look across, with no bar for a mouse to pan
       * it with. A single card is never width-bound (its fit runs out of height
       * first), so cards never showed this and a cookbook showed nothing else.
       *
       * The 1px tolerance keeps an exact fit — where the binding axis lands on
       * the budget to the pixel — from rounding itself into free scroll and
       * putting scrollbars on a deck at rest.
       */
      /**
       * Never re-snapping mid-pinch.
       *
       * Crossing the threshold flips `scroll-snap-type` between `y mandatory`
       * and `none` and 20px of inline padding in one frame. Turning snapping
       * off mid-gesture is what someone zooming in wants; turning it back on
       * makes the browser re-snap under fingers that are still moving, which
       * is the lurch that reads as the zoom fighting you. The threshold itself
       * is `pageOverflowsDeck`, which says why it has no hysteresis.
       */
      const overflows = pageOverflowsDeck(
        { width: pageWidth * scale, height: pageHeight * scale },
        { width: availW, height: mobile ? availH : snapportHeight },
      );
      if (overflows) {
        el.dataset.freeScroll = "true";
      } else if (!zoomGestureRef.current) {
        delete el.dataset.freeScroll;
      }
    },
    [pageWidth, pageHeight],
  );

  // Scale each deck page to fit the available width while leaving room above
  // and below so the previous / next pages peek in (implying you can scroll).
  useEffect(() => {
    const el = deckNode;
    if (!el) return;
    const update = () => {
      // Any resize moves the slides, so the cached centers are stale.
      centersDirtyRef.current = true;
      const mobile = isDeckMobile();
      // Less the deck's side padding (`deckSideRoom`). A phone scrolls the
      // same vertical stack as the desktop, so a page takes the full width and
      // the next one follows underneath rather than beside it.
      const availW = el.clientWidth - deckSideRoom();
      const availH = el.clientHeight;
      if (availW > 0 && availH > 0) {
        const widthScale = availW / pageWidth;
        // On a desktop a page fills the SNAPPORT: as tall as it can be while
        // the next page still shows a sliver below it (the inset less the
        // deck's gap, ~50px). That sliver is the only hint there is more to
        // scroll, so 100% is sized for it. It is also the ceiling:
        // `scroll-snap-align: center` centres against the snapport, so a page
        // taller than it cannot be centred without eating into the inset, and
        // the top half of that inset is the room the floating Edit control sits
        // in. No cap at the card's real size either. It held a 4x6 card at
        // 105% on a laptop with a third of the window showing the next one.
        // A spread is usually width-bound and stops short of this.
        const snapportScale = (availH - DECK_SCROLL_PADDING_TOP * 2) / pageHeight;
        // The fit, then the cook's zoom on top of it. Clamping BEFORE the
        // multiply is what makes 100% mean "as large as this window allows"
        // and 150% mean half again — rather than the ceiling swallowing the
        // zoom whole on a small card.
        //
        // A recipe card at that size is blown up on a laptop: a 4x6 filling the
        // window reads as a poster. So a card's 100% is three quarters of it
        // (what 75% used to be, 2026-11-03); Full Page keeps the whole fit. A
        // phone shows a page per cell (print.css), as large as fits under the
        // band its toolbar floats in.
        const cardShare = cardSize === "letter" ? 1 : CARD_FIT_SHARE;
        const fit = mobile
          ? Math.max(0.12, Math.min(1.05, widthScale, (availH - MOBILE_PAGE_TOP - MOBILE_PAGE_BOTTOM) / pageHeight))
          : Math.max(0.12, Math.min(widthScale, snapportScale) * cardShare);
        setFitScale(fit);
        applyDeckGeometry(el, fit * zoom);
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [deckNode, cardSize, sheetsLength, pageWidth, pageHeight, layoutKey, zoom, applyDeckGeometry]);

  /**
   * Pinch to zoom, the way every canvas tool does it.
   *
   * A trackpad pinch arrives as a `wheel` event with `ctrlKey` set — the same
   * event ctrl+wheel on a mouse produces, so both gestures land here. Plain
   * two-finger scrolling has no `ctrlKey` and is left entirely alone.
   *
   * `preventDefault` is the point of the exercise: without it the BROWSER
   * zooms, blowing up the whole workspace — chrome, rail and panel included —
   * when what the cook meant was "look closer at this page". That needs a
   * non-passive listener, which is why this is here and not an onWheel prop.
   *
   * Three things keep it from feeling jerky, and all three were missing first
   * time round:
   *
   *  1. The listener binds ONCE. Reading `zoom` and `deckScale` from the
   *     closure meant re-binding on every step of the gesture — tearing down
   *     and re-adding a listener between the frames of a live pinch.
   *  2. A pinch fires far faster than the deck can re-lay-out, and every event
   *     was its own React render. They are accumulated and applied one per
   *     animation frame instead, so the work matches the display.
   *  3. Nothing is measured or snapped mid-gesture. The zoom is continuous and
   *     unrounded, the anchor is read once on the first event, and the presets
   *     belong to the +/- control and the menu. Everything this used to do
   *     between the frames of a live pinch — round to whole percents, hold at
   *     100%, re-run getBoundingClientRect — was work done in the one place
   *     that could least afford it.
   */
  /** The gesture's own running value. There used to be two of these — a raw
      accumulator and the applied zoom — because the applied one was rounded
      and snapped to a preset and so drifted from the raw one. Neither happens
      now, so they were the same number twice. */
  const zoomRef = useRef(zoom);
  const pendingDeltaRef = useRef(0);
  const zoomFrameRef = useRef(0);
  const zoomSettleRef = useRef(0);
  /** Measured ONCE per pinch (see `onWheel`) and re-armed from here each frame,
      because a pinch does not move the cursor and `fx`/`fy` are fractions of
      the page, which do not change when it scales. */
  type ZoomAnchor = { x: number; y: number; page: HTMLElement; fx: number; fy: number };
  const gestureAnchorRef = useRef<ZoomAnchor | null>(null);
  /** The one-shot channel the layout effect below consumes. */
  const pendingZoomAnchorRef = useRef<ZoomAnchor | null>(null);
  // Outside a gesture the +/- control and the menu own the value, so adopt
  // whatever they set. Inside one, we do, and `zoom` is only echoing us back.
  if (!zoomGestureRef.current) zoomRef.current = zoom;

  useEffect(() => {
    const el = deckNode;
    if (!el || !onZoomChange || !zoomRange) return;

    const applyPendingZoom = () => {
      zoomFrameRef.current = 0;
      const delta = pendingDeltaRef.current;
      pendingDeltaRef.current = 0;
      if (!delta) return;
      const next = zoomFromWheel(zoomRef.current, delta, zoomRange);
      // The epsilon only skips a React render that would not move a pixel.
      if (Math.abs(next - zoomRef.current) < 0.001) return;
      zoomRef.current = next;
      onZoomChange(next);
    };

    /**
     * The pinch is over.
     *
     * It used to ease onto the nearest preset. A preset is what the +/- control
     * and the menu are for; a trackpad is for landing wherever you meant to,
     * and a gesture that tidies itself afterwards is a gesture that moved on
     * its own after you stopped.
     *
     * What it still does is end the gesture, which two guards read: the scroll
     * listener stops ignoring scrolls, and `applyDeckGeometry` may re-enable
     * snapping. Re-run here rather than waiting for the next scale change,
     * because zooming back to fit and stopping is exactly the case that never
     * produces one — and free scroll would stay on with nothing to scroll.
     */
    const onGestureEnd = () => {
      zoomSettleRef.current = 0;
      zoomGestureRef.current = false;
      gestureAnchorRef.current = null;
      const deck = deckRef.current;
      if (deck) applyDeckGeometry(deck, deckScaleRef.current);
    };

    /**
     * Is this pinch aimed at the deck?
     *
     * Usually the answer is "the pointer is over something inside it", which
     * costs nothing to ask. The case this exists for is the chrome that floats
     * OVER the deck from outside it: the two text bars are portaled to
     * `document.body` so they are drawn at viewport size rather than at print
     * scale, and the listener used to be bound to the deck element — so a
     * pinch with the pointer over the bar never reached it, was never
     * prevented, and Chrome zoomed the entire workspace instead. The bar sits
     * directly over the line being typed in, which is exactly where the
     * pointer is while editing, so "zooming while editing text zooms the whole
     * page" was the everyday version of that.
     *
     * Falls back to the deck's own rect: anywhere in the centre column means
     * the deck, whatever happens to be drawn on top of it. A dialog or a menu
     * is the exception, because a pinch over one of those is aimed at that,
     * not at the artboard behind it.
     *
     * The rect is only measured on the rare path. `getBoundingClientRect`
     * forces layout and this runs on every event of a live gesture, which is
     * the one place in the deck that cannot afford it.
     */
    const aimedAtDeck = (event: WheelEvent) => {
      const target = event.target instanceof Node ? event.target : null;
      if (target && el.contains(target)) return true;
      if (target instanceof Element && target.closest('[role="dialog"], .cp-menu, .cp-sheet')) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
    };

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !aimedAtDeck(event)) return;
      event.preventDefault();
      pendingDeltaRef.current += event.deltaY;
      // Measured on the FIRST event of the pinch and not again. This is a
      // getBoundingClientRect, which forces layout, and it was running on every
      // event — sixty to a hundred and twenty forced layouts a second, in the
      // middle of the gesture they were meant to keep smooth. Nothing it reads
      // changes while the fingers are down: a pinch does not move the cursor,
      // and fx/fy are fractions of the page, which is the whole reason they are
      // fractions.
      if (!zoomGestureRef.current) {
        zoomGestureRef.current = true;
        const target = event.target as Element | null;
        // Under the pointer first, then under the target, then the first page
        // in the deck. `elementFromPoint` is for a pinch that landed on a bar
        // floating over the deck: the target is in the portal, so it can say
        // nothing about which page is being looked at. Once per gesture, on
        // the same event that already measures a rect.
        const page =
          target?.closest?.<HTMLElement>(".recipe-page-slide") ??
          document
            .elementFromPoint(event.clientX, event.clientY)
            ?.closest<HTMLElement>(".recipe-page-slide") ??
          el.querySelector<HTMLElement>(".recipe-page-slide");
        const rect = page?.getBoundingClientRect();
        gestureAnchorRef.current =
          page && rect && rect.width > 0 && rect.height > 0
            ? {
                x: event.clientX,
                y: event.clientY,
                page,
                fx: (event.clientX - rect.left) / rect.width,
                fy: (event.clientY - rect.top) / rect.height,
              }
            : null;
      }
      // Re-armed each event because the layout effect consumes it.
      pendingZoomAnchorRef.current = gestureAnchorRef.current;
      if (!zoomFrameRef.current) {
        zoomFrameRef.current = requestAnimationFrame(applyPendingZoom);
      }
      // Restarted by every event, so it only fires once the fingers stop.
      if (zoomSettleRef.current) window.clearTimeout(zoomSettleRef.current);
      zoomSettleRef.current = window.setTimeout(onGestureEnd, ZOOM_SETTLE_MS);
    };

    // On the document, not the deck: see `aimedAtDeck`. What decides whether a
    // pinch belongs to the deck is where it is pointing, not which element
    // happens to be under it.
    document.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      document.removeEventListener("wheel", onWheel);
      if (zoomFrameRef.current) cancelAnimationFrame(zoomFrameRef.current);
      if (zoomSettleRef.current) window.clearTimeout(zoomSettleRef.current);
      zoomFrameRef.current = 0;
      zoomSettleRef.current = 0;
      zoomGestureRef.current = false;
      pendingDeltaRef.current = 0;
    };
  }, [deckNode, onZoomChange, zoomRange, applyDeckGeometry]);

  /**
   * Pinch to zoom the card on a phone — the card, not the browser.
   *
   * Left alone, a two-finger pinch on a phone zooms the whole page: header,
   * bottom bar and every control scale with it and half of them leave the
   * screen. The card is the only thing that needs to get bigger, so the pinch
   * is taken here and fed to the same zoom the desktop trackpad drives, and
   * the chrome stays exactly where it is.
   *
   * Two things are needed to keep the browser out of it, and neither alone is
   * enough. `touch-action: pan-x pan-y` on the deck (print.css) tells it not to
   * start a pinch there, and older iOS ignores that for a pinch that begins on
   * a child — hence `gesturestart`, which is Safari's own pinch event and is the
   * one that can be cancelled. The `touchmove` cancel is for everything else.
   *
   * Mobile layout only: a touch laptop pinch arrives as a `wheel` with ctrlKey
   * and is already handled above.
   */
  useEffect(() => {
    const el = deckNode;
    if (!el || !onZoomChange || !zoomRange) return;

    // The floor is fit; the ceiling is whichever is higher, so a build that
    // ever raises the desktop range does not quietly lower this one.
    const range = { min: TOUCH_ZOOM_RANGE.min, max: Math.max(zoomRange.max, TOUCH_ZOOM_RANGE.max) };
    let start: { distance: number; zoom: number } | null = null;
    let pending: number | null = null;
    let frame = 0;

    const distanceOf = (touches: TouchList) =>
      Math.hypot(
        touches[0].clientX - touches[1].clientX,
        touches[0].clientY - touches[1].clientY,
      );

    // Aimed at the deck if either finger-midpoint sits over it. A dialog or
    // sheet is the exception, as with the wheel: a pinch there is not ours.
    const aimedAtDeck = (target: EventTarget | null, x: number, y: number) => {
      if (target instanceof Element && target.closest('[role="dialog"], .cp-menu, .cp-sheet')) {
        return false;
      }
      if (target instanceof Node && el.contains(target)) return true;
      const rect = el.getBoundingClientRect();
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    };

    const apply = () => {
      frame = 0;
      const next = pending;
      pending = null;
      if (next === null || Math.abs(next - zoomRef.current) < 0.001) return;
      zoomRef.current = next;
      // Re-armed every frame: the layout effect consumes it, and the anchor is
      // the same page-fraction for the whole gesture.
      pendingZoomAnchorRef.current = gestureAnchorRef.current;
      onZoomChange(next);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !isDeckMobile()) return;
      const x = (event.touches[0].clientX + event.touches[1].clientX) / 2;
      const y = (event.touches[0].clientY + event.touches[1].clientY) / 2;
      if (!aimedAtDeck(event.target, x, y)) return;
      start = { distance: distanceOf(event.touches), zoom: zoomRef.current };
      zoomGestureRef.current = true;
      // Once, between the two fingers, as a fraction of the page there — the
      // same anchor the wheel takes under the cursor.
      const page =
        (event.target as Element | null)?.closest?.<HTMLElement>(".recipe-page-slide") ??
        document.elementFromPoint(x, y)?.closest<HTMLElement>(".recipe-page-slide") ??
        el.querySelector<HTMLElement>(".recipe-page-slide");
      const rect = page?.getBoundingClientRect();
      gestureAnchorRef.current =
        page && rect && rect.width > 0 && rect.height > 0
          ? { x, y, page, fx: (x - rect.left) / rect.width, fy: (y - rect.top) / rect.height }
          : null;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!start || event.touches.length !== 2) return;
      event.preventDefault();
      pending = zoomFromPinch(start.zoom, start.distance, distanceOf(event.touches), range);
      if (!frame) frame = requestAnimationFrame(apply);
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (!start || event.touches.length >= 2) return;
      start = null;
      pending = null;
      zoomGestureRef.current = false;
      gestureAnchorRef.current = null;
      const deck = deckRef.current;
      if (deck) applyDeckGeometry(deck, deckScaleRef.current);
    };

    // Safari's own pinch event. Cancelling it is what actually stops the page
    // zooming on iOS versions that let a child's pinch through `touch-action`.
    const onGestureStart = (event: Event) => {
      if (!isDeckMobile()) return;
      const touch = event as Event & { clientX?: number; clientY?: number };
      if (aimedAtDeck(event.target, touch.clientX ?? 0, touch.clientY ?? 0)) {
        event.preventDefault();
      }
    };

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("touchcancel", onTouchEnd, { passive: true });
    document.addEventListener("gesturestart", onGestureStart, { passive: false });
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", onTouchEnd);
      document.removeEventListener("gesturestart", onGestureStart);
      if (frame) cancelAnimationFrame(frame);
      if (start) zoomGestureRef.current = false;
    };
  }, [deckNode, onZoomChange, zoomRange, applyDeckGeometry, deckRef]);

  /**
   * Keep the deck's padding and free-scroll in step with the scale in the SAME
   * commit the pages resize in — and before the anchor correction below reads
   * that geometry to decide where to scroll. The resize observer above cannot
   * do this half: a zoom changes the scale without changing anything it
   * observes, so it only hears about it a commit later.
   */
  useLayoutEffect(() => {
    const el = deckRef.current;
    if (el) applyDeckGeometry(el, deckScale);
  }, [deckScale, applyDeckGeometry]);

  /**
   * The +/- buttons and the preset menu zoom too, and they have no cursor to
   * zoom about — so they zoom about the middle of the window, which is where
   * whoever pressed them is looking. Without this they left the scroll offset
   * untouched and the page grew downward out of the window.
   *
   * Runs on `zoom`, which changes a render BEFORE the fit is remeasured, so the
   * geometry it captures is still the old size. A pinch has already put its own
   * anchor here by then and keeps it.
   */
  useLayoutEffect(() => {
    if (pendingZoomAnchorRef.current) return;
    const el = deckRef.current;
    const page = el?.querySelector<HTMLElement>(".recipe-page-slide.is-active")
      ?? el?.querySelector<HTMLElement>(".recipe-page-slide");
    if (!el || !page) return;
    const deckRect = el.getBoundingClientRect();
    const rect = page.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = deckRect.left + deckRect.width / 2;
    const y = deckRect.top + deckRect.height / 2;
    pendingZoomAnchorRef.current = {
      x,
      y,
      page,
      fx: (x - rect.left) / rect.width,
      fy: (y - rect.top) / rect.height,
    };
  }, [zoom]);

  /**
   * Put the anchored point back under the cursor.
   *
   * MEASURED, not derived. This used to scale the scroll offsets by the ratio
   * the deck actually resized by — `(scrollLeft + x) * ratio - x` — which is
   * only correct if the content's top-left corner sits at scroll origin. It
   * does not. The deck centres its content (`align-items: safe center`) while
   * it still fits, so horizontally the content starts at an offset that shrinks
   * as the page grows; `--deck-top-pad` does the same job vertically and is
   * recomputed from the new scale rather than scaled by it; and crossing into
   * free scroll adds edge padding and scrollbars in the same frame. Every one
   * of those breaks the assumption, so the correction was itself a jump.
   *
   * A book is where it showed. A spread's fit is width-bound, so a cookbook
   * lives right on the boundary where centring gives out and every one of those
   * terms is changing at once; a single card keeps slack on both sides for the
   * whole range and drifts too little to see.
   *
   * So: remember where the cursor sat inside a real page, find that same spot
   * after the resize, and scroll by the difference. No assumption about where
   * the content begins — whatever moved it, this reads the result.
   *
   * Layout effect, so the correction lands in the frame the new size is painted
   * and the page does not visibly jump.
   */
  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    const el = deckRef.current;
    pendingZoomAnchorRef.current = null;
    if (!anchor || !el || !anchor.page.isConnected) return;
    const rect = anchor.page.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = rect.left + anchor.fx * rect.width - anchor.x;
    const dy = rect.top + anchor.fy * rect.height - anchor.y;
    if (!dx && !dy) return;
    // Programmatic, like a rail click: the scroll it fires is us putting the
    // page back, not the cook choosing a different one. Released on the next
    // frame rather than a timer, so it cannot be left standing.
    // Restored, not cleared: a rail click's own 500ms guard can be in flight,
    // and a zoom landing inside it must not end it early.
    const wasSuppressed = suppressScrollSyncRef.current;
    suppressScrollSyncRef.current = true;
    if (dx) el.scrollLeft += dx;
    if (dy) el.scrollTop += dy;
    requestAnimationFrame(() => {
      suppressScrollSyncRef.current = wasSuppressed;
    });
  }, [deckScale]);

  /**
   * Bring one element in the deck to the position the browser would rest it at.
   *
   * Split out of `centerSlide` because the loading placeholder is deliberately
   * not one of the numbered slides (see PrintDeck) and still has to be
   * scrollable to. Nothing in here ever needed the index — only the deck and
   * the element — so the split costs nothing.
   */
  const centerElement = useCallback(
    (
      deck: HTMLDivElement,
      slide: HTMLElement,
      behavior: ScrollBehavior = "auto",
      sheet?: number | null,
    ) => {
      // Control clearance is no longer applied here: `scroll-padding-top` owns
      // it, and honouring that is exactly what keeps this in agreement with the
      // browser. Two implementations of one intent is what drifted.
      const targetTop = snapScrollTopFor(deck, slide, sheet);
      const maxTop = deck.scrollHeight - deck.clientHeight;
      scrollDeckTo(deck, {
        top: Math.round(Math.max(0, Math.min(targetTop, maxTop))),
        behavior,
      });
    },
    [],
  );

  const centerSlide = useCallback(
    (index: number, behavior: ScrollBehavior = "auto", sheet?: number | null) => {
      const deck = deckRef.current;
      const slide = slideRefs.current[index];
      if (!deck || !slide) return;
      centerElement(deck, slide, behavior, sheet);
    },
    [centerElement],
  );

  // Holds off the scroll listener until a programmatic scroll settles,
  // otherwise it overwrites our selection with whichever slide is centred
  // partway through the animation.
  const suppressScrollSync = useCallback((behavior: ScrollBehavior) => {
    suppressScrollSyncRef.current = true;
    window.clearTimeout(scrollSyncTimerRef.current);
    scrollSyncTimerRef.current = window.setTimeout(
      () => {
        suppressScrollSyncRef.current = false;
      },
      behavior === "smooth" ? 500 : 120,
    );
  }, []);

  const suppressAndCenter = useCallback(
    (index: number, behavior: ScrollBehavior, sheet?: number | null) => {
      suppressScrollSync(behavior);
      centerSlide(index, behavior, sheet);
    },
    [centerSlide, suppressScrollSync],
  );

  // Read through a ref so the scroll listeners bind to the deck and its slides,
  // not to whichever callback the caller happened to pass this render. An inline
  // function here would otherwise tear the listeners down and re-add them on
  // every render.
  const onImportSlideChangeRef = useRef(onImportSlideChange);
  onImportSlideChangeRef.current = onImportSlideChange;

  // Scrolling the deck selects whichever slide is closest to the centre.
  // Every nav item — including a second recipe sharing a sheet with the
  // first — has its own slide, so this is a direct index lookup.
  useEffect(() => {
    const el = deckNode;
    if (!el) return;
    let raf = 0;

    // The slide nearest the middle of the scrollport, or null when there is
    // nothing to compare against (the deck is mid-remeasure, so its slides are
    // unmounted). Null means "leave the selection alone" — the old code fell
    // through to index 0 and yanked the cook back to the cover.
    const closestIndex = (): number | null => {
      // Re-measure once after a layout change, then reuse the cache for every
      // frame of the scroll that follows — no getBoundingClientRect per frame.
      if (centersDirtyRef.current) measureSlideCenters();
      const centers = slideCentersRef.current;
      const mid = el.scrollTop + el.clientHeight / 2;
      let bestIndex: number | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let index = 0; index < centers.length; index += 1) {
        if (!slideRefs.current[index]) continue;
        const center = centers[index].top;
        const dist = Math.abs(center - mid);
        if (dist < bestDist) {
          bestDist = dist;
          bestIndex = index;
        }
      }
      return bestIndex;
    };

    /** The import card nearest the middle, if one is nearer than every page. */
    const closestImport = (): { id: string; dist: number } | null => {
      const cards = el.querySelectorAll<HTMLElement>(
        "[data-pending-import-id], [data-failed-import-id]",
      );
      if (cards.length === 0) return null;
      const deckRect = el.getBoundingClientRect();
      const mid = el.clientHeight / 2;
      let best: { id: string; dist: number } | null = null;
      cards.forEach((card) => {
        const id =
          card.dataset.pendingImportId ?? card.dataset.failedImportId ?? null;
        if (!id) return;
        const rect = card.getBoundingClientRect();
        const centre = rect.top - deckRect.top + rect.height / 2;
        const dist = Math.abs(centre - mid);
        if (!best || dist < best.dist) best = { id, dist };
      });
      return best;
    };

    const onScroll = () => {
      // A zoom moves every page and then nudges the scroll to hold the point
      // under the cursor. Both fire `scroll`, and reading either as "the cook
      // has moved to a different page" is how zooming in changed the page out
      // from under them. Someone leaning in is examining the page they already
      // chose.
      if (suppressScrollSyncRef.current || zoomGestureRef.current) return;
      if (el.scrollHeight !== measuredScrollHeightRef.current) centersDirtyRef.current = true;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const next = closestIndex();
        // Whichever is actually nearest wins, page or import. Measured in the
        // deck's own coordinates so the two are comparable: `closestIndex`
        // works in scroll space, this in viewport space against the same
        // midpoint.
        const nearestImport = closestImport();
        if (nearestImport) {
          const pageDist =
            next === null
              ? Number.POSITIVE_INFINITY
              : Math.abs(
                  slideCentersRef.current[next].top - el.scrollTop - el.clientHeight / 2,
                );
          if (nearestImport.dist < pageDist) {
            onImportSlideChangeRef.current?.(nearestImport.id);
            return;
          }
        }
        onImportSlideChangeRef.current?.(null);
        if (next !== null) setActiveNavIndex(next);
      });
    };
    // A programmatic scroll (clicking a page in the rail) briefly ignores the
    // scroll-driven selection, so the animation doesn't drag the outline across
    // every page it flies past. That guard is a 500ms timer, though — and if it
    // is ever left standing (a timer dropped while the tab was backgrounded, a
    // navigation that re-armed it, a re-render mid-animation), scroll-to-select
    // is dead for the rest of the session: clicking a thumbnail still selects,
    // because that sets the selection directly, while scrolling silently stops
    // choosing anything. A real gesture settles it — the cook is driving now, so
    // their input always outranks an in-flight programmatic scroll.
    const onUserScrollIntent = (event: Event) => {
      // A trackpad pinch arrives as a wheel event with `ctrlKey`, so this
      // listener was counting every frame of a zoom as intent to scroll and
      // dropping the guard mid-gesture. Zooming is not scrolling.
      if ((event as WheelEvent).ctrlKey) return;
      if (!suppressScrollSyncRef.current) return;
      window.clearTimeout(scrollSyncTimerRef.current);
      suppressScrollSyncRef.current = false;
    };
    el.addEventListener("wheel", onUserScrollIntent, { passive: true });
    el.addEventListener("touchmove", onUserScrollIntent, { passive: true });
    el.addEventListener("keydown", onUserScrollIntent);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("wheel", onUserScrollIntent);
      el.removeEventListener("touchmove", onUserScrollIntent);
      el.removeEventListener("keydown", onUserScrollIntent);
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [deckNode, navItemsLength, setActiveNavIndex, measureSlideCenters]);

  // Adding/removing slides or switching the deck's axis moves every slide, so
  // the cached centers must be rebuilt on the next scroll.
  useEffect(() => {
    centersDirtyRef.current = true;
  }, [navItemsLength, deckScale, cardSize, singleRecipePrintView]);

  // Centre the active page when the deck is first laid out or rescaled.
  const didInitDeckPositionRef = useRef(false);
  /**
   * The non-slide element the deck was last sent to (`goToDeckElement`), until
   * a numbered slide is chosen instead. In practice the loading page of an
   * import.
   */
  const heldElementRef = useRef<string | null>(null);
  useEffect(() => {
    // Already sent to the loading page before any page had laid out: a /print
    // that opens with earlier cards AND a new import. Those cards land a
    // moment later, and resetting to the top here carried the cook back up to
    // the card before the one they asked for, which is what they then printed
    // (recording 01a261b4, 2026-12-10). Stay with the loading page.
    if (!didInitDeckPositionRef.current && navItemsLength > 0 && heldElementRef.current) {
      const deck = deckRef.current;
      const held = deck?.querySelector<HTMLElement>(heldElementRef.current);
      if (deck && held) {
        didInitDeckPositionRef.current = true;
        suppressScrollSync("auto");
        centerElement(deck, held, "auto");
        return;
      }
    }
    // On the FIRST real layout, land on the cover (index 0). The deck is a
    // native scroll container, so on a reload the browser restores its previous
    // `scrollTop`, and the scroll listener above then rewrites `activeNavIndex`
    // to whatever mid-book slide that lands on — the "refresh jumps to a random
    // page" bug. Force the top and suppress the sync briefly so the restore
    // scroll that fires as we reset can't corrupt the selection.
    if (!didInitDeckPositionRef.current && navItemsLength > 0) {
      didInitDeckPositionRef.current = true;
      const el = deckRef.current;
      suppressScrollSyncRef.current = true;
      if (el) {
        el.scrollTop = 0;
        el.scrollLeft = 0;
      }
      setActiveNavIndex(0);
      centerSlide(0);
      window.clearTimeout(scrollSyncTimerRef.current);
      scrollSyncTimerRef.current = window.setTimeout(() => {
        suppressScrollSyncRef.current = false;
      }, 250);
      return;
    }
    centerSlide(activeNavIndex);
    // Only re-centre on structural / size changes, not on every selection —
    // and `fitScale`, not `deckScale`, so a zoom is not one of them. Zoom holds
    // its own position instead (see the anchor effect above): re-centring on it
    // undid every pinch and pulled the page back the moment you leaned in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navItemsLength, fitScale, cardSize]);

  const goToSlide = useCallback(
    /** `sheet`: the page of a book spread to land on, where a phone shows a
        spread's pages as separate screens. `glide`: false when the page
        itself moved, so the view should not be seen to. */
    (navIndex: number, sheet?: number | null, glide = true) => {
      heldElementRef.current = null;
      // Every nav item has its own slide now (see the deck render below), even
      // when two recipes share a physical sheet, so this is always a real
      // scroll rather than just a same-sheet slot swap.
      if (navIndex !== activeNavIndex) {
        const behavior = glide && Math.abs(navIndex - activeNavIndex) <= 3 ? "smooth" : "auto";
        suppressAndCenter(navIndex, behavior, sheet);
      } else if (sheet != null && isDeckMobile()) {
        // Already on the spread, maybe on its other page.
        suppressAndCenter(navIndex, glide ? "smooth" : "auto", sheet);
      }
      setActiveNavIndex(navIndex);
    },
    [activeNavIndex, suppressAndCenter, setActiveNavIndex],
  );

  /**
   * Scroll to something in the deck that is not one of the numbered slides.
   *
   * The loading placeholder is the case this exists for. It is deliberately
   * outside the sheets pipeline, so it has no nav index and `goToSlide` cannot
   * reach it. Going through the same centring as a real slide is the point:
   * a bare `scrollIntoView` would fight mandatory snapping and bring back the
   * overshoot-then-catch that `scrollDeckTo` exists to prevent.
   *
   * `activeNavIndex` is left alone, because the placeholder is not a nav item
   * and there is nothing truthful to set it to. The scroll listener settles it
   * on whichever real slide ends up nearest once suppression lapses.
   *
   * Returns false when the element is not in the deck yet, so a caller that
   * ran a frame early can tell the difference between "moved" and "missed".
   */
  const goToDeckElement = useCallback(
    (selector: string, behavior: ScrollBehavior = "smooth") => {
      const deck = deckRef.current;
      const target = deck?.querySelector<HTMLElement>(selector);
      if (!deck || !target) return false;
      heldElementRef.current = selector;
      suppressScrollSync(behavior);
      centerElement(deck, target, behavior);
      return true;
    },
    [centerElement, suppressScrollSync],
  );

  return {
    canvasSide,
    setCanvasSide,
    deckScale,
    /** Attach this to the deck element (a callback ref, not an object): the
        listeners above follow the element it reports. */
    deckRef: attachDeck,
    slideRefs,
    goToSlide,
    goToDeckElement,
  };
}
