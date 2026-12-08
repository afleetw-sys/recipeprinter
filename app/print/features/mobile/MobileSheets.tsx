"use client";

/**
 * The phone's sheets (the `mobile` feature, docs/print-architecture.md): the
 * book's structure, a chapter's long-press menu, the page's settings, recipe
 * cards' photos, and the print format.
 * Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import type { JSX } from "react";
import { PAGE_SETTINGS_TAB_ENABLED } from "@/app/print/features/config";
import { MobileBookSheet, MobileStructureSheet, PHOTOS_SHEET_NOTE } from "@/components/print/MobileStructureSheet";
import { PointMenu } from "@/components/print/PointMenu";
import { CardPhotosTiles } from "@/components/print/PrintSetupControls";
import { MobileSheet } from "@/components/print/MobileSheet";
import { PrintFormatToggle } from "@/components/print/PrintFormatToggle";
import { ChevronDownIcon, PencilIcon, TrashIcon, ICON_SIZE } from "@/components/icons";
import { Section } from "@/types/recipe";
import { PhotoChoice } from "@/components/print/photoStyle";
import { PhotoStyleTipState } from "@/components/print/PhotoStyleTip";
import { Dispatch, SetStateAction } from "react";
import { Access } from "@/lib/access/plans";
import { useBookSettingsStore, useProjectMetaStore } from "@/app/print/state/stores";

export interface MobileSheetsProps {
  sections: Section[];
  bookPhotoStyle: PhotoChoice | null;
  applyBookPhotoStyle: (choice: PhotoChoice) => void;
  photoStyleTip: PhotoStyleTipState | null;
  dismissPhotoStyleTip: () => void;
  websitePhotosField: JSX.Element | null;
  setBookShowSourceUrl: (next: SetStateAction<boolean>) => void;
  bookSheet: MobileBookSheet;
  setBookSheet: Dispatch<SetStateAction<MobileBookSheet>>;
  phoneMenu: { kind: "chapter"; x: number; y: number; id: string; } | null;
  setPhoneMenu: Dispatch<SetStateAction<{ kind: "chapter"; x: number; y: number; id: string; } | null>>;
  moveSectionInBook: (sectionId: string, direction: -1 | 1) => void;
  setPagesPanelOpen: Dispatch<SetStateAction<boolean>>;
  requestDeleteSection: (sectionId: string) => void;
  cookbookMode: boolean;
  renderPageSettings: () => JSX.Element | null;
  cardPhotosSheet: boolean;
  setAllShowPhoto: (next: SetStateAction<boolean>) => void;
  sizeMenuOpen: boolean;
  setSizeMenuOpen: Dispatch<SetStateAction<boolean>>;
  access: Access;
  hasPrintSettingsFields: boolean;
  renderPrintSettingsFields: () => JSX.Element;
}

export function MobileSheets({ sections, bookPhotoStyle, applyBookPhotoStyle, photoStyleTip, dismissPhotoStyleTip, websitePhotosField, setBookShowSourceUrl, bookSheet, setBookSheet, phoneMenu, setPhoneMenu, moveSectionInBook, setPagesPanelOpen, requestDeleteSection, cookbookMode, renderPageSettings, cardPhotosSheet, setAllShowPhoto, sizeMenuOpen, setSizeMenuOpen, access, hasPrintSettingsFields, renderPrintSettingsFields }: MobileSheetsProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  const { showSourceUrl, cardSize, setCardSize } = useBookSettingsStore();
  return (
    <>
      <MobileStructureSheet
        projectMeta={projectMeta}
        sections={sections}
        bookPhotoStyle={bookPhotoStyle}
        applyBookPhotoStyle={applyBookPhotoStyle}
        photoStyleTip={photoStyleTip?.surface === "sheet" ? photoStyleTip : null}
        onDismissPhotoStyleTip={dismissPhotoStyleTip}
        websitePhotosField={websitePhotosField}
        showSourceUrl={showSourceUrl}
        setShowSourceUrl={setBookShowSourceUrl}
        bookSheet={bookSheet}
        setBookSheet={setBookSheet}
      />
      
      {phoneMenu?.kind === "chapter" &&
        (() => {
          const order = projectMeta.meta.sections ?? [];
          const at = order.findIndex((section) => section.id === phoneMenu.id);
          const title = sections.find((section) => section.id === phoneMenu.id)?.title?.trim() || "chapter";
          return (
            <PointMenu
              anchor={phoneMenu}
              heading={title}
              onClose={() => setPhoneMenu(null)}
              items={[
                {
                  label: "Move chapter up",
                  icon: <ChevronDownIcon size={ICON_SIZE.sm} className="rotate-180" />,
                  disabled: at <= 0,
                  onSelect: () => moveSectionInBook(phoneMenu.id, -1),
                },
                {
                  label: "Move chapter down",
                  icon: <ChevronDownIcon size={ICON_SIZE.sm} />,
                  disabled: at === -1 || at >= order.length - 1,
                  onSelect: () => moveSectionInBook(phoneMenu.id, 1),
                },
                {
                  label: "Rename chapter",
                  icon: <PencilIcon size={ICON_SIZE.sm} />,
                  onSelect: () => {
                    // The name is typed over in the Pages view.
                    setPagesPanelOpen(true);
                    const id = phoneMenu.id;
                    window.setTimeout(() => {
                      const input = document.querySelector<HTMLInputElement>(
                        `.recipe-pages-view [data-chapter-name-input="${CSS.escape(id)}"]`,
                      );
                      input?.focus();
                      input?.select();
                    }, 60);
                  },
                },
                {
                  label: "Delete chapter",
                  icon: <TrashIcon size={ICON_SIZE.sm} />,
                  danger: true,
                  onSelect: () => requestDeleteSection(phoneMenu.id),
                },
              ]}
            />
          );
        })()}
      
      {PAGE_SETTINGS_TAB_ENABLED && cookbookMode && (
        <MobileSheet
          open={bookSheet === "page"}
          onClose={() => setBookSheet(null)}
          title="This page"
          className="recipe-structure-sheet recipe-page-sheet"
        >
          {bookSheet === "page" && renderPageSettings()}
        </MobileSheet>
      )}
      
      {/* Recipe cards' Photos, the same tiles the desktop panel has. */}
      {cardPhotosSheet && (
        <MobileSheet
          open={bookSheet === "recipes"}
          onClose={() => setBookSheet(null)}
          title="Photos"
          subtitle={PHOTOS_SHEET_NOTE}
          className="recipe-structure-sheet"
        >
          <div className="recipe-structure-sheet__settings">
            <CardPhotosTiles
              showPhoto={bookPhotoStyle === null ? null : bookPhotoStyle === "card"}
              setShowPhoto={setAllShowPhoto}
              idPrefix="sheet-card-photos"
            />
          </div>
        </MobileSheet>
      )}
      
      <MobileSheet
        open={sizeMenuOpen}
        onClose={() => setSizeMenuOpen(false)}
        title="Size"
        className="recipe-mobile-size-sheet"
      >
        {/* Same component the desktop panel uses (PrintFormatToggle) — one
            card-size picker, not two that could drift apart. Still closes
            itself on Full Page, which is the same transient-chooser pick
            it always was; Card no longer does, since Card settings (below)
            only appear once Card is actually chosen, and closing the
            instant it's tapped would hide the very settings that choice
            just made relevant. */}
        <PrintFormatToggle
          cardSize={cardSize}
          setCardSize={(next) => {
            setCardSize(next);
            if (next !== "card-6x4") setSizeMenuOpen(false);
          }}
          access={access}
        />
        {/* Cut lines / two-sided, right under the size that makes them
            relevant — the same "Card settings" section the desktop panel
            shows inline, now here instead of behind its own separate
            gear-icon sheet (which had nothing left in it once this moved).
            See the matching desktop section in PrintSetupControls.tsx for
            why this isn't gated to `cardSize === "card-6x4"`: two-sided can
            still matter for a long recipe printed at Full Page. */}
        {hasPrintSettingsFields && (
          <div className="recipe-mobile-size-sheet__card-settings">
            <span className="recipe-config-label">Card settings</span>
            {renderPrintSettingsFields()}
          </div>
        )}
      </MobileSheet>
    </>
  );
}
