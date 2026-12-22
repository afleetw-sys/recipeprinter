"use client";

import { autoLooksStacked, type AutoLayoutOutcome, type RecipeLayoutChoice } from "@/lib/recipeLayoutChoice";
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ProBadge } from "@/components/ProBadge";
import { CheckIcon, ChevronLeftIcon, ICON_SIZE, SlidersIcon, UndoIcon, XIcon } from "@/components/icons";
import { StepSizeControl, TextSizeControl } from "@/components/print/TextSizeControl";
import { SizeDropdown } from "@/components/print/TextFieldToolbar";
import { DEFAULT_FONT_SCALE, FONT_SCALES, FONT_SCALE_LABELS, type FontScale } from "@/lib/fontScale";
import {
  ART_SCALES,
  ART_SCALE_LABELS,
  DEFAULT_ART_SCALE,
  hasSizeableArt,
  normalizeArtScale,
  type ArtScale,
} from "@/lib/artScale";
import {
  DEFAULT_PHOTO_SCALE,
  PHOTO_SCALES,
  PHOTO_SCALE_LABELS,
  normalizePhotoScale,
  type PhotoScale,
} from "@/lib/photoScale";
import {
  POSTER_COLORS,
  SUPPER_UTENSILS,
  THEME_ACCENTS,
  THEME_PALETTES,
  type AccentColor,
  type SupperUtensil,
} from "@/lib/themeAccent";
import { MenuSelect } from "@/components/MenuSelect";
import { Checkbox, SelectTile } from "@/components/Controls";
import { TEXT_FONTS, TITLE_FONTS, fontStyle, ownFonts, type FontRole, type ThemeFont } from "@/lib/themeFonts";
import {
  CHAPTERS_ADDRESS,
  RECIPES_ADDRESS,
  PAGE_FOOT_ADDRESS,
  MAX_PAGE_FOOT_SIZE,
  ownPageElements,
  type PageLooks,
} from "@/lib/pageLooks";
import type { RecipePrintTemplate } from "@/types/recipe";
import { hasThemeBackgroundColor } from "@/lib/printTemplates";

/**
 * The settings panel's Customize view: everything about how the current theme
 * LOOKS, which that theme keeps as its own (lib/themeLooks.ts). What the book
 * holds and how it prints stay on the main view, since they survive a theme
 * switch and these don't.
 *
 * On a free recipe card its choices are Pro, but like a Pro theme each can be
 * tried here and only Print asks. Each Pro choice carries its own crown.
 */
