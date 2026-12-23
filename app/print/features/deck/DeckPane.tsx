"use client";

/**
 * The deck, the large preview of the book's pages (the `deck` feature,
 * docs/print-architecture.md), and the phone's page overview inside it.
 * Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx). Its one effect follows an open note to its page.
 */
import type { JSX } from "react";
import { MobilePagesPanel } from "@/components/print/MobilePagesPanel";
import { NOT_IN_A_CHAPTER } from "@/lib/recipeMoveDestinations";
import { PrintDeck } from "@/components/print/PrintDeck";
import { IMAGE_IMPORT_LIMIT_TRIGGER } from "@/lib/proUpgradeCopy";
import { chapterBlankAddRecipeLabel, phonePagesAddRecipeLabel } from "@/lib/bookCapAdd";
import { Access } from "@/lib/access/plans";
import { AddableRecipeLine, CoverConfig, PrintCardSize, QueueItem, RecipePrintTemplate, Section } from "@/types/recipe";
import { Dispatch, MutableRefObject, SetStateAction } from "react";
import { useFollowOpenNote } from "@/lib/useFollowOpenNote";
import { FieldSwitchId } from "@/lib/recipeFields";
import { PhotoStyle } from "@/lib/project";
import { DeckSpread, NavItem, PageSheet } from "@/lib/usePrintSheets";
import { BookPageSlot } from "@/components/print/PageRail";
import { PendingDelete } from "@/lib/book/deletion";
import { RecipeCardInlineEdit } from "@/lib/recipeCardLayout";
import { CookbookExampleHost } from "@/components/print/BookDesigner";
import { ImportsUncountedHere } from "@/components/ImportUsageBadge";
import { ChangeRecipeTip } from "./useChangeRecipeTip";
import { useAddDialogStore, useAddTargetStore, useBookSettingsStore, usePrintJobStore, usePrintOutputStore, useProjectMetaStore, useQueueStore } from "@/app/print/state/stores";

