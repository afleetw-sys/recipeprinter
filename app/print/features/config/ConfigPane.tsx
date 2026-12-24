"use client";

/**
 * The print-setup panel (the `config` feature, docs/print-architecture.md):
 * a sidebar on desktop, a drawer with its scrim on a phone.
 * Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import type { DesignSheet } from "@/components/print/designSheet";
import { useMemo, type JSX } from "react";
import { PrintConfigPanel } from "@/components/print/PrintConfigPanel";
import { bookLayoutCustomized, DEFAULT_CARD_SIZE } from "@/lib/book/layoutReset";
import { legacyPartSizeWrites } from "@/lib/pageLookRules";
import { isAppearanceCustomized, isLayoutCustomized, lookFor, showsBackground } from "@/lib/themeLooks";
import { autoLayoutOutcome, layoutChoiceOf } from "@/lib/recipeLayoutChoice";
import type { PageSheet } from "@/lib/usePrintSheets";
import { RecipePrintTemplate } from "@/types/recipe";
import { Dispatch, RefObject, SetStateAction } from "react";
import { FontRole, ThemeFont } from "@/lib/themeFonts";
import { Access } from "@/lib/access/plans";
import type { ProChange } from "@/lib/access/proChanges";
import { CUSTOMIZE_TRIGGER } from "@/lib/proUpgradeCopy";
import { PhotoChoice } from "@/components/print/photoStyle";
import { PhotoStyleTipState } from "@/components/print/PhotoStyleTip";
import { useBookSettingsStore, useProjectMetaStore, useToastStore } from "@/app/print/state/stores";
export { useSettingsOverlay } from "./useSettingsOverlay";

export interface ConfigPaneProps {
  mobileDrawer: DesignSheet | null;
  setMobileDrawer: Dispatch<SetStateAction<DesignSheet | null>>;
  configPanelRef: RefObject<HTMLElement | null>;
  cookbookMode: boolean;
  fontScale: 1 | 0.85 | 0.92 | 1.1 | 1.2;
  photoScale: 1 | 1.1 | 0.9;
  accent: string | null;
  posterColor: number | null;
  utensil: "fork" | "spoon" | "knife" | null;
  /** The sheets on screen, for what Auto layout picked (lib/recipeLayoutChoice.ts). */
  sheets: readonly PageSheet[];
  background: boolean;
  titleFont: "playfair" | "manrope" | "lora" | "fraunces" | "termes" | "courier-prime" | "dm-sans" | "figtree" | "jost" | "nunito" | "nunito-sans" | "shantell-sans" | "cormorant" | "dm-serif-display" | "caprasimo" | "berkshire-swash" | "anton" | "creepster" | null;
  textFont: "playfair" | "manrope" | "lora" | "fraunces" | "termes" | "courier-prime" | "dm-sans" | "figtree" | "jost" | "nunito" | "nunito-sans" | "shantell-sans" | "cormorant" | "dm-serif-display" | "caprasimo" | "berkshire-swash" | "anton" | "creepster" | null;
  previewFont: (role: FontRole, font: ThemeFont | null) => void;
  access: Access;
  coverPhotoCandidates: string[];
  anyRecipeHasImage: boolean;
  anyRecipeHasSourceUrl: boolean;
  bookPhotoStyle: PhotoChoice | null;
  applyBookPhotoStyle: (choice: PhotoChoice) => void;
  photoStyleTip: PhotoStyleTipState | null;
  dismissPhotoStyleTip: () => void;
  /** See `PrintConfigPanel.photoSizeRequest`. */
  photoSizeRequest: number;
  setAllShowPhoto: (next: SetStateAction<boolean>) => void;
  setBookShowSourceUrl: (next: SetStateAction<boolean>) => void;
  pickTemplate: Dispatch<SetStateAction<RecipePrintTemplate>>;
  hasPrintSettingsFields: boolean;
  renderPrintSettingsFields: () => JSX.Element;
  websitePhotosField: JSX.Element | null;
  /** Recipe design's This recipe and the book's headings (useConfigPanelSections). */
  renderBookHeadings: () => JSX.Element;
  /** What makes this design Pro on cards (lib/access/proChanges.ts). */
  designProChanges: readonly ProChange[];
  openProUpgradeDialog: (trigger: string) => void;
}

