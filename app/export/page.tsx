"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ScaledPage } from "@/components/print/ScaledPage";
import { usePrintSheets } from "@/lib/usePrintSheets";
import { bookRecipeImage } from "@/lib/bookPhotos";
import { cardPhotoUrls, withoutUnavailablePhotos } from "@/lib/exportSkippedPhotos";
import {
  getCookbookPreset,
  presetCardVars,
  presetSheetInches,
} from "@/lib/cookbookPresets";
import { openingPageFor } from "@/lib/frontMatterPage";
import { isPrintCardSize, isRecipePrintTemplate } from "@/lib/printSettings";
import { fontScaleVars, normalizeFontScale } from "@/lib/fontScale";
import { normalizePageLooks } from "@/lib/pageLooks";
import { normalizePhotoScale } from "@/lib/photoScale";
import { accentRootProps } from "@/lib/themeAccent";
import { fontRootProps } from "@/lib/themeFonts";
import { lookFor, showsBackground, normalizeThemeLooks } from "@/lib/themeLooks";
import { ThemeArtProvider } from "@/lib/themeArt";
import { QuietThemeProvider } from "@/lib/bookTheme";
import { RecipeFieldsProvider } from "@/lib/recipeFieldsContext";
import { normalizeFieldSwitches } from "@/lib/recipeFields";
import {
  coverWrapGeometry,
  coverWrapGeometryFromSheet,
  spineFitsTitle,
} from "@/lib/coverWrap";
import { CoverFace, SpineFace } from "@/components/RecipeCardPrint";
import type { ExportPayload } from "@/types/export";
import type { QueueItem } from "@/types/recipe";

/** Backstop for the paint frame only — never for fonts or images. */
const EXPORT_READY_FALLBACK_MS = 1000;

/**
 * How long one photo may hold the whole book open.
 *
 * `decode()` rejects on a photo that fails, and that case was handled — but a
 * request that never settles is not a failure, it is a promise that stays
 * pending, and nothing downstream can tell it apart from a slow one without
 * putting a clock on it. One such photo used to hold `Promise.all` open
 * forever: the signal never fired, the renderer waited out its own timeout, and
 * the cook was told the book could not be rendered. Every other page was ready.
 *
 * Generous on purpose. Images decode in parallel, so this is the ceiling for
 * the whole set rather than per photo, and it sits well inside the renderer's
 * wait — a real photo arriving slowly still lands in the book. Past it we
 * capture what we have: a book missing one photo is worth more than no book.
 *
 * Raised from 20s: a large book's photos are all requested at once (see the
 * `imagesDecoded` comment below), and the browser's own connection limits
 * queue them — the LAST photos in DOM order are the last ones the network
 * layer even starts fetching, not just the last to decode. On a book with a
 * couple hundred photos, that queue alone can eat most of a 20s budget
 * before the photos furthest into the book have downloaded a single byte,
 * which is why it was specifically the end of the book coming up blank
 * rather than photos missing at random. 45s (paired with a matching raise to
 * READY_TIMEOUT_MS in the renderer, functions-pdf/src/index.ts) gives that
 * queue room to drain before the export fails explicitly. The renderer no
 * longer captures a partial book when that deadline is reached. */
const IMAGE_WAIT_MS = 45000;

/** Settles when `promise` does, or when `ms` elapses — whichever comes first,
    and never rejects. */
function withDeadline(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    void promise
      .catch(() => undefined)
      .then(() => {
        window.clearTimeout(timer);
        resolve();
      });
  });
}

/** Whether `src` loads and decodes here, within IMAGE_WAIT_MS. */
function photoLoads(src: string): Promise<boolean> {
  const probe = new Image();
  probe.src = src;
  let loaded = false;
  const decode = probe.decode().then(() => {
    loaded = true;
  });
  return withDeadline(decode, IMAGE_WAIT_MS).then(() => loaded);
}

/**
 * The payload with any card photo this browser cannot load taken off its
 * recipe, when the payload allows it (`skipUnavailablePhotos`, recipe cards
 * only). Done before layout so the card is drawn as a photo-less card; the
 * decode gate in `useExportReady` then holds every photo that remains to the
 * same all-or-nothing rule a cookbook gets.
 */
