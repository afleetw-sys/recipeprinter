"use client";

import { FontScale } from "@/lib/fontScale";
import type { useProjectMeta } from "@/lib/project";
/**
 * The print-setup panel (the `config` feature, docs/print-architecture.md):
 * a sidebar on desktop, a drawer with its scrim on a phone.
 * Moved out of the print page's JSX unchanged (A-3); calls no hooks.
 */
import { PAGE_SETTINGS_TAB_ENABLED } from "./pageSettingsTab";
import { PrintConfigPanel } from "@/components/print/PrintConfigPanel";
import { REPEATED_PART_ADDRESSES } from "@/lib/pageLooks";
import { isCustomized, lookFor, ResolvedThemeLook, showsBackground, ThemeLook } from "@/lib/themeLooks";
import { PrintCardSize, RecipePrintTemplate } from "@/types/recipe";
import { Dispatch, RefObject, SetStateAction } from "react";
import { PhotoScale } from "@/lib/photoScale";
import { AccentColor, SupperUtensil } from "@/lib/themeAccent";
import { FontRole, ThemeFont } from "@/lib/themeFonts";
import { Access } from "@/lib/access/plans";
import { PhotoChoice } from "@/components/print/photoStyle";
import { PhotoStyleTipState } from "@/components/print/PhotoStyleTip";

export interface ConfigPaneProps {
  mobileDrawer: "template" | null;
  setMobileDrawer: Dispatch<SetStateAction<"template" | null>>;
  configPanelRef: RefObject<HTMLElement>;
  cookbookMode: boolean;
  cardSize: PrintCardSize;
  setCardSize: Dispatch<SetStateAction<PrintCardSize>>;
  fontScale: 1 | 0.85 | 0.92 | 1.1 | 1.2;
  setFontScale: (value: FontScale) => void;
  photoScale: 1 | 1.1 | 0.9;
  setPhotoScale: (value: PhotoScale) => void;
  accent: string | null;
  setAccent: (value: AccentColor | null) => void;
  posterColor: number | null;
  setPosterColor: (value: number | null) => void;
  utensil: "fork" | "spoon" | "knife" | null;
  setUtensil: (value: SupperUtensil | null) => void;
  stacked: boolean;
  setStacked: (value: boolean) => void;
  background: boolean;
  themeLooks: Partial<Record<RecipePrintTemplate, ThemeLook>>;
  setBackground: (value: boolean) => void;
  titleFont: "playfair" | "manrope" | "lora" | "fraunces" | "termes" | "courier-prime" | "dm-sans" | "figtree" | "jost" | "nunito" | "nunito-sans" | "shantell-sans" | "cormorant" | "dm-serif-display" | "caprasimo" | "berkshire-swash" | "anton" | "creepster" | null;
  setTitleFont: (value: ThemeFont | null) => void;
  textFont: "playfair" | "manrope" | "lora" | "fraunces" | "termes" | "courier-prime" | "dm-sans" | "figtree" | "jost" | "nunito" | "nunito-sans" | "shantell-sans" | "cormorant" | "dm-serif-display" | "caprasimo" | "berkshire-swash" | "anton" | "creepster" | null;
  setTextFont: (value: ThemeFont | null) => void;
  previewFont: (role: FontRole, font: ThemeFont | null) => void;
  themeLook: ResolvedThemeLook;
  projectMeta: ReturnType<typeof useProjectMeta>;
  resetThemeLook: () => void;
  access: Access;
  coverPhotoCandidates: string[];
  anyRecipeHasImage: boolean;
  anyRecipeHasSourceUrl: boolean;
  bookPhotoStyle: PhotoChoice | null;
  applyBookPhotoStyle: (choice: PhotoChoice) => void;
  photoStyleTip: PhotoStyleTipState | null;
  dismissPhotoStyleTip: () => void;
  showPhoto: boolean;
  setAllShowPhoto: (next: SetStateAction<boolean>) => void;
  showSourceUrl: boolean;
  setBookShowSourceUrl: (next: SetStateAction<boolean>) => void;
  template: RecipePrintTemplate;
  pickTemplate: Dispatch<SetStateAction<RecipePrintTemplate>>;
  setToastMessage: (message: string | null) => void;
  hasPrintSettingsFields: boolean;
  renderPrintSettingsFields: () => JSX.Element;
  websitePhotosField: JSX.Element | null;
  renderPageSettings: () => JSX.Element | null;
}

export function ConfigPane({ mobileDrawer, setMobileDrawer, configPanelRef, cookbookMode, cardSize, setCardSize, fontScale, setFontScale, photoScale, setPhotoScale, accent, setAccent, posterColor, setPosterColor, utensil, setUtensil, stacked, setStacked, background, themeLooks, setBackground, titleFont, setTitleFont, textFont, setTextFont, previewFont, themeLook, projectMeta, resetThemeLook, access, coverPhotoCandidates, anyRecipeHasImage, anyRecipeHasSourceUrl, bookPhotoStyle, applyBookPhotoStyle, photoStyleTip, dismissPhotoStyleTip, showPhoto, setAllShowPhoto, showSourceUrl, setBookShowSourceUrl, template, pickTemplate, setToastMessage, hasPrintSettingsFields, renderPrintSettingsFields, websitePhotosField, renderPageSettings }: ConfigPaneProps) {
  return (
    <>
      {/* Right: print setup */}
      {mobileDrawer && (
        <button
          type="button"
          className="recipe-mobile-settings-backdrop no-print"
          aria-label="Close print settings"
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
        setFontScale={setFontScale}
        photoScale={photoScale}
        setPhotoScale={setPhotoScale}
        accent={accent}
        setAccent={setAccent}
        posterColor={posterColor}
        setPosterColor={setPosterColor}
        utensil={utensil}
        setUtensil={setUtensil}
        stacked={stacked}
        setStacked={setStacked}
        background={background}
        themeBackgroundShown={(id) => showsBackground(lookFor(themeLooks, id), id, cookbookMode)}
        setBackground={setBackground}
        titleFont={titleFont}
        setTitleFont={setTitleFont}
        textFont={textFont}
        setTextFont={setTextFont}
        previewFont={previewFont}
        themeCustomized={
          isCustomized(themeLook) ||
          REPEATED_PART_ADDRESSES.some((address) => Boolean(projectMeta.meta.pageLooks?.[address]))
        }
        resetThemeLook={() => {
          resetThemeLook();
          for (const address of REPEATED_PART_ADDRESSES) projectMeta.clearPageLook(address);
        }}
        partSizes={projectMeta.meta.pageLooks}
        setPartSize={(address, part, size) => projectMeta.setElementStyle(address, part, { textSize: size })}
        customizeProMarked={!access.can({ kind: "customize" })}
        // Offered whenever the book has photos (a book of the cook's own
        // photos counts only those), whatever its Photos choice is.
        photosShown={coverPhotoCandidates.length > 0}
        anyRecipeHasImage={anyRecipeHasImage}
        anyRecipeHasSourceUrl={anyRecipeHasSourceUrl}
        bookPhotoStyle={bookPhotoStyle}
        applyBookPhotoStyle={applyBookPhotoStyle}
        photoStyleTip={photoStyleTip?.surface === "panel" ? photoStyleTip : null}
        onDismissPhotoStyleTip={dismissPhotoStyleTip}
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
        /* The Page tab is hidden for now: people found the Book/Page split
           confusing. Restore by passing `renderPageSettings()` in a cookbook. */
        pageSettings={PAGE_SETTINGS_TAB_ENABLED && cookbookMode ? renderPageSettings() : undefined}
      />
    </>
  );
}