export interface DeckPaneProps {
  renderPhoneSaveControl: (historyFolded: boolean) => JSX.Element;
  historyControls: (size: "header" | "compact") => JSX.Element;
  renderProUpgradeButton: (size?: "header" | "compact") => JSX.Element | null;
  access: Access;
  singleRecipePrintView: boolean;
  cookbookView: boolean;
  previewMeasuring: boolean;
  previewDims: { w: number; h: number; };
  spreadWidth: number;
  stackSpreads: boolean;
  previewCardSize: PrintCardSize;
  previewTemplate: RecipePrintTemplate;
  previewFontScale: 1 | 0.85 | 0.92 | 1.1 | 1.2;
  previewPhotoScale: 1 | 1.1 | 0.9;
  continueOnBack: boolean;
  twoPerSheetOffered: boolean;
  setBookShowSourceUrl: (next: SetStateAction<boolean>) => void;
  fieldSwitches: Partial<Record<FieldSwitchId, boolean>> | undefined;
  setFieldShown: (field: FieldSwitchId, shown: boolean, cookbook: boolean) => void;
  recipeHasPhoto: (recipeId: string) => boolean;
  cookbookMode: boolean;
  photoStyle: PhotoStyle;
  singleRecipeOnly: boolean;
  sheets: PageSheet[];
  navItems: NavItem[];
  spreads: DeckSpread[];
  sections: Section[];
  navIndexForSheet: Map<number, number>;
  firstNavIndexBySheet: Map<number, number>;
  activeNavIndex: number;
  activeNavItem: NavItem | null;
  activeRecipeItem: QueueItem | null | undefined;
  focusedSheet: number | null;
  focusSheetInSpread: (spreadIndex: number, sheetIndex: number | null) => void;
  canvasSide: "back" | "front";
  setCanvasSide: Dispatch<SetStateAction<"back" | "front">>;
  deckScale: number;
  deckZoom: number;
  requestDeleteNavItem: (navItem: NavItem) => void;
  missingBookPages: BookPageSlot[];
  addBookPage: (page: BookPageSlot) => void;
  togglePagesPanel: () => void;
  pagesPanelOpen: boolean;
  closePagesPanel: () => void;
  goToPageSlide: (index: number) => void;
  bookRoom: number | null;
  bookStatusLine: (source: "rail" | "pages") => JSX.Element;
  bookCapReached: boolean;
  recipeCount: number;
  hasGiftCredit: boolean;
  addBlankPage: (navItem?: NavItem | null) => void;
  itemIdsForSection: (sectionId: string) => string[];
  buyBookThenAdd: (then: () => void) => void;
  openAddRecipeBelow: (navItem?: NavItem | null) => void;
  requestDeleteSection: (sectionId: string) => void;
  openChapterPhoneMenu: (point: { x: number; y: number; }, id: string) => void;
  sectionForNavItem: (navItem: NavItem | null) => { id: string; index: number; } | null;
  renameSectionEverywhere: (sectionId: string, value: string) => void;
  removeRecipesFromChapter: (ids: string[]) => void;
  moveRecipesToSection: (ids: string[], sectionId: string) => void;
  makeSectionFromSelection: (selection?: ReadonlySet<string>, options?: { editOnPage?: boolean; }) => void;
  setPendingDelete: Dispatch<SetStateAction<PendingDelete | null>>;
  addStructureSection: () => void;
  moveRecipeToSection: (recipeId: string, sectionId: string) => void;
  moveRecipeToNewSection: (recipeId: string) => void;
  openPhotoDialog: (key: string) => void;
  stepDeckZoom: (direction: 1 | -1) => void;
  setDeckZoom: Dispatch<SetStateAction<number>>;
  deckRef: (node: HTMLDivElement | null) => void;
  slideRefs: MutableRefObject<(HTMLDivElement | null)[]>;
  goToSlide: (navIndex: number, sheet?: number | null) => void;
  keepEditingRef: MutableRefObject<string | null>;
  showEmptyFields: boolean;
  toggleShowEmptyFields: () => void;
  restoreHeadings: (recipeId: string) => void;
  addField: (recipeId: string, field: AddableRecipeLine) => void;
  activeInlineEdit: RecipeCardInlineEdit | undefined;
  editingSectionId: string | null;
  setEditingSectionId: Dispatch<SetStateAction<string | null>>;
  editingSectionTitle: string;
  newSectionTitleId: string | null;
  setEditingSectionTitle: Dispatch<SetStateAction<string>>;
  editSectionTitle: (sectionId: string, value: string) => void;
  commitSectionEdit: () => void;
  startSectionEdit: (sectionId: string) => void;
  coverSideFromNavItem: (navItem: NavItem) => "front" | "back" | "dedication";
  coverForSide: (side: "front" | "back" | "dedication") => CoverConfig | undefined;
  defaultCover: () => CoverConfig;
  setCoverForSide: (side: "front" | "back" | "dedication", cover: CoverConfig | undefined) => void;
  coverPhotoCandidates: string[];
  renderPagePhotoControl: (recipeId: string) => JSX.Element | null;
  renderCardPhotoControl: (sectionId: string) => JSX.Element | null;
  renderArtPhotoControl: (sectionId: string) => JSX.Element | null;
  bookSectionImages: (section: Section) => string[];
  renderCoverPhotoControl: (side: "front" | "back" | "dedication") => JSX.Element;
  renderImagePagePhotoControl: (recipeId: string) => JSX.Element;
  deckPendingImports: QueueItem[];
  replacingRecipe: { recipeId: string; item: QueueItem; } | null;
  printDifferentRecipe: (recipeId?: string) => void;
  activeImportId: string | null;
  selectImport: (item: QueueItem) => void;
  failedImports: QueueItem[];
  tryAnotherImportWay: (id: string) => void;
  importsUnlimited: boolean;
  openProUpgradeDialog: (trigger: string) => void;
  /** The hourly photo limit's paywall, for the photo whose card opened it. */
  openImageLimitPaywall: (failedId: string) => void;
  cardDeckDrawn: boolean;
}