async function withoutPhotosThatWontLoad(payload: ExportPayload): Promise<ExportPayload> {
  window.__RP_EXPORT_SKIPPED_PHOTOS__ = [];
  if (!payload.skipUnavailablePhotos) return payload;
  const urls = cardPhotoUrls(payload.project);
  const loads = await Promise.all(urls.map(photoLoads));
  const unavailable = new Set(urls.filter((_, index) => !loads[index]));
  if (unavailable.size === 0) return payload;
  const { project, skippedTitles } = withoutUnavailablePhotos(payload.project, unavailable);
  console.warn(`export: left ${unavailable.size} photo(s) that would not load off ${skippedTitles.length} card(s)`);
  window.__RP_EXPORT_SKIPPED_PHOTOS__ = skippedTitles;
  return { ...payload, project };
}

/**
 * The page the PDF renderer photographs.
 *
 * Every pixel of a printed cookbook already exists in the preview, so this
 * reuses the same layout engine (`usePrintSheets`) and the same page component
 * (`ScaledPage`) rather than a second renderer that could drift from what
 * people approved on screen. The difference is what's NOT here: no header,
 * rail, config panel, floating controls, or scroll deck.
 *
 * That absence is the point. The existing `@media print` rules spend most of
 * their length undoing the workspace — un-scaling the deck, hiding chrome,
 * suppressing the blank leading page the topbar caused. Against this tree they
 * have nothing to undo, so they quietly become no-ops, and step 4 of the PDF
 * work can delete them for real once the browser-print path retires.
 *
 * Rendered at `scale={1}`: true physical page size, no preview shrink.
 */
export default function ExportPage() {
  const [payload, setPayload] = useState<ExportPayload | null>(null);

  useEffect(() => {
    let latest = 0;
    const receive = (next: ExportPayload) => {
      const request = ++latest;
      void withoutPhotosThatWontLoad(next).then((ready) => {
        if (request === latest) setPayload(ready);
      });
    };
    // Present already when the renderer injected it before navigation; the
    // setter covers driving this route by hand in a browser.
    if (window.__RP_EXPORT__) receive(window.__RP_EXPORT__);
    window.__rpExportSetPayload = receive;
    return () => {
      latest = -1;
      delete window.__rpExportSetPayload;
    };
  }, []);

  return payload ? <ExportDocument payload={payload} /> : null;
}

function ExportDocument({ payload }: { payload: ExportPayload }) {
  // The wrap is a single sheet with no paginated content, so it skips the whole
  // measurement pipeline below — running the layout engine for it would spin up
  // measurers for a book this render never draws.
  if (payload.mode === "cover-wrap") return <CoverWrapDocument payload={payload} />;
  return <InteriorDocument payload={payload} />;
}

/**
 * The hardcover case wrap: back cover, spine, front cover on one flat sheet.
 *
 * Ready immediately after fonts and images resolve — there is nothing to
 * measure — but it raises the same `data-export-ready` flag on the same terms,
 * so the renderer's contract is identical for both modes.
 */
/**
 * Raises the renderer's go signal, and is the ONLY thing it waits on.
 *
 * Shared by both export modes so the renderer's contract is identical whether
 * it is capturing a book or a cover wrap.
 *
 * This has to be authoritative, because the renderer no longer waits for the
 * network to fall quiet before capturing — that heuristic cost ~900ms per
 * export and was standing in for three things this can state exactly:
 * the measured layout has settled, the fonts have resolved, and every image
 * has decoded. A book captured a beat early loses photos or reflows text off
 * its page, and nothing downstream would notice.
 *
 * Only the final paint frame is raced against a timer. `requestAnimationFrame`
 * does not fire in a page the browser isn't painting — I hit exactly that,
 * with a fully laid-out book and a signal that never came — and a renderer
 * waiting on it would hang rather than fail. The content guarantees above are
 * never skipped; only the paint is.
 */
