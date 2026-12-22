"use client";

import type { AutoLayoutOutcome, RecipeLayoutChoice } from "@/lib/recipeLayoutChoice";
import type { Access } from "@/lib/access/plans";
import { useEffect, useMemo, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";
import { ChevronLeftIcon, ICON_SIZE, XIcon } from "@/components/icons";
import { TemplateThumbnail } from "@/components/print/TemplateThumbnail";
import { RECIPE_PRINT_TEMPLATE_OPTIONS } from "@/lib/printTemplates";
import { MenuSelect } from "@/components/MenuSelect";
import { DEFAULT_RECIPE_PRINT_TEMPLATE } from "@/lib/printSettings";
import { SegmentedControl } from "@/components/Controls";
import { PrintSetupControls } from "@/components/print/PrintSetupControls";
import type { PhotoStyleTipState } from "@/components/print/PhotoStyleTip";
import { ThemePicker } from "@/components/print/ThemePicker";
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
import { noteThemeLibraryOffered, wasThemeLibraryOffered } from "@/lib/themeLibraryOffer";

interface PrintConfigPanelProps {
  configPanelRef: RefObject<HTMLElement | null>;
  mobileDrawer: "theme" | "layout" | null;
  setMobileDrawer: Dispatch<SetStateAction<"theme" | "layout" | null>>;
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
  /** Layout's This recipe scope: the selected recipe's own changes over the
      book's (lib/book/recipeDesign.ts). Absent when no recipe is selected or
      there is only one, where the book's settings are that recipe's. */
  recipeScope?: { title: string; customized: boolean; content: ReactNode } | null;
  /** More of the book's layout, after Photos: its section headings. */
  layoutExtras?: ReactNode;
  /** Customize theme's Fine-tune sizes: the book's page looks, holding the
      size every repeated part has, and its setter (`undefined` = its
      default). See lib/pageLooks.tsx. */
  partSizes?: PageLooks;
  setPartSize?: (address: string, part: string, size: number | undefined) => void;
  /** A free account on recipe cards, where customizing is Pro. */
  customizeProMarked: boolean;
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
  /** Which book this is, once known (null while the page is still loading
      it): the themes are offered first once per book (lib/themeLibraryOffer). */
  bookKey: string | null;
  /** See `PrintSetupControls.websitePhotosField`. */
  websitePhotosField?: ReactNode;
}

type DesignTab = "appearance" | "layout";
type DesignScope = "book" | "recipe";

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
 *   For All recipes, or for the selected recipe alone (`recipeScope`), whose
 *   changes override only what they name.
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
  recipeScope,
  layoutExtras,
  partSizes,
  setPartSize,
  customizeProMarked,
  themeBackgroundShown,
  photosShown,
  anyRecipeHasImage,
  anyRecipeHasSourceUrl,
  bookPhotoStyle,
  applyBookPhotoStyle,
  photoStyleTip: photoStyleTipShown,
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
  bookKey,
}: PrintConfigPanelProps) {
  // Which tab shows, kept as the cook left it while they work. A book opens
  // on Theme: the first thing a new book asks is how it should look.
  const [tab, setTab] = useState<DesignTab>("appearance");
  // The theme library stands in for the whole panel, with its own way back,
  // rather than a grid always taking the panel's room. `null` leaves it to
  // `themeUnchosen` below.
  const [libraryOpen, setLibraryOpen] = useState<boolean | null>(null);
  // Once the cook has picked a theme or left the library, the panel opens on
  // the design, whatever the theme.
  const [themeSettled, setThemeSettled] = useState(false);
  // A book still on the theme it started with, untouched, hasn't chosen one:
  // it opens on the library, so the first thing offered is the themes, not
  // the fine settings of a default. A saved theme, or any change to
  // Document's look, says the choice was made; and the library is offered
  // once per book, so a reload doesn't open it again. Until the book is known
  // it opens on the design, so a reload never flashes the library first.
  const offeredBefore = useMemo(() => bookKey === null || wasThemeLibraryOffered(bookKey), [bookKey]);
  const themeUnchosen =
    !offeredBefore && template === DEFAULT_RECIPE_PRINT_TEMPLATE && !designResets.appearanceCustomized && !themeSettled;
  // A phone's Layout button opens Layout, never the library.
  const choosingTheme = libraryOpen ?? (themeUnchosen && mobileDrawer !== "layout");
  useEffect(() => {
    if (bookKey !== null && themeUnchosen) noteThemeLibraryOffered(bookKey);
  }, [bookKey, themeUnchosen]);
  const setChoosingTheme = (open: boolean) => {
    setLibraryOpen(open);
    if (!open) setThemeSettled(true);
  };
  const [scope, setScope] = useState<DesignScope>("book");
  const photoStyleTip = photoStyleTipShown?.state ?? null;
  // The photo-style tip points at Layout's Photos tiles, so it brings that
  // tab (and the book's scope) forward rather than pointing at something hidden.
  useEffect(() => {
    if (!photoStyleTip) return;
    setLibraryOpen(false);
    setThemeSettled(true);
    setTab("layout");
    setScope("book");
  }, [photoStyleTip]);
  // A phone opens Theme and Layout from buttons of their own, so its sheet
  // opens on the one pressed (Theme on the library, while no theme is chosen).
  useEffect(() => {
    setLibraryOpen(null);
    if (mobileDrawer === "theme") setTab("appearance");
    if (mobileDrawer === "layout") setTab("layout");
  }, [mobileDrawer]);
  const editingRecipe = tab === "layout" && scope === "recipe" && Boolean(recipeScope);
  const themeName = RECIPE_PRINT_TEMPLATE_OPTIONS.find((option) => option.id === template)?.label ?? "Theme";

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

  const customize = (section: DesignTab) => (
    <ThemeCustomizePanel
      section={section}
      cookbook={cookbookMode}
      proMarked={customizeProMarked}
      photosShown={photosShown}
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
      // A card's print size and card settings lead Layout: they set out the
      // page as much as anything under it. A cookbook's (binding, page
      // numbers) are chosen when it's downloaded.
      layoutLead={section === "layout" && !cookbookMode ? setupControls("print") : undefined}
      layoutExtras={
        section === "layout" ? (
          <>
            {setupControls("photos")}
            {layoutExtras}
          </>
        ) : undefined
      }
      onBack={() => {}}
    />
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
    >
      <div className="recipe-config-panel__header recipe-design-panel__header">
        {choosingTheme ? (
          <>
            <button
              type="button"
              className="icon-button icon-button--bare recipe-config-panel__back"
              aria-label="Back to recipe design"
              onClick={() => setChoosingTheme(false)}
            >
              <ChevronLeftIcon size={ICON_SIZE.md} />
            </button>
            <h2 className="recipe-config-panel__title recipe-design-panel__title">Themes</h2>
          </>
        ) : mobileDrawer ? (
          // A phone pressed Theme or Layout for this sheet: it says which,
          // with no tabs to switch between (Amelia, 2026-12-21).
          <h2 className="recipe-config-panel__title recipe-design-panel__title">{mobileDrawer === "theme" ? "Theme" : "Layout"}</h2>
        ) : (
          // The tabs head the panel, in the title's place: the panel names
          // itself to screen readers (its aria-label), and the two tabs say
          // what's in it. No crown: most of it is free, and each Pro or
          // Studio choice carries its own.
          <div className="recipe-config-panel__tabs recipe-design-panel__tabs">
            <SegmentedControl<DesignTab>
              label="Recipe design"
              value={tab}
              onChange={setTab}
              options={[
                { id: "appearance", label: "Theme" },
                { id: "layout", label: "Layout" },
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

      {/* Layout applies to every recipe, or to the one selected, named in
          the choice itself so it needs no note. Only offered with a recipe
          selected among several. */}
      {!choosingTheme && tab === "layout" && recipeScope && (
        <div className="recipe-design-panel__scope">
          <span className="recipe-design-panel__scope-label">Apply to</span>
          <MenuSelect<DesignScope>
            label="Apply changes to"
            labelHidden
            placeholder=""
            value={scope}
            options={[
              { value: "book", label: cookbookMode ? "All recipes" : "All cards" },
              { value: "recipe", label: `Only ${recipeScope.title}` },
            ]}
            onChange={(value) => setScope(value ?? "book")}
          />
        </div>
      )}

      <div className="recipe-config-panel__scroll">
        {/* What Studio adds, for a book its customer can't design yet
            (components/print/BookDesigner.tsx): at the top of Theme and
            Layout alike (Amelia, 2026-12-21), not in the theme library. */}
        {cookbookMode && !mobileDrawer && !choosingTheme && <BookDesignerIntro />}
        {choosingTheme ? (
          <ThemePicker
            template={template}
            setTemplate={setTemplate}
            access={access}
            setToastMessage={setToastMessage}
            setMobileDrawer={setMobileDrawer}
            // Picking a theme stays in the library: a cook trying themes
            // tries several, and the page beside shows each one (Amelia,
            // 2026-12-21). Back goes to the theme's settings.
            onPicked={() => {
              setThemeSettled(true);
              setTab("appearance");
            }}
            backgroundShown={themeBackgroundShown}
          />
        ) : tab === "appearance" ? (
          <>
            {/* The theme in use: its page and name, with Change at the right. */}
            <div className="recipe-config-section recipe-design-panel__theme">
              {/* The picture opens the library too; Change is the one control
                  a keyboard or screen reader needs. */}
              <button
                type="button"
                className={`recipe-design-panel__theme-card${themeBackgroundShown(template) ? "" : " recipe-background-off"}`}
                tabIndex={-1}
                aria-hidden="true"
                onClick={() => setChoosingTheme(true)}
              >
                <TemplateThumbnail template={template} />
              </button>
              <span className="recipe-design-panel__theme-meta">
                <span className="recipe-config-label">Theme</span>
                <span className="recipe-design-panel__theme-name">{themeName}</span>
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-compact recipe-design-panel__change-theme"
                aria-label="Change theme"
                onClick={() => setChoosingTheme(true)}
              >
                Change
              </button>
            </div>
            {/* What this theme's own settings are. */}
            <h3 className="recipe-design-panel__customize-title">Customize this theme</h3>
            {customize("appearance")}
          </>
        ) : editingRecipe && recipeScope ? (
          recipeScope.content
        ) : (
          customize("layout")
        )}

      </div>
    </aside>
  );
}