export function ThemeCustomizePanel({
  cookbook,
  proMarked,
  photosShown,
  fontScale,
  setFontScale,
  photoScale,
  setPhotoScale,
  artScale,
  setArtScale,
  accent,
  setAccent,
  posterColor,
  setPosterColor,
  utensil,
  setUtensil,
  recipeLayout,
  setRecipeLayout,
  autoLayout,
  background,
  setBackground,
  titleFont,
  setTitleFont,
  textFont,
  setTextFont,
  previewFont,
  template,
  customized,
  onReset,
  onBack,
  partSizes,
  setPartSize,
  section,
  layoutLead,
  layoutExtras,
  layoutCustomized = customized,
  appearanceCustomized = customized,
  onResetLayout = onReset,
  onResetAppearance = onReset,
}: {
  cookbook: boolean;
  /** A free account on recipe cards: crown everything but each default. */
  proMarked: boolean;
  /** Whether any recipe page draws a photo, so a photo size would show. */
  photosShown: boolean;
  fontScale: FontScale;
  setFontScale: (value: FontScale) => void;
  photoScale: PhotoScale;
  setPhotoScale: (value: PhotoScale) => void;
  /** The theme illustration's size (lib/artScale.ts). */
  artScale: ArtScale;
  setArtScale: (value: ArtScale) => void;
  /** The theme's accent color, null for its own (lib/themeAccent.ts). */
  accent: AccentColor | null;
  setAccent: (value: AccentColor | null) => void;
  /** Poster's band color for every recipe, null while they take turns. */
  posterColor: number | null;
  setPosterColor: (value: number | null) => void;
  /** Supper's utensil for every recipe, null while they take turns. */
  utensil: SupperUtensil | null;
  setUtensil: (value: SupperUtensil | null) => void;
  /** Auto, Side by side or Stacked (lib/recipeLayoutChoice.ts), and what Auto
      picked for the recipes on screen, said under the tiles. */
  recipeLayout: RecipeLayoutChoice;
  setRecipeLayout: (choice: RecipeLayoutChoice) => void;
  autoLayout: AutoLayoutOutcome;
  /** Whether the theme's full-page background color is shown. */
  background: boolean;
  setBackground: (value: boolean) => void;
  /** Another theme's font for titles and for text, null for the theme's own
      (lib/themeFonts.ts). */
  titleFont: ThemeFont | null;
  setTitleFont: (value: ThemeFont | null) => void;
  textFont: ThemeFont | null;
  setTextFont: (value: ThemeFont | null) => void;
  /** The font under the pointer in a Fonts list, shown on the pages until it
      leaves; null once nothing is. Saves nothing. */
  previewFont?: (role: FontRole, font: ThemeFont | null) => void;
  /** Which theme, for its own colors and art choices. */
  template: RecipePrintTemplate;
  /** Whether this theme differs from how it ships. */
  customized: boolean;
  onReset: () => void;
  onBack: () => void;
  /** Fine-tune sizes: the book's page looks, where the size every recipe's
      part and every chapter title have is kept (lib/pageLooks.tsx
      `RECIPES_ADDRESS`, `CHAPTERS_ADDRESS`),
      and its setter. Absent = no Fine-tune sizes section. */
  partSizes?: PageLooks;
  setPartSize?: (address: string, part: string, size: number | undefined) => void;
  /** Recipe design (components/print/PrintConfigPanel.tsx): only one half,
      under that panel's own header and tabs. Absent: both, under this view's
      own header, as Customize theme was. */
  section?: "appearance" | "layout";
  /** What leads Layout, before the sizes: a card's print size. */
  layoutLead?: ReactNode;
  /** More of the book's layout, after the sizes: its Photos and headings. */
  layoutExtras?: ReactNode;
  layoutCustomized?: boolean;
  appearanceCustomized?: boolean;
  onResetLayout?: () => void;
  onResetAppearance?: () => void;
}) {
  const showAppearance = section !== "layout";
  const showLayout = section !== "appearance";
  const photoLabel = cookbook ? "Recipe photo size" : "Photo size";
  // Art that takes turns does so by chapter in a book (every recipe in a
  // chapter shares one) and by recipe on cards (`styleIndex` in
  // lib/usePrintSheets.tsx), so the choice says which.
  const alternating = cookbook ? "Alternating by chapter" : "Alternating by recipe";
  return (
    <div className="recipe-config-section recipe-config-section--customize">
      {!section && <div className="recipe-customize__header">
        <button type="button" className="recipe-customize__back" onClick={onBack} aria-label="Back to themes">
          <ChevronLeftIcon size={ICON_SIZE.sm} />
          Themes
        </button>
        <h3 className="recipe-customize__title">
          Customize theme
          {proMarked && <ProBadge variant="inline" label={false} tooltip="Customizing a theme is Pro" />}
        </h3>
      </div>}

      {showAppearance && <>
      {THEME_PALETTES[template] && (
        <SwatchControl
          label="Accent color"
          first={{ label: "Default", background: THEME_ACCENTS[template] }}
          options={THEME_PALETTES[template]!.map((option) => ({ value: option.id, label: option.label, background: option.hex }))}
          value={accent}
          onChange={setAccent}
          proMarked={proMarked}
          proTooltip="This accent color is Pro"
        />
      )}
      {template === "poster" && (
        <SwatchControl
          label="Band color"
          first={{
            label: alternating,
            // Every band color around the swatch: they take turns.
            background: `conic-gradient(${POSTER_COLORS.map((color) => color.hex).join(", ")})`,
          }}
          options={POSTER_COLORS.map((color, index) => ({ value: index, label: color.label, background: color.hex }))}
          value={posterColor}
          onChange={setPosterColor}
          proMarked={proMarked}
          proTooltip="One band color is Pro"
        />
      )}
      {template === "supper" && (
        <div className="recipe-config-section">
          <span className="recipe-config-label">Utensil</span>
          <MenuSelect
            label="Utensil"
            labelHidden
            placeholder={alternating}
            clearLabel={alternating}
            value={utensil}
            options={SUPPER_UTENSILS.map((piece) => ({
              value: piece,
              label: piece[0].toUpperCase() + piece.slice(1),
              badge: proMarked ? <ProBadge variant="inline" label={false} tooltip="One utensil is Pro" /> : undefined,
            }))}
            onChange={setUtensil}
          />
        </div>
      )}

      {hasThemeBackgroundColor(template) && <div className="recipe-config-section">
        <Checkbox
          label="Background color"
          checked={background}
          onChange={(event) => setBackground(event.target.checked)}
        />
      </div>}

      <FontControl
        template={template}
        titleFont={titleFont}
        setTitleFont={setTitleFont}
        textFont={textFont}
        setTextFont={setTextFont}
        previewFont={previewFont}
        proMarked={proMarked}
      />
      </>}

      {showLayout && <>
      {layoutLead}
      {/* One Size for the whole page: text, photo and art together
          (Amelia, 2026-12-10). Moving it starts over: every size fine-tuned
          below goes back to Default, and text, photo and art each sit the
          same number of steps from Normal as Size does. */}
      {/* "Scale", not "Size" (under Print on, read as the paper's) or
          "Recipe size" (Amelia, 2026-12-21: didn't make sense): it scales the
          whole recipe, text, photo and art together, as a design app's Scale
          does, and it doesn't read as one more size beside Text size and
          Photo size. */}
      <FineTuneSizes
        sizes={partSizes}
        setSize={setPartSize}
        proMarked={proMarked}
        open={fontScale !== DEFAULT_FONT_SCALE || photoScale !== DEFAULT_PHOTO_SCALE || artScale !== DEFAULT_ART_SCALE}
        lead={(toggle) => (
      <StepSizeControl
        label="Scale"
        action={toggle}
        steps={FONT_SCALES}
        labels={FONT_SCALE_LABELS}
        value={fontScale}
        defaultValue={DEFAULT_FONT_SCALE}
        onChange={(next) => {
          if (next === fontScale) return;
          const fromNormal = FONT_SCALES.indexOf(next) - FONT_SCALES.indexOf(DEFAULT_FONT_SCALE);
          setFontScale(next);
          setPhotoScale(stepBy(PHOTO_SCALES, DEFAULT_PHOTO_SCALE, fromNormal));
          setArtScale(stepBy(ART_SCALES, DEFAULT_ART_SCALE, fromNormal));
          for (const part of REPEATED_PARTS) {
            const own = ownPageElements(partSizes, part.address)?.[part.element];
            if (own?.partScale !== undefined || own?.textSize !== undefined) setPartSize?.(part.address, part.element, undefined);
          }
        }}
        proMarked={proMarked}
        proTooltip="This size is Pro"
      />
        )}
      >
        <TextSizeControl fontScale={fontScale} setFontScale={setFontScale} proMarked={proMarked} compact />
        {photosShown && (
          <StepSizeControl
            label={photoLabel}
            steps={PHOTO_SCALES}
            labels={PHOTO_SCALE_LABELS}
            value={normalizePhotoScale(photoScale)}
            defaultValue={DEFAULT_PHOTO_SCALE}
            onChange={setPhotoScale}
            proMarked={proMarked}
            proTooltip="This photo size is Pro"
            compact
          />
        )}
        {hasSizeableArt(template) && (
          <StepSizeControl
            label="Art size"
            steps={ART_SCALES}
            labels={ART_SCALE_LABELS}
            value={normalizeArtScale(artScale)}
            defaultValue={DEFAULT_ART_SCALE}
            onChange={setArtScale}
            proMarked={proMarked}
            proTooltip="This art size is Pro"
            compact
          />
        )}
      </FineTuneSizes>

      <LayoutControl value={recipeLayout} onChange={setRecipeLayout} autoLayout={autoLayout} proMarked={proMarked && recipeLayout !== "auto"} />

      {layoutExtras}
      </>}

      {/* Pinned to the panel's foot, under whatever scrolls above it. In
          Recipe design (a `section`) the foot is there only while there is
          something to reset: nothing changed needs no line saying so. */}
      {!section ? (
        <div className="recipe-customize__foot">
          <ResetFoot customized={customized} onReset={onReset} resetLabel="Reset to theme defaults" defaultsLabel="Using theme defaults" />
        </div>
      ) : section === "appearance" ? (
        appearanceCustomized && (
          <div className="recipe-customize__foot">
            <ResetFoot customized onReset={onResetAppearance} resetLabel="Reset colors and fonts" defaultsLabel="" />
          </div>
        )
      ) : (
        layoutCustomized && (
          <div className="recipe-customize__foot">
            <ResetFoot customized onReset={onResetLayout} resetLabel="Reset layout" defaultsLabel="" />
          </div>
        )
      )}
    </div>
  );
}