function useExportReady(contentReady: boolean): void {
  useEffect(() => {
    if (!contentReady) return;
    console.warn(`export: decode gate opened at +${Math.round(performance.now())}ms, ${document.images.length} <img> elements in DOM`);
    let cancelled = false;
    let done = false;
    let frame = 0;
    let timer = 0;
    const signal = () => {
      if (done || cancelled) return;
      done = true;
      window.__RP_EXPORT_READY__ = true;
      document.documentElement.setAttribute("data-export-ready", "true");
    };
    const fail = (message: string) => {
      if (done || cancelled) return;
      done = true;
      window.__RP_EXPORT_ERROR__ = message;
      document.documentElement.setAttribute("data-export-error", message);
    };

    // Decoded OFF the document, one probe per distinct photo — never by calling
    // `decode()` on the elements themselves.
    //
    // Chromium never finishes an image inside a `display: none` subtree: the
    // bytes arrive, `naturalWidth` fills in, and then `complete` stays false
    // and `decode()` simply never settles. Waiting on the elements therefore
    // could not succeed — every book with photos sat out the entire
    // IMAGE_WAIT_MS deadline below, having downloaded all of them in about a
    // second, and that dead wait was the single largest cost in an export.
    //
    // This route no longer hides its recipe faces at all (see the
    // `activeSlotIndex` note below), so that trap is largely gone — but blank
    // duplex spacers still carry `data-preview-hidden`, and a probe is cheap
    // and cannot regress. It stays.
    //
    // A detached `Image` on the same URL decodes normally, and it is the same
    // cache entry: what this actually guarantees is that every photo's pixels
    // are decoded and resident before the renderer captures — which is the
    // real requirement, since `page.pdf()` renders in print media where none
    // of this is hidden and paints each photo from that cache.
    const imagesDecoded = () => {
      const sources = new Set(
        Array.from(document.images, (image) => image.currentSrc || image.src).filter(Boolean),
      );
      // The renderer's own image-compression layer only intercepts http(s)
      // requests (functions-pdf/src/printImages.ts) — anything else (a
      // `data:` URI, a `blob:` URL) silently bypasses it entirely and reaches
      // Chromium at whatever size it already is, with no size cap. A 490MB
      // PDF against a compression layer that only ever saw ~42MB of image
      // data pointed straight at this gap; this confirms which (if any) of
      // the book's images are actually falling through it.
      const byScheme = new Map<string, {count: number; totalLen: number}>();
      Array.from(sources).forEach((src) => {
        const scheme = src.startsWith("data:") ? "data:" : src.startsWith("blob:") ? "blob:" : src.startsWith("http") ? "http(s):" : "other:";
        const entry = byScheme.get(scheme) ?? {count: 0, totalLen: 0};
        entry.count += 1;
        entry.totalLen += src.length;
        byScheme.set(scheme, entry);
      });
      console.warn(
        `export: ${sources.size} distinct image sources by scheme: ${JSON.stringify(Object.fromEntries(byScheme))}`,
      );
      // Failed and timed-out photos are both logged and returned to the ready
      // gate below. Neither may turn into a successful partial cookbook: the
      // renderer waits for `data-export-error` alongside `data-export-ready`
      // and returns a specific failure to the app.
      const stragglers: string[] = [];
      const failed: string[] = [];
      return Promise.all(
        Array.from(sources, (src) => {
          const probe = new Image();
          probe.src = src;
          let settled = false;
          const decode = probe.decode().then(
            () => {
              settled = true;
            },
            () => {
              settled = true;
              failed.push(src);
              console.warn("export: a required photo failed to decode");
            },
          );
          // A failed photo resolves too, and so does one that simply never
          // answers. Both are counted so the gate can fail promptly instead of
          // holding the request until the renderer's outer timeout.
          return withDeadline(decode, IMAGE_WAIT_MS).then(() => {
            if (!settled) stragglers.push(src);
          });
        }),
      ).then(() =>
        // The probes prove each photo can be fetched and decoded, but the PDF
        // prints the photos on the pages, not the probes. Those are
        // `loading="lazy"` (right for editing), so past the first screen they
        // had not even been requested when this page said ready, and nothing
        // made Chromium reuse the probe's copy: the renderer fetched them again
        // during `page.pdf()`, behind its own photo queue, and a big book's
        // last recipes printed blank. Load every drawn photo now and wait for
        // it. Photos in a `display: none` subtree never finish (see above), so
        // only drawn ones are waited on; the probe already covers the rest.
        Promise.all(
          Array.from(document.images)
            .filter((image) => image.getClientRects().length > 0)
            .map((image) => {
              image.loading = "eager";
              let settled = false;
              const decode = image.decode().then(
                () => {
                  settled = true;
                },
                () => {
                  settled = true;
                  failed.push(image.currentSrc || image.src);
                  console.warn("export: a photo on the page failed to load");
                },
              );
              return withDeadline(decode, IMAGE_WAIT_MS).then(() => {
                if (!settled) stragglers.push(image.currentSrc || image.src);
              });
            }),
        ),
      ).then(() => {
        if (stragglers.length > 0) {
          console.warn(
            `export: ${stragglers.length} of ${sources.size} photo(s) still hadn't decoded after ${IMAGE_WAIT_MS}ms: ${JSON.stringify(stragglers)}`,
          );
        }
        return { failed: failed.length, timedOut: stragglers.length, total: sources.size };
      });
    };

    // The font wait is bounded on the same terms and for the same reason: it is
    // another promise this page does not control, and the book still reads in a
    // fallback face. Only a book that never arrives is unrecoverable.
    void Promise.all([
      withDeadline(document.fonts.ready, IMAGE_WAIT_MS),
      imagesDecoded(),
    ]).then(([, images]) => {
      if (cancelled) return;
      if (images.failed > 0 || images.timedOut > 0) {
        fail(
          `Required cookbook photos were unavailable (${images.failed} failed, ${images.timedOut} timed out, ${images.total} total).`,
        );
        return;
      }
      timer = window.setTimeout(signal, EXPORT_READY_FALLBACK_MS);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(signal);
      });
    });

    return () => {
      cancelled = true;
      done = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [contentReady]);
}