export function ConfigPane({ mobileDrawer, setMobileDrawer, configPanelRef, cookbookMode, fontScale, photoScale, accent, posterColor, utensil, sheets, background, titleFont, textFont, previewFont, access, coverPhotoCandidates, anyRecipeHasImage, anyRecipeHasSourceUrl, bookPhotoStyle, applyBookPhotoStyle, photoStyleTip, dismissPhotoStyleTip, photoSizeRequest, setAllShowPhoto, setBookShowSourceUrl, pickTemplate, hasPrintSettingsFields, renderPrintSettingsFields, websitePhotosField, renderBookHeadings, designProChanges, openProUpgradeDialog }: ConfigPaneProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { cardSize, setCardSize, setFontScale, setPhotoScale, setArtScale, setAccent, setPosterColor, setUtensil, setRecipeLayout, themeLooks, setBackground, setTitleFont, setTextFont, themeLook, resetLayout, resetAppearance, showPhoto, showSourceUrl, template } = useBookSettingsStore();
  const projectMeta = useProjectMetaStore();
  const { setToastMessage } = useToastStore();
  const autoLayout = useMemo(() => autoLayoutOutcome(sheets), [sheets]);
  return (
    <>
      {/* Right: print setup */}
      {mobileDrawer && (
        <button
          type="button"
          className="recipe-mobile-settings-backdrop no-print"
          aria-label="Close recipe design"
          onClick={() => setMobileDrawer(null)}
        />
      )}
      
      <PrintConfigPanel
        configPanelRef={configPanelRef}
        mobileDrawer={mobileDrawer}
        setMobileDrawer={setMobileDrawer}
        cookbookMode={cookbookMode}
        cardSize={cardSize}
        setCardSize={setCardSize}
        fontScale={fontScale}
        setFontScale={(value) => {
          // Old part sizes didn't follow Text size; they do from here on,
          // converted first so none of them jumps (lib/pageLookRules).
          for (const write of legacyPartSizeWrites(projectMeta.meta.pageLooks, fontScale)) {
            projectMeta.setElementStyle(write.page, write.element, { partScale: write.partScale, textSize: undefined });
          }
          setFontScale(value);
        }}
        pictureSizes={{ photoScale, setPhotoScale, artScale: themeLook.artScale, setArtScale }}
        accent={accent}
        setAccent={setAccent}
        posterColor={posterColor}
        setPosterColor={setPosterColor}
        utensil={utensil}
        setUtensil={setUtensil}
        recipeLayout={layoutChoiceOf(themeLook)}
        setRecipeLayout={setRecipeLayout}
        autoLayout={autoLayout}
        background={background}
        themeBackgroundShown={(id) => showsBackground(lookFor(themeLooks, id), id, cookbookMode)}
        setBackground={setBackground}
        titleFont={titleFont}
        setTitleFont={setTitleFont}
        textFont={textFont}
        setTextFont={setTextFont}
        previewFont={previewFont}
        designResets={{
          // Everything on Layout for all recipes (lib/book/layoutReset.ts).
          layoutCustomized: bookLayoutCustomized({
            themeLayoutCustomized: isLayoutCustomized(themeLook),
            pageLooks: projectMeta.meta.pageLooks,
            recipeHeadings: projectMeta.meta.recipeHeadings,
            printedWords: projectMeta.meta.printedWords,
            cardSize,
            cookbookMode,
          }),
          appearanceCustomized: isAppearanceCustomized(themeLook),
          resetLayout: () => {
            resetLayout();
            projectMeta.resetBookLayout();
            if (!cookbookMode && cardSize !== DEFAULT_CARD_SIZE) setCardSize(DEFAULT_CARD_SIZE);
          },
          resetAppearance,
        }}
        layoutExtras={renderBookHeadings()}
        partSizes={projectMeta.meta.pageLooks}
        setPartSize={(address, part, size) => projectMeta.setElementStyle(address, part, { partScale: size, textSize: undefined })}
        customizePro={access.can({ kind: "customize" }) ? null : { changes: designProChanges, onUpgrade: () => openProUpgradeDialog(CUSTOMIZE_TRIGGER) }}
        // Offered whenever the book has photos (a book of the cook's own
        // photos counts only those), whatever its Photos choice is.
        photosShown={coverPhotoCandidates.length > 0}
        anyRecipeHasImage={anyRecipeHasImage}
        anyRecipeHasSourceUrl={anyRecipeHasSourceUrl}
        bookPhotoStyle={bookPhotoStyle}
        applyBookPhotoStyle={applyBookPhotoStyle}
        photoStyleTip={photoStyleTip?.surface === "panel" ? { state: photoStyleTip, dismiss: dismissPhotoStyleTip } : null}
        photoSizeRequest={photoSizeRequest}
        showPhoto={showPhoto}
        setShowPhoto={setAllShowPhoto}
        showSourceUrl={showSourceUrl}
        setShowSourceUrl={setBookShowSourceUrl}
        template={template}
        setTemplate={pickTemplate}
        access={access}
        setToastMessage={setToastMessage}
        hasPrintSettingsFields={hasPrintSettingsFields}
        cardSettingsFields={renderPrintSettingsFields()}
        websitePhotosField={websitePhotosField}
      />
    </>
  );
}
