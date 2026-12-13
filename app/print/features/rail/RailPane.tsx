"use client";

/**
 * The page rail with its resizers and the side-panels toggle (the `rail`
 * feature, docs/print-architecture.md).
 * Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import type { JSX } from "react";
import { BookPageSlot, PageRail } from "@/components/print/PageRail";
import { ICON_SIZE, SidePanelsIcon } from "@/components/icons";
import { RailResizer } from "@/components/print/RailResizer";
import { RailWidthMode } from "@/lib/railWidth";
import { PrintCardSize, QueueItem, Recipe, RecipePrintTemplate, Section } from "@/types/recipe";
import { Dispatch, MutableRefObject, SetStateAction } from "react";
import { RailDragController } from "@/lib/useRailDrag";
import { DeckSpread, NavItem, PageSheet } from "@/lib/usePrintSheets";
import { useStudioFieldGate } from "@/components/print/StudioFieldGate";
import { useAddDialogStore, useAddTargetStore, useBookSettingsStore, useBookSortStore, useDeckFocusStore, usePrintJobStore, useProjectMetaStore } from "@/app/print/state/stores";

export interface RailPaneProps {
  organizeWide: boolean;
  railWidths: Partial<Record<RailWidthMode, number>>;
  commitRailWidth: (mode: RailWidthMode, width: number) => void;
  resetRailWidth: (mode: RailWidthMode) => void;
  exitOrganizeMode: () => void;
  enterOrganizeMode: () => void;
  sidePanelsHidden: boolean;
  /** The settings panel as an overlay, in a narrow desktop window. */
  settingsOverlay: { overlay: boolean; open: boolean; toggle: () => void };
  setSidePanelsHidden: Dispatch<SetStateAction<boolean>>;
  recipeCount: number;
  railBookHeader: JSX.Element | null;
  bookCapReached: boolean;
  hasGiftCredit: boolean;
  buyBookThenAdd: (then: () => void) => void;
  multiRecipeAddLocked: boolean;
  railScrollRef: MutableRefObject<HTMLElement | null>;
  railDrag: RailDragController;
  railSelection: { selectedRailIds: Set<string>; effectiveRailSelection: Set<string>; setRailAnchorId: Dispatch<SetStateAction<string | null>>; toggleRailSelection: (recipeId: string) => void; selectRailRange: (recipeId: string) => void; clearRailSelection: () => void; orderedRailSelection: (selection?: ReadonlySet<string>) => string[]; };
  previewCardSize: PrintCardSize;
  previewTemplate: RecipePrintTemplate;
  previewFontScale: 1 | 0.85 | 0.92 | 1.1 | 1.2;
  previewPhotoScale: 1 | 1.1 | 0.9;
  continueOnBack: boolean;
  organizeMode: boolean;
  cookbookView: boolean;
  navItems: NavItem[];
  navIndexForSheet: Map<number, number>;
  railRows: { header?: string; navItem: NavItem; index: number; }[];
  sheets: PageSheet[];
  spreads: DeckSpread[];
  sections: Section[];
  sectionForNavItem: (navItem: NavItem | null) => { id: string; index: number; } | null;
  sectionAndIndexForItem: (itemId: string) => { sectionId: string; index: number; } | null;
  sectionTitleForId: (sectionId: string) => string;
  itemIdsForSection: (sectionId: string) => string[];
  renameSectionEverywhere: (sectionId: string, value: string) => void;
  requestDeleteSection: (sectionId: string) => void;
  moveSectionInBook: (sectionId: string, direction: -1 | 1) => void;
  activeNavIndex: number;
  focusedSheet: number | null;
  focusSheetInSpread: (spreadIndex: number, sheetIndex: number | null) => void;
  selectImport: (item: QueueItem) => void;
  activeImportId: string | null;
  goToPageSlide: (index: number) => void;
  missingBookPages: BookPageSlot[];
  addBookPage: (page: BookPageSlot) => void;
  pendingImportItems: QueueItem[];
  openAddRecipeBelow: (navItem?: NavItem | null) => void;
  addSectionDivider: () => void;
  addBlankPage: (navItem?: NavItem | null) => void;
  makeSectionFromSelection: (selection?: ReadonlySet<string>, options?: { editOnPage?: boolean; }) => void;
  moveRecipesToSection: (ids: string[], sectionId: string) => void;
  removeRecipesFromChapter: (ids: string[]) => void;
  linkedNote: (itemId: string) => string | null;
  cookbookMode: boolean;
  openPrintAsCards: (ids?: string[]) => void;
  replaceInRecipes: (changes: Array<{ id: string; recipe: Recipe; }>, count: number) => void;
}