/** A view's way back to its defaults, or a line saying it is at them. */
function ResetFoot({
  customized,
  onReset,
  resetLabel,
  defaultsLabel,
}: {
  customized: boolean;
  onReset: () => void;
  resetLabel: string;
  defaultsLabel: string;
}) {
  return customized ? (
    <button type="button" className="btn-ghost btn-compact recipe-customize__reset" onClick={onReset}>
      <UndoIcon size={ICON_SIZE.sm} />
      {resetLabel}
    </button>
  ) : (
    <p className="recipe-customize__defaults">
      <CheckIcon size={ICON_SIZE.sm} />
      {defaultsLabel}
    </p>
  );
}

/**
 * Layout, as two picture tiles like Photos (Amelia, 2026-11-21), so the
 * choice shows rather than names what it does. Automatic puts ingredients
 * beside the steps when the whole recipe fits on its page and above them when
 * it doesn't, drawn as its usual side-by-side page; Stacked always puts them
 * above.
 */
/** The Layout tiles, in this order. */
const LAYOUT_OPTIONS: { id: RecipeLayoutChoice; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "side", label: "Side by side" },
  { id: "stacked", label: "Stacked" },
];

/** The line under the tiles while Auto is picked. One line for one recipe
    or many (Amelia, 2026-12-18): Auto used to say only "Automatic" while most
    recipes came out stacked, which read as broken. What each recipe got is
    on its page, and Auto's tile pictures what most of them got. */