function CoverWrapDocument({ payload }: { payload: ExportPayload }) {
  const { project } = payload;
  const preset = getCookbookPreset(payload.preset);
  const template = isRecipePrintTemplate(project.settings.template)
    ? project.settings.template
    : "classic";
  // The cook's accent for this theme, as the interior has it.
  const look = lookFor(normalizeThemeLooks(project.settings.themeLooks, project.settings), template);
  const accentRoot = accentRootProps(look.accent, template);
  const fontRoot = fontRootProps(look.titleFont, look.textFont, template);
  // The printer's own numbers when we have them, ours only as a fallback.
  const geometry = payload.coverSheet
    ? coverWrapGeometryFromSheet(preset, payload.coverSheet)
    : coverWrapGeometry(preset, payload.pageCount ?? 0);
  const cover = project.cover;

  useExportReady(Boolean(cover));

  const wrapStyle = {
    "--rp-wrap-w": `${geometry.sheetWidthIn}in`,
    "--rp-wrap-h": `${geometry.sheetHeightIn}in`,
    "--rp-wrap-panel-w": `${geometry.panelWidthIn}in`,
    "--rp-wrap-panel-h": `${geometry.panelHeightIn}in`,
    // The spine panel's width, and the one variable print.css reads that this
    // object used to leave out. An unset `var()` is invalid at computed-value
    // time rather than an error, so `width: var(--rp-spine-w)` silently became
    // `width: auto` and the spine collapsed to its text — which is what put the
    // title in the corner of the sheet instead of on the spine.
    "--rp-spine-w": `${geometry.spineWidthIn}in`,
    "--rp-wrap-allowance": `${geometry.wrapAllowanceIn}in`,
    "--rp-wrap-allowance-y": `${geometry.wrapAllowanceYIn}in`,
    "--rp-sheet-w": geometry.sheetWidthIn,
    "--rp-sheet-h": geometry.sheetHeightIn,
  } as CSSProperties;
  /**
   * The page context every other cover is drawn in (ScaledPage): the book's
   * card size and text size, under `recipe-print-preview--letter` and the
   * book classes below. Without them the panels fell back to defaults, so the
   * cover Lulu printed had its title at a third of its size and its art about
   * three times bigger than the cover the book shows.
   */
  const bookPageVars = {
    ...presetCardVars(preset),
    ...fontScaleVars(normalizeFontScale(project.settings.fontScale)),
  } as CSSProperties;

  // No cover means no wrap to draw. Guarded after the hook so the hook order is
  // stable, and before `backCover` so its fallback has a defined cover to use.
  if (!cover) return null;
  const backCover = project.backCover ?? cover;

  return (
    // The front panel places its photo as the book does (lib/bookTheme.tsx).
    <QuietThemeProvider quiet={Boolean(project.settings.quietTheme)}>
    <div
      className={`recipe-page-deck rp-exporting rp-page-cover-wrap recipe-print-preview recipe-print-preview--letter recipe-print-preview--book-preset recipe-print-preview--book-art ${accentRoot.className} ${fontRoot.className}${
        showsBackground(look, template, true) ? "" : " recipe-background-off"
      }`}
      style={{ ...bookPageVars, ...wrapStyle, ...accentRoot.style, ...fontRoot.style }}
      data-export-root="true"
    >
      {/* The wrap's sheet size depends on the book's page count, so it cannot
          be one of the static `@page` rules in print.css. Custom properties do
          not cascade into `@page` reliably across engines, so the rule is
          emitted with its literal inches. This matters only once the renderer
          honours the page's own box (see `preferCSSPageSize` in
          docs/cookbook-pdf-export.md); until then it is what makes the on-screen
          preview and a plain Ctrl+P come out at wrap size. */}
      <style>{`
        @page rp-preset-cover-wrap {
          size: ${geometry.sheetWidthIn}in ${geometry.sheetHeightIn}in;
          margin: 0;
        }
        .rp-page-cover-wrap .cookbook-wrap { page: rp-preset-cover-wrap; }
      `}</style>
      {/* Same theme scoping the interior uses (see ScaledPage): the palette
          custom properties live on `.recipe-card-set`, with `.recipe-template--*`
          overriding them. Without both, a cover panel renders with no paper
          colour at all. */}
      <div
        className={`cookbook-wrap cookbook-wrap--${preset.wrapStyle} recipe-card-set recipe-card-set--letter recipe-template--${template}`}
      >
        {/* Back cover first: a wrap is read as a flat sheet, left to right. */}
        <CoverFace cover={backCover} side="back" template={template} />
        {/* A coil book's "spine" is the strip the coil punches through, so a
            title set there is destroyed by the binding rather than read on a
            shelf. Wide enough is not the same as safe. */}
        <SpineFace
          cover={cover}
          template={template}
          spineWidthIn={geometry.spineWidthIn}
          showTitle={!preset.coilBound && spineFitsTitle(geometry.spineWidthIn)}
        />
        <CoverFace cover={cover} side="front" template={template} />
        {/* Fold guides at the two board edges — screen only. */}
        <div
          className="cookbook-wrap__guide"
          style={{ left: `${geometry.wrapAllowanceIn + geometry.panelWidthIn}in` }}
        />
        <div
          className="cookbook-wrap__guide"
          style={{ left: `${geometry.frontPanelOffsetIn}in` }}
        />
      </div>
    </div>
    </QuietThemeProvider>
  );
}