export function DeckPane({ renderPhoneSaveControl, historyControls, renderProUpgradeButton, access, singleRecipePrintView, cookbookView, previewMeasuring, previewDims, spreadWidth, stackSpreads, previewCardSize, previewTemplate, previewFontScale, previewPhotoScale, continueOnBack, twoPerSheetOffered, setBookShowSourceUrl, fieldSwitches, setFieldShown, recipeHasPhoto, cookbookMode, photoStyle, singleRecipeOnly, sheets, navItems, spreads, sections, navIndexForSheet, firstNavIndexBySheet, activeNavIndex, activeNavItem, activeRecipeItem, focusedSheet, focusSheetInSpread, canvasSide, setCanvasSide, deckScale, deckZoom, requestDeleteNavItem, missingBookPages, addBookPage, togglePagesPanel, pagesPanelOpen, closePagesPanel, goToPageSlide, bookRoom, bookStatusLine, bookCapReached, recipeCount, hasGiftCredit, addBlankPage, itemIdsForSection, buyBookThenAdd, openAddRecipeBelow, requestDeleteSection, openChapterPhoneMenu, sectionForNavItem, renameSectionEverywhere, removeRecipesFromChapter, moveRecipesToSection, makeSectionFromSelection, setPendingDelete, addStructureSection, moveRecipeToSection, moveRecipeToNewSection, openPhotoDialog, stepDeckZoom, setDeckZoom, deckRef, slideRefs, goToSlide, keepEditingRef, showEmptyFields, toggleShowEmptyFields, restoreHeadings, addField, activeInlineEdit, editingSectionId, setEditingSectionId, editingSectionTitle, newSectionTitleId, setEditingSectionTitle, editSectionTitle, commitSectionEdit, startSectionEdit, coverSideFromNavItem, coverForSide, defaultCover, setCoverForSide, coverPhotoCandidates, renderPagePhotoControl, renderCardPhotoControl, renderArtPhotoControl, bookSectionImages, renderCoverPhotoControl, renderImagePagePhotoControl, deckPendingImports, replacingRecipe, printDifferentRecipe, activeImportId, selectImport, failedImports, tryAnotherImportWay, importsUnlimited, openProUpgradeDialog, openImageLimitPaywall, cardDeckDrawn }: DeckPaneProps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { aimAdd, addTarget } = useAddTargetStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setAddDialogFrom, setShowAddRecipeDialog } = useAddDialogStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { renderAllPages } = usePrintOutputStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { cardSize, showCutLines, twoPerSheet, showSourceUrl, showDescription, showPhoto } = useBookSettingsStore();
  const { items, settlingIds } = usePrintJobStore();
  const projectMeta = useProjectMetaStore();
  const queue = useQueueStore();
  useFollowOpenNote({ editingTarget: activeInlineEdit?.editingTarget, activeRecipeItem, sheets, navItems, spreads, stackSpreads, activeNavIndex, focusedSheet, canvasSide, setCanvasSide, goToSlide, focusSheetInSpread, keepEditingRef });
  return (
    <ImportsUncountedHere.Provider value={access.can({ kind: "unlimited_imports" })}>
      {cookbookMode && <CookbookExampleHost />}
      {!cookbookMode && <ChangeRecipeTip />}
      {/* Center: large preview of the selected page */}
      <PrintDeck
        saveControl={({ historyFolded }) => renderPhoneSaveControl(historyFolded)}
        historyControls={historyControls("compact")}
        proUpgradeButton={renderProUpgradeButton()}
        textSizeProMarked={!access.can({ kind: "customize" })}
        singleRecipePrintView={singleRecipePrintView}
        cookbookView={cookbookView}
        previewMeasuring={previewMeasuring}
        previewDims={previewDims}
        spreadWidth={spreadWidth}
        stackSpreads={stackSpreads}
        previewCardSize={previewCardSize}
        previewTemplate={previewTemplate}
        previewFontScale={previewFontScale}
        previewPhotoScale={previewPhotoScale}
        continueOnBack={continueOnBack}
        cardSize={cardSize}
        showCutLines={showCutLines}
        twoUpPrint={twoPerSheet && twoPerSheetOffered}
        showSourceUrl={showSourceUrl}
        setShowSourceUrl={setBookShowSourceUrl}
        showDescription={showDescription}
        fieldSwitches={fieldSwitches}
        setFieldShown={setFieldShown}
        recipeHasPhoto={recipeHasPhoto}
        recipePhotos={{ shown: cookbookMode ? photoStyle !== "none" : showPhoto }}
        singleRecipeOnly={singleRecipeOnly}
        sheets={sheets}
        navItems={navItems}
        spreads={spreads}
        sections={sections}
        items={items}
        navIndexForSheet={navIndexForSheet}
        firstNavIndexBySheet={firstNavIndexBySheet}
        activeNavIndex={activeNavIndex}
        activeNavItem={activeNavItem}
        activeRecipeItem={activeRecipeItem}
        focusedSheet={focusedSheet}
        focusSheetInSpread={focusSheetInSpread}
        canvasSide={canvasSide}
        setCanvasSide={setCanvasSide}
        deckScale={deckScale}
        deckZoom={deckZoom}
        onRequestDelete={requestDeleteNavItem}
        onAddDedication={missingBookPages.includes("dedication") ? () => addBookPage("dedication") : undefined}
        onOpenPages={togglePagesPanel}
        pagesOpen={pagesPanelOpen}
        pagesPanel={
          <MobilePagesPanel
            open={pagesPanelOpen}
            onClose={closePagesPanel}
            navItems={navItems}
            sheets={sheets}
            currentNavIndex={
              cookbookView
                ? focusedSheet !== null
                  ? navIndexForSheet.get(focusedSheet) ?? null
                  : null
                : activeNavIndex
            }
            onGoToPage={(navIndex) => {
              const nav = navItems[navIndex];
              if (!nav) return;
              if (!cookbookView) {
                goToPageSlide(navIndex);
                return;
              }
              const spreadIndex = spreads.findIndex(
                (spread) => spread.left === nav.sheetIndex || spread.right === nav.sheetIndex,
              );
              if (spreadIndex !== -1) focusSheetInSpread(spreadIndex, nav.sheetIndex);
            }}
            cardSize={cardSize}
            previewCardSize={previewCardSize}
            preset={projectMeta.meta.cookbookPreset}
            template={previewTemplate}
            fontScale={previewFontScale}
            pageLooks={projectMeta.meta.pageLooks}
            sampleLines={projectMeta.meta.sampleLines}
            photoScale={previewPhotoScale}
            doubleSided={continueOnBack}
            showDescription={showDescription}
            cookbookMode={cookbookMode}
            // The rail's "3 of 10 free · Buy now", on the phone's version
            // of the rail. Only while the preview is free: a bought book's
            // count is the pages underneath.
            bookStatus={bookRoom !== null ? bookStatusLine("pages") : undefined}
            addRecipeLabel={
              bookCapReached
                ? phonePagesAddRecipeLabel({ cookbookMode, recipeCount, bookCapReached, gift: hasGiftCredit })
                : undefined
            }
            missingBookPages={missingBookPages}
            onAddBookPage={addBookPage}
            onAddBlankPage={() => {
              closePagesPanel();
              addBlankPage();
            }}
            // Desktop organizer's "Add new / Add existing" (PageRail's
            // openAddToSection): the add dialog aimed at the chapter's end.
            onAddToChapter={(sectionId, from) => {
              const open = () => {
                const ids = itemIdsForSection(sectionId);
                setAddDialogFrom(from);
                aimAdd({ sectionId, index: ids.length, afterRecipeId: ids.at(-1) ?? sectionId });
                setShowAddRecipeDialog(true);
              };
              // A new recipe on a full free preview buys the book first, as
              // the desktop organizer's chapter Add does (ChapterAddSplit).
              if (from === "new" && bookCapReached) buyBookThenAdd(open);
              else open();
            }}
            onAddRecipe={() => {
              closePagesPanel();
              openAddRecipeBelow();
            }}
            // Same rule as the desktop rail's chapter drag: placed before
            // the chapter it lands in front of, or last.
            onReorderChapter={(sectionId, beforeId) => {
              const metaIds = projectMeta.meta.sections.map((section) => section.id);
              const from = metaIds.indexOf(sectionId);
              if (from === -1) return;
              const without = metaIds.filter((id) => id !== sectionId);
              const at = beforeId && without.includes(beforeId) ? without.indexOf(beforeId) : without.length;
              projectMeta.reorderSections(from, at);
            }}
            onDeleteChapter={requestDeleteSection}
            onChapterMenu={cookbookMode ? openChapterPhoneMenu : undefined}
            sections={sections}
            sectionOfNav={(nav) =>
              nav.kind === "section-photo"
                ? nav.recipeId
                : (sectionForNavItem(nav.kind === "image" ? { ...nav, kind: "recipe" } : nav)?.id ?? null)
            }
            itemIdsForSection={itemIdsForSection}
            onRenameChapter={renameSectionEverywhere}
            onMoveRecipes={(ids, sectionId) =>
              sectionId === NOT_IN_A_CHAPTER ? removeRecipesFromChapter(ids) : moveRecipesToSection(ids, sectionId)
            }
            onNewChapterFrom={(ids) => makeSectionFromSelection(new Set(ids), { editOnPage: false })}
            onDeleteRecipes={(ids) =>
              setPendingDelete({
                kind: "recipes",
                ids,
                title: ids.length === 1 ? "this recipe" : `${ids.length} recipes`,
              })
            }
            onReorderRecipe={(id, sectionId, index) => projectMeta.moveItem(id, sectionId, index)}
            onAddChapter={addStructureSection}
          />
        }
        onMoveRecipeToSection={moveRecipeToSection}
        onMoveRecipeToNewSection={moveRecipeToNewSection}
        openPhotoDialog={openPhotoDialog}
        onZoomStep={stepDeckZoom}
        onZoomSet={setDeckZoom}
        deckRef={deckRef}
        slideRefs={slideRefs}
        goToSlide={goToSlide}
        projectMeta={projectMeta}
        showEmptyFields={showEmptyFields}
        toggleShowEmptyFields={toggleShowEmptyFields}
        restoreHeadings={restoreHeadings}
        addField={addField}
        activeInlineEdit={activeInlineEdit}
        editingSectionId={editingSectionId}
        setEditingSectionId={setEditingSectionId}
        editingSectionTitle={editingSectionTitle}
        newSectionTitleId={newSectionTitleId}
        setEditingSectionTitle={setEditingSectionTitle}
        editSectionTitle={editSectionTitle}
        commitSectionEdit={commitSectionEdit}
        startSectionEdit={startSectionEdit}
        coverSideFromNavItem={coverSideFromNavItem}
        coverForSide={coverForSide}
        defaultCover={defaultCover}
        setCoverForSide={setCoverForSide}
        coverPhotoCandidates={coverPhotoCandidates}
        renderPagePhotoControl={renderPagePhotoControl}
        renderCardPhotoControl={renderCardPhotoControl}
        renderArtPhotoControl={renderArtPhotoControl}
        sectionRecipeImages={bookSectionImages}
        photoStyle={photoStyle}
        renderCoverPhotoControl={renderCoverPhotoControl}
        renderImagePagePhotoControl={renderImagePagePhotoControl}
        parsingImports={deckPendingImports}
        replacingRecipe={replacingRecipe}
        onChangeRecipe={projectMeta.meta.cookbookMode ? undefined : printDifferentRecipe}
        activeImportId={activeImportId}
        onSelectImport={selectImport}
        settlingIds={settlingIds}
        failedImports={failedImports}
        onTryAnotherImportWay={tryAnotherImportWay}
        onRemoveImport={queue.remove}
        onUpgradeForImageImports={
          importsUnlimited ? undefined : openImageLimitPaywall
        }
        pendingAddAfterRecipeId={addTarget.afterRecipeId}
        openAddRecipeBelow={openAddRecipeBelow}
        chapterBlankAddLabel={chapterBlankAddRecipeLabel({ cookbookMode, recipeCount, bookCapReached, gift: hasGiftCredit })}
        renderAllPages={renderAllPages || cardDeckDrawn}
      />
    </ImportsUncountedHere.Provider>
  );
}