export const AUTO_LAYOUT_LINE = "We pick the layout that works best for each recipe, based on how long it is.";

function LayoutControl({
  value,
  onChange,
  autoLayout,
  proMarked,
}: {
  value: RecipeLayoutChoice;
  onChange: (choice: RecipeLayoutChoice) => void;
  autoLayout: AutoLayoutOutcome;
  /** Crown the choice made: true only off Auto. */
  proMarked: boolean;
}) {
  const name = useId();
  const line = value === "auto" ? AUTO_LAYOUT_LINE : null;
  return (
    <div className="recipe-config-section">
      <div className="recipe-text-size__head">
        {/* "Columns", not "Layout": the tab is Layout. This is whether
            ingredients and steps sit side by side or one above the other. */}
        <span className="recipe-config-label" id={`${name}-label`}>
          Columns
        </span>
        {proMarked && (
          <span className="recipe-text-size__name">
            <ProBadge variant="inline" label={false} tooltip="This layout is Pro" />
          </span>
        )}
      </div>
      <div
        className="recipe-photo-style recipe-layout-style"
        role="radiogroup"
        aria-labelledby={`${name}-label`}
        aria-describedby={line ? `${name}-line` : undefined}
      >
        {LAYOUT_OPTIONS.map((option) => (
          <SelectTile key={option.id} selected={value === option.id} className="recipe-photo-style__tile">
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === option.id}
              onChange={() => onChange(option.id)}
            />
            {/* Auto's picture is what the recipes on screen actually got, so
                picking it never shows one layout and prints the other. */}
            <LayoutPreview stacked={option.id === "stacked" || (option.id === "auto" && autoLooksStacked(autoLayout))} />
            <span className="recipe-photo-style__tile-label">{option.label}</span>
          </SelectTile>
        ))}
      </div>
      {line && (
        <p className="recipe-layout-style__line" id={`${name}-line`} aria-live="polite">
          {line}
        </p>
      )}
    </div>
  );
}