function InteriorDocument({ payload }: { payload: ExportPayload }) {
  const { project } = payload;
  const settings = project.settings;
  const preset = getCookbookPreset(payload.preset);

  // The recipes, in book order. `PrintProject.sections` already holds them
  // nested exactly as the layout engine wants them.
  const items = useMemo<QueueItem[]>(
    () => project.sections.flatMap((section) => section.items),
    [project.sections],
  );

  const cardSize = isPrintCardSize(settings.cardSize) ? settings.cardSize : "letter";
  const template = isRecipePrintTemplate(settings.template) ? settings.template : "document";
  // Measured here again, in the renderer's own browser, so the book's text
  // size has to reach this measurement as well as the pages: handed only to
  // the pages, the book would be paginated at Normal and printed bigger.
  const fontScale = normalizeFontScale(settings.fontScale);
  const pageLooks = useMemo(() => normalizePageLooks(settings.pageLooks), [settings.pageLooks]);
  const photoScale = normalizePhotoScale(settings.photoScale);
  // The cook's accent for this theme (lib/themeAccent.ts), as on screen.
  const look = lookFor(normalizeThemeLooks(settings.themeLooks, settings), template);
  // Which recipe fields the book shows (lib/recipeFields.ts), as on screen.
  const fieldSwitches = useMemo(() => normalizeFieldSwitches(settings.fieldSwitches), [settings.fieldSwitches]);
  const accentRoot = accentRootProps(look.accent, template);
  // And its fonts, on the root over the pages and the measurers alike.
  const fontRoot = fontRootProps(look.titleFont, look.textFont, template);
  // One band color or utensil for every recipe, as on screen (lib/themeArt.tsx).
  const themeArt = useMemo(() => ({ posterColor: look.posterColor, utensil: look.utensil }), [look.posterColor, look.utensil]);
  const cookbookMode = Boolean(settings.cookbookMode);
  // Mirrors the derivations the workspace makes (see `photosOn` / `sourceUrlOn`
  // in app/print/page.tsx): a toggle only takes effect if the content can honour
  // it, and the layout engine must be handed the resolved answer, not the raw
  // preference, or it paginates for photos that aren't there.
  const ownPhotosOnly = cookbookMode && Boolean(settings.ownPhotosOnly);
  const websitePhotos = Boolean(settings.websitePhotos);
  const anyRecipeHasImage = items.some((item) =>
    Boolean(bookRecipeImage(item, project.itemPlacements?.[item.id], ownPhotosOnly, websitePhotos)),
  );
  const anyRecipeHasSourceUrl = items.some((item) => Boolean(item.recipe?.sourceUrl));
  const photoStyle = settings.photoStyle ?? "card";
  const headerPhotosOn = cookbookMode ? photoStyle === "card" : settings.showPhoto;

  // A format that ships a separate cover wrap must NOT also bind the cover into
  // the pages. Lulu says so outright ("Your cover should be completely separate
  // from your interior file"), and every print-on-demand service works the same
  // way: the cover is a different sheet, on different stock, and the interior is
  // the block that goes between the two. Left in, the cover art printed twice —
  // once as the cover, once as page 1 — and every folio in the book was off by
  // the number of cover pages.
  //
  // The opening page is deliberately NOT dropped. It is an interior page that
  // happens to reuse the cover component, and it belongs in the block.
  //
  // Unless the export asked for one file (`coversInline`): no print service,
  // so no wrap is coming, and the covers belong in the only file there is.
  const coversAreSeparate = preset.wrapRequired && !payload.coversInline;

  // Derived, not read straight off `project.dedication` — the page may live in
  // either field, and reading one of them was silently dropping pages written
  // in the opening-page editor. See lib/frontMatterPage.
  const openingPage = openingPageFor({
    frontMatter: project.frontMatter,
    dedication: project.dedication,
    template,
  });

  const { sheets, layoutSettled, measurers } = usePrintSheets({
    sections: project.sections,
    items,
    cover: coversAreSeparate ? undefined : project.cover,
    backCover: coversAreSeparate ? undefined : project.backCover,
    dedication: openingPage,
    tableOfContents: cookbookMode ? settings.tableOfContents : false,
    bookTitle: project.cover?.title,
    cookbookMode,
    itemPlacements: project.itemPlacements,
    defaultFullPage: cookbookMode && photoStyle === "full",
    // Chapter openers follow the book's Photos choice — the export has to be
    // handed the same one the editor previewed, or a derived opener (a facing
    // collage, an in-card band) would exist on screen and not on paper.
    photoStyle: cookbookMode ? photoStyle : undefined,
    photoAbove: Boolean(settings.photoAbove),
    ownPhotosOnly,
    websitePhotos,
    cardSize,
    doubleSided: settings.doubleSided,
    photosOn: headerPhotosOn && (anyRecipeHasImage || ownPhotosOnly),
    sourceUrlOn: settings.showSourceUrl && anyRecipeHasSourceUrl,
    descriptionOn: settings.showDescription ?? true,
    template,
    fontScale,
    photoScale,
    stacked: look.stacked,
    fieldSwitches,
    titleFont: look.titleFont,
    textFont: look.textFont,
    pageLooks,
    // The book's real page — what every recipe is measured against, and what
    // the preview draws too, so the two cannot disagree.
    preset: payload.preset,
    brandHidden: Boolean(payload.brandHidden),
  });

  // `printLayoutReady` is false by definition for a book with zero recipes
  // (cover/chapters only) — it never fires, and this gate would wait for a
  // signal that was never coming, stranding the render at the renderer's
  // timeout with no error a cook could read. `layoutSettled` is the same
  // condition `sheets` itself is gated on: true once every recipe has
  // measured, OR immediately when there are none to measure.
  useExportReady(layoutSettled && sheets.length > 0);

  /* The spine used to be drawn here as an extra FIRST page of the interior.
     It was an honest stopgap: `COVER_WRAP_ENABLED` was false, so a hardcover
     export contained no spine artwork anywhere and there was nothing to hand a
     binder. The wrap ships now, and it carries the spine in the place a printer
     actually expects it, between the two covers.

     Leaving both would be worse than either. An interior file is the block that
     gets bound, so a spine page in it is not a note to the binder — it is a
     leaf of the finished book, printed before the first chapter, and it would
     have shifted every folio in a coil book by one. */

  // The same class + variable pair the deck applies for the instant it prints
  // (see `deckExportClass` in app/print/page.tsx) — here it is simply always on,
  // because this route exists only to be exported. `--rp-sheet-*` is why the
  // page box is pinned in absolute inches: WebKit resolves a print `100vh`
  // against the on-screen viewport, which collapses a custom trim to a sliver.
  // There is no fill scale any more: the card is the sheet (see
  // `presetCardDims`), so the page has nothing left to scale onto.
  const exportStyle = {
    "--rp-sheet-w": presetSheetInches(preset).w,
    "--rp-sheet-h": presetSheetInches(preset).h,
  } as CSSProperties;

  return (
    <ThemeArtProvider value={themeArt}>
    <RecipeFieldsProvider value={fieldSwitches}>
    <QuietThemeProvider quiet={cookbookMode && Boolean(settings.quietTheme)}>
    <div
      className={`recipe-page-deck rp-exporting ${preset.pageClass}${preset.coilBound ? " rp-coil" : ""} ${
        cookbookMode ? "recipe-page-deck--book" : ""
      }${payload.brandHidden ? " recipe-print-page--pro" : ""} ${accentRoot.className} ${fontRoot.className}${
        showsBackground(look, template, cookbookMode) ? "" : " recipe-background-off"
      }`}
      style={{ ...exportStyle, ...accentRoot.style, ...fontRoot.style }}
      data-export-root="true"
      data-photo-finish={payload.photoFinish ?? "standard"}
    >
      {measurers}
      {sheets.map((sheet, index) => (
        <div className="recipe-page-slide" key={`sheet-${index}`}>
          <ScaledPage
            sheet={sheet}
            isLastSheet={index === sheets.length - 1}
            preset={payload.preset}
            // -1, not 0: on screen `activeSlotIndex` hides every card but one.
            // An export wants every slot on the sheet, and a negative index is
            // how `ScaledPage` is asked for exactly that — see `showAllFaces`
            // there, which is what makes this mean "hide nothing" rather than
            // its opposite.
            activeSlotIndex={-1}
            activeSide="front"
            scale={1}
            size={cardSize}
            template={template}
            fontScale={fontScale}
            pageLooks={pageLooks}
            sampleLines={Boolean(settings.sampleLines)}
            photoScale={photoScale}
            doubleSided={settings.doubleSided}
            cookbookMode={cookbookMode}
            showDescription={settings.showDescription ?? true}
            showCutLines={settings.showCutLines && cardSize === "card-6x4"}
            tocKicker={settings.tocKicker}
            tocTitle={settings.tocTitle}
          />
        </div>
      ))}
    </div>
    </QuietThemeProvider>
    </RecipeFieldsProvider>
    </ThemeArtProvider>
  );
}