export function RailPane({ organizeWide, railWidths, commitRailWidth, resetRailWidth, exitOrganizeMode, enterOrganizeMode, sidePanelsHidden, setSidePanelsHidden, settingsOverlay, recipeCount, railBookHeader, bookCapReached, hasGiftCredit, buyBookThenAdd, multiRecipeAddLocked, railScrollRef, railDrag, railSelection, previewCardSize, previewTemplate, previewFontScale, previewPhotoScale, continueOnBack, organizeMode, cookbookView, navItems, navIndexForSheet, railRows, sheets, spreads, sections, sectionForNavItem, sectionAndIndexForItem, sectionTitleForId, itemIdsForSection, renameSectionEverywhere, requestDeleteSection, moveSectionInBook, activeNavIndex, focusedSheet, focusSheetInSpread, selectImport, activeImportId, goToPageSlide, missingBookPages, addBookPage, pendingImportItems, openAddRecipeBelow, addSectionDivider, addBlankPage, makeSectionFromSelection, moveRecipesToSection, removeRecipesFromChapter, linkedNote, cookbookMode, openPrintAsCards, replaceInRecipes }: RailPaneProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { addTarget, aimAdd } = useAddTargetStore();
  const { railSortMode, applyRailSort } = useBookSortStore();
  // Sorting rearranges the book, which in a cookbook is Studio's.
  const askStudio = useStudioFieldGate();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { railShake } = useDeckFocusStore();
  const { setShowAddRecipeDialog, setAddDialogFrom, addMenuOpen, setAddMenuOpen, addMenuRef } = useAddDialogStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  const { cardSize, showDescription } = useBookSettingsStore();
  const { settlingIds } = usePrintJobStore();
  return (
    <>
      <RailResizer
        mode={organizeWide ? "organize" : "pages"}
        width={organizeWide ? railWidths.organize : railWidths.pages}
        onCommit={commitRailWidth}
        onReset={resetRailWidth}
        onCollapse={organizeWide ? exitOrganizeMode : undefined}
        onExpand={!organizeWide && projectMeta.meta.cookbookMode ? enterOrganizeMode : undefined}
      />
      <RailResizer
        mode="settings"
        width={railWidths.settings}
        onCommit={commitRailWidth}
        onReset={resetRailWidth}
      />
      {/* One control for both side panels, in the settings panel's top-right
          corner. Hiding them leaves this as the only thing on screen from
          either, floating in the same spot, so the way back is exactly where
          the way out was. It replaced an arrow on each panel's bottom edge:
          two small controls far from anything you look at, for what is
          nearly always one wish (more room for the page). */}
      {/* In a narrow desktop window (useSettingsOverlay) the same button, in
          the same corner, opens and closes the settings over the page: the
          rail stays, and there's no settings column to hide. */}
      {settingsOverlay.overlay ? (
        <button
          type="button"
          className={`recipe-panel-toggle no-print ${settingsOverlay.open ? "" : "is-floating"}`}
          onClick={settingsOverlay.toggle}
          aria-expanded={settingsOverlay.open}
          aria-label={settingsOverlay.open ? "Hide settings" : "Show settings"}
          title={settingsOverlay.open ? "Hide settings" : "Show settings"}
        >
          <SidePanelsIcon size={ICON_SIZE.md} />
        </button>
      ) : (
      <button
        type="button"
        className={`recipe-panel-toggle no-print ${sidePanelsHidden ? "is-floating" : ""}`}
        onClick={() => setSidePanelsHidden((hidden) => !hidden)}
        aria-expanded={!sidePanelsHidden}
        aria-label={sidePanelsHidden ? "Show side panels" : "Hide side panels"}
        title={sidePanelsHidden ? "Show side panels" : "Hide side panels"}
      >
        <SidePanelsIcon size={ICON_SIZE.md} />
      </button>
      )}
      <PageRail
        /* `recipeCount`, not `items?.length`: it already folds in an
           in-flight import (see its own definition above), which
           `multiRecipeAddLocked` reads too. Reading `items` here instead
           — ready recipes only — let the two disagree for the whole time
           recipe #1 was parsing: this stayed "Add recipe" (nothing ready
           yet) while the lock had already engaged, so the button briefly
           read "Add recipe" with a Pro badge bolted on — neither of the
           two states this button is supposed to have. Sharing the same
           count means the label and the badge always flip together. */
        hasRecipes={recipeCount > 0}
        bookHeader={railBookHeader}
        bookCapReached={bookCapReached}
        bookUnlockIsGift={hasGiftCredit}
        buyBookThenAdd={buyBookThenAdd}
        multiRecipeAddLocked={multiRecipeAddLocked}
        railScrollRef={railScrollRef}
        railDrag={railDrag}
        railSelection={railSelection}
        previewCardSize={previewCardSize}
        cardSize={cardSize}
        previewTemplate={previewTemplate}
        previewFontScale={previewFontScale}
        previewPhotoScale={previewPhotoScale}
        continueOnBack={continueOnBack}
        previewDescriptionOn={showDescription}
        organizeMode={organizeMode}
        enterOrganizeMode={enterOrganizeMode}
        exitOrganizeMode={exitOrganizeMode}
        projectMeta={projectMeta}
        cookbookView={cookbookView}
        navItems={navItems}
        navIndexForSheet={navIndexForSheet}
        railRows={railRows}
        sheets={sheets}
        spreads={spreads}
        sections={sections}
        sectionForNavItem={sectionForNavItem}
        sectionAndIndexForItem={sectionAndIndexForItem}
        sectionTitleForId={sectionTitleForId}
        itemIdsForSection={itemIdsForSection}
        renameSectionEverywhere={renameSectionEverywhere}
        requestDeleteSection={requestDeleteSection}
        moveSectionInBook={moveSectionInBook}
        activeNavIndex={activeNavIndex}
        focusedSheet={focusedSheet}
        focusSheetInSpread={focusSheetInSpread}
        onSelectImport={selectImport}
        activeImportId={activeImportId}
        settlingIds={settlingIds}
        goToSlide={goToPageSlide}
        missingBookPages={missingBookPages}
        onAddBookPage={addBookPage}
        railShake={railShake}
        pendingAddAfterRecipeId={addTarget.afterRecipeId}
        pendingAddSectionId={addTarget.sectionId}
        pendingImportItems={pendingImportItems}
        aimAdd={aimAdd}
        setShowAddRecipeDialog={setShowAddRecipeDialog}
        setAddDialogFrom={setAddDialogFrom}
        openAddRecipeBelow={openAddRecipeBelow}
        addSectionDivider={addSectionDivider}
        addBlankPage={() => addBlankPage()}
        makeSectionFromSelection={makeSectionFromSelection}
        moveRecipesToSection={moveRecipesToSection}
        removeRecipesFromChapter={removeRecipesFromChapter}
        railSortMode={railSortMode}
        applyRailSort={(mode) => (!cookbookMode || askStudio("chapters")) && applyRailSort(mode)}
        addMenuOpen={addMenuOpen}
        setAddMenuOpen={setAddMenuOpen}
        addMenuRef={addMenuRef}
        linkedNote={linkedNote}
        printAsCards={cookbookMode ? (ids) => openPrintAsCards(ids) : undefined}
        replaceInRecipes={cookbookMode ? replaceInRecipes : undefined}
      />
    </>
  );
}