/**
 * The theme's fonts, or any other theme's: one for titles, one for the rest.
 * Each list opens on the theme's own, and every name is drawn in its font.
 * Picking the theme's own goes back to it (`withLook` stores nothing).
 */
function FontControl({
  template,
  titleFont,
  setTitleFont,
  textFont,
  setTextFont,
  previewFont,
  proMarked,
}: {
  template: RecipePrintTemplate;
  titleFont: ThemeFont | null;
  setTitleFont: (value: ThemeFont | null) => void;
  textFont: ThemeFont | null;
  setTextFont: (value: ThemeFont | null) => void;
  previewFont?: (role: FontRole, font: ThemeFont | null) => void;
  proMarked: boolean;
}) {
  const own = ownFonts(template);
  const crown = proMarked ? <ProBadge variant="inline" label={false} tooltip="Another font is Pro" /> : undefined;
  const optionsFor = (fonts: ReadonlyArray<{ id: ThemeFont; label: string }>, ownFont: ThemeFont) => [
    ...fonts.filter((font) => font.id === ownFont).map((font) => ({ value: font.id, label: `${font.label} (theme)`, style: fontStyle(font.id) })),
    ...fonts
      .filter((font) => font.id !== ownFont)
      .map((font) => ({ value: font.id, label: font.label, style: fontStyle(font.id), badge: crown })),
  ];
  const rows = [
    { role: "title" as const, label: "Titles", fonts: TITLE_FONTS, own: own.title, value: titleFont, set: setTitleFont },
    { role: "text" as const, label: "Text", fonts: TEXT_FONTS, own: own.text, value: textFont, set: setTextFont },
  ];
  return (
    <div className="recipe-config-section">
      <span className="recipe-config-label">Fonts</span>
      <div className="recipe-customize__font-rows">
        {rows.map((row) => (
          <div key={row.label} className="recipe-customize__font-row">
            <span className="recipe-customize__font-label">{row.label}</span>
            <MenuSelect
              label={`${row.label} font`}
              labelHidden
              placeholder=""
              value={row.value ?? row.own}
              options={optionsFor(row.fonts, row.own)}
              onChange={(value) => row.set(value === row.own ? null : value)}
              // Hovering a font tries it on the pages; only a pick keeps it.
              onHighlight={previewFont ? (value) => previewFont(row.role, value) : undefined}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A tiny page: a title, then ingredients (tinted) beside or above the steps. */
function LayoutPreview({ stacked }: { stacked: boolean }) {
  const ingredients = (
    <span className="recipe-layout-preview__col">
      <span className="recipe-photo-preview__line recipe-layout-preview__ingredient" />
      <span className="recipe-photo-preview__line recipe-layout-preview__ingredient" />
      <span className="recipe-photo-preview__line recipe-layout-preview__ingredient recipe-photo-preview__line--short" />
    </span>
  );
  const steps = (
    <span className="recipe-layout-preview__col">
      <span className="recipe-photo-preview__line" />
      <span className="recipe-photo-preview__line" />
      <span className="recipe-photo-preview__line" />
      <span className="recipe-photo-preview__line recipe-photo-preview__line--short" />
    </span>
  );
  return (
    <span className="recipe-photo-preview" aria-hidden>
      <span className="recipe-photo-preview__page recipe-layout-preview__page">
        <span className="recipe-layout-preview__title" />
        <span className={`recipe-layout-preview__body${stacked ? " recipe-layout-preview__body--stacked" : ""}`}>
          {ingredients}
          {steps}
        </span>
      </span>
    </span>
  );
}

/**
 * One pick among round swatches: the theme as it ships first (its own accent,
 * or Poster's bands taking turns), then the theme's own few choices
 * (lib/themeAccent.ts). A radio group, with the name of the one chosen across
 * from the heading the way Text size names its step.
 */
function SwatchControl<T extends string | number>({
  label,
  first,
  options,
  value,
  onChange,
  proMarked,
  proTooltip,
}: {
  label: string;
  first: { label: string; background: string };
  options: Array<{ value: T; label: string; background: string }>;
  value: T | null;
  onChange: (value: T | null) => void;
  proMarked: boolean;
  proTooltip: string;
}) {
  const labelId = useId();
  const all: Array<{ value: T | null; label: string; background: string }> = [
    { value: null, label: first.label, background: first.background },
    ...options,
  ];
  const current = all.find((option) => option.value === value) ?? all[0];
  return (
    <div className="recipe-config-section">
      <div className="recipe-text-size__head">
        <span className="recipe-config-label" id={labelId}>
          {label}
        </span>
        <span className="recipe-text-size__name">
          {proMarked && value !== null && <ProBadge variant="inline" label={false} tooltip={proTooltip} />}
          {current.label}
        </span>
      </div>
      <div className="recipe-accent-swatches" role="radiogroup" aria-labelledby={labelId}>
        {all.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            aria-label={option.label}
            title={option.label}
            className={`recipe-accent-swatch ${option.value === value ? "is-selected" : ""}`}
            style={{ "--swatch": option.background } as CSSProperties}
            onClick={() => onChange(option.value)}
          />
        ))}
      </div>
    </div>
  );
}

/** Every part that repeats through the book, in the order they sit on a
    recipe page, then each chapter's opener: what each is called here, where
    its one size is kept (lib/pageLooks.tsx), and the pages that draw it. A
    part on one page only (the dedication, the cover) is sized on its page
    instead. Last, every page's footer: its page number and chapter name, which
    can go only as big as the strip each theme keeps for them allows
    (MAX_PAGE_FOOT_SIZE), and whose Default is their own size, since Text size
    never moved them. */
const RECIPE_PART = (element: string, label: string) => ({ address: RECIPES_ADDRESS, element, label, page: "recipe:" });
const CHAPTER_PART = (element: string, label: string) => ({ address: CHAPTERS_ADDRESS, element, label, page: "section:" });
const FOOT_PART = (element: string, label: string) => ({
  address: PAGE_FOOT_ADDRESS,
  element,
  label,
  page: PAGE_FOOT_ADDRESS,
  ownDefault: true,
  maxScale: MAX_PAGE_FOOT_SIZE,
});
const REPEATED_PARTS: Array<{
  address: string;
  element: string;
  label: string;
  page: string;
  /** Its Default is its own Normal size, not the book's Text size. */
  ownDefault?: boolean;
  maxScale?: number;
}> = [
  RECIPE_PART("title", "Titles"),
  RECIPE_PART("notes", "Notes"),
  RECIPE_PART("facts-values", "Time and servings"),
  RECIPE_PART("facts-labels", "Time and servings labels"),
  RECIPE_PART("source", "Source"),
  RECIPE_PART("ingredients-headings", "Ingredient headings"),
  RECIPE_PART("ingredients", "Ingredients"),
  RECIPE_PART("steps-headings", "Step headings"),
  RECIPE_PART("steps", "Steps"),
  CHAPTER_PART("title", "Chapter titles"),
  CHAPTER_PART("subtitle", "Chapter subtitles"),
  CHAPTER_PART("intro", "Chapter descriptions"),
  // On the page facing a chapter's opener, which shares its address.
  CHAPTER_PART("caption", "Chapter photo captions"),
  FOOT_PART("folio", "Page numbers"),
  FOOT_PART("runhead", "Chapter names in the footer"),
];

/** A recipe page's parts, as Fine-tune sizes names them: Recipe design's
    This recipe sizes the same parts on one recipe (RecipeDesignScope). */
export const RECIPE_PARTS = REPEATED_PARTS.filter((part) => part.address === RECIPES_ADDRESS).map(({ element, label }) => ({
  element,
  label,
}));

/**
 * Fine-tune sizes: a size for one part of every recipe at once (all the steps, all
 * the titles, every source), and every chapter opener's lines, on top of Text size. Text size still moves everything; a part
 * set here keeps its size relative to it, and a size picked in the text bar
 * on one recipe still wins on that recipe. Each row is the text bar's own size
 * dropdown, with Text size's size marked Default.
 *
 * A part shows here once some page draws it, since its size in points
 * is read off the page (each theme sets its own).
 */
function FineTuneSizes({
  sizes,
  setSize,
  proMarked,
  open: openAtStart,
  lead,
  children,
}: {
  sizes: PageLooks | undefined;
  /** Absent: no per-part rows, only the steps in `children`. */
  setSize?: (address: string, part: string, size: number | undefined) => void;
  proMarked: boolean;
  /** Something above the parts is already off its default. */
  open: boolean;
  /** Scale, given the switch that shows each size on its own. */
  lead: (toggle: ReactNode) => ReactNode;
  /** Text, photo and art sizes, each on its own: above the parts. */
  children: ReactNode;
}) {
  const styleOf = (part: (typeof REPEATED_PARTS)[number]) => ownPageElements(sizes, part.address)?.[part.element];
  const sizeOf = (part: (typeof REPEATED_PARTS)[number]) => styleOf(part)?.partScale ?? styleOf(part)?.textSize;
  // Some size is already off its default: the switch shows it, so it's never
  // hidden that something was changed in the panel it opens.
  const changed = openAtStart || REPEATED_PARTS.some((part) => sizeOf(part) !== undefined);
  // Where the panel sits: beside the sidebar, level with the switch. Null
  // while it's closed.
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const open = at !== null;
  const panelId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAt(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const drawn = (part: (typeof REPEATED_PARTS)[number]) =>
    document.querySelector<HTMLElement>(
      `.recipe-page-canvas [data-element-page^="${part.page}"][data-element="${part.element}"]`,
    );
  const parts = typeof document === "undefined" || !setSize ? [] : REPEATED_PARTS.filter((part) => drawn(part));
  // A switch at the end of Scale's row, the way a design tool puts its
  // settings button beside a value: it opens each size on its own in a small
  // panel beside the sidebar, rather than a list stretching the sidebar down.
  const toggle = (
    <button
      type="button"
      className={`recipe-customize__parts-toggle ${open || changed ? "is-on" : ""}`}
      aria-expanded={open}
      aria-controls={panelId}
      aria-label="Each size on its own"
      title="Each size on its own"
      onClick={(event) => {
        if (open) {
          setAt(null);
          return;
        }
        const button = event.currentTarget.getBoundingClientRect();
        const sidebar = event.currentTarget.closest(".recipe-config-panel")?.getBoundingClientRect();
        setAt({
          top: Math.max(8, Math.min(button.top - 16, window.innerHeight - 480)),
          right: sidebar ? window.innerWidth - sidebar.left + 8 : 8,
        });
      }}
    >
      <SlidersIcon size={ICON_SIZE.sm} />
    </button>
  );
  return (
    <>
      {lead(toggle)}
      {open &&
        createPortal(
          <div
            id={panelId}
            className="recipe-sizes-popover no-print"
            role="dialog"
            aria-labelledby={`${panelId}-title`}
            style={{ top: at.top, right: at.right }}
          >
            <div className="recipe-sizes-popover__head">
              <h3 id={`${panelId}-title`} className="recipe-sizes-popover__title">
                Sizes
              </h3>
              <button
                type="button"
                className="icon-button icon-button--bare recipe-sizes-popover__close"
                aria-label="Close sizes"
                onClick={() => setAt(null)}
              >
                <XIcon size={ICON_SIZE.md} />
              </button>
            </div>
            <div className="recipe-sizes-popover__body">
              <div className="recipe-customize__part-rows">{children}</div>
              {parts.length > 0 && (
                <div className="recipe-customize__part-rows">
                  {parts.map((part) => (
                    <div key={`${part.address}:${part.element}`} className="recipe-customize__part-row">
                      <span className="recipe-customize__part-label">{part.label}</span>
                      <SizeDropdown
                        partLabel={part.label}
                        partHeading={false}
                        getNode={() => drawn(part)}
                        style={styleOf(part)}
                        maxScale={part.maxScale}
                        proMarked={proMarked}
                        onChange={(size) => setSize?.(part.address, part.element, size)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
            {parts.length > 0 && (
            <p className="recipe-sizes-popover__foot">
              {parts.some((part) => part.ownDefault)
                ? "Text size still moves them all, except the footer. Changing Scale puts them back to Default."
                : "Text size still moves them all. Changing Scale puts them back to Default."}
            </p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

/** `value` moved `by` steps along `steps`, stopping at either end. */
function stepBy<T extends number>(steps: readonly T[], value: T, by: number): T {
  const at = Math.max(0, steps.indexOf(value));
  return steps[Math.min(steps.length - 1, Math.max(0, at + by))]!;
}
