"use client";

import { DESIGN_SHEET_TITLES, type DesignSheet } from "@/components/print/designSheet";
import type { AutoLayoutOutcome, RecipeLayoutChoice } from "@/lib/recipeLayoutChoice";
import type { Access } from "@/lib/access/plans";
import { useEffect, useId, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ICON_SIZE, XIcon } from "@/components/icons";
import { SegmentedControl } from "@/components/Controls";
import { PrintSetupControls } from "@/components/print/PrintSetupControls";
import type { PhotoStyleTipState } from "@/components/print/PhotoStyleTip";
import { ThemePicker } from "@/components/print/ThemePicker";
import { layoutProChanges, themeProChanges, type ProChange } from "@/lib/access/proChanges";
import { ProBadge } from "@/components/ProBadge";
import { ProChangeBanner } from "@/components/print/ProChangeBanner";
import { ThemeCustomizePanel } from "@/components/print/ThemeCustomizePanel";
import type { PhotoChoice } from "@/components/print/photoStyle";
import type { PrintCardSize, RecipePrintTemplate } from "@/components/RecipeCardPrint";
import type { FontScale } from "@/lib/fontScale";
import type { PhotoScale } from "@/lib/photoScale";
import type { ArtScale } from "@/lib/artScale";
import type { AccentColor, SupperUtensil } from "@/lib/themeAccent";
import type { FontRole, ThemeFont } from "@/lib/themeFonts";
import type { PageLooks } from "@/lib/pageLooks";
import { BookDesignerIntro } from "@/components/print/BookDesigner";

interface PrintConfigPanelProps {
  configPanelRef: RefObject<HTMLElement | null>;
  mobileDrawer: DesignSheet | null;
  setMobileDrawer: Dispatch<SetStateAction<DesignSheet | null>>;
  cookbookMode: boolean;
  /** Turns this print job into a cookbook. A create action, not a view change —
      see `renderModeSwitch`'s removal in app/print/page.tsx. */
  /** The cover title — this panel's heading in cookbook mode. */
  // There is deliberately no "back to cards" prop. The cards switch was
  // removed on 2026-09-18, and imports into a book don't use the free card
  // import allowance, so a control that moved a book's recipes into card mode
  // would have to charge them as card imports (docs/import-meter-plan.md, 1.3).
  // Setup controls (Size / Photos / Include)
  cardSize: PrintCardSize;
  setCardSize: Dispatch<SetStateAction<PrintCardSize>>;
  // The current theme's own look (lib/themeLooks.ts), under Customize.
  fontScale: FontScale;
  setFontScale: (value: FontScale) => void;
  /** Photo and art sizes, for Customize theme's Fine-tune sizes. */
  pictureSizes: { photoScale: PhotoScale; setPhotoScale: (value: PhotoScale) => void; artScale: ArtScale; setArtScale: (value: ArtScale) => void };
  accent: AccentColor | null;
  setAccent: (value: AccentColor | null) => void;
  posterColor: number | null;
  setPosterColor: (value: number | null) => void;
  utensil: SupperUtensil | null;
  setUtensil: (value: SupperUtensil | null) => void;
  /** Customize theme's Layout (lib/recipeLayoutChoice.ts), and what Auto
      picked for the recipes on screen. */
  recipeLayout: RecipeLayoutChoice;
  setRecipeLayout: (choice: RecipeLayoutChoice) => void;
  autoLayout: AutoLayoutOutcome;
  background: boolean;
  setBackground: (value: boolean) => void;
  titleFont: ThemeFont | null;
  setTitleFont: (value: ThemeFont | null) => void;
  textFont: ThemeFont | null;
  setTextFont: (value: ThemeFont | null) => void;
  previewFont?: (role: FontRole, font: ThemeFont | null) => void;
  /** Recipe design's two resets (lib/themeLooks.ts): the book's layout (its
      sizes, Layout and each part's size) and the theme's appearance. */
  designResets: { layoutCustomized: boolean; appearanceCustomized: boolean; resetLayout: () => void; resetAppearance: () => void };
  /** More of the book's layout, after Photos: its section headings. */
  layoutExtras?: ReactNode;
  /** Customize theme's Fine-tune sizes: the book's page looks, holding the
      size every repeated part has, and its setter (`undefined` = its
      default). See lib/pageLooks.tsx. */
  partSizes?: PageLooks;
  setPartSize?: (address: string, part: string, size: number | undefined) => void;
  /** A free account on recipe cards, where customizing is Pro: what it has
      changed so far, and the upgrade. Null where customizing is included. */
  customizePro: { changes: readonly ProChange[]; onUpgrade: () => void } | null;
  /** Whether a theme shows its paper color in this project, for the grid. */
  themeBackgroundShown: (template: RecipePrintTemplate) => boolean;
  /** Whether any recipe page draws a photo for a photo size to change. */
  photosShown: boolean;
  anyRecipeHasImage: boolean;
  anyRecipeHasSourceUrl: boolean;
  bookPhotoStyle: PhotoChoice | null;
  applyBookPhotoStyle: (mode: PhotoChoice) => void;
  /** Set when the cook has been choosing the same photo layout recipe by
      recipe; see components/print/PhotoStyleTip.tsx. */
  photoStyleTip?: { state: PhotoStyleTipState; dismiss: () => void } | null;
  /** Goes up each time a Photo dialog's "Change image size" is pressed:
      Layout comes forward, scrolled to its Photos. */
  photoSizeRequest?: number;
  showPhoto: boolean;
  setShowPhoto: Dispatch<SetStateAction<boolean>>;
  showSourceUrl: boolean;
  setShowSourceUrl: Dispatch<SetStateAction<boolean>>;
  // Theme picker
  template: RecipePrintTemplate;
  setTemplate: Dispatch<SetStateAction<RecipePrintTemplate>>;
  /** What the cook may use where they are (lib/access/plans.ts). */
  access: Access;
  setToastMessage: (message: string | null) => void;
  /** Whether there's a card-format setting to offer at all (cut lines, a
      back side to toggle) — see `hasPrintSettingsFields` in app/print/page.tsx.
      Gates the "Card settings" section below so an empty fieldset never
      shows for a cookbook or a recipe with no back side. */
  hasPrintSettingsFields: boolean;
  /** Cut lines / two-sided, pre-rendered by the page (`renderPrintSettingsFields`)
      so this panel doesn't need its own copy of which fields apply when. */
  cardSettingsFields: ReactNode;
  /** See `PrintSetupControls.websitePhotosField`. */
  websitePhotosField?: ReactNode;
}

type DesignTab = "basics" | "customize";

/**
 * The right-hand panel: Recipe design (a mobile drawer under
 * `is-mobile-open`). Purely presentational: every value and callback is owned
 * by the print page's stores.
 *
 * Recipe design (2026-12-21) is one place for how the recipes look, in two
 * tabs:
 * - **Theme** (once "Appearance"): the theme and what is the theme's own, its colors, fonts
 *   and background. Each theme keeps its own (lib/themeLooks.ts).
 * - **Layout**: how the recipes are set out, their sizes, Auto / Side by side /
 *   Stacked, photos and headings. The book's: a theme switch keeps it.
 *   One set for every recipe, so the book stays consistent (Amelia,
 *   2026-12-22: no settings for one recipe or one chapter).
 * The theme library opens in the panel itself from "Change theme", with its
 * own way back, and picking a theme comes back to its settings; a book that
 * hasn't chosen a theme opens on the library. A card's print size and card
 * settings lead Layout.
 */
export function PrintConfigPanel({
  configPanelRef,
  mobileDrawer,
  setMobileDrawer,
  cookbookMode,
  cardSize,
  setCardSize,
  fontScale,
  setFontScale,
  pictureSizes,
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
  designResets,
  layoutExtras,
  partSizes,
  setPartSize,
  customizePro,
  themeBackgroundShown,
  photosShown,
  anyRecipeHasImage,
  anyRecipeHasSourceUrl,
  bookPhotoStyle,
  applyBookPhotoStyle,
  photoStyleTip: photoStyleTipShown,
  photoSizeRequest = 0,
  showPhoto,
  setShowPhoto,
  showSourceUrl,
  setShowSourceUrl,
  template,
  setTemplate,
  access,
  setToastMessage,
  hasPrintSettingsFields,
  cardSettingsFields,
  websitePhotosField,
}: PrintConfigPanelProps) {
  // Which tab shows, kept as the cook left it while they work. Recipe design
  // opens on Basics (Amelia, 2026-12-21; "Design" until later that day): the print size and every theme,
  // there to pick from without a Change button first.
  const [tab, setTab] = useState<DesignTab>("basics");
  // Basics' chosen theme opened by its Customize button: that theme's own
  // colors and fonts in the library's place, with a way back (Amelia,
  // 2026-12-21: they belong with the theme, not with what every theme shares).
  const [themeCustomizing, setThemeCustomizing] = useState(false);
  // Recipe headings & fields open on a page of their own, a step in from
  // Layout, so Layout stays short (Amelia, 2026-12-22).
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const fieldsRowId = useId();
  const photoStyleTip = photoStyleTipShown?.state ?? null;
  // The photo-style tip points at Layout's Photos, so it brings that
  // tab forward rather than pointing at something hidden.
  useEffect(() => {
    if (!photoStyleTip) return;
    setTab("customize");
  }, [photoStyleTip]);
  // A phone opens each sheet from a button of its own, so its sheet opens
  // on the tab that holds it.
  useEffect(() => {
    if (mobileDrawer) setTab(mobileDrawer === "customize" ? "customize" : "basics");
  }, [mobileDrawer]);
  // After the sheet's own effect above, so a phone's lands on Photos too.
  const photosRef = useRef<HTMLDivElement>(null);
  const [scrollToPhotos, setScrollToPhotos] = useState(0);
  useEffect(() => {
    if (!photoSizeRequest) return;
    setTab("customize");
    setFieldsOpen(false);
    setScrollToPhotos(photoSizeRequest);
  }, [photoSizeRequest]);
  useEffect(() => {
    const photos = photosRef.current;
    const scroller = photos?.parentElement;
    if (!scrollToPhotos || !photos || !scroller) return;
    // The panel's own scroll only: scrollIntoView could move the page too.
    scroller.scrollTop += photos.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  }, [scrollToPhotos]);
  // A card's phone has Size and Theme sheets apart: each shows only its half
  // of Basics.
  const sizeShown = mobileDrawer !== "theme";
  const themesShown = mobileDrawer !== "size";

  const setupControls = (part: "print" | "photos") => (
    <PrintSetupControls
      part={part}
      cookbookMode={cookbookMode}
      cardSize={cardSize}
      setCardSize={setCardSize}
      access={access}
      anyRecipeHasImage={anyRecipeHasImage}
      anyRecipeHasSourceUrl={anyRecipeHasSourceUrl}
      bookPhotoStyle={bookPhotoStyle}
      applyBookPhotoStyle={applyBookPhotoStyle}
      photoStyleTip={photoStyleTip}
      onDismissPhotoStyleTip={photoStyleTipShown?.dismiss}
      showPhoto={showPhoto}
      setShowPhoto={setShowPhoto}
      showSourceUrl={showSourceUrl}
      setShowSourceUrl={setShowSourceUrl}
      hasPrintSettingsFields={hasPrintSettingsFields}
      cardSettingsFields={cardSettingsFields}
      websitePhotosField={websitePhotosField}
    />
  );

  const customize = (section: "appearance" | "layout" | "photos") => (
    <ThemeCustomizePanel
      section={section}
      // Each group's Reset sits by its heading here (`group` below).
      footless
      cookbook={cookbookMode}
      proChanged={customizePro?.changes ?? []}
      // No Photo size while Photo placement is None: there's no photo to
      // size (Amelia, 2026-12-22). Read as each menu shows it: a card's
      // anything-but-In-card is None.
      photosShown={photosShown && !(cookbookMode ? bookPhotoStyle === "none" : bookPhotoStyle !== null && bookPhotoStyle !== "card")}
      fontScale={fontScale}
      setFontScale={setFontScale}
      {...pictureSizes}
      accent={accent}
      setAccent={setAccent}
      posterColor={posterColor}
      setPosterColor={setPosterColor}
      utensil={utensil}
      setUtensil={setUtensil}
      recipeLayout={recipeLayout}
      setRecipeLayout={setRecipeLayout}
      autoLayout={autoLayout}
      background={background}
      setBackground={setBackground}
      titleFont={titleFont}
      setTitleFont={setTitleFont}
      textFont={textFont}
      setTextFont={setTextFont}
      previewFont={previewFont}
      template={template}
      customized={designResets.layoutCustomized || designResets.appearanceCustomized}
      onReset={() => {
        designResets.resetLayout();
        designResets.resetAppearance();
      }}
      layoutCustomized={designResets.layoutCustomized}
      appearanceCustomized={designResets.appearanceCustomized}
      onResetLayout={designResets.resetLayout}
      onResetAppearance={designResets.resetAppearance}
      partSizes={partSizes}
      setPartSize={setPartSize}
      photoPlacement={section === "photos" ? setupControls("photos") : undefined}
      onBack={() => {}}
    />
  );

  // The crown by Customize, and each view's banner over its own changes.
  const themeChanges = themeProChanges(customizePro?.changes ?? []);
  const themeCrown = themeChanges.length > 0 && <ProBadge variant="inline" tooltip="Customizing a theme is Pro" />;
  const proBanner = (title: string, changes: readonly ProChange[]) =>
    customizePro && <ProChangeBanner title={title} changes={changes} onUpgrade={customizePro.onUpgrade} />;

  // A Reset beside a name. Always holding its place, so a change doesn't
  // move the panel (Amelia, 2026-12-21): out of sight and reach until then.
  const resetButton = (reset: { label: string; run: () => void } | null) =>
    reset ? (
      <button type="button" className="recipe-design-group__reset" aria-label={reset.label} onClick={reset.run}>
        Reset
      </button>
    ) : (
      <span className="recipe-design-group__reset is-idle" aria-hidden>
        Reset
      </span>
    );

  // One of Layout's sections: its name, then what it holds. No box around
  // it, a hairline between; all of them open (Amelia, 2026-12-21).
  const section = (title: string, children: ReactNode) => (
    <section className="recipe-design-section is-open" aria-label={title}>
      <div className="recipe-design-section__head">
        <h3 className="recipe-design-section__title">{title}</h3>
      </div>
      <div className="recipe-design-section__body">{children}</div>
    </section>
  );

  return (
    <aside
      ref={configPanelRef}
      className={`recipe-config-panel recipe-design-panel no-print ${mobileDrawer ? "is-mobile-open" : ""}`}
      aria-label="Recipe design"
      role={mobileDrawer ? "dialog" : undefined}
      aria-modal={mobileDrawer ? "true" : undefined}
      tabIndex={mobileDrawer ? -1 : undefined}
      // One value for either sheet: print.css styles the phone's sheet by it.
      data-mobile-drawer={mobileDrawer ? "template" : undefined}
      data-design-sheet={mobileDrawer ?? undefined}
    >
      <div className="recipe-config-panel__header recipe-design-panel__header">
        {mobileDrawer ? (
          // A phone pressed Basics or Customize for this sheet: it says
          // which, with no tabs to switch between.
          <h2 className="recipe-config-panel__title recipe-design-panel__title">{DESIGN_SHEET_TITLES[mobileDrawer]}</h2>
        ) : (
          // The tabs head the panel, in the title's place: the panel names
          // itself to screen readers (its aria-label), and the two tabs say
          // what's in it. No crown: most of it is free, and a setting that
          // has made the design Pro carries its own.
          <div className="recipe-config-panel__tabs recipe-design-panel__tabs">
            <SegmentedControl<DesignTab>
              label="Recipe design"
              value={tab}
              onChange={setTab}
              options={[
                { id: "basics", label: "Basics" },
                { id: "customize", label: "Layout" },
              ]}
            />
          </div>
        )}
        <button
          type="button"
          className="recipe-config-panel__close icon-close-btn"
          aria-label="Close recipe design"
          onClick={() => setMobileDrawer(null)}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>
      </div>

      <div className="recipe-config-panel__scroll">
        {/* What Studio adds, for a book its customer can't design yet
            (components/print/BookDesigner.tsx): at the top of both tabs. */}
        {cookbookMode && !mobileDrawer && <BookDesignerIntro />}
        {tab === "basics" ? (
          <>
            {themeCustomizing && themesShown && proBanner("Customize this theme with Pro", themeChanges)}
            {/* Basics: what the recipes print on and the theme they wear,
                the two choices everything else follows. A cookbook's page
                format and binding are chosen when it's downloaded. */}
            {themeCustomizing && themesShown ? (
              <section className="recipe-design-section recipe-design-theme is-open" aria-label="Customize this theme">
                <button type="button" className="recipe-customize__back recipe-design-theme__back" onClick={() => setThemeCustomizing(false)} aria-label="Back to themes">
                  <ChevronLeftIcon size={ICON_SIZE.sm} />
                  Themes
                </button>
                <div className="recipe-design-theme__head">
                  <h3 className="recipe-design-theme__title">
                    Customize this theme
                    {themeCrown}
                  </h3>
                  {resetButton(designResets.appearanceCustomized ? { label: "Reset colors and fonts", run: designResets.resetAppearance } : null)}
                </div>
                <div className="recipe-design-section__body">{customize("appearance")}</div>
              </section>
            ) : (
            <>
            {!cookbookMode && sizeShown && setupControls("print")}
            {themesShown && (
            <div className="recipe-config-section recipe-design-panel__themes">
              {/* Customize also leads the list, so it's there without finding
                  the chosen tile (Amelia, 2026-12-22). */}
              <div className="recipe-design-panel__themes-head">
                <span className="recipe-config-label">Theme</span>
                {/* Not on a phone's sheet: there the chosen tile's own
                    Customize is enough (Amelia, 2026-12-22). */}
                {!mobileDrawer && (
                  <button
                    type="button"
                    className="recipe-design-panel__customize"
                    aria-label="Customize this theme"
                    onClick={() => setThemeCustomizing(true)}
                  >
                    Customize
                    {themeCrown}
                    <ChevronRightIcon size={ICON_SIZE.sm} />
                  </button>
                )}
              </div>
              <ThemePicker
                template={template}
                setTemplate={setTemplate}
                access={access}
                setToastMessage={setToastMessage}
                setMobileDrawer={setMobileDrawer}
                // A pick stays here: a cook trying themes tries several, and
                // the page beside shows each one (Amelia, 2026-12-21).
                onPicked={() => {}}
                onCustomize={() => setThemeCustomizing(true)}
                // A phone has no Customize over the list, so its tile's says it.
                customizeCrown={mobileDrawer ? themeCrown : null}
                backgroundShown={themeBackgroundShown}
              />
            </div>
            )}
            </>
            )}
          </>
        ) : (
          <>
            {!(fieldsOpen && layoutExtras) && proBanner("Customize your layout with Pro", layoutProChanges(customizePro?.changes ?? []))}
            {fieldsOpen && layoutExtras ? (
              <section className="recipe-design-section recipe-design-theme is-open" aria-label="Recipe headings & fields">
                <button type="button" className="recipe-customize__back recipe-design-theme__back" onClick={() => setFieldsOpen(false)} aria-label="Back to Layout">
                  <ChevronLeftIcon size={ICON_SIZE.sm} />
                  Layout
                </button>
                <div className="recipe-design-theme__head">
                  <h3 className="recipe-design-theme__title">Recipe headings &amp; fields</h3>
                </div>
                <div className="recipe-design-section__body">{layoutExtras}</div>
              </section>
            ) : (
              <>
                {/* Scale and the layout tiles lead, with no heading over them
                    (Amelia, 2026-12-21). */}
                <section className="recipe-design-section recipe-design-section--lead is-open" aria-label="Recipe layout">
                  <div className="recipe-design-section__body">{customize("layout")}</div>
                </section>
                <div ref={photosRef}>{section("Photos", customize("photos"))}</div>
                {layoutExtras && (
                  <button
                    type="button"
                    className="recipe-design-drill"
                    aria-labelledby={`${fieldsRowId}-title`}
                    aria-describedby={`${fieldsRowId}-note`}
                    onClick={() => setFieldsOpen(true)}
                  >
                    {/* What's inside, under its name, so the row says what
                        it opens (Amelia, 2026-12-22). */}
                    <span className="recipe-design-drill__text">
                      <span className="recipe-design-drill__title" id={`${fieldsRowId}-title`}>Recipe headings &amp; fields</span>
                      <span className="recipe-design-drill__note" id={`${fieldsRowId}-note`}>Rename or hide any word your recipes print.</span>
                    </span>
                    <ChevronRightIcon size={ICON_SIZE.sm} />
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
