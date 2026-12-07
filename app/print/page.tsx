"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type SetStateAction } from "react";
import { flushSync } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SAVE_FAILURES, SAVE_STATUS_LABEL } from "@/components/AccountControl";
import { SignInToSaveHint } from "@/components/print/SignInToSaveHint";
import type { AccountSaveStatus } from "@/components/AccountControl";
import { FeedbackDialog } from "@/components/FeedbackButton";
import { pauseFirestoreForPrint, resumeFirestoreAfterPrint } from "@/lib/firebase/printPause";
import { PrintDialogs } from "@/components/PrintDialogs";
import { AddRecipeDialog } from "@/components/AddRecipeDialog";
import { sectionOrderChanged, sortSectionsByTitle } from "@/lib/sectionSort";
import { recipeLinkOn } from "@/lib/recipeLink";
import { CookbookWelcomeDialog } from "@/components/CookbookWelcomeDialog";
import { CookbookReadyDialog } from "@/components/CookbookReadyDialog";
import {
  type CookbookPdfProgress,
  type PreparedCookbookPages,
  type PreparedPdfFile,
  CookbookPdfError,
  cookbookExportFailure,
  cookbookPdfFileName,
  downloadPreparedFile,
  prepareCookbookCover,
  prepareCookbookPages,
} from "@/lib/cookbookPdfExport";
import type { CoverSheetSpec } from "@/types/export";
import { BookUploadsProvider, ImagePicker } from "@/components/ImagePicker";
import { Checkbox } from "@/components/Controls";
import { RecipeLoadingState } from "@/components/RecipeLoadingState";
import { useModalFocus } from "@/lib/useModalFocus";
import { navigateAfterOverlayHistory, useBackDismiss } from "@/lib/useBackDismiss";
import type { PrintCardSize, RecipePrintTemplate } from "@/components/RecipeCardPrint";
import { bookPhotoChoice } from "@/lib/bookPhotoChoice";
import {
  BOOK_PHOTO_OPTIONS,
  PHOTO_STYLE_OPTIONS,
  photoChoiceParts,
  type PhotoChoice,
} from "@/components/print/photoStyle";
import { WebsitePhotosOption } from "@/components/print/WebsitePhotosOption";
import { MobileStructureSheet, PHOTOS_SHEET_NOTE, type MobileBookSheet } from "@/components/print/MobileStructureSheet";
import { MobilePagesPanel } from "@/components/print/MobilePagesPanel";
import { PointMenu } from "@/components/print/PointMenu";
import { NOT_IN_A_CHAPTER, recipeMoveDestinations } from "@/lib/recipeMoveDestinations";
import { CardPhotosTiles } from "@/components/print/PrintSetupControls";
import { MobileSheet } from "@/components/print/MobileSheet";
import { PrintConfigPanel } from "@/components/print/PrintConfigPanel";
import { PageSettings, type LookOption, type PageField } from "@/components/print/PageSettings";
import { photoDialogKey } from "@/lib/photoOpenGesture";
import { isBookPage, isRecipeEntry } from "@/lib/bookPages";
import { coverSideOf, pageDeletionFor } from "@/lib/pageDeletion";
import type { RecipeCardEditTarget } from "@/lib/recipeCardLayout";
import { formatRecipeTime } from "@/lib/time";
import { formatOvenTemp } from "@/lib/ovenTemp";
import { composeNote } from "@/lib/recipeNote";
import { PrintFormatToggle } from "@/components/print/PrintFormatToggle";
import { NOT_IN_A_CHAPTER_LABEL, PageRail, type BookPageSlot, type RailSortMode } from "@/components/print/PageRail";
import { PrintDeck, pendingSlotIndexIn } from "@/components/print/PrintDeck";
import { deckIndexForPendingSlot, landingForRecipe, pendingBookPage } from "@/lib/pendingDeckSlot";
import {
  usePrintSheets,
  type NavItem,
} from "@/lib/usePrintSheets";
import {
  buildSections,
  namedSectionCount,
  projectDisplayTitle,
  readMeta,
  sectionDisplayTitle,
  useProjectMeta,
  type ProjectMeta,
  type PhotoStyle,
  sectionHasArtPage,
  resolveCardPhotoMode,
  resolveArtPhotoMode,
} from "@/lib/project";
import { coverShowsPhoto, coverWithPhotoLayout, slotPickerPhoto } from "@/lib/photoChoices";
import { type CookbookScaffoldPatch } from "@/lib/projectCopy";
import { materializeProjectPhotos } from "@/lib/photoStorage";
import {
  createPrintProjectId,
  savePrintProject,
  savedProjectOpensAsCookbook,
  assemblePrintProject,
  metaFromProject,
  projectContentFromMeta,
  type PrintLayoutSettings,
  loadPrintProject,
  loadPrintProjectHead,
  PrintProjectConflictError,
  deletePrintProject,
} from "@/lib/printProjects";
import { adoptAnonymousProject, readAdoptionManifest } from "@/lib/anonymousProjectAdoption";
import { forgetSaveIntent, rememberSaveIntent, takeSaveIntent } from "@/lib/saveIntent";
import {
  forgetCookbookPurchaseAfterSignIn,
  rememberCookbookPurchaseAfterSignIn,
  takeCookbookPurchaseThenAfterSignIn,
  type CookbookPurchaseThen,
} from "@/lib/purchaseAfterSignIn";
import {
  forgetPendingPrintAfterCheckout,
  forgetProUpgradeIntent,
  hasPendingPrintAfterCheckout,
  rememberPendingPrintAfterCheckout,
  rememberProUpgradeIntent,
  takeProUpgradeIntent,
} from "@/lib/proUpgradeIntent";
import type { ProBillingCycle } from "@/lib/proProduct";
import { loadLocalProject, workingCopyAsProject } from "@/lib/localProjects";
import { newerLocalCopy } from "@/lib/unsavedLocalCopy";
import { forgetWorkingBase, markWorkingCopyEdited, rememberWorkingBase, unsavedEditsBase } from "@/lib/workingBase";
import { printDocumentTitle } from "@/lib/printDocumentTitle";
import { currentBrowserApp, printIsNative } from "@/lib/browserApp";
import { runPrintAttempt, type PrintAttempt } from "@/lib/printAttempt";
import {
  arrivedPrintPass,
  openInSafari,
  packPrintHandoff,
  prepareLocalPhotos,
  printHandoffUrl,
  requestPrintPass,
  seedPrintHandoff,
  verifyPrintPass,
  withPrintPass,
} from "@/lib/printHandoff";
import { applyRecipeTargetEdit, useRecipeInlineEditor } from "@/lib/useRecipeInlineEditor";
import { useRailDrag, type RailDragKind, type RailDropResolved } from "@/lib/useRailDrag";
import { useRailSelection } from "@/lib/useRailSelection";
import { PAGE_DIMS } from "@/lib/printGeometry";
import { twoPerSheetOffered as isTwoPerSheetOffered } from "@/lib/twoUpPages";
import { addRecipeTarget, replacementTarget } from "@/lib/addRecipeTarget";
import { proStatusKnown, useRunWhenKnown } from "@/lib/proStatusGate";
import { isDeckMobile, useDeckMobile, useDeckScroller } from "@/lib/useDeckScroller";
import { usePremiumTemplatePurchase } from "@/lib/usePremiumTemplatePurchase";
import { useCookbookPurchase } from "@/lib/useCookbookPurchase";
import { useProPurchase } from "@/lib/useProPurchase";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import {
  IMAGE_IMPORT_LIMIT_TRIGGER,
  IMPORT_LIMIT_TRIGGER,
  MULTI_RECIPE_FOUND_TRIGGER,
  REMOVE_BRANDING_TRIGGER,
  proUpgradeCopy,
} from "@/lib/proUpgradeCopy";
import { choiceLimit, needsChoice, readRecipeChoice, storeRecipeChoice, type RecipeChoice } from "@/lib/recipeChoice";
import { FoundRecipesDialog } from "@/components/FoundRecipesDialog";
import {
  clearImportsUnlimited,
  importsKnownUnlimited,
  importsSpent,
  markImportsUnlimited,
  rememberedImportUsage,
} from "@/lib/importMeter";
import { PrintDownloadMenu } from "@/components/print/PrintDownloadMenu";
import { CardExportError, cardDownloadProject, downloadCards } from "@/lib/cardExport";
import { skippedPhotosMessage } from "@/lib/exportSkippedPhotos";
import type { ExportOutput } from "@/types/export";
import {
  PRINT_ACTION_LABEL,
  readPrintPrimaryAction,
  rememberPrintPrimaryAction,
  type PrintPrimaryAction,
} from "@/lib/printPrimaryAction";
import { bookRoomLeft, waitingRecipesMayArrive } from "@/lib/cookbookFreeSize";
import { FREE_COOKBOOK_RECIPES, IMPORT_ALLOWANCE_LIVE } from "@/lib/freeImports";
import { chapterBlankAddRecipeLabel, phoneAddTileLabel, phonePagesAddRecipeLabel } from "@/lib/bookCapAdd";
import { BookCapDialog } from "@/components/print/BookCapDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  markPhotoStyleTipSeen,
  photoStyleTipSeen,
  recordPhotoChoice,
  shouldOfferBookPhotoStyle,
  type PhotoStyleStreak,
} from "@/lib/photoStyleStreak";
import type { PhotoStyleTipState } from "@/components/print/PhotoStyleTip";
import {
  activeProLockReasons,
  captureImportStartsFresh,
  computeProLocks,
  hasMultiRecipeEntitlement,
  hasProEntitlement,
  hasTemplateOrProEntitlement,
  type ProLockReason,
} from "@/lib/recipePrinterPurchases";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { resolveEffectiveCustomerInfo } from "@/lib/proAccessFallback";
import { cookbookOfferFor, isSaleDiscount } from "@/lib/cookbookProduct";
import { wasProBeforeBlackFriday } from "@/lib/blackFriday";
import { useSaleLive } from "@/lib/useSaleLive";
import {
  SALE_CLAIM_COOKBOOK_EVENT,
  SALE_CLAIM_PRO_EVENT,
  SALE_OPEN_BOOK_ATTR,
} from "@/components/SaleBanner";
import {
  DEFAULT_COOKBOOK_PRESET_ID,
  getCookbookPreset,
  presetCardDims,
} from "@/lib/cookbookPresets";
import { coverStepAfterInterior } from "@/lib/coverWrap";
import { track } from "@/lib/analytics";
import { reportCookbookCreated } from "@/lib/adTags";
import {
  BookIcon,
  ChevronDownIcon,
  PencilIcon,
  TrashIcon,
  PagesIcon,
  SettingsIcon,
  CrownIcon,
  ICON_SIZE,
  ImageIcon,
  InfoIcon,
  PlusIcon,
  PrintIcon,
  DownloadIcon,
  SidePanelsIcon,
  SizeIcon,
  SpinnerIcon,
  TemplateIcon,
  XIcon,
} from "@/components/icons";
import { DEFAULT_COOKBOOK_TEMPLATE } from "@/lib/premiumTemplates";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import {
  loadRecipePrinterUserProfile,
  type RecipePrinterMirroredEntitlement,
} from "@/lib/recipePrinterUserProfile";
import {
  createCurrentPrintJob,
  projectPrintJob,
  readCurrentPrintJobIds,
  useQueue,
  type BookCapInfo,
} from "@/lib/queue";
import {
  initialPrintCardSize,
  initialRecipePrintTemplate,
  isPrintCardSize,
  isRecipePrintTemplate,
  usePrintSettingsPersistence,
} from "@/lib/printSettings";
import { useFreeThemeOnOpen } from "@/lib/useFreeThemeOnOpen";
import { DEFAULT_FONT_SCALE, type FontScale } from "@/lib/fontScale";
import {
  collagePhotoElement,
  hasNonNormalTextSize,
  ownPageAddress,
  ownPageElements,
  prunePageLooks,
  REPEATED_PART_ADDRESSES,
  recipePageAddress,
  sectionPageAddress,
} from "@/lib/pageLooks";
import { DEFAULT_PHOTO_SCALE, type PhotoScale } from "@/lib/photoScale";
import type { PhotoCrop } from "@/components/PhotoCropEditor";
import { accentRootProps, type AccentColor, type SupperUtensil } from "@/lib/themeAccent";
import { fontRootProps, type FontRole, type ThemeFont } from "@/lib/themeFonts";
import { ThemeArtProvider } from "@/lib/themeArt";
import { QuietThemeProvider, coverPhotoPlacement } from "@/lib/bookTheme";
import {
  RECIPE_FIELDS,
  cardSwitchesFromCookbook,
  fieldShown,
  fieldValue,
  usesHeadnote,
} from "@/lib/recipeFields";
import { sessionStore } from "@/lib/storage";
import { RecipeFieldsProvider } from "@/lib/recipeFieldsContext";
import {
  DEFAULT_THEME_LOOK,
  isCustomized,
  lookFor,
  normalizeThemeLooks,
  showsBackground,
  withLook,
  type ThemeLooks,
} from "@/lib/themeLooks";
import { asDerived, latestHistoryStep, undoEdit, useEditHistory } from "@/lib/editHistory";
import { HistoryControls } from "@/components/print/HistoryControls";
import { PrintMoreMenu } from "@/components/print/PrintMoreMenu";
import { SaveCloudButton } from "@/components/print/SaveCloudButton";
import { openingPageFor } from "@/lib/frontMatterPage";
import type {
  CookbookFrontMatter,
  CookbookPresetId,
  CoverConfig,
  PrintProject,
  QueueItem,
  Recipe,
  Section,
  SlotPhotoMode,
  BookPageContent,
} from "@/types/recipe";
import { postPrintPrompt, purchaseGate, type PostPrintAction } from "@/lib/purchaseAccess";
import { isCookbookProjectUnlocked } from "@/lib/cookbookUnlocks";
import { hasPartnerEntitlement } from "@/lib/partner";
import {
  markPrintPreviewStable,
  PRINT_PREVIEW_STABILITY_MS,
} from "@/lib/printErrorRecovery";
import { hasPendingImport, stashPendingImport, takePendingImport } from "@/lib/pendingImport";
import { useLinkedRecipes } from "@/lib/useLinkedRecipes";
import { uid as newItemId } from "@/lib/ids";
import { applyRemoteFields, BOOK_FROM_CARDS_KEY, CARDS_FROM_COOKBOOK_KEY, recipeToShare } from "@/lib/linkedRecipes";
import { PrintAsCardsDialog } from "@/components/print/PrintAsCardsDialog";
import { MakeCookbookDialog } from "@/components/print/MakeCookbookDialog";
import { AddMoreChoiceDialog } from "@/components/print/AddMoreChoiceDialog";
import { SavedRecipesContext } from "@/components/import/SavedRecipesSource";
import { isIOSPrinter, isWebKitPrinter, printNeedsLiveGesture } from "@/lib/printGesture";
import {
  loadPostPrintDialogSeenOnAccount,
  markPostPrintDialogShown,
  markPostPrintDialogShownOnDevice,
  shouldShowPostPrintDialog,
} from "@/lib/postPrintDialog";
import { useToast } from "@/lib/useToast";
import { printProjectFingerprint, type PendingSave } from "@/lib/printSave";
import { writeProject as runSaveWrite } from "@/lib/printSaveWrite";
import { FIRESTORE_DOCUMENT_LIMIT_BYTES } from "@/lib/projectSize";
import { autosaveVerdict, hasSomethingToSave, keepsItself, LOADED_BASELINE, shouldFlushOnHide, shouldSaveOnLeave } from "@/lib/printAutosave";
import { readRailWidths, writeRailWidths, type RailWidthMode, type RailWidths } from "@/lib/railWidth";
import { organizeFlipProgress } from "@/lib/organizeFlip";
import { RailResizer } from "@/components/print/RailResizer";
import {
  bookRecipeImage,
  hasWebsitePhoto,
  heroCrop,
  historyAfterReplacing,
  recipePhotoChoices,
  photoModeForNewPhoto,
  arrivesWithOwnPhoto,
  withoutEmptyPhotos,
} from "@/lib/bookPhotos";

/** The cookbook settings panel's Page tab, and the phone's This page tile and
    sheet that stand in for it. Off for now; see the PrintConfigPanel call. */
const PAGE_SETTINGS_TAB_ENABLED = false;

/** This section's own recipe photos, in item order, capped for a collage. Scopes
    the opener picker to the chapter (unlike the whole-book `coverPhotoCandidates`).
    `imageOf` is the photo the BOOK shows for a recipe (see lib/bookPhotos.ts). */
function sectionRecipeImages(section: Section, imageOf: (item: QueueItem) => string | undefined): string[] {
  return section.items
    .map(imageOf)
    .filter((url): url is string => Boolean(url))
    .slice(0, 9);
}


// A ready-made dedication seeded when the page is turned on — real, editable
// content (not a hidden placeholder), so a cook who likes it can just keep it
// and it prints as-is.
const DEFAULT_DEDICATION_BODY = "For the ones who taught us to cook, and who made every table feel like home.";


/** How far the deck's zoom can travel either side of fit-to-window. */
const DECK_ZOOM_MIN = 0.5;
const DECK_ZOOM_MAX = 2;
/** The same bounds, as the object the pinch gesture wants. */
const DECK_ZOOM_BOUNDS = { min: DECK_ZOOM_MIN, max: DECK_ZOOM_MAX };
/** A book this far toward Firestore's one-document limit is reported once. */
const PROJECT_SIZE_WARNING_BYTES = FIRESTORE_DOCUMENT_LIMIT_BYTES * 0.6;

/** Above this many pages a recipe-card deck keeps drawing only the pages near
    the reader, like a cookbook, instead of the whole deck up front. */
const FULL_CARD_DECK_MAX_PAGES = 80;

/**
 * A deck carried here from an app that cannot print (see lib/printHandoff),
 * written into this tab's storage before anything below reads it. Module
 * scope, so it runs once, ahead of the first render.
 */
const ARRIVED_BY_HANDOFF = seedPrintHandoff();

/** The Look tiles each kind of page offers (see `renderPageSettings`). */
// One photo or several is a choice made in the photo picker, not a separate
// look: a collage is a photo page with more photos in it.
const COVER_LOOKS: LookOption[] = [
  { id: "typographic", label: "Just text", preview: "text" },
  { id: "photo", label: "Text on a photo", preview: "text-on-photo" },
  { id: "own-image", label: "Your own image", preview: "own-image" },
];
/** Where a cover-like page's photo goes (CoverConfig.photoPlacement): behind
    the words, in the page under them, or no photo at all. The front cover,
    back cover and dedication all offer it (`coverSidePlacement`). None stands in for the
    picker's None tile. Not "Full page": in a book that means a photo on a page
    of its own, and a cover's background photo is the title's backdrop. */
const COVER_PHOTO_PLACEMENTS = [
  { id: "background", label: "Background" },
  { id: "card", label: "In page" },
  { id: "none", label: "None" },
];
/** The same row on a chapter's pages and a page of the cook's own, each with
    the placements that page has. None hides the photos and keeps them
    (lib/photoChoices). */
const CHAPTER_PHOTO_LAYOUTS = [
  { id: "background", label: "Background" },
  { id: "card", label: "In page" },
  { id: "none", label: "None" },
];
const CHAPTER_PAGE_LAYOUTS = [
  { id: "full", label: "Full page" },
  { id: "none", label: "None" },
];
const BOOK_PAGE_PHOTO_LAYOUTS = [
  { id: "background", label: "Background" },
  { id: "none", label: "None" },
];
const CHAPTER_LOOKS: LookOption[] = [
  { id: "none", label: "Just text", preview: "text" },
  { id: "photo", label: "With a photo", preview: "text-with-photo" },
];
const RECIPE_LOOKS: LookOption[] = [
  { id: "none", label: "None", preview: "recipe-none" },
  { id: "card", label: "Next to title", preview: "recipe-in-page" },
  { id: "above", label: "Above recipe", preview: "recipe-above" },
  { id: "full", label: "Full page", preview: "recipe-full-page" },
];

/** Where this cover-like page's photo sits. The front cover follows the
    book's default (lib/bookTheme); the back cover and dedication always drew
    theirs behind the words, so one made before keeps that. */
function coverSidePlacement(
  side: "front" | "back" | "dedication",
  cover: CoverConfig,
  quietTheme: boolean,
): "card" | "background" {
  return side === "front" ? coverPhotoPlacement(cover, quietTheme) : (cover.photoPlacement ?? "background");
}

/** A cover-like page's name, as the rail shows it. */
function coverName(side: "front" | "back" | "dedication"): string {
  return side === "front" ? "Front cover" : side === "back" ? "Back cover" : "Dedication";
}

/** The page's own Delete, named for what goes, as its toolbar button is. */
function removeLabelFor(page: NavItem): string {
  switch (page.kind) {
    case "recipe":
      return "Delete recipe";
    case "divider":
      return "Delete chapter";
    case "image":
    case "section-photo":
      return "Remove photo page";
    case "blank":
      return "Delete page";
    case "toc":
      return "Remove contents";
    case "cover":
      return page.recipeId === "cover-back"
        ? "Remove back cover"
        : page.recipeId === "cover-dedication"
          ? "Remove dedication"
          : "Remove cover";
  }
}

/** A signed-out cookbook with more recipes than this gets the sign-in pointer. */
const SIGN_IN_HINT_AFTER_RECIPES = 3;

/** A book with no uploads yet: one stable empty list for the pickers. */
const NO_UPLOADS: string[] = [];

export default function PrintPage() {
  useEffect(() => {
    const stableTimer = window.setTimeout(markPrintPreviewStable, PRINT_PREVIEW_STABILITY_MS);
    return () => window.clearTimeout(stableTimer);
  }, []);

  const router = useRouter();
  const params = useSearchParams();
  const idsParam = params.get("ids") ?? "";
  const accountProjectId = params.get("project");
  const shouldPrint = params.get("print") === "1";
  /** `?add=paprika` from the Paprika cookbook page: the new book opens on Add
      recipes with the Paprika export ready, in place of the welcome. Read
      once, and spent by the first book scaffolded on this visit. */
  const arrivalAddSource = useRef<"paprika" | null>(params.get("add") === "paprika" ? "paprika" : null);
  const activeNavIndexResetRef = useRef<((index: number) => void) | null>(null);
  // The print job is an ordered list of member ids — NOT a second copy of the
  // recipes. `items` (below) projects these ids onto the live queue content, so
  // the queue is the sole content owner. `null` until the job hydrates, which
  // keeps the loading (`null`) vs empty (`[]`) vs populated distinction.
  const [jobIds, setJobIds] = useState<string[] | null>(null);
  const [cardSize, setCardSize] = useState<PrintCardSize>(() =>
    initialPrintCardSize(params.get("size")),
  );
  const [template, setTemplate] = useState<RecipePrintTemplate>(() =>
    initialRecipePrintTemplate(params.get("template")),
  );
  const [doubleSided, setDoubleSided] = useState(true);
  const [showCutLines, setShowCutLines] = useState(false);
  const [twoPerSheet, setTwoPerSheet] = useState(false);
  /* On by default: a recipe that came in with a photo should print with it
     until someone says otherwise. Off meant the common case — import, print —
     dropped the picture silently, and the only clue was a checkbox two panels
     away. A stored preference still wins on the next visit. */
  const [showPhoto, setShowPhoto] = useState(true);
  const [showSourceUrl, setShowSourceUrl] = useState(true);
  /** Whether the WEBSITE's blurb is included in each recipe's note. The cook's
      own words are never affected — see lib/recipeNote.ts. Defaults on, which
      is how books saved before this already read. */
  const [showDescription, setShowDescription] = useState(true);
  /** What the cook has customized about each theme: its text size and photo
      size (lib/themeLooks.ts). Each theme keeps its own, so the page shows
      the current theme's. Pro on recipe cards; included in a cookbook. */
  const [themeLooks, setThemeLooks] = useState<ThemeLooks>({});
  const themeLook = lookFor(themeLooks, template);
  const { fontScale, photoScale, accent, posterColor, utensil, stacked, titleFont, textFont } = themeLook;
  const accentRoot = accentRootProps(accent, template);
  // A font under the pointer in Customize theme's Fonts lists, worn by the
  // pages only while it's there. Drawn on the root and nowhere else: it saves
  // nothing and doesn't re-measure, so a long title may sit a little off
  // until the font is picked, which re-measures like any change.
  const [fontPreview, setFontPreview] = useState<Partial<Record<FontRole, ThemeFont>>>({});
  const previewFont = useCallback((role: FontRole, font: ThemeFont | null) => {
    setFontPreview((current) => {
      if ((current[role] ?? null) === font) return current;
      const next = { ...current };
      if (font) next[role] = font;
      else delete next[role];
      return next;
    });
  }, []);
  const fontRoot = fontRootProps(fontPreview.title ?? titleFont, fontPreview.text ?? textFont, template);
  const themeArt = useMemo(() => ({ posterColor, utensil }), [posterColor, utensil]);
  const setFontScale = useCallback(
    (value: FontScale) => setThemeLooks((looks) => withLook(looks, template, { fontScale: value })),
    [template],
  );
  const setPhotoScale = useCallback(
    (value: PhotoScale) => setThemeLooks((looks) => withLook(looks, template, { photoScale: value })),
    [template],
  );
  const setAccent = useCallback(
    (value: AccentColor | null) => setThemeLooks((looks) => withLook(looks, template, { accent: value })),
    [template],
  );
  const setPosterColor = useCallback(
    (value: number | null) => setThemeLooks((looks) => withLook(looks, template, { posterColor: value })),
    [template],
  );
  const setUtensil = useCallback(
    (value: SupperUtensil | null) => setThemeLooks((looks) => withLook(looks, template, { utensil: value })),
    [template],
  );
  const setStacked = useCallback(
    (value: boolean) => setThemeLooks((looks) => withLook(looks, template, { stacked: value })),
    [template],
  );
  const setBackground = useCallback(
    (value: boolean) => setThemeLooks((looks) => withLook(looks, template, { background: value })),
    [template],
  );
  const setTitleFont = useCallback(
    (value: ThemeFont | null) => setThemeLooks((looks) => withLook(looks, template, { titleFont: value })),
    [template],
  );
  const setTextFont = useCallback(
    (value: ThemeFont | null) => setThemeLooks((looks) => withLook(looks, template, { textFont: value })),
    [template],
  );
  const resetThemeLook = useCallback(
    () => setThemeLooks((looks) => withLook(looks, template, DEFAULT_THEME_LOOK)),
    [template],
  );
  const [showDonateDialog, setShowDonateDialog] = useState(false);
  const [showCookbookOfferDialog, setShowCookbookOfferDialog] = useState(false);
  // A cookbook started from the homepage is built HERE, behind the welcome
  // dialog: the page first renders as recipe cards, then swaps theme and
  // grows a cover, contents and dedication, then its fonts and photos land.
  // Watched through the scrim that reads as the book assembling itself piece
  // by piece. So the workspace stays hidden (still laid out, so measuring
  // works) until the book is finished, and appears with the dialog in one go.
  // Known on the first render: the handoff and the intent are both
  // synchronous storage reads.
  const [bookHiddenUntilBuilt, setBookHiddenUntilBuilt] = useState(() => {
    if (!hasPendingImport()) return false;
    const stored = readMeta();
    return Boolean(stored.cookbookIntent && !stored.cookbookMode);
  });
  // Never stuck hidden: if the build never reaches the reveal (the handoff
  // failed, the intent was consumed elsewhere), show whatever is there.
  useEffect(() => {
    if (!bookHiddenUntilBuilt) return;
    const timer = window.setTimeout(() => setBookHiddenUntilBuilt(false), 2500);
    return () => window.clearTimeout(timer);
  }, [bookHiddenUntilBuilt]);
  const [cookbookBuilding, setCookbookBuilding] = useState(false);
  // Re-entering an already-built book: a plain loading spinner (not the first-run
  // build animation) while the stashed layout swaps back in.
  const [showCookbookPrintDialog, setShowCookbookPrintDialog] = useState(false);
  // True only when the cookbook print dialog was reached via a fresh purchase
  // (not a re-export), so it can lead with a one-time "your cookbook is ready"
  // celebration instead of the plain "print your cookbook" framing.
  const [cookbookJustPurchased, setCookbookJustPurchased] = useState(false);
  const [showFeedbackDialog, setShowFeedbackDialog] = useState(false);
  const [showAddRecipeDialog, setShowAddRecipeDialog] = useState(false);
  /** A chapter's "From this book" opens the dialog on the book's own recipes. */
  const [addDialogFrom, setAddDialogFrom] = useState<"new" | "book">("new");
  /** The Add dialog is open for Swap recipe (its title, and its library picks one). */
  const [swapDialogOpen, setSwapDialogOpen] = useState(false);
  /**
   * The recipe Swap recipe is replacing. `baseline` is null until the cook adds
   * something in the dialog, then holds the queue ids from before that add, so
   * the first recipe outside it is the replacement. A ref, not state: the
   * dialog adds and closes in one click, and the close must see the add.
   */
  const swapRef = useRef<{ oldId: string; baseline: ReadonlySet<string> | null } | null>(null);
  /**
   * The recipe Change recipe is replacing, while its replacement imports: that
   * recipe's own page shows the loading state, and no loading card of its own
   * is added beside it. `landedId` is set once the new recipe has taken the old
   * one's place, and this clears when that recipe has a page. State, unlike
   * `swapRef`, because the deck draws from it.
   */
  const [replacing, setReplacing] = useState<{
    oldId: string;
    baseline: ReadonlySet<string>;
    landedId?: string;
  } | null>(null);
  /** Opened from the cookbook welcome's "Start adding recipes": titled for the
      first recipe. Set by that button only, not by "the book is empty", so a
      pick from a recipe app (which adds without closing) can't retitle the
      sheet under the cook. */
  const [addingFirstRecipe, setAddingFirstRecipe] = useState(false);
  /** The Add dialog opens on this app's export alone, until it next closes
      (see `arrivalAddSource`). */
  const [addDialogPrimarySource, setAddDialogPrimarySource] = useState<"paprika" | null>(null);
  /** Set by the scaffold, which runs in a timer; the effect that opens the
      dialog reads this render's gates rather than the timer's stale ones. */
  const [openAddOnArrival, setOpenAddOnArrival] = useState(false);
  const [organizeMode, setOrganizeMode] = useState(false);
  // `organizeWide` drives the panel width, `organizeMode` the rail's internal
  // grid layout. They toggle together, but entering/leaving runs a FLIP first
  // (see enterOrganizeMode) so the recipe tiles physically slide between their
  // page-list positions and their organizer-grid positions — a rearrange, not
  // a fade. `organizeAnimating` marks that window so the width can snap to its
  // target instantly (the FLIP is what animates), instead of transitioning.
  const [organizeWide, setOrganizeWide] = useState(false);
  const [organizeAnimating, setOrganizeAnimating] = useState(false);
  const organizeTimers = useRef<number[]>([]);
  /** The recipes one import found, waiting for the cook to choose which to
      add, or to take Pro or the cookbook for all of them (lib/recipeChoice).
      Kept in session storage so it survives the sign-in redirect and the
      checkout reload on the way. Read after mount: session storage isn't
      there during the server render. */
  const [recipeChoice, setRecipeChoice] = useState<RecipeChoice | null>(null);
  useEffect(() => {
    setRecipeChoice(readRecipeChoice());
  }, []);
  function holdRecipeChoice(next: RecipeChoice | null) {
    storeRecipeChoice(next);
    setRecipeChoice(next);
  }
  // The organizer's "Sort by". `custom` is whatever order the cook has built by
  // hand; `title` is A–Z within every section. `customOrderUndo` holds the
  // arrangement A–Z replaced, so switching back restores it rather than leaving
  // the book alphabetized forever.
  const [customOrderUndo, setCustomOrderUndo] = useState<ProjectMeta["sections"] | null>(null);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: "recipe"; id: string; title: string }
    | { kind: "recipes"; ids: string[]; title: string }
    | { kind: "section"; id: string; title: string; recipeIds: string[] }
    | { kind: "cover"; side: "front" | "back" | "dedication"; title: string }
    | null
  >(null);
  const [pendingFocusRecipeId, setPendingFocusRecipeId] = useState<string | null>(null);
  /**
   * Recipes that have just this moment finished parsing.
   *
   * The placeholder and the page it becomes are two different elements in two
   * different trees, so one cannot literally morph into the other without a
   * view transition. What they DO share is the slot: the page arrives exactly
   * where the spinner was. Marking it for a beat lets it settle into that slot
   * instead of appearing already there, which is what reads as the tile
   * resolving rather than being swapped out underneath you.
   */
  const [settlingIds, setSettlingIds] = useState<ReadonlySet<string>>(new Set());
  const [pendingFocusNavId, setPendingFocusNavId] = useState<string | null>(null);
  // Bumped once a cookbook scaffolded under an incoming import has laid out,
  // so the deck re-parks on that import (see `beginCookbookBuild`).
  const [followImportTick, setFollowImportTick] = useState(0);
  const followImportAfterScaffoldRef = useRef(false);
  // A just-added chapter, so the rail can scroll to its row and select the
  // "New chapter" placeholder title once it actually exists in the DOM.
  const [pendingRailChapterFocusId, setPendingRailChapterFocusId] = useState<string | null>(null);
  // The recipe whose rail row is currently shaking, set when a re-imported
  // duplicate points back at a recipe already in this deck. `nonce` lets the
  // same recipe re-shake on a repeat import (a bare id wouldn't change).
  const [railShake, setRailShake] = useState<{ recipeId: string; nonce: number } | null>(null);
  const queue = useQueue();
  const projectMeta = useProjectMeta();
  // Whether a recipe has a photo the book draws, in its page or on the full
  // page facing it. The page toolbar's "+" marks Photo "Add" when not.
  const recipeHasPhoto = (recipeId: string) =>
    Boolean(recipePhotoShown(recipeId)) &&
    (cookbookMode
      ? photoModeFor(recipeId) !== "none"
      : (projectMeta.meta.itemPlacements?.[recipeId]?.showPhoto ?? showPhoto));
  // The book's saved field switches (lib/recipeFields.ts). Every field shows;
  // they decide only whether an older cookbook stacks description and notes.
  const fieldSwitches = projectMeta.meta.fieldSwitches;
  const setFieldShown = projectMeta.setFieldShown;
  /**
   * Recipe order within each section, read off the BOOK rather than held here.
   *
   * It used to be component state, so reopening a cookbook came back as
   * "Custom order" however it had been left — and because the recipes were
   * still sorted from last time it looked right, right up until the next
   * recipe was added and landed at the end. A standing instruction that keeps
   * sorting has to be part of the book it sorts.
   */
  const railSortMode: RailSortMode = projectMeta.meta.railSortMode ?? "custom";
  // The print job as live recipes: project each member id onto the queue's
  // content. An edit in the queue (the content owner) flows straight to the
  // deck here — there is no second copy to keep in step. Non-ready/absent ids
  // are dropped, matching what the job could ever render. `null` mirrors
  // `jobIds === null` so the loading guard below still reads `items === null`.
  //
  // Kept as the same array while it holds the same recipes (see
  // `projectPrintJob`): everything the deck lays out hangs off its identity.
  const itemsRef = useRef<QueueItem[] | null>(null);
  const items = useMemo(
    () => (itemsRef.current = projectPrintJob(jobIds, queue.items, itemsRef.current)),
    [jobIds, queue.items],
  );
  // The section/cover/title organizational layer, joined against the working
  // `items` projection (see lib/project.ts) — recipe content itself stays owned
  // by the queue.
  const sections = useMemo(() => buildSections(items ?? [], projectMeta.meta), [items, projectMeta.meta]);
  useEffect(() => {
    if (items) projectMeta.syncSections(sections);
    // Only re-run when the computed sections actually change shape; syncSections
    // itself is a stable no-op once meta already reflects `sections`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections]);
  // Persist the job's id list whenever membership changes, so a reopened tab or
  // a return to /print restores the same selection. `null` (not yet hydrated)
  // is skipped so hydration reads the stored job before this can overwrite it;
  // an emptied job intentionally leaves the last stored ids (parity with the
  // prior `createCurrentPrintJob`, which no-ops on an empty list).
  useEffect(() => {
    if (jobIds) createCurrentPrintJob(jobIds);
  }, [jobIds]);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionTitle, setEditingSectionTitle] = useState("");
  /** A chapter just made: its page opens with "New chapter" selected, so the
      first key typed replaces it. Cleared by the first edit, so a redraw
      while typing never selects the name again. */
  const [newSectionTitleId, setNewSectionTitleId] = useState<string | null>(null);
  // Both side panels fold away together to give the page more room. Session
  // state on purpose, not a stored preference: hiding them is something you do
  // to look at a page, not how you want the workspace set up from now on.
  const [sidePanelsHidden, setSidePanelsHidden] = useState(false);
  // Unlike folding, the width the rail is dragged to IS how the cook wants the
  // workspace, so it is remembered (per browser, per mode). See lib/railWidth.
  const [railWidths, setRailWidths] = useState<RailWidths>({});
  useEffect(() => setRailWidths(readRailWidths()), []);
  const commitRailWidth = useCallback((mode: RailWidthMode, width: number) => {
    setRailWidths((current) => {
      const next = { ...current, [mode]: width };
      writeRailWidths(next);
      return next;
    });
  }, []);
  const resetRailWidth = useCallback((mode: RailWidthMode) => {
    setRailWidths((current) => {
      const next = { ...current };
      delete next[mode];
      writeRailWidths(next);
      return next;
    });
  }, []);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const [pendingAddSectionId, setPendingAddSectionId] = useState<string | null>(null);
  const [pendingAddIndex, setPendingAddIndex] = useState<number | null>(null);
  const [pendingAddAfterRecipeId, setPendingAddAfterRecipeId] = useState<string | null>(null);
  const [savedProjectId, setSavedProjectId] = useState<string | null>(null);
  // State drives the UI; the ref is the authoritative identity inside queued
  // async saves, which can run before React commits the state update.
  const savedProjectIdRef = useRef<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<AccountSaveStatus | null>(null);
  /** When the account copy was last written: a save landing here, or the
      saved document's own `updatedAt` when it was opened. The saved cloud's
      popover says how long ago (`SaveCloudButton`). */
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  /**
   * The project this page has saved to the account at least once. It outlives
   * the account copy itself: emptying a kept job deletes that copy (see the
   * emptied-book effect), and when a recipe comes back (Undo, or adding one)
   * the job is still one the cook asked to keep, so it is kept again rather
   * than left unsaved because it now holds a single card.
   */
  const [everKeptProjectId, setEverKeptProjectId] = useState<string | null>(null);
  const [projectLoading, setProjectLoading] = useState(Boolean(accountProjectId));
  /**
   * How opening a bookmarked `?project=` link turned out.
   *
   * Needed because "still loading" and "will never load" looked identical.
   * `items` stays null until a job's ids land, and the three ways a bookmarked
   * project fails — signed out, not yours / deleted, request failed — all
   * returned without ever setting them. The page then sat on "Loading your
   * project…" forever. A toast fired in two of those cases, which is not a
   * thing to say to someone staring at a spinner that will never stop.
   */
  const [projectAccess, setProjectAccess] = useState<
    "needs-auth" | "missing" | "failed" | null
  >(null);
  // Whether the working copy has been matched against the account's saved
  // documents yet (see the reattach effect below). Autosave waits for this so it
  // can never mistake an already-saved book for a brand-new one.
  const [projectAttachChecked, setProjectAttachChecked] = useState(false);
  const projectRevisionRef = useRef(0);
  const lastSavedFingerprintRef = useRef<string | null>(null);
  /**
   * Whether the LAST successful save agreed with the mode being edited right
   * now — the thing `autosaveEnabled` alone can't tell apart.
   *
   * `autosaveEnabled` answers "has this document ever been saved," which is
   * not the same question as "has THIS MODE of it." A recipe-cards project
   * that was explicitly saved gives a free pass to a cookbook scaffold that
   * was never asked to be kept: switch to Cookbook, and `scaffoldCookbook`'s
   * cover/chapters would autosave within the 1.5s debounce below, with
   * nobody having pressed anything. Comparing this ref against the current
   * `cookbookMode` is what tells "an edit to something already agreed to be
   * kept" apart from "a mode nobody has said yes to yet" — set on every
   * successful save (`writeProject`) and on load (a reopened project's own
   * `cookbookMode` IS the last thing it was saved as, so it starts agreeing
   * with itself).
   */
  const lastSavedCookbookModeRef = useRef<boolean>(false);
  const lastAttemptedFingerprintRef = useRef<string | null>(null);
  const saveInFlightRef = useRef(false);
  /** The first save of a new cookbook is made on the cook's behalf and the rail
      already reports it, so it skips the "Saved to Projects" toast a card job's
      first save gets. */
  const quietFirstSaveRef = useRef(false);
  /**
   * Which write the page is currently waiting on.
   *
   * Bumped when a save starts, so a write that finally answers after it has
   * been given up on (see `SAVE_TIMEOUT_MS`) or superseded cannot report its
   * result over a newer one's — it would otherwise set "Saved" on top of a
   * failure, or hand back a revision that has already moved.
   */
  const saveGenerationRef = useRef(0);
  /**
   * A save that arrived while another was in flight, held as the finished
   * DOCUMENT rather than as an intention to build one later.
   *
   * This used to be a bare "one more, please" flag replayed through
   * `latestSaveRef`, which re-read the workspace at replay time — and the one
   * moment a save is most likely to be queued is also the moment the workspace
   * is about to be emptied. Leaving the page files the project and then calls
   * `queue.clear()`; if an autosave was still in flight, the save leaving asked
   * for was replayed a moment later against the cleared desk, where
   * `currentProject()` answers null and the save returns having written
   * nothing. The header's last word was "Saved", and the account had no copy.
   *
   * Holding the assembled snapshot means a queued save writes what was on
   * screen when it was asked for, whatever has happened since.
   */
  const queuedSaveRef = useRef<PendingSave | null>(null);
  const flushOnHideRef = useRef<() => void>(() => undefined);
  /**
   * A save waiting on the account, within THIS document's lifetime.
   *
   * The durable copy is `lib/saveIntent`, which is what carries the same
   * promise across a sign-in redirect; this ref exists alongside it so the
   * popup path (desktop) does not have to round-trip through storage, and so a
   * browser with storage disabled still saves after signing in without leaving
   * the page. Either one being set means the same thing, and both are spent
   * together.
   */
  const saveAfterLoginRef = useRef(false);
  /** The cook answered the "Newer version found" prompt by choosing to
      overwrite, and this save is that answer. Read once by the adoption path,
      which otherwise refuses to replace a document it has never written, and
      cleared as soon as the save it authorized has been attempted — an approval
      is for one write, not a standing permission. */
  const adoptionOverwriteApprovedRef = useRef(false);
  const projectIdRef = useRef<string>(createPrintProjectId());
  const {
    toastMessage,
    setToastMessage,
    toastTone,
    setToastTone,
    toastAction,
    showToast,
    showErrorToast,
    clearToast,
  } = useToast();
  // The durable, server-verified fallback for when the live RevenueCat SDK
  // can't be reached — see lib/proAccessFallback.ts. Null until a signed-in
  // profile has actually loaded; there is nothing to fall back to for a
  // signed-out browser (an anonymous purchase has no server-side mirror).
  const [mirroredEntitlements, setMirroredEntitlements] =
    useState<Record<string, RecipePrinterMirroredEntitlement> | null>(null);
  const [mirrorSyncedAtMs, setMirrorSyncedAtMs] = useState<number | null>(null);
  // Which account's profile read has finished, either way, so the page can
  // tell "no Pro" from "not answered yet" (see lib/proStatusGate.ts).
  const [profileSettledUid, setProfileSettledUid] = useState<string | null>(null);
  // When this account's first-ever cookbook was granted (server-written,
  // write-once — see lib/cookbookProduct.ts's isFirstCookbookDiscountEligible).
  // Null means never. Set optimistically the instant a discounted purchase
  // grants (see the `onCookbookGranted` callback below) so a second cookbook
  // purchase started later in the SAME session can't also resolve the
  // discounted product before the next real profile load would catch it.
  const [firstCookbookGrantedAt, setFirstCookbookGrantedAt] = useState<number | null>(null);
  const {
    user: cookPilotUser,
    ready: cookPilotAuthReady,
    redirectError: cookPilotRedirectError,
  } = useCookPilotAuth();

  /**
   * Whose document this is stops being true the moment the account changes.
   *
   * Save identity is held in refs so a queued async save can read it before
   * React has committed the matching state, and nothing reset them when the
   * account underneath changed. Sign out and back in as somebody else — both
   * are one click apart inside the deck, with no reload between them — and the
   * page was still attached to the FIRST account's project id and revision.
   *
   * The next autosave then wrote that id into the second account. It does not
   * even conflict: `savePrintProject` only compares revisions for a document
   * that already exists, and in a different account's namespace that id is
   * empty, so the write lands as a create. One person's recipes end up in
   * another person's library, on a shared laptop, with both signed in to their
   * own accounts and neither asking for it.
   *
   * Declared here, above every effect that saves or attaches, because effects
   * run in source order and refs are written synchronously — so this has
   * cleared the previous account's identity before anything in the same commit
   * can read it. Keyed on the uid rather than the User object for the usual
   * reason: Firebase hands out a fresh object on every token refresh, and an
   * account that has not changed must not be torn down hourly.
   *
   * `projectAttachChecked` goes back to false with the rest, which is what
   * sends the new account through the reattach check rather than letting it
   * inherit an answer about the old one.
   */
  useEffect(() => {
    savedProjectIdRef.current = null;
    setSavedProjectId(null);
    setLastSavedAt(null);
    // Asked to keep in the last account, not this one.
    setEverKeptProjectId(null);
    projectRevisionRef.current = 0;
    lastSavedFingerprintRef.current = null;
    lastAttemptedFingerprintRef.current = null;
    // An approval to overwrite was given for one document in one account. It is
    // not permission to write over anything in the next one.
    adoptionOverwriteApprovedRef.current = false;
    setProjectAttachChecked(false);
    // A "Saved" left over from the previous account is a claim about a document
    // this one may not even have.
    setSaveStatus(null);
  }, [cookPilotUser?.uid]);

  const [showCookPilotLogin, setShowCookPilotLogin] = useState(false);
  /**
   * Why sign-in opened, so it can say so. "default" is the general wording
   * (the same as signing in from the avatar); "purchase" is Buy & download on
   * a cookbook; "save" is the save cloud, which says what saving will do
   * (`signInIntro`). Pro signs in inside its own dialog (ProUpgradeDialog).
   */
  const [cookPilotLoginReason, setCookPilotLoginReason] = useState<"default" | "purchase" | "save">("default");
  const printRequestedRef = useRef(false);
  // The document title becomes the browser's default "Save as PDF" filename, so
  // a cookbook export is named after the book (e.g. "Grandma's Cookbook.pdf")
  // rather than the generic page title. Stashed here and restored on afterprint.
  const previousDocTitleRef = useRef<string | null>(null);
  /** The print under way, from the press until its spinner is done (see
      lib/printAttempt). Null between prints. */
  const printAttemptRef = useRef<PrintAttempt | null>(null);
  useEffect(
    () => () => {
      // Leaving mid-print still says how it went.
      printAttemptRef.current?.leave();
      resumeFirestoreAfterPrint();
    },
    [],
  );
  /** Between `window.print()` and the verdict above. Shows the button's spinner
      so the wait reads as working rather than as broken. */
  const [printAwaitingBrowser, setPrintAwaitingBrowser] = useState(false);
  const autoPrintAttemptedRef = useRef(false);
  const postPrintActionRef = useRef<PostPrintAction>("donate");
  // A print the user asked for while the layout was still measuring. Rather
  // than disable the Print button (dead for the ~2s a settings change takes to
  // re-settle) or print the previous layout still on screen, the click is
  // remembered and fired the instant the requested layout is ready — one
  // click, correct result, no "try again". Cleared if the request resolves or
  // the user navigates away from the intent.
  const [printPending, setPrintPending] = useState(false);
  /**
   * Draw the whole book, not just the window around the reader.
   *
   * The deck renders only the pages near the active slide (see `DECK_WINDOW` in
   * components/print/PrintDeck) — but the deck IS what a browser print
   * captures, so a windowed deck would print placeholders. `beforeprint` is the
   * one hook that fires for BOTH `window.print()` and the user's own ⌘P, and it
   * runs synchronously before the print snapshot, so a `flushSync` there gets
   * every page committed in time.
   */
  const [renderAllPages, setRenderAllPages] = useState(false);
  // Snapshot of every queue id that already existed when this print job was
  // loaded, so the merge effect below can tell "pre-existing queue item the
  // user didn't select for this job" apart from "just added via the Add
  // recipe dialog" — only the latter should get pulled into the deck.
  const initialQueueIdsRef = useRef<Set<string>>(new Set());
  /** The capture handoff is taken once per mount — see the effect that reads it. */
  const consumedPendingImportRef = useRef(false);
  /**
   * Whether an import is this deck's to wait for — i.e. started here.
   *
   * Deliberately does NOT include imports that were still parsing when we
   * arrived, even though those are arguably ours too. An import started on the
   * home page and previewed before it landed is dropped from the job (the id
   * filter keeps only `ready` items) and excluded from the merge that would
   * pick it up afterwards, so it never appears here at all.
   *
   * That is a real bug, and the obvious fix — widen this — makes it worse
   * rather than better. `useQueue` is per-instance React state with no
   * cross-instance sync: it hydrates from storage on mount, and a parse
   * started on the home page finishes inside THAT hook's closure. It writes
   * the result to storage, and this page's copy never hears. So adopting the
   * item buys a placeholder that spins forever instead of a recipe that
   * quietly never arrives. Verified against a held-open import on 2026-09-10.
   *
   * The fix belongs in lib/queue (one live queue per tab, or a write
   * notification instances can adopt), not in a membership predicate here.
   */
  const isOursToAwait = useCallback((id: string) => !initialQueueIdsRef.current.has(id), []);

  // The photo the book shows for each recipe: in a book of the cook's own
  // photos, only one they added; in an older book, the recipe's own image.
  // Every "does this recipe have a photo" question the BOOK asks goes through
  // here. Editing and saving keep reading `recipe.image` itself.
  const ownPhotosOnly = Boolean(projectMeta.meta.cookbookMode && projectMeta.meta.ownPhotosOnly);
  const websitePhotos = Boolean(projectMeta.meta.websitePhotos);
  const bookImageOf = useCallback(
    (item: QueueItem) =>
      bookRecipeImage(item, projectMeta.meta.itemPlacements?.[item.id], ownPhotosOnly, websitePhotos),
    [projectMeta.meta.itemPlacements, ownPhotosOnly, websitePhotos],
  );
  // The photo a recipe brings to this book by itself, before the cook picks
  // one: offered in its photo picker so a replaced one can be chosen again.
  const importedBookPhotoOf = useCallback(
    (item: QueueItem | undefined) =>
      item ? (ownPhotosOnly ? bookRecipeImage(item, undefined, true, websitePhotos) : item.recipe?.image) : undefined,
    [ownPhotosOnly, websitePhotos],
  );
  const bookSectionImages = useCallback(
    (section: Section) => sectionRecipeImages(section, bookImageOf),
    [bookImageOf],
  );
  const anyRecipeHasImage = items?.some((item) => Boolean(bookImageOf(item))) ?? false;
  // Offered only in a book that holds website photos back and has some to use.
  const websitePhotosField =
    ownPhotosOnly && items?.some(hasWebsitePhoto) ? (
      <WebsitePhotosOption checked={websitePhotos} onChange={projectMeta.setWebsitePhotos} />
    ) : null;
  const anyRecipeHasSourceUrl =
    items?.some((item) => Boolean(item.recipe?.sourceUrl)) ?? false;
  const cookbookMode = Boolean(projectMeta.meta.cookbookMode);
  // The theme's paper color: on in a cookbook, off on cards, unless picked.
  const background = showsBackground(themeLook, template, cookbookMode);
  // The post-print dialog is delayed, and a homepage cookbook begins life as
  // cards while its project metadata is being built, so the render that
  // schedules it can still read `false` here. Read the current mode when the
  // timer actually fires.
  const cookbookModeRef = useRef(cookbookMode);
  cookbookModeRef.current = cookbookMode;
  // The cookbook's remembered export format (US Letter / 8×10 hardcover). This
  // is purely an EXPORT concern — it never changes how the book previews or how
  // recipes are measured; it just seeds the format the "Print your cookbook"
  // screen offers and rides along on analytics. `activePreset` falls back to the
  // default for books that haven't exported yet.
  const activePreset = getCookbookPreset(projectMeta.meta.cookbookPreset);
  const cookbookProjectId = projectMeta.meta.projectId ?? projectIdRef.current;
  // The format currently being exported. Non-null only for the brief moment
  // between choosing a format and `window.print()` firing — that's when the
  // print-only geometry (see `.rp-exporting` in print.css) is switched on. Null
  // the rest of the time, so the on-screen book and a plain Ctrl+P stay Letter.
  /** The format currently rendering server-side, if any. */
  const [exportingPreset, setExportingPreset] = useState<CookbookPresetId | null>(null);
  const [cookbookExportProgress, setCookbookExportProgress] =
    useState<CookbookPdfProgress>("preparing");
  /** Files downloaded so far for the current export — one entry as soon as the
      interior lands, two once the cover follows. Each entry is a real,
      already-fired browser download; this just remembers what to offer again. */
  const [lastCookbookExport, setLastCookbookExport] = useState<{
    presetId: CookbookPresetId;
    files: PreparedPdfFile[];
  } | null>(null);
  /** Set the moment the interior download fires for a wrap-required preset,
      cleared once the cover download fires too. Its presence is what puts the
      dialog into "enter the cover size Lulu gave you back" instead of
      immediately rendering a cover from our own estimate — Lulu (and every
      other printer) only states the real spine after seeing the interior. */
  const [cookbookCoverPending, setCookbookCoverPending] = useState<PreparedCookbookPages | null>(
    null,
  );
  const [cookbookExportError, setCookbookExportError] = useState<string | null>(null);
  /** The export was refused for want of an account, not because it broke — so
      the ready dialog offers a sign-in button beside the message. */
  const [cookbookExportNeedsAuth, setCookbookExportNeedsAuth] = useState(false);
  /** No session at all (offer to create one) vs a session that didn't hold up. */
  const [cookbookExportNeedsAccount, setCookbookExportNeedsAccount] = useState(false);
  // Cookbook photos are set book-wide via the 3-way "Photos" control
  // (`photoStyle`); plain card mode keeps its own header-photo checkbox
  // (`showPhoto`). Default "card" = a header photo in each recipe card.
  const photoStyle: PhotoStyle = projectMeta.meta.photoStyle ?? "card";
  const headerPhotosOn = cookbookMode ? photoStyle === "card" : showPhoto;
  const photosOn = headerPhotosOn && anyRecipeHasImage;
  // "Full page" style defaults every photo recipe to a full-bleed image spread;
  // the per-page picker overrides individual recipes on top of it.
  const defaultFullPage = cookbookMode && photoStyle === "full";
  const sourceUrlOn = showSourceUrl && anyRecipeHasSourceUrl;
  // Distinct recipe photos, offered as cover-photo choices in the cover editor.
  const coverPhotoCandidates = useMemo(
    () =>
      Array.from(
        new Set(
          (items ?? [])
            .map(bookImageOf)
            .filter((src): src is string => Boolean(src)),
        ),
      ),
    [items, bookImageOf],
  );


  // Front-matter / dedication page passed to usePrintSheets. MEMOIZED on purpose:
  // building this object inline in the hook call produced a fresh reference every
  // render whenever an opening page was enabled, which is a dependency of the
  // hook's sheets useMemo — so it recomputed the layout every render, the
  // double-buffer re-committed every render, and the page fell into an infinite
  // update loop ("Maximum update depth exceeded"). A stable reference breaks it.
  const dedicationPage = useMemo<CoverConfig | undefined>(() => {
    if (!projectMeta.meta.cookbookMode) return undefined;
    // Shared with the export, which used to read `dedication` alone and so
    // rendered nothing for a page written in the opening-page editor.
    return openingPageFor({
      frontMatter: projectMeta.meta.frontMatter,
      dedication: projectMeta.meta.dedication,
      template,
    });
  }, [
    projectMeta.meta.cookbookMode,
    projectMeta.meta.frontMatter,
    projectMeta.meta.dedication,
    template,
  ]);

  // Pro prints without the brand line (and without the space it held), on the
  // free themes too. Known only once the purchase state loads, further down,
  // so it is held here for the sheets above it to measure against.
  const [brandHidden, setBrandHidden] = useState(false);
  const {
    hasRecipeBackSide,
    continueOnBack,
    printLayoutReady,
    sheets,
    navItems,
    spreads,
    previewConfig,
    awaitingFirstLayout,
    layoutCurrent,
    measurers,
  } = usePrintSheets({
    sections,
    cover: projectMeta.meta.cover,
    backCover: projectMeta.meta.backCover,
    dedication: dedicationPage,
    tableOfContents: projectMeta.meta.cookbookMode ? projectMeta.meta.tableOfContents : false,
    cookbookMode: projectMeta.meta.cookbookMode,
    itemPlacements: projectMeta.meta.itemPlacements,
    defaultFullPage,
    // Chapter openers with no placement of their own follow the book's Photos
    // choice (see `resolveSectionPhotoMode`).
    photoStyle: cookbookMode ? photoStyle : undefined,
    photoAbove: Boolean(projectMeta.meta.photoAbove),
    ownPhotosOnly,
    websitePhotos,
    cardSize,
    doubleSided,
    photosOn,
    sourceUrlOn,
    descriptionOn: showDescription,
    brandHidden,
    template,
    fontScale,
    photoScale,
    stacked,
    fieldSwitches,
    titleFont,
    textFont,
    pageLooks: projectMeta.meta.pageLooks,
    // The preview page IS the book's real sheet, and so is the card every
    // recipe is measured against (see `presetCardDims`).
    preset: projectMeta.meta.cookbookPreset,
  });

  // The preview is double-buffered (see `usePrintSheets`): it keeps painting the
  // last complete layout while a new one is measured, so a settings change no
  // longer empties the screen. The placeholder is therefore only for a cold
  // load, when there is genuinely no previous frame to hold.
  const previewMeasuring = awaitingFirstLayout;

  // Size/template/photo/link AS THE DISPLAYED SHEETS WERE MEASURED. Reading the
  // live settings here instead would let the card change size a beat before its
  // pagination caught up — 6x4 chrome around letter-paginated content, which is
  // the clipping this whole system exists to prevent. Falls back to the live
  // values only before the first layout lands, when nothing is drawn anyway.
  const previewCardSize = previewConfig?.cardSize ?? cardSize;
  const previewTemplate = previewConfig?.template ?? template;
  const previewFontScale = previewConfig?.fontScale ?? fontScale;
  const previewPhotoScale = previewConfig?.photoScale ?? photoScale;
  // Per-recipe photo now travels baked into each slot's `showPhoto` (resolved
  // in usePrintSheets against the committed frame), so there's no global
  // preview-photo flag to thread to the faces anymore.

  // Every named section has an opener page, so its divider nav item carries the
  // title and recipe rows never need a synthetic section header.
  const sectionTitleByItemId = useMemo(() => {
    const map = new Map<string, { title?: string; showOpener: boolean }>();
    sections.forEach((section) =>
      section.items.forEach((item) =>
        map.set(item.id, {
          title: section.title,
          showOpener: Boolean(section.title?.trim()),
        }),
      ),
    );
    return map;
  }, [sections]);

  const railRows = useMemo(() => {
    const rows: Array<{ header?: string; navItem: NavItem; index: number }> = [];
    let lastSectionTitle: string | undefined = undefined;
    let seenFirstRecipe = false;
    navItems.forEach((navItem, index) => {
      let header: string | undefined;
      if (navItem.kind === "recipe") {
        const sectionMeta = sectionTitleByItemId.get(navItem.recipeId);
        const title = sectionMeta?.title;
        if (!sectionMeta?.showOpener && title && (!seenFirstRecipe || title !== lastSectionTitle)) {
          header = title;
        }
        lastSectionTitle = title;
        seenFirstRecipe = true;
      }
      rows.push({ header, navItem, index });
    });
    return rows;
  }, [navItems, sectionTitleByItemId]);

  // First nav index for each physical sheet, precomputed once. The deck render
  // needs "is this the first nav item on its sheet?" per slide; doing it inline
  // with `navItems.findIndex` was O(n²) on every render, and this component
  // re-renders on each scroll page-crossing as `activeNavIndex` updates.
  const firstNavIndexBySheet = useMemo(() => {
    const map = new Map<number, number>();
    navItems.forEach((navItem, index) => {
      if (!map.has(navItem.sheetIndex)) map.set(navItem.sheetIndex, index);
    });
    return map;
  }, [navItems]);


  // Precomputed once per `sections` change: recipe item id → its section id,
  // that section's index in `sections`, and the item's index within the
  // section; plus section id → section index. Replaces the per-call linear
  // scans the two lookups below used to do, which ran O(sections × items) for
  // every rail row on every render (i.e. every scroll-driven re-render).
  const sectionLookup = useMemo(() => {
    const byItemId = new Map<string, { sectionId: string; sectionIndex: number; itemIndex: number }>();
    const indexById = new Map<string, number>();
    sections.forEach((section, sectionIndex) => {
      indexById.set(section.id, sectionIndex);
      section.items.forEach((item, itemIndex) => {
        byItemId.set(item.id, { sectionId: section.id, sectionIndex, itemIndex });
      });
    });
    return { byItemId, indexById };
  }, [sections]);

  function sectionAndIndexForItem(itemId: string): { sectionId: string; index: number } | null {
    const hit = sectionLookup.byItemId.get(itemId);
    return hit ? { sectionId: hit.sectionId, index: hit.itemIndex } : null;
  }

  function sectionForNavItem(navItem: NavItem | null): { id: string; index: number } | null {
    if (!navItem) return null;
    if (navItem.kind === "divider") {
      const sectionIndex = sectionLookup.indexById.get(navItem.recipeId);
      return sectionIndex === undefined ? null : { id: navItem.recipeId, index: sectionIndex };
    }
    if (navItem.kind === "recipe") {
      const hit = sectionLookup.byItemId.get(navItem.recipeId);
      return hit ? { id: hit.sectionId, index: hit.sectionIndex } : null;
    }
    return null;
  }


  const itemIdsForSection = useCallback((sectionId: string): string[] => {
    return sections.find((section) => section.id === sectionId)?.items.map((item) => item.id) ?? [];
  }, [sections]);

  // Pointer drag-to-reorder for the cookbook rail: recipes (within/across
  // sections) and whole sections (carrying their recipes). `resolve` reads the
  // rows' geometry and returns where the drop would land + how to commit it.
  const railScrollRef = useRef<HTMLElement | null>(null);

  // ── Rail geometry, measured once per drag rather than once per frame ──────
  // `useRailDrag` re-resolves the drop target on EVERY animation frame, so this
  // ran `querySelectorAll` + `getBoundingClientRect` over every rail row 60
  // times a second — on a 60-recipe book, well over a hundred forced layout
  // reads per frame, interleaved with the auto-scroll's writes to `scrollTop`
  // in the same frame. That read-after-write is the textbook layout thrash.
  //
  // Rows only move when the rail scrolls or its layout changes, never merely
  // because the pointer moved, so a snapshot is valid for the whole drag. The
  // shape mirrors `useDeckScroller`'s `slideCentersRef`/`centersDirtyRef`.
  interface RailGeometry {
    scroller: HTMLElement;
    scrollTop: number;
    recipes: Array<{ id: string; rect: DOMRect }>;
    sections: Array<{ id: string; rect: DOMRect }>;
    newSection: DOMRect | null;
    sectionAdds: Array<{ id: string; rect: DOMRect }>;
    sectionHeads: Array<{ id: string; rect: DOMRect }>;
  }
  const railGeometryRef = useRef<RailGeometry | null>(null);
  const railGeometryDirtyRef = useRef(true);
  const readAll = (scroller: HTMLElement, selector: string, key: string) =>
    Array.from(scroller.querySelectorAll<HTMLElement>(selector))
      .map((el) => ({ id: el.dataset[key] as string, rect: el.getBoundingClientRect() }))
      .filter((entry) => Boolean(entry.id));

  const railGeometry = (scroller: HTMLElement): RailGeometry => {
    const cached = railGeometryRef.current;
    // `scrollTop` is one property read against a hundred-plus rect reads, so
    // comparing it is far cheaper than re-measuring — and it catches both the
    // drag's own auto-scroll and the user scrolling the rail underneath.
    if (
      cached &&
      !railGeometryDirtyRef.current &&
      cached.scroller === scroller &&
      cached.scrollTop === scroller.scrollTop
    ) {
      return cached;
    }
    const newSection = scroller.querySelector<HTMLElement>("[data-rail-new-section]");
    const measured: RailGeometry = {
      scroller,
      scrollTop: scroller.scrollTop,
      recipes: readAll(scroller, "[data-rail-recipe]", "railRecipe"),
      sections: readAll(scroller, "[data-rail-section]", "railSection"),
      newSection: newSection?.getBoundingClientRect() ?? null,
      sectionAdds: readAll(scroller, "[data-rail-section-add]", "railSectionAdd"),
      sectionHeads: readAll(scroller, "[data-rail-section-head]", "railSectionHead"),
    };
    railGeometryRef.current = measured;
    // Entering the organizer runs a FLIP that re-projects every tile each frame
    // (see `runOrganizeFlip`), so during that window there is no stable geometry
    // to cache — stay dirty and keep measuring until it settles.
    railGeometryDirtyRef.current = organizeAnimating;
    return measured;
  };

  const resolveRailDrop = (
    kind: RailDragKind,
    id: string,
    clientX: number,
    clientY: number,
  ): RailDropResolved | null => {
    const scroller = railScrollRef.current;
    if (!scroller) return null;
    const geometry = railGeometry(scroller);
    const midpointIndex = (rects: DOMRect[]) => {
      const i = rects.findIndex((rect) => clientY < rect.top + rect.height / 2);
      return i === -1 ? rects.length : i;
    };
    if (kind === "recipe") {
      // Dragging a recipe that's part of the current selection carries the
      // whole selection, in book order — every tile the cook picked travels
      // with the one under the pointer. Dragging an unselected one moves it
      // alone, and leaves the selection where it is.
      const movingIds = effectiveRailSelection.has(id) ? orderedRailSelection() : [id];
      const moving = new Set(movingIds);
      // Nothing being carried can also be a drop target — a selection can't
      // land on itself, and neither can a single card.
      const rows = geometry.recipes.filter((row) => !moving.has(row.id));

      // The expanded organizer is a 2D card grid, so resolve against the card
      // nearest the pointer and use its left/right half as before/after. The
      // normal page rail below remains a vertical midpoint list.
      if (organizeMode) {
        const contains = (rect: DOMRect) =>
          clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
        const newSectionRect = geometry.newSection;
        if (newSectionRect) {
          const rect = newSectionRect;
          if (contains(rect)) {
            return {
              indicator: { top: rect.top, left: rect.left, width: rect.width },
              commit: () => {
                const sectionId = projectMeta.addSection("New chapter");
                projectMeta.moveItems(movingIds, sectionId, 0);
                clearRailSelection();
                setEditingSectionId(sectionId);
                setEditingSectionTitle("New chapter");
                setNewSectionTitleId(sectionId);
                setPendingFocusNavId(sectionId);
              },
            };
          }
        }

        // A chapter's header puts the recipe at the START of the chapter,
        // just under the header. Dragging a recipe up past the first one in
        // its own chapter crosses the header, and that is where it meant to
        // go; a folded or empty chapter still takes a drop here too.
        // A folded chapter is only its bar, with nowhere below the heading to
        // open a gap: the whole bar is the target, outlined (Amelia,
        // 2026-11-04).
        const foldedBar = (sectionId: string) =>
          railScrollRef.current
            ?.querySelector(`[data-rail-section-head="${sectionId}"]`)
            ?.closest<HTMLElement>(".recipe-page-rail__section-group--collapsed") ?? null;
        const sectionHead = geometry.sectionHeads.find((entry) => {
          if (contains(entry.rect)) return true;
          const bar = foldedBar(entry.id);
          return bar ? contains(bar.getBoundingClientRect()) : false;
        });
        // An empty chapter's "Drag a recipe here" box IS the target, outlined
        // where it stands. Opening a gap beside it pushed the box, which the
        // pointer was on, out from under the hand, and the whole chapter then
        // collapsed to a new height on the drop.
        const emptyChapterDrop = (sectionId: string) => {
          const add = geometry.sectionAdds.find((entry) => entry.id === sectionId);
          if (!add) return null;
          const rect = add.rect;
          return {
            indicator: { top: rect.top, left: rect.left, width: rect.width, height: rect.height, box: true },
            commit: () => projectMeta.moveItems(movingIds, sectionId, 0),
          };
        };
        if (sectionHead) {
          const sectionId = sectionHead.id;
          const empty = emptyChapterDrop(sectionId);
          if (empty) return empty;
          const bar = foldedBar(sectionId);
          if (bar) {
            const rect = bar.getBoundingClientRect();
            return {
              indicator: { top: rect.top, left: rect.left, width: rect.width, height: rect.height, box: true },
              commit: () => projectMeta.moveItems(movingIds, sectionId, 0),
            };
          }
          const rect = sectionHead.rect;
          return {
            indicator: { top: rect.bottom - 1, left: rect.left, width: rect.width, height: 3 },
            slot: { anchor: `[data-rail-section-head="${sectionId}"]`, place: "after" },
            commit: () => projectMeta.moveItems(movingIds, sectionId, 0),
          };
        }

        const sectionAdd = geometry.sectionAdds.find((entry) => contains(entry.rect));
        if (sectionAdd) return emptyChapterDrop(sectionAdd.id);

        const candidates = rows.filter((row) => row.rect.width > 0 && row.rect.height > 0);
        const distanceTo = (rect: DOMRect) => {
          const dx = Math.max(rect.left - clientX, 0, clientX - rect.right);
          const dy = Math.max(rect.top - clientY, 0, clientY - rect.bottom);
          return dx * dx + dy * dy;
        };

        // The chapter the pointer is in owns the drop: anywhere inside its
        // frame, cards or empty space, puts the recipe in that chapter. It used
        // to go to the nearest card in the whole book, so the space beside a
        // chapter's last card handed the recipe to the chapter above. Between
        // frames, the nearest chapter takes it, so there is no dead gap.
        const chapters = geometry.sections.filter((entry) => entry.rect.width > 0 && entry.rect.height > 0);
        const chapter =
          chapters.find((entry) => contains(entry.rect)) ??
          (chapters.length > 0
            ? chapters.reduce((closest, entry) =>
                distanceTo(entry.rect) < distanceTo(closest.rect) ? entry : closest,
              )
            : null);
        const inside = (outer: DOMRect, inner: DOMRect) => {
          const x = inner.left + inner.width / 2;
          const y = inner.top + inner.height / 2;
          return x >= outer.left && x <= outer.right && y >= outer.top && y <= outer.bottom;
        };
        const chapterRows = chapter ? candidates.filter((row) => inside(chapter.rect, row.rect)) : candidates;

        if (chapter) {
          const sectionId = chapter.id;
          const atEnd = () =>
            projectMeta.moveItems(
              movingIds,
              sectionId,
              itemIdsForSection(sectionId).filter((x) => !moving.has(x)).length,
            );
          // A folded chapter is its bar: the whole bar is the target.
          const bar = foldedBar(sectionId);
          if (bar) {
            const rect = bar.getBoundingClientRect();
            return {
              indicator: { top: rect.top, left: rect.left, width: rect.width, height: rect.height, box: true },
              commit: () => projectMeta.moveItems(movingIds, sectionId, 0),
            };
          }
          if (chapterRows.length === 0) {
            // Nothing to drop beside. An empty chapter outlines its own box;
            // one with no box (filtered, say) opens the gap under its heading.
            const empty = emptyChapterDrop(sectionId);
            if (empty) return empty;
            const head = geometry.sectionHeads.find((entry) => entry.id === sectionId);
            const rect = head?.rect ?? chapter.rect;
            return {
              indicator: { top: rect.top, left: rect.left, width: rect.width },
              slot: head ? { anchor: `[data-rail-section-head="${sectionId}"]`, place: "after" } : undefined,
              commit: atEnd,
            };
          }
          // Past the last card in reading order (beside it, or below its row):
          // the end of the chapter, not before some card in the row above.
          const last = chapterRows[chapterRows.length - 1]!;
          if (clientY > last.rect.bottom || (clientY >= last.rect.top && clientX > last.rect.right)) {
            return {
              indicator: {
                top: last.rect.top,
                left: last.rect.right + 1,
                width: 3,
                height: last.rect.height,
              },
              slot: { anchor: `[data-rail-recipe="${last.id}"]`, place: "after" },
              commit: atEnd,
            };
          }
        }

        if (chapterRows.length === 0) return null;
        const target = chapterRows.reduce((closest, row) =>
          distanceTo(row.rect) < distanceTo(closest.rect) ? row : closest,
        );
        // The organizer lays recipes out in a grid, in reading order. Over a
        // row, the left or right half of the nearest recipe decides before or
        // after it (a vertical line); between rows, its top or bottom half
        // does (a horizontal line).
        const useHorizontalEdge = clientY >= target.rect.top && clientY <= target.rect.bottom;
        const after = useHorizontalEdge
          ? clientX >= target.rect.left + target.rect.width / 2
          : clientY >= target.rect.top + target.rect.height / 2;
        const indicator = useHorizontalEdge
          ? {
              top: target.rect.top,
              left: after ? target.rect.right + 1 : target.rect.left - 4,
              width: 3,
              height: target.rect.height,
            }
          : {
              top: after ? target.rect.bottom - 1 : target.rect.top - 2,
              left: target.rect.left,
              width: target.rect.width,
              height: 3,
            };
        return {
          indicator,
          // The card makes room: an empty slot opens where it will land.
          slot: { anchor: `[data-rail-recipe="${target.id}"]`, place: after ? "after" : "before" },
          commit: () => {
            const location = sectionAndIndexForItem(target.id);
            if (!location) return;
            const ids = itemIdsForSection(location.sectionId).filter((x) => !moving.has(x));
            const targetIndex = ids.indexOf(target.id);
            projectMeta.moveItems(
              movingIds,
              location.sectionId,
              Math.max(0, targetIndex + (after ? 1 : 0)),
            );
          },
        };
      }

      // The flat list drops beside another recipe, so it needs one. The
      // organizer above doesn't: a book's only recipe still goes into an empty
      // chapter, which an early return here used to forbid.
      if (rows.length === 0) return null;
      const k = midpointIndex(rows.map((r) => r.rect));
      const before = k < rows.length ? rows[k] : rows[rows.length - 1];
      const indicator = {
        top: (k < rows.length ? before.rect.top : before.rect.bottom) - (k < rows.length ? 5 : -5),
        left: before.rect.left,
        width: before.rect.width,
      };
      const commit = () => {
        if (k < rows.length) {
          const target = sectionAndIndexForItem(rows[k].id);
          if (!target) return;
          const ids = itemIdsForSection(target.sectionId).filter((x) => !moving.has(x));
          const idx = ids.indexOf(rows[k].id);
          projectMeta.moveItems(movingIds, target.sectionId, idx < 0 ? ids.length : idx);
        } else {
          const last = sectionAndIndexForItem(rows[rows.length - 1].id);
          if (!last) return;
          projectMeta.moveItems(
            movingIds,
            last.sectionId,
            itemIdsForSection(last.sectionId).filter((x) => !moving.has(x)).length,
          );
        }
      };
      return { indicator, commit };
    }
    const groups = geometry.sections;
    if (groups.length === 0) return null;
    const k = midpointIndex(groups.map((g) => g.rect));
    const anchor = k < groups.length ? groups[k] : groups[groups.length - 1];
    const indicator = {
      top: (k < groups.length ? anchor.rect.top : anchor.rect.bottom) - (k < groups.length ? 6 : -6),
      left: anchor.rect.left,
      width: anchor.rect.width,
    };
    const targetId = k < groups.length ? groups[k].id : null;
    const commit = () => {
      const metaIds = projectMeta.meta.sections.map((section) => section.id);
      const from = metaIds.indexOf(id);
      if (from === -1) return;
      const without = metaIds.filter((x) => x !== id);
      const at = targetId && without.includes(targetId) ? without.indexOf(targetId) : without.length;
      projectMeta.reorderSections(from, at);
    };
    return { indicator, commit };
  };
  const railDrag = useRailDrag(
    railScrollRef,
    resolveRailDrop,
    (kind) => {
      // Only the cookbook rail opens the organizer on a recipe drag; the flat
      // (non-cookbook) rail reorders the card list in place via the same drag.
      if (kind === "recipe" && !organizeMode && cookbookMode) enterOrganizeMode();
      if (kind === "recipe") markCustomOrder();
    },
    (kind, id) =>
      kind === "recipe" && effectiveRailSelection.has(id) ? effectiveRailSelection.size : 1,
    () => {
      railGeometryDirtyRef.current = true;
    },
  );

  // Everything that can move rail rows WITHOUT scrolling the rail — the drag
  // classes landing on the commit after `onBegin`, the organizer's grid/list
  // switch, and any change to the page list itself. Scroll-driven movement is
  // caught by the `scrollTop` comparison inside `railGeometry`.
  useEffect(() => {
    railGeometryDirtyRef.current = true;
  }, [railDrag.draggingId, organizeMode, organizeAnimating, navItems]);

  /**
   * Change recipe's import, while it runs and until its recipe has a page:
   * the recipe it replaces stands in for it (`replacingRecipe`), so it gets
   * no loading card or rail row of its own. A failure is never hidden: the
   * swap is over, and the failed import shows the usual way.
   */
  const replacingImportIds = useMemo(() => {
    if (!replacing) return null;
    const ids = queue.items
      .filter((item) => !replacing.baseline.has(item.id) && item.status !== "error")
      .map((item) => item.id);
    return ids.length > 0 ? new Set(ids) : null;
  }, [replacing, queue.items]);
  /**
   * Whether the old recipe still has a page to stand in on. After the new one
   * lands, the old page lasts until the sheets are rebuilt; from then until the
   * new page is drawn, the usual loading card holds the slot instead.
   */
  const oldPageShown = Boolean(replacing && navItems.some((navItem) => navItem.recipeId === replacing.oldId));
  const standingIn = Boolean(replacing && (!replacing.landedId || oldPageShown));
  const hiddenImportIds = standingIn ? replacingImportIds : null;
  const replacingRecipe = useMemo(() => {
    if (!replacing || !standingIn || !replacingImportIds) return null;
    const item = queue.items.find((candidate) => replacingImportIds.has(candidate.id));
    return item ? { recipeId: replacing.oldId, item } : null;
  }, [replacing, standingIn, replacingImportIds, queue.items]);

  // Imports started from this page stay in the rail until they either become a
  // real page or the cook removes them. In particular, an error must not vanish
  // merely because it is no longer in the parsing state.
  const pendingImportItems = queue.items.filter((item) =>
    !hiddenImportIds?.has(item.id) && (
    // A failure is TERMINAL, so it is always ours to show — including one that
    // arrived before this page did, or survived a reload. The `isOursToAwait`
    // caution exists because a parse can still be running inside another hook
    // instance we will never hear from; nothing is still running here, so the
    // card renders complete, with working actions, immediately. Left narrow,
    // a failed import reloads into being invisible-but-present in the queue,
    // which is the dead-import-nobody-can-see bug the old toast was chasing.
    item.status === "error"
      ? true
      : item.status === "parsing" && isOursToAwait(item.id)),
  );
  // Carried as items rather than a count so each placeholder is keyed by the
  // import it belongs to — which is what lets a page become that recipe in
  // place instead of one anonymous spinner leaving as another card arrives.
  const parsingImports = pendingImportItems.filter((item) => item.status === "parsing");

  /**
   * Still parsing, plus anything parsed whose page has not landed yet.
   *
   * The deck keeps one placeholder from the moment an import starts until the
   * page that replaces it is actually there. Without the second half the card
   * was pulled the instant parsing ended and the page arrived a beat later,
   * with nothing in between.
   */
  const deckPendingImports = useMemo(() => {
    const paged = new Set(navItems.map((navItem) => navItem.recipeId));
    // Derived, not stored. Holding this in state meant setting it from an
    // effect, which runs AFTER the render that dropped the item from
    // `parsingImports` — so there was still one frame with neither, and the
    // placeholder blinked out and back before the page arrived.
    const waitingForAPage = queue.items.filter(
      (item) =>
        item.status === "ready" &&
        item.recipe &&
        isOursToAwait(item.id) &&
        !paged.has(item.id) &&
        !hiddenImportIds?.has(item.id),
    );
    if (waitingForAPage.length === 0) return parsingImports;
    return [...parsingImports, ...waitingForAPage];
  }, [parsingImports, navItems, queue.items, isOursToAwait, hiddenImportIds]);

  const parsingImportCount = parsingImports.length;
  /**
   * Failures hold their slot instead of becoming a toast.
   *
   * A persistent card answers "what happened to the one I just added?" after
   * a toast would have expired. It deliberately offers one recovery route:
   * reopen the shared Add recipes sheet and choose another source. Repeating
   * the same parse is normally deterministic, and separate paste/photo buttons
   * only recreated part of that sheet here.
   */
  const failedImports = pendingImportItems.filter((item) => item.status === "error");

  const sectionTitleForId = useCallback((sectionId: string): string => {
    return sections.find((section) => section.id === sectionId)?.title?.trim() || "chapter";
  }, [sections]);

  // Moves a whole section past its neighbour AS THE COOK SEES THEM, by stored
  // (meta) index. `sections` drops empty/unnamed sections that the stored list
  // still holds, so stepping one stored place could land on an invisible one
  // and look like nothing happened; this moves to the visible neighbour's slot.
  function moveSectionInBook(sectionId: string, direction: -1 | 1) {
    const visible = sections.findIndex((section) => section.id === sectionId);
    const neighbour = visible === -1 ? undefined : sections[visible + direction];
    if (!neighbour) return;
    const metaSections = projectMeta.meta.sections;
    const from = metaSections.findIndex((section) => section.id === sectionId);
    const to = metaSections.findIndex((section) => section.id === neighbour.id);
    if (from === -1 || to === -1) return;
    projectMeta.reorderSections(from, to);
  }


  function addStructureSection() {
    projectMeta.addSection("New chapter");
  }

  // Bottom-sheet reorder/structure surface for phones — the touch-native
  // replacement for the drag-only desktop rail (hidden on mobile). Rendered
  // only in cookbook mode; the CSS keeps it off desktop entirely.

  function startSectionEdit(sectionId: string) {
    // Seeded from what's actually printed (which may be hidden, i.e. ""), not
    // the chapter's organizational name — otherwise clicking in and clicking
    // straight back out of a hidden title would silently un-hide it by
    // re-committing the unchanged org name.
    const section = sections.find((candidate) => candidate.id === sectionId);
    setEditingSectionId(sectionId);
    setEditingSectionTitle(section ? sectionDisplayTitle(section) : "");
  }

  // Typing a chapter name used to write project meta on every character, and a
  // meta change re-packs every sheet (section grouping, page numbering, the TOC)
  // and re-renders every page in the deck. The textarea itself is driven by
  // `editingSectionTitle` — local state — so only the meta write has to wait.
  //
  // A throttle, not a resetting debounce: the write always lands within the
  // window, so a title is saved while it is still being typed rather than only
  // once the field closes. `commitSectionEdit` writes the final value itself,
  // so a cancelled trailing write is never the only copy of anything.
  const SECTION_RENAME_DEBOUNCE_MS = 200;
  const pendingSectionRenameRef = useRef<{ sectionId: string; value: string } | null>(null);
  const sectionRenameTimerRef = useRef<number | undefined>(undefined);
  const updateSection = projectMeta.updateSection;
  const setArtPhoto = projectMeta.setArtPhoto;
  const setArtCaption = projectMeta.setArtCaption;

  const cancelPendingSectionRename = useCallback(() => {
    window.clearTimeout(sectionRenameTimerRef.current);
    sectionRenameTimerRef.current = undefined;
    pendingSectionRenameRef.current = null;
  }, []);

  const flushSectionRename = useCallback(() => {
    const pending = pendingSectionRenameRef.current;
    window.clearTimeout(sectionRenameTimerRef.current);
    sectionRenameTimerRef.current = undefined;
    pendingSectionRenameRef.current = null;
    if (!pending) return;
    const trimmed = pending.value.trim();
    // A non-empty title renames the chapter (and shows again if it had been
    // hidden). An emptied field is NOT a request to unname the chapter — that
    // would drop its opener and rail header out from under the cook mid-edit
    // — it only hides the printed title, via `titleOverride`; the section's
    // real name (`title`) is untouched, so the rail/mobile sheet/TOC/running
    // header keep showing it.
    if (trimmed) {
      updateSection(pending.sectionId, { title: trimmed, titleOverride: undefined });
    } else {
      updateSection(pending.sectionId, { titleOverride: "" });
    }
  }, [updateSection]);

  const editSectionTitle = useCallback(
    (sectionId: string, value: string) => {
      setEditingSectionTitle(value);
      setNewSectionTitleId(null);
      // Moving to a different section's title must not discard the one still
      // pending — land it before this one takes over the slot.
      const pending = pendingSectionRenameRef.current;
      if (pending && pending.sectionId !== sectionId) flushSectionRename();
      pendingSectionRenameRef.current = { sectionId, value };
      if (sectionRenameTimerRef.current !== undefined) return;
      sectionRenameTimerRef.current = window.setTimeout(flushSectionRename, SECTION_RENAME_DEBOUNCE_MS);
    },
    [flushSectionRename],
  );

  // Never strand a pending rename when the page goes away.
  useEffect(() => flushSectionRename, [flushSectionRename]);

  function commitSectionEdit() {
    if (!editingSectionId) return;
    // Commit writes the authoritative value right here, so a queued trailing
    // write would only repeat it.
    cancelPendingSectionRename();
    // Committing an empty title hides it on the page (`titleOverride`)
    // without renaming the chapter away — see `flushSectionRename`.
    const trimmed = editingSectionTitle.trim();
    if (trimmed) {
      updateSection(editingSectionId, { title: trimmed, titleOverride: undefined });
    } else {
      updateSection(editingSectionId, { titleOverride: "" });
    }
    setEditingSectionId(null);
    setEditingSectionTitle("");
    setNewSectionTitleId(null);
  }

  function renameSectionEverywhere(sectionId: string, value: string) {
    projectMeta.renameSection(sectionId, value || undefined);
    // A section created from the organizer is also the active opener edit.
    // Keep that local textarea value synchronized so it cannot mask the title
    // just written to project metadata when the user returns to the page.
    if (editingSectionId === sectionId) setEditingSectionTitle(value);
  }

  function addSectionDivider() {
    const title = "New chapter";
    const sectionId = projectMeta.addSection(title);
    setEditingSectionId(sectionId);
    setEditingSectionTitle(title);
    setNewSectionTitleId(sectionId);
    setPendingFocusNavId(sectionId);
    setPendingRailChapterFocusId(sectionId);
  }


  function coverSideFromNavItem(navItem: NavItem): "front" | "back" | "dedication" {
    return coverSideOf(navItem);
  }

  function defaultCover(): CoverConfig {
    // Lead with a confident, giftable title instead of exposing an empty-state
    // implementation detail such as "Untitled Cookbook".
    const images = coverPhotoCandidates;
    const gridCount = images.length >= 6 ? 6 : images.length >= 4 ? 4 : images.length >= 2 ? 2 : 0;
    return {
      title: "Our Favorite Recipes",
      subtitle: "Recipes worth making again and again",
      template,
      style: "photo",
      creditLabel: "compiled-by",
      layout: gridCount > 0 ? "collage" : images.length === 1 ? "photo" : "typographic",
      ...(gridCount > 0
        ? { gridImages: images.slice(0, gridCount) }
        : images.length === 1
          ? { imageUrl: images[0] }
          : {}),
    };
  }

  /**
   * The defaults that turn a stack of recipes into a book: a cover, a table
   * of contents, and chapters when there's enough to group. Pure — reads
   * `meta`/`scaffoldItems`, returns a patch rather than
   * committing one — which is what lets `scaffoldCookbook` below apply it in
   * place for a legacy document. Anything already set up (a cover, named
   * sections) is respected, not overwritten — each field is only returned
   * when the source doesn't already have one.
   */
  function buildCookbookScaffoldPatch(
    meta: ProjectMeta,
    scaffoldItems: QueueItem[],
  ): CookbookScaffoldPatch {
    const joinedSections = buildSections(scaffoldItems, meta);
    // Open a fresh book on a premium theme so the first view looks designed.
    // Never the recipe cards' theme: cards and books keep their own (Amelia,
    // 2026-12-04), so a theme picked for cards stays with cards.
    const bookTemplate = DEFAULT_COOKBOOK_TEMPLATE;
    // Lead with a confident, giftable title instead of exposing an empty-state
    // implementation detail such as "Untitled Cookbook". The cover starts
    // typographic: a new book never borrows the recipes' imported photos (see
    // `ownPhotosOnly`), so there is nothing to make a collage from yet.
    const cover: CoverConfig | undefined = meta.cover
      ? undefined
      : {
          title: "Our Favorite Recipes",
          subtitle: "Recipes worth making again and again",
          template: bookTemplate,
          style: "photo",
          creditLabel: "compiled-by",
          layout: "typographic",
        };
    // A minimal closing page (template band on the theme's paper); the cook
    // can add a blurb / "from the kitchen of" line by editing it.
    const backCover: CoverConfig | undefined = meta.backCover
      ? undefined
      : { title: "", template: bookTemplate };
    const frontMatter: CookbookFrontMatter | undefined =
      namedSectionCount(joinedSections) === 0 && !meta.frontMatter && !meta.dedication
        ? // No body: an unwritten message shows its prompt on the page,
          // where `""` would be one the cook had removed.
          { kind: "dedication", heading: "Dedication" }
        : undefined;
    return {
      template: bookTemplate,
      // Give the book a default print format (US Letter) so export geometry is
      // set from the start; a returning book keeps whatever it chose.
      cookbookPreset: meta.cookbookPreset ? undefined : DEFAULT_COOKBOOK_PRESET_ID,
      // No photos until the cook adds them: a new book does not use the
      // recipes' imported images (see `ownPhotosOnly`).
      photoStyle: meta.photoStyle ? undefined : "none",
      cover,
      backCover,
      tableOfContents: true,
      sectionDividers: false,
      frontMatter,
    };
  }

  // Turning a print job into a cookbook shouldn't drop the cook into an empty
  // shell — scaffold the book they'd have built by hand. Reached from the
  // pending-import effect above, for a fresh project born from the homepage's
  // Cookbook tab.
  //
  // Becoming a cookbook is one-way. Imports into a book never use the free
  // card import allowance (lib/importMeter), which is only sound while no path
  // moves a book's recipes back into card mode. Any future path that does
  // (a cards switch, "copy to a new project", a cards export of a book) must
  // charge those recipes as card imports first. See
  // docs/import-meter-plan.md, section 1.3.
  function scaffoldCookbook() {
    // A cookbook is a bound book, never a 4×6 card, and it wants its photos.
    // These are component-level (not meta), so they apply whether we restore a
    // stashed book or scaffold a fresh one.
    if (cardSize === "card-6x4") setCardSize("letter");
    setShowPhoto(true);
    // Coming back from a switch-to-recipe-cards? Restore the exact book the cook
    // left — cover, chapters, layouts, and settings — in one commit, and skip
    // the fresh-scaffold defaults below (which would clobber it, since they read
    // the pre-restore meta snapshot).
    if (projectMeta.restoreCookbook()) return undefined;
    projectMeta.setCookbookMode(true);
    // Every book scaffolded from here on shows only photos the cook adds.
    projectMeta.setOwnPhotosOnly();
    // A book made from here on keeps its theme quiet on recipe pages, even
    // one made from older recipe cards (lib/bookTheme.tsx).
    projectMeta.setQuietTheme();
    // And prints the description under the title and the notes after the
    // steps, as a card does (Amelia, 2026-12-06). Books made before keep the
    // two stacked under the title until the cook switches either (see
    // `usesHeadnote`): an intro a cook typed there was saved as the note, and
    // moving it to the foot would change a book they had already finished.
    projectMeta.setFieldShown("description", true, true);
    projectMeta.setFieldShown("note", true, true);
    const patch = buildCookbookScaffoldPatch(projectMeta.meta, items ?? []);
    if (patch.template !== template) setTemplate(patch.template);
    // The recipe link is on by default here, the same as on cards:
    // the book prints someone else's recipe, so it says where it came from.
    if (patch.cookbookPreset) projectMeta.setCookbookPreset(patch.cookbookPreset);
    if (patch.photoStyle) projectMeta.setPhotoStyle(patch.photoStyle);
    if (patch.cover) projectMeta.setCover(patch.cover);
    if (patch.backCover) projectMeta.setBackCover(patch.backCover);
    projectMeta.setTableOfContents(patch.tableOfContents);
    projectMeta.setSectionDividers(patch.sectionDividers);
    if (patch.frontMatter) projectMeta.setFrontMatter(patch.frontMatter);
    projectMeta.setCookbookWelcomeCompleted(true);
    // Every recipe gets its own full page — no auto-pairing. The cook can turn
    // an individual recipe into a full-page photo spread from the page controls.
    return patch.template;
  }

  /** The scaffolded book's fonts and photos, so it is shown finished rather
      than filling in. Capped: a slow photo is not worth holding the book for. */
  function untilBookSettled(): Promise<void> {
    const images = Array.from(
      document.querySelectorAll<HTMLImageElement>(".recipe-page-deck img"),
    ).filter((img) => !img.complete);
    const settled = Promise.all([
      document.fonts?.ready,
      ...images.map((img) => img.decode().catch(() => undefined)),
    ]).then(() => undefined);
    return Promise.race([settled, new Promise<void>((resolve) => window.setTimeout(resolve, 700))]);
  }

  function beginCookbookBuild({
    offerAfter = false,
    followImport = false,
  }: { offerAfter?: boolean; followImport?: boolean } = {}) {
    setShowCookbookOfferDialog(false);
    setCookbookBuilding(true);
    window.setTimeout(() => {
      const bookTemplate = scaffoldCookbook();
      if (followImport) {
        // The homepage's Cookbook tab with a recipe on the way: land on that
        // recipe, not the cover. The scaffold just put the cover, contents and
        // dividers in FRONT of the placeholder the deck was already parked on,
        // so the index it held now names a front-matter page. Ask the
        // follow-the-import effect to park again against the new layout.
        followImportAfterScaffoldRef.current = true;
        setFollowImportTick((tick) => tick + 1);
      } else {
        // Otherwise reveal a new cookbook from its cover, regardless of where
        // the user had scrolled in Recipe Cards.
        activeNavIndexResetRef.current?.(0);
        setPendingFocusNavId("cover-front");
      }
      track("cookbook_workspace_entered", {
        recipeCount: items?.filter(isRecipeEntry).length ?? 0,
        template: bookTemplate ?? template,
      });
      // A restored book (undefined from the scaffold) was created before.
      if (bookTemplate !== undefined) reportCookbookCreated();
      // Every new book gets the welcome, each time one is started (Amelia,
      // 2026-11-17), the homepage's Cookbook tab included. That tab used to
      // count as the welcome and skip this, so a book started there opened
      // with no onboarding at all. Reopening a book never shows it: only a
      // new one passes `offerAfter`.
      if (!offerAfter) {
        setBookHiddenUntilBuilt(false);
        return;
      }
      // The offer lands on top of the finished book, not in front of an idea of
      // one: someone should see a book before being asked to pay for one. A
      // beat is enough for the scaffold to paint behind the scrim. It used to
      // wait out the full 1650ms build window below, which read as the page
      // hanging for a second and a half before anything happened.
      window.setTimeout(() => {
        void untilBookSettled().then(() => {
          const arrivalSource = arrivalAddSource.current;
          if (arrivalSource) {
            // They came to bring a Paprika export in, so that is what opens.
            arrivalAddSource.current = null;
            setBookHiddenUntilBuilt(false);
            setAddDialogPrimarySource(arrivalSource);
            setOpenAddOnArrival(true);
            return;
          }
          track("cookbook_welcome_shown", { price: cookbookPrice, recipeCount: items?.filter(isRecipeEntry).length ?? 0 });
          setBookHiddenUntilBuilt(false);
          setShowCookbookOfferDialog(true);
        });
      }, 120);
    }, 180);
    window.setTimeout(() => setCookbookBuilding(false), 1650);
  }

  // The single per-recipe photo axis, matching the book-wide "Photos" control:
  // "none" (no photo), "card" (header photo), "full" (a full-page facing photo /
  // image-spread). Derived from the resolved layout + the per-recipe header
  // override, falling back to the book default.
  /**
   * What the placement switch shows for one recipe: the stored INTENT, not
   * what the page happens to render today.
   *
   * This used to read `resolvedLayouts`, which is the rendering decision. A
   * "Full page" recipe with no photo yet resolves to a plain card (see
   * `cookbookResolution` in usePrintSheets), so asking the renderer meant the
   * switch snapped back to None the instant you pressed Full page — the one
   * placement you would pick in order to go and find a photo was the one that
   * would not stick.
   *
   * `setItemPhotoMode` always writes `pageLayout`, so an absent one means this
   * recipe is following the book rather than having chosen None.
   */
  const photoModeFor = useCallback(
    (recipeId: string): PhotoStyle => {
      const placement = projectMeta.meta.itemPlacements?.[recipeId];
      if (placement?.pageLayout === "image-spread") return "full";
      if (placement?.pageLayout === "full") {
        return (placement.showPhoto ?? photoStyle === "card") ? "card" : "none";
      }
      return photoStyle;
    },
    [projectMeta.meta.itemPlacements, photoStyle],
  );

  // A cookbook recipe's photo choice as its tiles show it: In page split by
  // where in the page the photo goes, its own `photoAbove` or the book's.
  const bookPhotoAbove = Boolean(projectMeta.meta.photoAbove);
  const photoChoiceFor = useCallback(
    (recipeId: string): PhotoChoice => {
      const mode = photoModeFor(recipeId);
      if (mode !== "card") return mode;
      return (projectMeta.meta.itemPlacements?.[recipeId]?.photoAbove ?? bookPhotoAbove) ? "above" : "card";
    },
    [photoModeFor, projectMeta.meta.itemPlacements, bookPhotoAbove],
  );


  // Which tile the book-wide Photos control shows as chosen: the one every
  // recipe uses, or none when they differ (lib/bookPhotoChoice.ts). A cookbook
  // counts every recipe; recipe cards count the cards with a photo, each one's
  // In card / None over the "Include recipe photo" setting.
  const bookPhotoStyle = useMemo<PhotoChoice | null>(
    () =>
      bookPhotoChoice<PhotoChoice>(
        (items ?? []).map((item) => ({
          mode: cookbookMode
            ? photoChoiceFor(item.id)
            : (projectMeta.meta.itemPlacements?.[item.id]?.showPhoto ?? showPhoto)
              ? "card"
              : "none",
          hasPhoto: Boolean(bookImageOf(item)),
        })),
        cookbookMode ? (photoStyle === "card" && bookPhotoAbove ? "above" : photoStyle) : showPhoto ? "card" : "none",
        cookbookMode,
      ),
    [items, cookbookMode, photoChoiceFor, projectMeta.meta.itemPlacements, showPhoto, photoStyle, bookPhotoAbove, bookImageOf],
  );

  // Someone setting the same photo layout recipe after recipe from each page's
  // toolbar, who may not know the "Every recipe" Photos control exists. See
  // lib/photoStyleStreak.ts. A ref for the streak (nothing renders from it),
  // state for the tip it can raise.
  const photoStyleStreakRef = useRef<PhotoStyleStreak | null>(null);
  const [photoStyleTip, setPhotoStyleTip] = useState<PhotoStyleTipState | null>(null);
  // Earned but not yet shown: the choice that earns it is made inside a
  // recipe's Photo dialog, and a tip that opens under that dialog is a tip
  // nobody sees. It waits until no Photo dialog is open.
  const [pendingPhotoStyleTip, setPendingPhotoStyleTip] = useState<
    { mode: PhotoStyle; remaining: number } | null
  >(null);
  const [openPhotoPickers, setOpenPhotoPickers] = useState(0);
  const notePhotoPickerOpen = useCallback((open: boolean) => {
    setOpenPhotoPickers((count) => Math.max(0, count + (open ? 1 : -1)));
  }, []);

  // Toggling the book-wide "Recipe link" setting overrides every per-recipe
  // choice, the same way a book-wide Photos option does (above): the book snaps
  // to what was just chosen, so "off" means off. Handed to every control that
  // flips the setting; loading a saved project sets it directly and leaves the
  // overrides alone.
  const setBookShowSourceUrl = useCallback(
    (next: SetStateAction<boolean>) => {
      setShowSourceUrl(next);
      projectMeta.clearItemLinkOverrides();
    },
    // `clearItemLinkOverrides` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectMeta.clearItemLinkOverrides],
  );

  // The recipe-card "Include recipe photo" setting works like the cookbook's
  // book-wide Photos option below: switching it sets every recipe to match,
  // clearing their own choices, so off means off. A recipe can then be switched
  // back on by itself from its Photo dialog. Loading a saved project sets the
  // setting directly and leaves the per-recipe choices alone.
  const setAllShowPhoto = useCallback(
    (next: SetStateAction<boolean>) => {
      setShowPhoto(next);
      projectMeta.clearItemPhotoOverrides();
    },
    // `clearItemPhotoOverrides` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectMeta.clearItemPhotoOverrides],
  );

  // Picking a book-wide Photos option overrides every per-recipe choice: set the
  // default AND clear the individual placement overrides so the whole book snaps
  // to it (custom facing photos / focal points are kept).
  function applyBookPhotoStyle(choice: PhotoChoice) {
    const { mode, above } = photoChoiceParts(choice);
    // The tip has no button of its own: picking one of these tiles while it
    // shows is its answer.
    if (photoStyleTip) {
      track("photo_style_tip_answered", { mode: photoStyleTip.mode, accepted: true, chosen: mode });
      setPhotoStyleTip(null);
    }
    projectMeta.setPhotoStyle(mode);
    // Where an in-page photo goes is remembered through None and Full page,
    // so switching back to In page puts it where it was.
    if (mode === "card") projectMeta.setPhotoAbove(above);
    projectMeta.clearItemPhotoOverrides();
    // Chapter openers are part of the book, not an exception to it: a placement
    // made for one opener under the old choice would otherwise pin that chapter
    // to art the book no longer uses. Their photos and collages are kept, so the
    // new placement uses them immediately.
    projectMeta.clearSectionPhotoModes();
  }


  // The opener CARD's own toolbar button — independent of the facing/art
  // page's (`renderArtPhotoControl` below). Not one dialog offering both
  // slots: this opens a PLAIN picker (no placement row) scoped to the card's
  // own photo/collage, exactly like a recipe's or the cover's.
  const renderCardPhotoControl = (sectionId: string) => {
    const section = sections.find((candidate) => candidate.id === sectionId);
    if (!section) return null;
    // Always offered, even on a chapter with no recipes (and so no recipe
    // photo to seed from) yet — a chapter can be created ahead of its
    // recipes, and the cook's own upload is the point of the button, not
    // just a picker over photos already in the book.
    const edit = buildCardPhotoEdit(section);
    const cardMode = resolveCardPhotoMode(section, photoStyle);
    return (
      <ImagePicker
        title="Chapter photo"
        // The same row as every page's: None hides the photos and keeps them.
        layoutChoice={{
          label: "Photo layout",
          // Behind the words or in the page above them, as a cover's photo
          // goes (`Section.cardPhotoPlacement`, unset is Background).
          value: cardMode === "none" ? "none" : section.cardPhotoPlacement ?? "background",
          options: CHAPTER_PHOTO_LAYOUTS,
          onChange: (id) => {
            if (id === "none") {
              projectMeta.setCardPhoto(section.id, "none");
              return;
            }
            if (cardMode === "none") {
              projectMeta.setCardPhoto(section.id, section.cardGridImages?.length ? "grid" : "photo");
            }
            projectMeta.updateSection(section.id, { cardPhotoPlacement: id as "card" | "background" });
          },
        }}
        current={edit.photoUrl}
        images={edit.recipeImages ?? []}
        onSelect={(url) => edit.onPhotoChange?.(url)}
        gridImages={edit.gridImages}
        onGridChange={edit.onGridChange}
        gridMax={edit.gridMax}
        gridCrop={(url, index) =>
          elementPhotoCrop(sectionPageAddress(section.id), collagePhotoElement("photo", index), url, 1)
        }
        openSignal={photoDialogSignal(`card:${sectionId}`)}
        onOpenSignalConsumed={() => clearPhotoDialogSignal(`card:${sectionId}`)}
        label={section.cardPhotoUrl || section.cardGridImages?.length ? "Photo" : "Add photo"}
        className="recipe-page-toolbar__photo"
      />
    );
  };

  // The facing/art page's own toolbar button — independent of the opener
  // card's above. Same plain-picker shape.
  const renderArtPhotoControl = (sectionId: string) => {
    const section = sections.find((candidate) => candidate.id === sectionId);
    if (!section) return null;
    // This only renders once the facing page itself exists (a `section-photo`
    // nav item — see `sectionHasArtPage`), so by the time the toolbar reaches
    // here there is already a page to put a photo on, whether or not one has
    // been chosen yet.
    const edit = buildArtPhotoEdit(section);
    const artMode = resolveArtPhotoMode(section, photoStyle);
    return (
      <ImagePicker
        title="Chapter photo page"
        // The same row as every page's. None hides this page and keeps its
        // photos, as turning off "Photo page beside it" does.
        layoutChoice={{
          label: "Photo layout",
          value: artMode === "none" ? "none" : "full",
          options: CHAPTER_PAGE_LAYOUTS,
          onChange: (id) =>
            projectMeta.setArtPhoto(section.id, id === "none" ? "none" : section.artGridImages?.length ? "grid" : "photo"),
        }}
        current={edit.photoUrl}
        images={edit.recipeImages ?? []}
        onSelect={(url) => edit.onPhotoChange?.(url)}
        gridImages={edit.gridImages}
        onGridChange={edit.onGridChange}
        gridMax={edit.gridMax}
        gridCrop={(url, index) =>
          elementPhotoCrop(sectionPageAddress(section.id), collagePhotoElement("artPhoto", index), url, 1)
        }
        openSignal={photoDialogSignal(`art:${sectionId}`)}
        onOpenSignalConsumed={() => clearPhotoDialogSignal(`art:${sectionId}`)}
        label={section.artPhotoUrl || section.artGridImages?.length ? "Photo" : "Add photo"}
        className="recipe-page-toolbar__photo"
      />
    );
  };

  function coverForSide(side: "front" | "back" | "dedication"): CoverConfig | undefined {
    if (side === "back") return projectMeta.meta.backCover;
    if (side === "dedication") {
      const frontMatter = projectMeta.meta.frontMatter;
      if (frontMatter) {
        return {
          // No "Dedication"/"Introduction" fallback here: toggleDedication()
          // already seeds real heading text on a fresh page, so an empty
          // string only ever means the cook cleared it on purpose. Forcing a
          // name back in was the bug — clearing the heading looked like it
          // worked and then un-did itself the next render.
          title: frontMatter.heading ?? "",
          blurb: frontMatter.body,
          author: frontMatter.signature,
          imageUrl: frontMatter.imageUrl,
          gridImages: frontMatter.gridImages,
          layout: frontMatter.layout,
          photoPlacement: frontMatter.photoPlacement,
          pageType: frontMatter.pageType,
          pageImageUrl: frontMatter.pageImageUrl,
          template,
        };
      }
      return projectMeta.meta.dedication;
    }
    return projectMeta.meta.cover;
  }

  function setCoverForSide(
    side: "front" | "back" | "dedication",
    cover: CoverConfig | undefined,
  ) {
    if (side === "back") projectMeta.setBackCover(cover);
    else if (side === "dedication") {
      projectMeta.setFrontMatter(
        cover
          ? {
              kind: projectMeta.meta.frontMatter?.kind ?? "dedication",
              heading: cover.title || undefined,
              body: cover.blurb,
              // `""` kept: a signature taken off the page stays off.
              signature: cover.author,
              imageUrl: cover.imageUrl,
              gridImages: cover.gridImages,
              layout: cover.layout,
              photoPlacement: cover.photoPlacement,
              pageType: cover.pageType,
              pageImageUrl: cover.pageImageUrl,
            }
          : undefined,
      );
    }
    else {
      if (cover?.layout && cover.layout !== projectMeta.meta.cover?.layout) {
        track("cookbook_cover_layout_selected", { layout: cover.layout });
      }
      projectMeta.setCover(cover);
    }
  }

  function addCover() {
    const cover = projectMeta.meta.cover ?? defaultCover();
    projectMeta.setCover(cover);
    setPendingFocusNavId("cover-front");
  }

  /** Mirrors the scaffold's own minimal closer (see `buildCookbookScaffoldPatch`):
      a template band on the theme's paper, no title — the cook adds a blurb or
      "from the kitchen of" line by editing it once it exists. */
  function defaultBackCover(): CoverConfig {
    return { title: "", template };
  }

  function addBackCover() {
    const cover = projectMeta.meta.backCover ?? defaultBackCover();
    projectMeta.setBackCover(cover);
    setPendingFocusNavId("cover-back");
  }

  /**
   * Puts back one of the book's optional pages (front cover, dedication,
   * contents, back cover) and goes to it. Called from the rail's short "Add …"
   * buttons, which stand where a deleted page used to be. These replaced the
   * settings panel's Pages checkboxes: a page is taken out with its own Delete,
   * like every other page, and comes back from the spot it left.
   */
  const missingBookPages: BookPageSlot[] = [
    !projectMeta.meta.cover && "cover",
    !(projectMeta.meta.frontMatter || projectMeta.meta.dedication) && "dedication",
    !projectMeta.meta.tableOfContents && "toc",
    !projectMeta.meta.backCover && "back-cover",
  ].filter((page): page is BookPageSlot => Boolean(page));

  function addBookPage(page: BookPageSlot) {
    if (page === "cover") addCover();
    else if (page === "back-cover") addBackCover();
    else if (page === "toc") {
      projectMeta.setTableOfContents(true);
      setPendingFocusNavId("toc");
    } else {
      projectMeta.setFrontMatter({ kind: "dedication", heading: "Dedication", body: DEFAULT_DEDICATION_BODY });
      track("cookbook_front_matter_enabled", { kind: "dedication" });
      setPendingFocusNavId("cover-dedication");
    }
  }

  /**
   * Move one recipe into another chapter, from the page toolbar.
   *
   * Appends to the destination rather than asking where in it: from the page
   * you are looking at, "put this in Desserts" is the whole thought, and a
   * second question about position would be answered by dragging in the rail
   * anyway. `moveItems` is the same commit a rail drag makes, so this lands
   * in the project the same way and gets the same undo.
   */
  const moveRecipeToSection = useCallback(
    (recipeId: string, sectionId: string) => {
      const destination = projectMeta.meta.sections.find((section) => section.id === sectionId);
      if (!destination) return;
      projectMeta.moveItems([recipeId], sectionId, destination.itemIds.length);
      const name = sectionTitleForId(sectionId);
      showToast(name ? `Moved to ${name}` : "Moved");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectMeta, sectionTitleForId],
  );

  /**
   * Make a chapter and put this recipe in it, from the toolbar's move menu.
   *
   * Named "New chapter", the same as "Add chapter" — an UNTITLED chapter is
   * the implicit ungrouped pool, gets no opener page and shows nothing in the
   * rail, so creating one here looked like the button had done nothing at all.
   * The rail opens on its title for renaming.
   */
  const moveRecipeToNewSection = useCallback(
    (recipeId: string) => {
      const sectionId = projectMeta.addSection("New chapter");
      projectMeta.moveItems([recipeId], sectionId, 0);
      setEditingSectionId(sectionId);
      setEditingSectionTitle("New chapter");
      // To its page, name selected, like every other way of making one. The
      // toast that asked for a name is gone: the name is in front of them.
      setNewSectionTitleId(sectionId);
      setPendingFocusNavId(sectionId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectMeta],
  );

  const requestDeleteNavItem = useCallback((navItem: NavItem) => {
    // Which page this is, decided in one tested place (lib/pageDeletion): a
    // kind not listed there used to fall through to "the front cover".
    const deletion = pageDeletionFor(navItem);
    switch (deletion.kind) {
      case "recipe": {
        const item = items?.find((candidate) => candidate.id === deletion.recipeId && candidate.recipe);
        setPendingDelete({
          kind: "recipe",
          id: deletion.recipeId,
          title: item?.recipe?.title || item?.title || "this recipe",
        });
        return;
      }
      case "recipe-photo-page":
        // The full-page photo goes; the photo itself stays, back in the recipe's
        // own page. Nothing is lost, so no confirm, like a chapter's photo page.
        setRecipePhotoMode(deletion.recipeId, "card");
        return;
      case "chapter":
        setPendingDelete({
          kind: "section",
          id: deletion.sectionId,
          title: sectionTitleForId(deletion.sectionId),
          recipeIds: itemIdsForSection(deletion.sectionId),
        });
        return;
      case "chapter-photo-page":
        // The facing page's OWN delete, not the chapter's: clearing it drops
        // the art (photo/collage/caption), which collapses the leaf away, like
        // picking "None" in its photo dialog. No confirm: re-added in a click.
        setArtPhoto(deletion.sectionId, "none");
        setArtCaption(deletion.sectionId, undefined);
        return;
      case "book-page": {
        // A blank or image page of the book's own: nothing to lose but the page.
        const id = deletion.pageId;
        setJobIds((current) => (current ?? []).filter((jid) => jid !== id));
        queue.remove(id);
        return;
      }
      case "contents":
        // Generated from the book, so nothing of the cook's to lose: it goes
        // without a confirm and comes back whole from the rail's "Add".
        projectMeta.setTableOfContents(false);
        return;
      case "cover":
        setPendingDelete({
          kind: "cover",
          side: deletion.side,
          title: navItem.label || (deletion.side === "front" ? "cover" : "back cover"),
        });
        return;
    }
    // `queue.remove` and `setRecipePhotoMode` read current state when called.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, itemIdsForSection, sectionTitleForId, setArtPhoto, setArtCaption, projectMeta]);

  const requestDeleteSection = useCallback((sectionId: string) => {
    setPendingDelete({
      kind: "section",
      id: sectionId,
      title: sectionTitleForId(sectionId),
      recipeIds: itemIdsForSection(sectionId),
    });
  }, [itemIdsForSection, sectionTitleForId]);

  function confirmPendingDelete() {
    if (!pendingDelete) return;
    if (pendingDelete.kind === "recipe") {
      const id = pendingDelete.id;
      setJobIds((current) => (current ?? []).filter((jid) => jid !== id));
      queue.remove(id);
    } else if (pendingDelete.kind === "recipes") {
      // Several at once, from the phone's Pages view in Organize.
      const gone = new Set(pendingDelete.ids);
      setJobIds((current) => (current ?? []).filter((jid) => !gone.has(jid)));
      pendingDelete.ids.forEach((id) => queue.remove(id));
    } else if (pendingDelete.kind === "section") {
      projectMeta.deleteSection(pendingDelete.id);
    } else if (pendingDelete.side === "back") {
      projectMeta.setBackCover(undefined);
    } else if (pendingDelete.side === "dedication") {
      projectMeta.setDedication(undefined);
      projectMeta.setFrontMatter(undefined);
    } else {
      projectMeta.setCover(undefined);
    }
    setPendingDelete(null);
  }

  function confirmDeleteSectionRecipes() {
    if (!pendingDelete || pendingDelete.kind !== "section") return;
    const idsToRemove = new Set(pendingDelete.recipeIds);
    setJobIds((current) => (current ?? []).filter((jid) => !idsToRemove.has(jid)));
    pendingDelete.recipeIds.forEach((id) => queue.remove(id));
    projectMeta.deleteSection(pendingDelete.id);
    setPendingDelete(null);
  }

  const [mobileDrawer, setMobileDrawer] = useState<"template" | null>(null);

  // ── Get the print's work done before the click ───────────────────────────
  //
  // Safari shows its print dialog only after the whole deck is drawn AND every
  // image in it has loaded. The deck normally draws five pages, and a photo on
  // a page nobody has scrolled to was never fetched, so pressing Print kicked
  // off the full render plus a download of every remaining recipe photo, and
  // the dialog waited on all of it (the multi-second delay reported
  // 2026-10-01). Neither can move after the click — `print()` has to stay
  // inside it (see `printNow`) — so both move before it.

  // Fetch every recipe photo into the HTTP cache once the deck is up, so the
  // print decodes from cache instead of waiting on the network. Same
  // `no-referrer` as the card's own <img>, so hotlink-protected hosts answer
  // this request exactly as they will answer the card's.
  const printPhotoUrls = useMemo(
    () =>
      Array.from(
        new Set(
          (items ?? [])
            .map(bookImageOf)
            .filter((src): src is string => Boolean(src) && !src!.startsWith("data:")),
        ),
      ),
    [items, bookImageOf],
  );
  useEffect(() => {
    if (printPhotoUrls.length === 0) return;
    const warmed: HTMLImageElement[] = [];
    const idle = window.setTimeout(() => {
      for (const src of printPhotoUrls) {
        const img = new Image();
        img.referrerPolicy = "no-referrer";
        img.decoding = "async";
        img.src = src;
        warmed.push(img);
      }
    }, 1_500);
    return () => {
      window.clearTimeout(idle);
      warmed.forEach((img) => img.removeAttribute("src"));
    };
  }, [printPhotoUrls]);

  // Every photo in the deck starts loading the moment the whole deck is drawn.
  // Card photos are `loading="lazy"`, which is right for editing but means a
  // page just drawn for printing has photos that have not even been requested:
  // Safari then fetches and decodes them while building the print, and the
  // dialog waits. Switched in place, not by prop, so the dozens of cards on a
  // big deck don't re-render for it; `afterprint` redraws the window anyway.
  /**
   * Recipe cards: draw the whole deck once its layout has settled.
   *
   * The deck draws only the pages near the reader (DECK_WINDOW in PrintDeck),
   * so every card further away was drawn for the FIRST time at the moment of
   * printing, mid-click, and printed off a layout that had never once been on
   * the page. Printing a large set came out differently the first time than
   * the second, when those cards had been drawn once already. Drawing them all
   * in the background, a moment after the layout is ready, makes every print a
   * "second" print. The window exists for 60-recipe cookbooks being edited, so
   * cookbooks keep it, and so does an unusually large set of cards.
   */
  const [cardDeckDrawn, setCardDeckDrawn] = useState(false);
  const cardDeckDrawable = !cookbookMode && navItems.length <= FULL_CARD_DECK_MAX_PAGES;
  useEffect(() => {
    if (!cardDeckDrawable) {
      setCardDeckDrawn(false);
      return;
    }
    // Once drawn it stays drawn: a settings change re-measures behind the
    // double buffer, and unmounting the deck for it would only redo the work.
    if (!printLayoutReady || cardDeckDrawn) return;
    const timer = window.setTimeout(() => setCardDeckDrawn(true), 600);
    return () => window.clearTimeout(timer);
  }, [cardDeckDrawable, printLayoutReady, cardDeckDrawn]);

  function loadDeckPhotosNow() {
    document
      // The two-to-a-sheet pages (TwoUpPrintPages) are a second drawing of
      // the same cards, and they are what prints when they are on.
      .querySelectorAll<HTMLImageElement>('#recipe-page-deck img[loading="lazy"], .rp-twoup img[loading="lazy"]')
      .forEach((img) => {
        img.loading = "eager";
      });
  }
  useEffect(() => {
    if (renderAllPages) loadDeckPhotosNow();
  }, [renderAllPages]);

  // ── Show the spinner before the click, not with it ───────────────────────
  //
  // Safari freezes the page from `print()` until its dialog is up, and no
  // browser announces "the dialog is now open". The spinner `printNow` turns
  // on is set in the same task as `print()`, so it is never painted before the
  // freeze: the button looked untouched for the whole wait. The press itself
  // (pointerdown) lands a task before the click, with a frame in between, so
  // turning the spinner on there gets it on screen before the freeze, and it
  // stays up through it. `handlePrint` hands it straight to `printNow` in the
  // same task (React batches the off-then-on, so nothing flickers), or drops
  // it for a click that opens something else. The timer covers a press that
  // never became a click (dragged off the button).
  const printPressTimerRef = useRef<number | null>(null);
  function pressPrint(event: ReactPointerEvent) {
    if (event.button !== 0 || printBlocked) return;
    setPrintAwaitingBrowser(true);
    // Safari will not open the print dialog while any request is loading, and
    // a signed-in page has Firestore's idle stream open for up to a minute.
    // Closing it takes a few ms; doing it here, a task before the click, has it
    // closed by the time `print()` runs. See `pauseFirestoreForPrint`.
    pauseFirestoreForPrint();
    if (printPressTimerRef.current !== null) window.clearTimeout(printPressTimerRef.current);
    printPressTimerRef.current = window.setTimeout(() => {
      printPressTimerRef.current = null;
      if (printAttemptRef.current === null) setPrintAwaitingBrowser(false);
    }, 1_500);
  }
  function releasePrintPress() {
    // Reopens a task later; `printNow` closes it again in this same task if
    // the click prints, so only a click that opened something else reopens.
    resumeFirestoreAfterPrint();
    if (printPressTimerRef.current !== null) {
      window.clearTimeout(printPressTimerRef.current);
      printPressTimerRef.current = null;
    }
    if (printAttemptRef.current === null) setPrintAwaitingBrowser(false);
  }

  // Draw the whole deck when the pointer heads for Print, so the click itself
  // finds it already drawn (`flushSync` in `printNow` then has nothing to do).
  // Recipe cards only — a cookbook's Print opens the export screen instead.
  function warmPrint() {
    if (cookbookMode || printBlocked) return;
    setRenderAllPages(true);
  }
  function coolPrint() {
    // Not while a print is under way: `afterprint` and the watchdog own that.
    if (printRequestedRef.current) return;
    setRenderAllPages(false);
  }


  /**
   * Whether this account has seen the feedback dialog, read once per sign-in
   * so a person sees it once wherever they print (lib/postPrintDialog.ts). An
   * unreadable account counts as seen.
   */
  const feedbackSeenOnAccountRef = useRef<{ uid: string; seen: Promise<boolean> } | null>(null);
  /** Pro as of the latest render, for the dialog's timer to read (Pro can
      already print several recipes at once, so it isn't asked). */
  const hasProRef = useRef(false);
  useEffect(() => {
    const uid = cookPilotUser?.uid;
    if (!uid) {
      feedbackSeenOnAccountRef.current = null;
      return;
    }
    const seen = loadPostPrintDialogSeenOnAccount(uid).catch(() => true);
    feedbackSeenOnAccountRef.current = { uid, seen };
    void seen.then((onAccount) => {
      if (onAccount) markPostPrintDialogShownOnDevice();
      // Seen here while signed out, now signed in: carry it to the account
      // so their other devices know.
      else if (!shouldShowPostPrintDialog()) void markPostPrintDialogShown(uid);
    });
  }, [cookPilotUser?.uid]);

  /**
   * "Ready to print your next one?" (components/PrintDialogs.tsx): once per
   * person, after the first card print or download. Never after an import.
   * Not for Pro, who can already put several recipes in one print.
   */
  function offerFeedbackDialog(delayMs: number) {
    window.setTimeout(async () => {
      if (cookbookModeRef.current || hasProRef.current || !shouldShowPostPrintDialog()) return;
      const account = feedbackSeenOnAccountRef.current;
      if (account && (await account.seen)) return;
      // Another offer may have shown it while the account was read.
      if (cookbookModeRef.current || hasProRef.current || !shouldShowPostPrintDialog()) return;
      void markPostPrintDialogShown(account?.uid ?? null);
      setShowDonateDialog(true);
    }, delayMs);
  }

  function printNow() {
    printRequestedRef.current = true;
    // A cookbook has one way out, so only cards remember Print as the habit.
    if (!cookbookMode) choosePrintPrimary("print");
    // Name the exported PDF after what is in it. The browser seeds the
    // Save-as-PDF filename from document.title, so this is what turns the
    // deliverable from "Print preview · RecipePrinter.pdf" into "The Smith
    // Family Cookbook.pdf" or "Basil Pesto and Korean Beef Bowl.pdf".
    //
    // Cookbooks take the book's own title. Everything else is named from the
    // recipes being printed (see lib/printDocumentTitle): the alternative was
    // that every plain recipe anyone saved landed in Downloads under the same
    // generic name, which is exactly the folder our own /convert-recipe-to-pdf
    // page sends people to.
    const printTitle = cookbookMode
      ? projectMeta.meta.cover?.title?.trim() || null
      : printDocumentTitle(
          (items ?? []).filter((item) => item.recipe).map((item) => item.recipe?.title),
        );
    if (printTitle) {
      previousDocTitleRef.current = document.title;
      document.title = printTitle;
    }
    setPrintAwaitingBrowser(true);

    // ── `print()` stays inside the click ────────────────────────────────────
    //
    // Safari only opens the print sheet straight away from inside a click:
    // anywhere else it is "automatic printing", answered with its "trying to
    // print" alert. Nothing may be awaited between the click and `print()`.
    //
    // Only plain cards come through here (a cookbook exports server-side), so
    // rendering every page synchronously is a short stall, not a book.
    // `beforeprint` sets the same flag for the cook's own Ctrl+P; by then it is
    // already true and React bails out, so the work is done once either way.
    flushSync(() => setRenderAllPages(true));
    loadDeckPhotosNow();
    // Safari shows no print dialog while any request is loading (measured
    // 54s -> 0.15s with Firestore closed). Already closed if this came from a
    // pointer press; a keyboard press or a deferred print closes it here.
    pauseFirestoreForPrint();
    const report = {
      template,
      cardSize,
      showPhoto,
      doubleSided,
      twoPerSheet: twoPerSheet && twoPerSheetOffered,
      recipeCount: items?.filter((item) => item.recipe).length ?? 0,
      browserApp: currentBrowserApp(),
      printIsNative: printIsNative(),
    };
    let done = false;
    const attempt = runPrintAttempt({
      print: () => window.print(),
      onSpinnerOff: (summary) => {
        done = true;
        printAttemptRef.current = null;
        setPrintAwaitingBrowser(false);
        // No print dialog came, so no `afterprint` will put the page back.
        if (summary.afterprintMs === null) {
          printRequestedRef.current = false;
          setRenderAllPages(false);
          if (previousDocTitleRef.current !== null) {
            document.title = previousDocTitleRef.current;
            previousDocTitleRef.current = null;
          }
          resumeFirestoreAfterPrint();
        }
        // The Google app's stand-in for print() throws. Still inside the tap,
        // which is what lets the app open Safari, where the same cards lay out
        // and print from the first print of a new tab (lib/printHandoff).
        let handedToSafari = false;
        if (summary.endedBy === "threw" && isIOSPrinter() && items) {
          openInSafari(
            printHandoffUrl(
              packPrintHandoff(items, projectMeta.meta, handoffPhotosRef.current, handoffPassRef.current),
              window.location.origin,
            ),
          );
          handedToSafari = true;
        }
        track("print_attempt", { ...report, ...summary, handedToSafari });
      },
    });
    if (!done) printAttemptRef.current = attempt;
  }

  /**
   * Local photos ready to travel to Safari (see lib/printHandoff), kept current
   * ahead of time on iPhone browsers whose print is not their own: the link
   * has to open inside the tap, and reading a photo is not instant.
   */
  const handoffPhotosRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    if (!items || !isIOSPrinter() || printIsNative()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void prepareLocalPhotos(items, projectMeta.meta, handoffPhotosRef.current).then((photos) => {
        if (!cancelled) handoffPhotosRef.current = photos;
      });
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [items, projectMeta.meta]);

  /**
   * Say what a drag-delete took, and keep the way back.
   *
   * `useCallback` with no live dependencies on purpose: this is handed to the
   * inline editor, which folds it into the one `activeInlineEdit` object the
   * active card is memoized on. A fresh function every render would re-render
   * that card on every keystroke anywhere on the page.
   */
  const reportLinesDeleted = useCallback(
    ({ count, undo }: { count: number; undo: () => void }) => {
      // A bulk delete is the one edit on this page that can take a whole
      // section out at once, and it does not stop to ask, so the way back is
      // on the toast that reports it. The delete is an ordinary undo step. The
      // toast's Undo takes that step while it is still the latest, so Redo can
      // bring the lines back out; the editor's own restore covers the case
      // where something came after.
      const step = latestHistoryStep();
      showToast(`Deleted ${count} ${count === 1 ? "line" : "lines"}`, {
        label: "Undo",
        run: () => {
          if (step !== null && latestHistoryStep() === step) undoEdit();
          else undo();
        },
      });
    },
    [],
  );

  // Organize is now an in-page MODE (the rail expands to a full drag-drop
  // surface, center + right panels collapse), not a modal. Entering it never
  // computes or applies a suggestion — the user's live sections are the truth.
  //
  // Entering/leaving plays a FLIP WHILE the panel expands: the shell's columns
  // animate (CSS transition, so the rail visibly grows to the right), and every
  // frame each recipe tile is re-projected from its old page-list position
  // toward wherever it currently lays out — so the tiles slide and resize into
  // their new grid cells in step with the expansion, a rearrange rather than a
  // fade. Chrome that exists in only one mode (the organizer header, add-recipe
  // cards) fades in behind the moving tiles.
  const ORGANIZE_FLIP_MS = 460;
  // The in-flight FLIP (its rAF id + a finalizer that clears the tiles' inline
  // transforms), so a rapid re-toggle can cancel and clean up before restarting.
  const organizeFlipRef = useRef<{ raf: number; finalize: () => void } | null>(null);

  useEffect(
    () => () => {
      organizeTimers.current.forEach((id) => window.clearTimeout(id));
      organizeFlipRef.current?.finalize();
    },
    [],
  );

  function clearOrganizeTimers() {
    organizeTimers.current.forEach((id) => window.clearTimeout(id));
    organizeTimers.current = [];
  }

  function organizeReducedMotion() {
    return (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function runOrganizeFlip(mutate: () => void) {
    const shell = railScrollRef.current?.closest(".recipe-print-shell") as HTMLElement | null;
    if (!shell || organizeReducedMotion() || typeof document === "undefined") {
      mutate();
      return;
    }
    // Cancel + clean up any FLIP still running before measuring the "before".
    organizeFlipRef.current?.finalize();

    const parseCols = () =>
      window
        .getComputedStyle(shell)
        .gridTemplateColumns.split(" ")
        .map((v) => parseFloat(v));
    // Whether we can drive the 3-column expansion (desktop grid layout only).
    const fromCols = parseCols();
    const canAnimateWidth = fromCols.length === 3 && fromCols.every((v) => !Number.isNaN(v));

    const selector = "[data-organize-flip]";
    const firstRects = new Map<string, DOMRect>();
    shell.querySelectorAll<HTMLElement>(selector).forEach((node) => {
      firstRects.set(node.dataset.organizeFlip!, node.getBoundingClientRect());
    });

    // Apply the layout change (grid vs list, plus the --organize-wide end state).
    flushSync(() => {
      setOrganizeAnimating(true);
      mutate();
    });

    // Read the target column widths, then pin the columns back to their start so
    // the panel can be widened frame by frame instead of snapping. Done with the
    // shell's own transition suppressed so neither read nor pin animates.
    let toCols: number[] = [];
    const prevShellTransition = shell.style.transition;
    if (canAnimateWidth) {
      shell.style.transition = "none";
      shell.style.gridTemplateColumns = "";
      toCols = parseCols();
      shell.style.gridTemplateColumns = fromCols.map((v) => `${v}px`).join(" ");
      // Commit the pinned start width before the first frame paints.
      void shell.offsetWidth;
    }

    const nodes = Array.from(shell.querySelectorAll<HTMLElement>(selector))
      .map((el) => ({ el, prev: firstRects.get(el.dataset.organizeFlip!) }))
      .filter(
        (n): n is { el: HTMLElement; prev: DOMRect } =>
          Boolean(n.prev) && n.prev!.width > 0 && n.prev!.height > 0,
      );

    const widthOk = canAnimateWidth && toCols.length === 3 && toCols.every((v) => !Number.isNaN(v));
    if (nodes.length === 0 && !widthOk) {
      shell.style.gridTemplateColumns = "";
      shell.style.transition = prevShellTransition;
      setOrganizeAnimating(false);
      return;
    }

    // Suppress the tiles' own transform transition so our per-frame writes land
    // immediately instead of lagging behind.
    nodes.forEach((n) => {
      n.el.style.transition = "none";
    });

    const finalize = () => {
      if (organizeFlipRef.current) window.cancelAnimationFrame(organizeFlipRef.current.raf);
      // Hand the columns back to CSS (the --organize-wide / base class value).
      shell.style.gridTemplateColumns = "";
      shell.style.transition = prevShellTransition;
      nodes.forEach((n) => {
        n.el.style.transform = "";
        n.el.style.transformOrigin = "";
        n.el.style.transition = "";
      });
      organizeFlipRef.current = null;
      setOrganizeAnimating(false);
    };

    const start = performance.now();

    const frame = (nowTs: number) => {
      // One eased progress shared by the width expansion and the tile FLIP.
      const e = organizeFlipProgress(nowTs, start, ORGANIZE_FLIP_MS);
      // Widen (or narrow) the panel columns for this frame.
      if (widthOk) {
        shell.style.gridTemplateColumns = fromCols
          .map((from, i) => `${from + (toCols[i] - from) * e}px`)
          .join(" ");
      }
      // Clear transforms first so getBoundingClientRect reads each tile's true
      // laid-out position at the current (this-frame) width.
      nodes.forEach((n) => {
        n.el.style.transform = "";
      });
      const nowRects = nodes.map((n) => n.el.getBoundingClientRect());
      nodes.forEach((n, i) => {
        const now = nowRects[i];
        if (now.width === 0 || now.height === 0) return;
        // Rendered = lerp(old, live, e): exactly the old spot at t=0, the final
        // cell at t=1, tracking the expanding layout in between.
        const tx = (1 - e) * (n.prev.left - now.left);
        const ty = (1 - e) * (n.prev.top - now.top);
        const sx = e + (1 - e) * (n.prev.width / now.width);
        const sy = e + (1 - e) * (n.prev.height / now.height);
        n.el.style.transformOrigin = "top left";
        n.el.style.transform = `translate(${tx}px, ${ty}px) scale(${sx}, ${sy})`;
      });
      if (e < 1) {
        organizeFlipRef.current = { raf: window.requestAnimationFrame(frame), finalize };
      } else {
        finalize();
      }
    };

    organizeFlipRef.current = { raf: window.requestAnimationFrame(frame), finalize };
  }

  function enterOrganizeMode() {
    if (organizeMode) return;
    track("relayout_started", {});
    clearOrganizeTimers();
    runOrganizeFlip(() => {
      setOrganizeMode(true);
      setOrganizeWide(true);
    });
  }

  function exitOrganizeMode() {
    clearOrganizeTimers();
    runOrganizeFlip(() => {
      setOrganizeMode(false);
      setOrganizeWide(false);
    });
  }

  function recipeTitleForId(itemId: string) {
    const item = items?.find((entry) => entry.id === itemId);
    return (item?.recipe?.title || item?.title || "").trim();
  }

  // Sorting is a real reorder, not a view: the organizer shows the book, so A–Z
  // has to move the pages themselves — otherwise the tiles and the printed
  // order would disagree. Each section sorts within itself; section order is
  // the cook's own.
  function applyRailSort(mode: RailSortMode) {
    if (mode === railSortMode) return;
    if (mode === "title") {
      setCustomOrderUndo(structuredClone(projectMeta.meta.sections));
      projectMeta.setSectionStructure(
        sortSectionsByTitle(projectMeta.meta.sections, recipeTitleForId),
      );
      projectMeta.setRailSortMode("title");
      track("cookbook_sorted", { mode: "title" });
      return;
    }
    if (customOrderUndo) projectMeta.setSectionStructure(customOrderUndo);
    setCustomOrderUndo(null);
    projectMeta.setRailSortMode("custom");
    track("cookbook_sorted", { mode: "custom" });
  }

  /**
   * A–Z is a standing choice, not a one-off action.
   *
   * It used to sort once and stop, so every recipe added afterwards landed at
   * the end of its section and every retitled one stayed where it was — the
   * book quietly stopped being alphabetical while the control still read "A–Z",
   * and the only fix was to open the organizer and pick the same sort again.
   *
   * So while the mode is on, re-apply it whenever the recipes or their titles
   * change. Committing only a CHANGED order is what keeps this from looping:
   * `setSectionStructure` writes a new array every time, which would re-run
   * this effect forever if an already-sorted book still counted as a change.
   *
   * Dragging a recipe still ends it — `markCustomOrder` puts the mode back to
   * custom, and this stops running.
   */
  useEffect(() => {
    if (railSortMode !== "title") return;
    const sorted = sortSectionsByTitle(projectMeta.meta.sections, recipeTitleForId);
    if (!sectionOrderChanged(projectMeta.meta.sections, sorted)) return;
    // Follows from the edit that moved or renamed a recipe, and undoes with it.
    asDerived(() => projectMeta.setSectionStructure(sorted));
    // `recipeTitleForId` reads `items`, so that is the dependency that carries
    // a rename; it is redeclared each render and cannot be one itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [railSortMode, projectMeta.meta.sections, items]);

  // A recipe placed by hand IS the custom order — so the moment the cook drags
  // one (or moves one from the tile menu), the sort goes back to reading
  // "Custom order" and the pre-sort snapshot is spent. Leaving it on "A–Z"
  // would promise an order the book no longer has.
  function markCustomOrder() {
    if (railSortMode === "custom" && !customOrderUndo) return;
    projectMeta.setRailSortMode("custom");
    setCustomOrderUndo(null);
  }

  // The tile menu's "Move to" — the same commit a drag makes, for cooks who
  // would rather pick a section than drag across a long book. Moved recipes
  // land at the end of the receiving section, in book order.
  function moveRecipesToSection(ids: string[], sectionId: string) {
    if (ids.length === 0) return;
    markCustomOrder();
    const moving = new Set(ids);
    projectMeta.moveItems(
      ids,
      sectionId,
      itemIdsForSection(sectionId).filter((itemId) => !moving.has(itemId)).length,
    );
    track("cookbook_recipes_moved_to_section", { count: ids.length, via: "tile_menu" });
  }

  /** Out of their chapter, into the recipes in no chapter: the book's group
      with no name, or a new one at the end when every recipe is in a
      chapter. */
  function removeRecipesFromChapter(ids: string[]) {
    const target = sections.find((section) => !section.title?.trim())?.id ?? projectMeta.addSection();
    moveRecipesToSection(ids, target);
  }

  /** What this page has set up on screen, as the layout half of a project's
      settings. The device shelf reads its stored equivalent instead — see
      `PrintLayoutSettings`. */
  function currentLayoutSettings(): PrintLayoutSettings {
    return {
      cardSize,
      template,
      doubleSided,
      showPhoto,
      showSourceUrl,
      showDescription,
      showCutLines,
      fontScale,
      photoScale,
      themeLooks,
    };
  }

  function currentProject(idOverride?: string): PrintProject | null {
    if (!cookPilotUser || !items) return null;
    const projectId = idOverride ?? savedProjectIdRef.current ?? cookbookProjectId ?? accountProjectId;
    // A cookbook is kept even before its first recipe (lib/printAutosave).
    if (!hasSomethingToSave({ itemCount: items.length, cookbook: cookbookMode })) return null;
    // Cover, front matter, kind and the book's own settings all come from the
    // working copy's metadata, and a book set aside still counts as a book on
    // the way through — see `projectContentFromMeta`, which the device shelf
    // and the PDF export read too.
    const fromMeta = projectContentFromMeta(projectMeta.meta, currentLayoutSettings());
    // A name the cook typed outranks any we would derive — the same first rule
    // `projectDisplayTitle` applies to the device shelf. Without this the
    // rename lived only in session metadata: the library went on showing the
    // cover's title, and reopening the project dropped the new name entirely.
    // Past that first rule the two chains differ: the shelf appends "+ N more"
    // and ends in a plain label, an account save takes the first recipe's title
    // as it is and ends in a dated one.
    const defaultTitle =
      projectMeta.meta.projectTitle?.trim() ||
      fromMeta.cover?.title ||
      items.find((item) => item.recipe)?.recipe?.title ||
      `Recipe cards — ${new Date().toLocaleDateString()}`;
    return assemblePrintProject({
      ...fromMeta,
      // projectMeta owns the working copy's identity. It can intentionally
      // differ from the URL after a saved cookbook is converted to cards.
      // The override wins: when leaving files this content back over an
      // earlier project, the account copy has to go to that same document or
      // the library gains the duplicate the shelf just avoided.
      id: projectId,
      ownerUid: cookPilotUser.uid,
      title: defaultTitle,
      sections,
      revision: projectRevisionRef.current,
    });
  }

  /**
   * Walking away from the sign-in dialog cancels the save that opened it.
   *
   * `handleSaveProject` arms `saveAfterLoginRef` before showing the dialog, and
   * nothing disarmed it: someone who closed the dialog without making an
   * account left the intent live, so the next sign-in — for anything, any time
   * later — silently wrote that project to the account they had just declined
   * to create it for.
   */
  function cancelSaveAfterLogin() {
    saveAfterLoginRef.current = false;
    forgetSaveIntent();
    // A Buy & download waiting on this sign-in goes with it: closing sign-in
    // is not agreeing to be sent to checkout the next time they sign in.
    forgetCookbookPurchaseAfterSignIn();
  }

  /** `projectIdOverride` points this save at a specific document — used when
      leaving files the content back over the project it already was. */
  async function handleSaveProject(projectIdOverride?: string) {
    if (!cookPilotUser) {
      // Written down, not just remembered. On a phone the next thing that
      // happens is `signInWithRedirect` taking the page away — see
      // `lib/saveIntent`, which is what makes the press survive that.
      saveAfterLoginRef.current = true;
      rememberSaveIntent(cookbookProjectId);
      setCookPilotLoginReason("save");
      setShowCookPilotLogin(true);
      return;
    }
    if (!projectAttachChecked) {
      /**
       * Signed in, but we do not yet know whether this account already holds
       * this project — the reattach read is still out.
       *
       * Saving into that gap sends the write down the ADOPTION path, because
       * not having a save identity is what chooses that path, and adoption
       * replaces the destination rather than writing against its revision. It
       * refuses a document it has never written, so the cook gets "Newer
       * version found" about their own book, a second after opening it, for no
       * reason but our timing. Waiting a round trip turns the same press into
       * an ordinary save against a known revision.
       *
       * The press is not dropped: `saveAfterLoginRef` is the existing "a save
       * is waiting for the account to be ready" flag, and the effect that
       * consumes it already waits on exactly this. The status says so, so the
       * button is never a press that appears to do nothing.
       */
      saveAfterLoginRef.current = true;
      setSaveStatus("saving");
      return;
    }
    // Assembled BEFORE the in-flight check, so a save that has to wait waits
    // holding the book it was asked to write. The workspace it came from is
    // carried with it for the same reason — see `PendingSave`.
    //
    // `projectIdOverride` rides along inside the assembled document (it is the
    // `id` the project was built with), so there is no longer a second thing to
    // remember to queue beside the intention: a save aimed at a specific
    // document cannot lose its aim on the way to being replayed.
    const pending = currentPendingSave(projectIdOverride);
    if (!pending) {
      // Nothing to write — an empty workspace, or no account. Whatever the
      // autosave loop marked as attempted was therefore never attempted at all,
      // and must not be treated as a change that has had its turn (see
      // `lastAttemptedFingerprintRef`), or this edit is never offered again.
      lastAttemptedFingerprintRef.current = null;
      return;
    }
    if (saveInFlightRef.current) {
      // Newest wins: the queue holds one save because only the latest state is
      // worth writing, and each snapshot already contains everything before it.
      queuedSaveRef.current = pending;
      return;
    }
    await writeProject(pending);
  }

  /** The workspace as a document to write, or null when there is nothing to
      write — no account, or nothing on the desk. */
  function currentPendingSave(projectIdOverride?: string): PendingSave | null {
    const project = currentProject(projectIdOverride);
    if (!project) return null;
    return {
      project,
      items,
      meta: projectMeta.meta,
      layout: currentLayoutSettings(),
      overwriteApproved: adoptionOverwriteApprovedRef.current,
    };
  }

  /**
   * Writes one assembled document — the body lives in `lib/printSaveWrite`, which
   * has the latch, the generation and the deadline and is tested on its own.
   * What stays here is only what belongs to this component: the refs it shares
   * with the rest of the save path, and the setters and I/O the write reports
   * through. Built when a write starts and reused for a queued replay, which is
   * what the closure this replaced did.
   */
  /** `project_size_warning` is said once per page load. */
  const projectSizeWarnedRef = useRef(false);
  async function writeProject(pending: PendingSave) {
    await runSaveWrite(pending, {
      refs: {
        saveInFlight: saveInFlightRef,
        saveGeneration: saveGenerationRef,
        queuedSave: queuedSaveRef,
        projectRevision: projectRevisionRef,
        savedProjectId: savedProjectIdRef,
        lastSavedCookbookMode: lastSavedCookbookModeRef,
        lastSavedFingerprint: lastSavedFingerprintRef,
        quietFirstSave: quietFirstSaveRef,
      },
      materializePhotos: materializeProjectPhotos,
      saveProject: savePrintProject,
      adoptProject: adoptAnonymousProject,
      isConflictError: (error) => error instanceof PrintProjectConflictError,
      adoptionFailed: () => readAdoptionManifest()?.status === "failed",
      setSaveStatus: (status) => {
        setSaveStatus(status);
        if (status === "saved") setLastSavedAt(Date.now());
      },
      setSavedProjectId,
      showToast,
      adoptUploadedPhotos: (uploaded) => queue.adoptUploadedPhotos(uploaded),
      adoptUploadedMetaPhotos: (uploaded) => projectMeta.adoptUploadedPhotoUrls(uploaded),
      metaProjectId: () => projectMeta.meta.projectId,
      setMetaProjectId: (id) => projectMeta.setProjectId(id),
      reportSaveFailure: (failure) => track("project_save_failed", failure),
      reportProjectSize: ({ bytes, recipeCount }) => {
        if (projectSizeWarnedRef.current || bytes < PROJECT_SIZE_WARNING_BYTES) return;
        projectSizeWarnedRef.current = true;
        track("project_size_warning", { recipeCount, kb: Math.round(bytes / 1024), cookbook: Boolean(cookbookMode) });
      },
    });
  }

  /**
   * Going home: navigate, and let the homepage put this project away.
   *
   * This page does not clear itself on the way out, on purpose. `router.push`
   * returns straight away, but Next keeps THIS page on screen until "/" has
   * loaded, so anything cleared here re-renders /print as an emptied workspace
   * for the whole wait. That flash is what the cook sees as the recipes being
   * deleted. It survived two fixes: a "Going home…" loading state (81567ff),
   * which covered the flash with a wait, and a `setTimeout(0)` (b663159),
   * which still fires long before the navigation lands.
   *
   * The homepage already does the filing on arrival (see the release effect
   * in components/PrinterWorkspace.tsx): it files a printable project to the
   * device shelf and only then clears the queue and meta. That runs after /print
   * has unmounted, and `useQueue`/`useProjectMeta` flush their pending writes
   * on unmount, so it reads exactly what was on screen.
   *
   * What the homepage can't do is the ACCOUNT save, because it is kept free of
   * Firebase. So that one is fired here, only when the cook asked for this mode
   * to be kept (`autosaveEnabledForCurrentMode`: saved at least once), and not
   * awaited. It targets the project's own id, the same document autosave has
   * been writing, and a client navigation doesn't cancel the request.
   */
  /** Re-entrancy guard: one click on the logo should navigate once. */
  const leavingHomeRef = useRef(false);

  /**
   * Home, on the far side of any dialog's history bookkeeping.
   *
   * A dialog closing in the same breath as a navigation used to eat the
   * navigation outright — see `navigateAfterOverlayHistory`, which is where the
   * whole mechanism is written down.
   */
  function goHome() {
    navigateAfterOverlayHistory(() => router.push("/"));
  }

  /**
   * "Change recipe" (a recipe card's toolbar, and the "Ready to print your
   * next one?" dialog). Opens the same Add dialog as Add more, and the recipe
   * the cook brings in takes that recipe's place (the one on screen, unless
   * the toolbar names one): same deck, same theme and size. See `swapRecipe`.
   */
  function printDifferentRecipe(recipeId?: string) {
    track("print_different_recipe_clicked", { recipeCount });
    swapRecipe(recipeId);
  }

  /**
   * Leaving never asks. There used to be a "Keep this project?" confirm here for
   * a signed-out cook; it is gone on purpose. It showed for a lone recipe (a
   * quick print, which is not a project) and could show for signed-in cooks whose
   * auth had not resolved yet, and neither is a moment to interrupt someone leaving.
   */
  function handleNavigateHome() {
    if (leavingHomeRef.current) return;
    leavingHomeRef.current = true;

    const printable = queue.items.some((item) => item.status === "ready" && item.recipe);
    goHome();
    if (!printable || !autosaveEnabledForCurrentMode) return;
    const worthSaving = shouldSaveOnLeave(
      {
        saveInFlight: saveInFlightRef.current,
        saveQueued: queuedSaveRef.current !== null,
        lastSavedFingerprint: lastSavedFingerprintRef.current,
      },
      () => printProjectFingerprint(items, projectMeta.meta, currentLayoutSettings()),
    );
    if (worthSaving) void handleSaveProject();
  }

  // Best-effort push to Firestore when the tab is being hidden/closed, so a
  // signed-in edit still inside the 1.5s autosave debounce isn't left only in
  // the local recovery mirror until the next visit. The durable localStorage
  // mirror (lib/queue, lib/project) is the real safety net; this just narrows
  // the window where the *cloud* copy is a beat behind. Republished each commit
  // via an effect (not during render, mirroring handlePrintRef below) so it
  // closes over the current book. It must never trigger the sign-in modal on the
  // way out, and must not save when nothing changed — otherwise every tab close
  // would write and could bump the revision other tabs are editing against.
  useEffect(() => {
    flushOnHideRef.current = () => {
      const worthFlushing = shouldFlushOnHide(
        {
          autosaveEnabledForCurrentMode,
          projectAttachChecked,
          itemCount: items?.length ?? 0,
          cookbook: cookbookMode,
          saveInFlight: saveInFlightRef.current,
          saveQueued: queuedSaveRef.current !== null,
          lastSavedFingerprint: lastSavedFingerprintRef.current,
        },
        () => printProjectFingerprint(items, projectMeta.meta, currentLayoutSettings()),
      );
      if (worthFlushing) void handleSaveProject();
    };
  });

  /**
   * Which document a save conflict is actually about.
   *
   * `savedProjectId` is the obvious answer and is null for half of them: a
   * conflict raised while ADOPTING is raised precisely because this working
   * copy has no save identity yet. Reading only that state left both of the
   * cook's choices doing nothing — "load that version" fell through to the
   * overwrite it was meant to decline, and the overwrite returned early — so
   * the one prompt the app shows about losing work answered neither way.
   *
   * The working copy's own id is the destination adoption was writing to, which
   * makes it the document under discussion.
   */
  const conflictProjectId = savedProjectId ?? cookbookProjectId;

  /**
   * Conflict recovery. Two tabs on one project, or a toggle in one while the
   * other saves, and the second write finds a revision it didn't expect.
   *
   * "Save as a copy" used to be the fallback here, and on a PURCHASED cookbook
   * that was a way to lose what you paid for: the entitlement hangs off the
   * project id, so a copy under a fresh id is a locked book, and the paid one
   * is left behind under a name the cook is no longer looking at. A purchase
   * is never worth forking around, so a paid book overwrites instead —
   * re-reading the remote revision first, since retrying with the stale one
   * conflicts again forever.
   */
  async function resolveConflictByOverwriting() {
    if (!cookPilotUser || !conflictProjectId) return;
    setSaveStatus("saving");
    try {
      // The remote revision is the only thing this needs; overwriting replaces
      // the content wholesale, so fetching it first would be a megabyte read
      // whose result is discarded a line later.
      const remote = await loadPrintProjectHead(cookPilotUser.uid, conflictProjectId);
      projectRevisionRef.current = Number(remote?.revision ?? 0);
      rememberWorkingBase(conflictProjectId, projectRevisionRef.current);
      lastAttemptedFingerprintRef.current = null;
      // A conflict raised by ADOPTION leaves no save identity to advance — not
      // having one is what sent the save down that path — so the retry goes
      // back through adoption and needs the cook's answer carried with it.
      // Without this it would meet the same refusal and the choice they just
      // made would do nothing at all.
      adoptionOverwriteApprovedRef.current = true;
      await handleSaveProject();
    } catch (error) {
      console.warn("RecipePrinter: could not resolve the save conflict", error);
      setSaveStatus("error");
    } finally {
      adoptionOverwriteApprovedRef.current = false;
    }
  }

  function handleRetrySave() {
    if (saveStatus !== "conflict") {
      void handleSaveProject();
      return;
    }
    // Never forked, cookbook or recipe cards.
    //
    // The fallback here used to be "save your current edits as a copy", which
    // mints a fresh project id: a second project in the library holding the
    // same recipes. Cookbooks stopped doing that first (a paid book could leave
    // its unlocked original behind under a name nobody was looking at); recipe
    // cards kept it, and it is how a reopened, reloaded set of cards turned up
    // twice in the library. A conflict here is almost always this same cook's
    // own earlier save landing late (a reload, a second tab), so the two honest
    // choices are the same for both kinds: load that version, or overwrite it
    // with the edits in front of you.
    const loadNewer = window.confirm(
      `${
        cookbookMode ? "This cookbook" : "This project"
      } was updated in another tab. Choose OK to load that version, or Cancel to keep the edits in front of you and overwrite it.`,
    );
    if (loadNewer && conflictProjectId) {
      window.location.assign(`/print?project=${encodeURIComponent(conflictProjectId)}`);
      return;
    }
    void resolveConflictByOverwriting();
  }

  /**
   * The save that was waiting on an account, once there is one — and once we
   * know what that account already holds. Also the save that was waiting only
   * on the second half of that, pressed while the reattach read was still out
   * (see `handleSaveProject`).
   *
   * This used to fire the save straight off the uid changing, and it is
   * declared above the reattach effect, so it ran while `savedProjectIdRef` was
   * still null on a book the account had saved all along. That sends the save
   * down the adoption path, which replaces the destination document rather than
   * writing against its revision: the one moment in the product where somebody
   * is signing in specifically to keep their work was also the one that wrote
   * over the copy they were signing in to reach.
   *
   * `projectAttachChecked` is the existing answer to "has this working copy
   * been matched to its saved document yet", and waiting on it turns the
   * first-save-after-login into an ordinary save against a known revision.
   * Signed out the reattach effect leaves it unset rather than claiming a check
   * it never made, so the `true` this waits for is always an answer about the
   * account that has just arrived.
   *
   * A `?project=` URL is the one case this does not cover: identity there
   * belongs to the loader above, which sets the flag before it has finished.
   * The refusal in `adoptAnonymousProject` is what catches that one, and it
   * surfaces as the conflict prompt rather than as a silent replacement.
   */
  useEffect(() => {
    if (!cookPilotUser || !projectAttachChecked) return;
    /**
     * And there must be something to save.
     *
     * After a sign-in REDIRECT this runs on a freshly loaded page, where the
     * account arrives well before the recipes do — the queue hydrates from
     * storage, and `jobIds` is projected from it. Firing the save into that
     * gap meant `currentProject()` answered null, the save returned having
     * written nothing, and the promise was spent: the one path where the whole
     * mechanism exists was the one where it reliably did nothing. So wait for
     * the book, the same way the autosave loop does.
     */
    if (projectLoading || !items || !hasSomethingToSave({ itemCount: items.length, cookbook: cookbookMode })) return;
    // And the working copy must know which project it IS. `cookbookProjectId`
    // falls back to a freshly minted id until the metadata has hydrated, and
    // the check below clears an intent recorded against a different project —
    // so reading it a beat early would not merely miss the save, it would throw
    // the promise away. Both routes into this effect already imply hydration;
    // saying so is cheaper than depending on that staying true.
    if (!projectMeta.hydrated) return;
    // Both halves of the same promise, spent together. `takeSaveIntent` is
    // one-shot and is also how a save survives the page being destroyed by a
    // sign-in redirect; the ref covers the popup path and a browser that
    // cannot store anything.
    const asked = takeSaveIntent(cookbookProjectId);
    if (!saveAfterLoginRef.current && !asked) return;
    saveAfterLoginRef.current = false;
    forgetSaveIntent();
    void handleSaveProject();
    // The uid, not the User object — Firebase replaces that object on every
    // token refresh, and this should fire on signing in, not hourly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookPilotUser?.uid, projectAttachChecked, projectLoading, items, projectMeta.hydrated]);

  // Resumes checkout once an account exists, for a cook who chose a Pro plan
  // and was then sent through a phone's sign-in redirect — which reloads the
  // page and would otherwise lose the plan they already chose inside
  // `ProUpgradeDialog`. A same-tab sign-in (popup, email code, password) runs
  // this too, in the same tick as the dialog's own `onChoose`, because the
  // intent is still stored. `useProPurchase` drops the second request while
  // the first checkout is open; that guard is what keeps this to one checkout.
  // No project to wait on here, unlike the save intent above — just an
  // account.
  useEffect(() => {
    if (!cookPilotUser) return;
    const intent = takeProUpgradeIntent();
    if (!intent) return;
    // `intent.trigger` is passed explicitly rather than left to read
    // `proUpgradeTrigger` state: `setProUpgradeTrigger` below wouldn't be
    // reflected until the next render, and `continueProCheckout` needs the
    // right answer in THIS call, synchronously, to decide whether to resume
    // a print afterward.
    setProUpgradeTrigger(intent.trigger);
    continueProCheckout(intent.cycle, intent.trigger);
    // The uid, not the User object — see the save-intent effect above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookPilotUser?.uid]);

  const {
    linkAccountCustomer,
    revenueCatUserId,
    customerInfo,
    customerInfoStatus,
    customerInfoLastVerifiedAtMs,
    setCustomerInfo,
    markCustomerInfoVerified,
    selectedPremiumTemplate,
  } = usePremiumTemplatePurchase({
    items,
    cookPilotUser,
    cookPilotAuthReady,
    template,
    readWhenEmpty: Boolean(projectMeta.meta.cookbookMode),
  });

  // The live RevenueCat read whenever it succeeded — even confirming
  // "nothing owned" — or, only when that live check itself failed, a
  // bounded fallback built from the last server-verified Firestore mirror.
  // Every entitlement predicate downstream (via `computeProLocks`) reads
  // this instead of the raw `customerInfo`, so an already-verified paying
  // user isn't randomly locked out by a momentary RevenueCat/network outage
  // — and a mirror that's actually past its real expiration still fails
  // locked, recomputed against the current clock on every render. See
  // lib/proAccessFallback.ts.
  // A subscriber's deck handed over from the Google app (lib/printHandoff)
  // arrives in a Safari tab with no account and no RevenueCat identity. The
  // print pass it carries, once our server vouches for it, is their Pro here.
  const [arrivalPass, setArrivalPass] = useState<CustomerInfo | null>(null);
  const [arrivalPassPending, setArrivalPassPending] = useState(
    () => ARRIVED_BY_HANDOFF && arrivedPrintPass() !== null,
  );
  useEffect(() => {
    const pass = ARRIVED_BY_HANDOFF ? arrivedPrintPass() : null;
    if (!pass) return;
    void verifyPrintPass(pass).then((verified) => {
      setArrivalPass(verified);
      setArrivalPassPending(false);
    });
  }, []);
  const effectiveCustomerInfo = useMemo(() => {
    const resolved = resolveEffectiveCustomerInfo({
      liveCustomerInfo: customerInfo,
      liveStatus: customerInfoStatus,
      liveLastVerifiedAtMs: customerInfoLastVerifiedAtMs,
      mirroredEntitlements,
      mirrorSyncedAtMs,
      nowMs: Date.now(),
    });
    if (!arrivalPass) return resolved;
    return { ...resolved, customerInfo: withPrintPass(resolved.customerInfo, arrivalPass, Date.now()) };
  }, [
    customerInfo,
    customerInfoStatus,
    customerInfoLastVerifiedAtMs,
    mirroredEntitlements,
    mirrorSyncedAtMs,
    arrivalPass,
  ]);
  hasProRef.current = hasProEntitlement(effectiveCustomerInfo.customerInfo);

  /**
   * A subscriber's print pass, fetched ahead of the tap for the same
   * reason as the photos, and renewed well inside its 30-minute life.
   */
  const handoffPassRef = useRef<string | null>(null);
  const handoffHasPaid = Object.keys(effectiveCustomerInfo.customerInfo?.entitlements.active ?? {}).length > 0;
  useEffect(() => {
    if (!handoffHasPaid || !isIOSPrinter() || printIsNative()) {
      handoffPassRef.current = null;
      return;
    }
    let cancelled = false;
    const renew = () =>
      void requestPrintPass(revenueCatUserId).then((pass) => {
        if (!cancelled) handoffPassRef.current = pass;
      });
    renew();
    const timer = window.setInterval(renew, 20 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [cookPilotUser, revenueCatUserId, handoffHasPaid]);

  const hasProBrandless = hasProEntitlement(effectiveCustomerInfo.customerInfo);
  // The moment this page knows the cook is Pro (a purchase just finished, or
  // their entitlement loaded), the free-import count stops applying: clear it
  // so no banner, ring or paywall goes on treating them as out of imports.
  useEffect(() => {
    if (hasProBrandless) markImportsUnlimited();
    // The purchase SDK has answered, and the answer is "not Pro": the one
    // place that can switch "unlimited" back off (an expired subscription).
    else if (customerInfoStatus === "ok") clearImportsUnlimited();
  }, [hasProBrandless, customerInfoStatus]);
  useEffect(() => {
    setBrandHidden(hasProBrandless);
  }, [hasProBrandless]);
  const pickTemplate = useFreeThemeOnOpen({
    template,
    setTemplate,
    status: customerInfoStatus,
    unlocked: hasTemplateOrProEntitlement(effectiveCustomerInfo.customerInfo, template),
    cookbookMode,
  });

  /*
   * Undo and redo (lib/editHistory). One history across the book's meta, the
   * recipes, the print job and the print settings, because a single edit
   * often touches several: undoing half of one would leave a book that never
   * existed. Recording waits until the project has finished arriving (loaded,
   * any cookbook build done), and starting again resets it. Reattaching to a
   * saved document doesn't gate it: that changes the save identity, not the
   * book, and signing in mid-edit shouldn't throw the history away.
   */
  const jobIdsRef = useRef(jobIds);
  jobIdsRef.current = jobIds;
  const historySettings = useMemo(
    () => ({ cardSize, template, doubleSided, showCutLines, showPhoto, showSourceUrl, showDescription, fontScale }),
    [cardSize, template, doubleSided, showCutLines, showPhoto, showSourceUrl, showDescription, fontScale],
  );
  const historySettingsRef = useRef(historySettings);
  historySettingsRef.current = historySettings;
  const editHistory = useEditHistory({
    ready:
      projectMeta.hydrated &&
      queue.hydrated &&
      jobIds !== null &&
      !projectLoading &&
      !bookHiddenUntilBuilt &&
      !cookbookBuilding,
    job: jobIds,
    settings: historySettings,
    adapters: {
      meta: { read: projectMeta.getMeta, write: (next) => projectMeta.restoreMeta(next as ProjectMeta) },
      queue: { read: queue.getItems, write: (next) => queue.restoreItems(next as QueueItem[]) },
      job: { read: () => jobIdsRef.current ?? [], write: (next) => setJobIds(next as string[]) },
      settings: {
        read: () => historySettingsRef.current,
        write: (value) => {
          const next = value as typeof historySettings;
          const current = historySettingsRef.current;
          if (next.cardSize !== current.cardSize) setCardSize(next.cardSize);
          // Through the picker's own setter, so a theme put back by undo
          // counts as chosen (see useFreeThemeOnOpen).
          if (next.template !== current.template) pickTemplate(next.template);
          if (next.doubleSided !== current.doubleSided) setDoubleSided(next.doubleSided);
          if (next.showCutLines !== current.showCutLines) setShowCutLines(next.showCutLines);
          if (next.showPhoto !== current.showPhoto) setShowPhoto(next.showPhoto);
          if (next.showSourceUrl !== current.showSourceUrl) setShowSourceUrl(next.showSourceUrl);
          if (next.showDescription !== current.showDescription) setShowDescription(next.showDescription);
          if (next.fontScale !== current.fontScale) setFontScale(next.fontScale);
        },
      },
    },
  });
  const historyControls = (size: "header" | "compact") => (
    <HistoryControls
      canUndo={editHistory.canUndo}
      canRedo={editHistory.canRedo}
      onUndo={editHistory.undo}
      onRedo={editHistory.redo}
      size={size}
    />
  );

  // Resumes a print that was waiting on Pro checkout when a reload tore the
  // page down mid-purchase — see `rememberPendingPrintAfterCheckout`'s doc
  // comment for why that can happen even though checkout is normally a
  // same-page overlay. Never retries the purchase itself: it only fires
  // once `customerInfoStatus` reaches "ok", a live RevenueCat read, and only
  // then checks whether that read actually shows Pro active. A purchase that
  // hadn't gone through before the reload just leaves the cook back at a
  // locked Print button, exactly as if they'd never opened checkout — never
  // a second charge attempt.
  useEffect(() => {
    if (customerInfoStatus !== "ok") return;
    if (!hasPendingPrintAfterCheckout()) return;
    forgetPendingPrintAfterCheckout();
    if (hasProEntitlement(effectiveCustomerInfo.customerInfo)) void handlePrint();
    // `handlePrint` and `effectiveCustomerInfo` are both defined further
    // down in this component (a hoisted function declaration and a plain
    // value respectively); omitted here because effectiveCustomerInfo
    // recomputes on every RevenueCat poll and would otherwise refire this
    // effect on each one — `customerInfoStatus` settling to "ok" is the one
    // transition actually worth reacting to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerInfoStatus]);

  // Eligible for 20% off THIS cookbook purchase — active Pro (through the
  // same fallback-aware resolution as every other Pro check, never the raw
  // SDK value directly, since a discount is money) and this account has
  // never had a cookbook grant land before. Recomputed every render, not
  // cached past a purchase — see `onCookbookGranted` below for how a fresh
  // grant invalidates this immediately, in the same session.
  // During the sale (lib/blackFriday.ts) this is $9.99 for a member from
  // before the sale and $15.99 for everyone else.
  const saleLive = useSaleLive();
  const cookbookOffer = cookbookOfferFor({
    hasPro: hasProEntitlement(effectiveCustomerInfo.customerInfo),
    proBeforeSale: wasProBeforeBlackFriday(effectiveCustomerInfo.customerInfo),
    firstCookbookGrantedAt,
    saleLive,
  });

  // Where a purchase that has to stop for sign-in goes once it's bought: Buy &
  // download carries on to the download; the rail's Buy now and the sale
  // banner's Claim cookbook stay on the book. Read synchronously by
  // `onSignInRequired`, which runs before the purchase's first await, so it is
  // set just for the one call (see buyCookbookAndStay).
  const cookbookPurchaseThenRef = useRef<CookbookPurchaseThen>("download");
  const isPartner = hasPartnerEntitlement(effectiveCustomerInfo.customerInfo);
  const {
    cookbookPrice,
    cookbookFullPrice,
    cookbookLocked,
    cookbookAccessStatus,
    cookbookPurchaseBusy,
    hasGiftCredit,
    giftCreditPrompt,
    answerGiftCreditPrompt,
    purchaseCookbookAndContinue,
    cookbookAccessReady,
    partnerAllowanceUsed,
  } = useCookbookPurchase({
    linkCustomer: linkAccountCustomer,
    cookPilotUser,
    cookbookMode: Boolean(projectMeta.meta.cookbookMode),
    projectId: cookbookProjectId,
    offer: cookbookOffer,
    // Null until RevenueCat has answered for a signed-in cook, so a book settles whether they're
    // a partner while it opens, never after they've started on it.
    isPartner:
      isPartner ||
      (cookPilotUser && customerInfoStatus === "idle" ? null : false),
    showToast,
    showErrorToast,
    clearToast,
    // Buying needs an account, so a newly purchased book is already kept.
    // Do not interrupt it with a login modal.
    onFreshPurchase: () => undefined,
    // Optimistic: the real, webhook-confirmed timestamp lands in Firestore
    // asynchronously regardless, but a second cookbook purchase attempted
    // later in this same session must not also see `firstCookbookGrantedAt`
    // as null before that round trip completes.
    onCookbookGranted: (usedDiscount) => {
      if (usedDiscount) setFirstCookbookGrantedAt(Date.now());
    },
    onSignInRequired: () => {
      // Written down before sign-in can take the page away (a phone's
      // redirect), so the purchase carries on once there is an account.
      rememberCookbookPurchaseAfterSignIn(cookbookProjectId, cookbookPurchaseThenRef.current);
      setCookPilotLoginReason("purchase");
      setShowCookPilotLogin(true);
    },
  });

  const { proBusy, purchaseProAndContinue } = useProPurchase({
    linkCustomer: linkAccountCustomer,
    customerInfo,
    setCustomerInfo,
    markCustomerInfoVerified,
    cookPilotUser,
    showToast,
    showErrorToast,
    clearToast,
    // Unlike a template purchase, Pro checkout only ever runs signed in (see
    // `ProUpgradeDialog`'s sign-in step and `continueProCheckout`), so there
    // is no signed-out buyer to prompt for an account afterward — this
    // always resolves to "none".
    onFreshPurchase: () => {
      postPrintActionRef.current = "none";
    },
  });

  // Buy & download, pressed signed out, carries on once there is an account:
  // the same press again, now that checkout can open. On a phone this runs on
  // the page the sign-in redirect came back to, so it waits for what that page
  // has to rebuild first: the book itself (the record is for one book, and a
  // different id here would spend it on nothing) and whether the account
  // already owns it, so a book bought elsewhere goes straight to its download.
  useEffect(() => {
    if (!cookPilotUser || !projectAttachChecked || projectLoading || !items) return;
    if (!projectMeta.hydrated || !projectMeta.meta.cookbookMode) return;
    if (cookbookAccessStatus === "loading") return;
    const then = takeCookbookPurchaseThenAfterSignIn(cookbookProjectId);
    if (!then) return;
    if (then === "stay") buyCookbookAndStay("rail");
    else void handlePrint({ deferred: true });
    // The uid, not the User object — see the save-intent effect above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cookPilotUser?.uid,
    projectAttachChecked,
    projectLoading,
    items,
    projectMeta.hydrated,
    projectMeta.meta.cookbookMode,
    cookbookAccessStatus,
    cookbookProjectId,
  ]);
  const [showProUpgradeDialog, setShowProUpgradeDialog] = useState(false);
  const [cardDownloadBusy, setCardDownloadBusy] = useState(false);
  // What the split button's main half does: the last of Print, PDF, PNG and
  // JPG this browser used (lib/printPrimaryAction). Read after mount, so the
  // server's Print and the first client render agree.
  const [storedPrintPrimary, setStoredPrintPrimary] = useState<PrintPrimaryAction>("print");
  useEffect(() => {
    setStoredPrintPrimary(readPrintPrimaryAction());
  }, []);
  function choosePrintPrimary(action: PrintPrimaryAction) {
    rememberPrintPrimaryAction(action);
    setStoredPrintPrimary(action);
  }
  // State, not a ref: the dialog's title read this during render
  // (see `proUpgradeLockReasons` below) to name the actual reason it opened,
  // which needs a re-render to show up.
  const [proUpgradeTrigger, setProUpgradeTrigger] = useState<string>("print_button");

  // `items` (below) is projected through `jobIds`, which only gains an id
  // once a parse resolves to "ready" — see the "newlyReady" effect further
  // down. So a fresh import this session just started never shows up here
  // at all while it's still parsing, and counting only `items` left the free
  // tier's one-recipe gate reading 0 for the entire time recipe #1 was
  // loading: nothing stopped a second "+Add recipe" click (or a second
  // landing-page import) from starting in that window, and both could land
  // as real recipes with neither ever having been refused. `isOursToAwait`
  // (used the same way by that same effect) scopes this to an import this
  // page session actually started, not some unrelated stale "parsing" item
  // left behind by a crashed tab — that kind of ghost item should never be
  // able to permanently lock a free account out of adding anything.
  const hasInFlightImport = queue.items.some(
    (item) => item.status === "parsing" && isOursToAwait(item.id),
  );
  // Recipes only: the book's own pages (a blank page) never count toward a
  // free preview or anything else measured in recipes.
  const recipeCount = (items?.filter(isRecipeEntry).length ?? 0) + (hasInFlightImport ? 1 : 0);
  // Only the recipes still here: a deleted recipe's sizes stay in the map
  // and must not keep asking for Pro.
  const elementTextSized = hasNonNormalTextSize(
    prunePageLooks(
      projectMeta.meta.pageLooks,
      // The recipes still here, and the sizes set for every recipe's parts.
      new Set([...REPEATED_PART_ADDRESSES, ...(items ?? []).map((item) => recipePageAddress(item.id))]),
    ),
  );
  const { themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked, multiRecipeAddLocked, proLocked } =
    computeProLocks({
      customerInfo: effectiveCustomerInfo.customerInfo,
      cookbookMode,
      template,
      selectedPremiumTemplate,
      cardSize,
      recipeCount,
      fontScale,
      photoScale,
      accent,
      // Another theme's font is Pro on a card the same way.
      artChanged: posterColor !== null || utensil !== null || titleFont !== null || textFont !== null,
      layoutChanged: stacked,
      elementTextSized,
    });
  // A free, non-cookbook account can never hold more than one recipe — see
  // `hasMultiRecipeEntitlement`'s doc comment ("nothing to grandfather...
  // either allowed or it doesn't happen"). Unlike `multiRecipeAddLocked`
  // above, this is NOT recipe-count-dependent: it's what lets an empty
  // project's library picker still offer exactly one pick rather than none.
  const singleRecipeOnly = !cookbookMode && !hasMultiRecipeEntitlement(effectiveCustomerInfo.customerInfo);
  // Two 4x6 cards to a sheet, on every plan (lib/twoUpPages.ts).
  const twoPerSheetOffered = isTwoPerSheetOffered({ cardSize, cookbookMode, recipeCount });
  /** Recipe cards' phone Photos sheet (None / In card): offered once there can
      be more than one card and some card has a photo. One card's own photo
      picker is that card's setting. */
  const cardPhotosSheet = !cookbookMode && !singleRecipeOnly && anyRecipeHasImage;
  // An unbought cookbook's free preview size (lib/cookbookFreeSize): how many
  // more recipes this book can take, or null when nothing caps it (a bought
  // book, a card project, or the allowance not live yet).
  const proBookMember = hasProEntitlement(effectiveCustomerInfo.customerInfo);
  const bookRoom = bookRoomLeft({
    cookbookMode,
    locked: cookbookLocked && !isCookbookProjectUnlocked(cookbookProjectId),
    recipeCount,
    pro: proBookMember,
  });
  const bookCapReached = bookRoom === 0;
  const openBookUnbought = cookbookMode && cookbookLocked && !isCookbookProjectUnlocked(cookbookProjectId);
  /**
   * Buys the open book without downloading it: the rail's Buy now, beside
   * "3 of 10 free", and the sale banner's Claim cookbook. For a cook who has
   * decided to buy but isn't finished. Same checkout as Buy & download, but the
   * book stays in front of them and the rail's line turns into its recipe
   * count, which is the confirmation. Signed out, it asks for sign-in and
   * carries on, still staying, once there is an account.
   */
  function buyCookbookAndStay(source: "rail" | "pages" | "sale_banner") {
    track("cookbook_buy_here", { source, recipeCount, price: cookbookPrice });
    cookbookPurchaseThenRef.current = "stay";
    void purchaseCookbookAndContinue((freshPurchase) => {
      // Buying a book is asking us to keep it (as Buy & download does).
      if (freshPurchase && cookPilotUser) void handleSaveProject();
    });
    cookbookPurchaseThenRef.current = "download";
  }
  // The sale banner (components/SaleBanner.tsx) lives in the layout and can't
  // see the project: this tells it an unbought cookbook is open, so its Claim
  // cookbook buys THIS book rather than starting another, and leads.
  const buyCookbookAndStayRef = useRef(buyCookbookAndStay);
  buyCookbookAndStayRef.current = buyCookbookAndStay;
  useEffect(() => {
    if (!openBookUnbought) return;
    const root = document.documentElement;
    root.setAttribute(SALE_OPEN_BOOK_ATTR, "");
    const claim = () => buyCookbookAndStayRef.current("sale_banner");
    window.addEventListener(SALE_CLAIM_COOKBOOK_EVENT, claim);
    return () => {
      root.removeAttribute(SALE_OPEN_BOOK_ATTR);
      window.removeEventListener(SALE_CLAIM_COOKBOOK_EVENT, claim);
    };
  }, [openBookUnbought]);
  // More recipes arrived than the free preview holds: a dialog that stays
  // until it's answered (components/print/BookCapDialog), not a toast gone in
  // seconds. The ones that didn't fit wait in `bookCapWithheldRef` and are
  // added once the book is bought.
  const [bookCapDialog, setBookCapDialog] = useState<BookCapInfo | null>(null);
  const [addAfterBookBought, setAddAfterBookBought] = useState<QueueItem[] | null>(null);
  function handleBookCapReached(info: BookCapInfo) {
    track("cookbook_preview_full", { recipeCount, price: cookbookPrice });
    setBookCapDialog(info);
  }
  useEffect(() => {
    if (!addAfterBookBought || bookRoom !== null) return;
    const added = queue.addReadyRecipes(addAfterBookBought);
    setAddAfterBookBought(null);
    if (added > 0) showToast(added === 1 ? "We added your other recipe." : `We added your other ${added} recipes.`);
    // The queue's add methods are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addAfterBookBought, bookRoom]);
  function handleMultiRecipeBlocked() {
    // The pickers already refuse to let a locked account select more than
    // fits (see `libraryLocked`/`librarySingleSelect` below), so this only
    // fires as a safety net — still worth saying something rather than the
    // recipes just quietly not being there. A link, photo or paste that finds
    // several asks instead (`recipeChoice`).
    showToast("Adding more than one recipe at a time is part of Pro.", {
      label: "Upgrade",
      // Same trigger the rail's own `+ Add recipe` gate uses:
      // `activeProLockReasons` special-cases it to name the multi-recipe
      // feature outright rather than counting recipes on screen, which would
      // read as zero right after this toast kept the deck at exactly one.
      run: () => openProUpgradeDialogRef.current("add_more_recipes"),
    });
  }
  // How many recipes one import can add right now, or null for all of them
  // (lib/recipeChoice). Counted the way the queue counts, over finished
  // recipes only: the import being chosen from is still a placeholder.
  const recipeChoiceLimit = choiceLimit({
    singleRecipeOnly,
    bookRoom:
      bookRoom === null
        ? null
        : Math.max(0, FREE_COOKBOOK_RECIPES - queue.items.filter((item) => item.status === "ready").length),
  });
  /**
   * Lands a choice. A Change recipe import whose swap this page no longer
   * remembers (it reloaded on the way to Pro) still replaces its recipe: the
   * swap's own arrival effect does that when it is still armed.
   */
  function addChosen(choice: RecipeChoice, chosen: Recipe[]): number {
    const added = queue.addChosenRecipes(choice, chosen);
    const oldId = choice.replacesId;
    if (added > 0 && oldId && !swapRef.current && queue.items.some((item) => item.id === oldId)) {
      setJobIds((current) => (current ?? []).filter((jid) => jid !== oldId));
      queue.remove(oldId);
    }
    return added;
  }
  const recipeChoiceAnchorPresent =
    recipeChoice !== null && queue.items.some((item) => item.id === recipeChoice.itemId);
  // A choice outlives its import only while the import's placeholder is still
  // in the queue: a deleted placeholder or another project opened drops it,
  // unadded and uncounted. And once nothing leaves any of them out (Pro or
  // the book bought from the picker, after checkout or the reload a phone's
  // sign-in causes), they all go in without asking again.
  useEffect(() => {
    if (!recipeChoice || !queue.hydrated) return;
    if (!recipeChoiceAnchorPresent) {
      queue.addChosenRecipes(recipeChoice, []);
      holdRecipeChoice(null);
      return;
    }
    if (needsChoice(recipeChoice.recipes.length, recipeChoiceLimit)) return;
    const added = addChosen(recipeChoice, recipeChoice.recipes);
    holdRecipeChoice(null);
    // Added by itself, after a purchase and maybe a reload: news (rule 4 in
    // useToast), where a pick the cook made is not.
    if (added > 1) showToast(`We added all ${added} recipes.`);
    // The queue's add methods are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeChoice, recipeChoiceAnchorPresent, recipeChoiceLimit, queue.hydrated]);
  // Called every render (not from an effect — see `configureImportGates`'s
  // own doc comment): cheap, and keeps the gate correct within the very
  // render that first resolves entitlement rather than one render behind.
  queue.configureImportGates({
    singleRecipeOnly,
    cookbookMode,
    bookBought:
      cookbookMode && (cookbookAccessStatus === "unlocked" || isCookbookProjectUnlocked(cookbookProjectId)),
    // Pro for sure, or remembered as Pro while the purchase SDK is still
    // loading: a Pro member's first import after a reload must not be metered
    // (or refused) in the second before their entitlement arrives.
    clientPro:
      hasProEntitlement(effectiveCustomerInfo.customerInfo) ||
      (customerInfoStatus !== "ok" && importsKnownUnlimited()),
    onMultiRecipeBlocked: handleMultiRecipeBlocked,
    // Change recipe's import keeps which recipe it replaces with it.
    onRecipesFound: (choice) =>
      holdRecipeChoice(swapRef.current ? { ...choice, replacesId: swapRef.current.oldId } : choice),
    // Out of free imports, or out of this hour's free photos on recipe cards:
    // the existing Pro dialog, with that limit's own wording. Nothing the cook
    // already has is touched.
    onImportLimitReached: (info) =>
      openProUpgradeDialog(info.kind === "image_hourly" ? IMAGE_IMPORT_LIMIT_TRIGGER : IMPORT_LIMIT_TRIGGER),
    bookCap: bookRoom === null ? null : FREE_COOKBOOK_RECIPES,
    onBookCapReached: handleBookCapReached,
    // Most of a batch lands off screen (the page shows one recipe, and the
    // rail is hidden on a phone), so the count is news: rule 4 in useToast.
    onBatchAdded: (count) => showToast(`Imported ${count} recipes`),
    importContext: cookbookMode
      ? { context: "cookbook", ...(cookbookProjectId ? { cookbookId: cookbookProjectId } : {}) }
      : { context: "recipe_cards" },
  });
  function proLockFeature(): "batch_print" | "card_size" | "font_size" | "theme" {
    const reasons = activeProLockReasons(
      { themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked },
      "print_button",
    );
    if (reasons.includes("multi_recipe")) return "batch_print";
    if (reasons.includes("card_size")) return "card_size";
    if (!reasons.includes("theme") && reasons.includes("font_size")) return "font_size";
    return "theme";
  }
  // Names the actual reason(s) this dialog opened rather than a generic
  // pitch, and says so plainly when more than one applies at once (a locked
  // theme AND a locked card size, say) instead of silently picking whichever
  // happens to be checked first.
  const proUpgradeLockReasons = activeProLockReasons(
    { themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked },
    proUpgradeTrigger,
  );
  const proUpgradeDialogCopy = proUpgradeCopy(
    proUpgradeLockReasons,
    proUpgradeTrigger,
    // Read when the dialog renders: the refusal that opened it has just
    // recorded the server's count.
    proUpgradeTrigger === IMPORT_LIMIT_TRIGGER ? rememberedImportUsage() : null,
    recipeChoice ? { count: recipeChoice.recipes.length, source: recipeChoice.source } : null,
    // So a lock's dialog names each Customize theme change that's Pro, in the
    // panel's order and from the same values `computeProLocks` reads.
    {
      // Print and download stop on a lock the dialog can clear itself
      // (`revertProChoices`); every other door is about something else.
      revertable: proUpgradeTrigger === "print_button" || proUpgradeTrigger === "download_button",
      customized: [
        accent !== null && "accent color",
        posterColor !== null && "band color",
        utensil !== null && "utensil",
        stacked && "layout",
        (fontScale !== DEFAULT_FONT_SCALE || elementTextSized) && "text size",
        photoScale !== DEFAULT_PHOTO_SCALE && "photo size",
      ].filter((label): label is string => Boolean(label)),
    },
  );

  /**
   * Which Pro lock a Print press ran into, for `paywall_viewed`. `print_button`
   * alone lumps a 4×6 print, a premium-theme print and a multi-recipe print
   * together, and which of those people will pay for is the question the
   * funnel is there to answer. Only for Print: every other trigger already
   * names its reason, or has none (the header button), and reading the locks
   * then would report whatever happened to be selected, not what was asked for.
   */
  function printPaywallReason(trigger: string): { reason?: ProLockReason | "several" } {
    if (trigger !== "print_button") return {};
    const reasons = activeProLockReasons({ themeLocked, cardSizeLocked, fontScaleLocked, multiRecipeLocked }, trigger);
    if (reasons.length === 0) return {};
    return { reason: reasons.length === 1 ? reasons[0] : "several" };
  }

  /**
   * Opens the upgrade dialog — plan choice first, for everyone, signed in or
   * not. `ProUpgradeDialog` itself turns into sign-in in place if the cook
   * picks a plan while signed out (see `onSignInRequired`/`onChoose` below);
   * this function no longer branches on sign-in state at all.
   */
  function openProUpgradeDialog(trigger: string) {
    setProUpgradeTrigger(trigger);
    setProSignInCycle(undefined);
    track("paywall_viewed", { trigger, ...printPaywallReason(trigger) });
    setShowProUpgradeDialog(true);
  }

  // The sale banner's "Claim Pro" (components/SaleBanner.tsx) opens this page's
  // own dialog, whose purchase updates the workspace, not a second one.
  const openProUpgradeDialogRef = useRef(openProUpgradeDialog);
  openProUpgradeDialogRef.current = openProUpgradeDialog;
  useEffect(() => {
    const open = () => openProUpgradeDialogRef.current("sale_banner");
    window.addEventListener(SALE_CLAIM_PRO_EVENT, open);
    return () => window.removeEventListener(SALE_CLAIM_PRO_EVENT, open);
  }, []);

  /**
   * A plan was chosen while signed out — `ProUpgradeDialog` is about to swap
   * to its own sign-in step, and checkout will start automatically once that
   * succeeds (see `onAuthenticated` inside the dialog, and the intent-
   * spending effect below for the case where sign-in reloads the page).
   */
  function handleProSignInRequired(cycle: ProBillingCycle) {
    rememberProUpgradeIntent(proUpgradeTrigger, cycle);
  }

  /** Starts checkout for `cycle` — called by `ProUpgradeDialog` once it's
   *  known the cook is signed in (immediately, or right after signing in
   *  inside the dialog's own sign-in step). Settles to every outcome the
   *  same way: close the dialog and return to the editor; only a completed
   *  purchase started from the PRINT button also resumes that print.
   *
   *  `trigger` defaults to the current `proUpgradeTrigger` state — right for
   *  the direct, same-tab path (`ProUpgradeDialog`'s `onChoose`), where
   *  nothing has reloaded between opening the dialog and choosing a plan.
   *  The sign-in-redirect resumption effect passes it explicitly instead,
   *  since it needs the answer synchronously and a `setProUpgradeTrigger`
   *  call right before this one wouldn't be reflected in state until the
   *  next render.
   *
   *  Every OTHER trigger — "add_more_recipes" chief among them — opens this
   *  exact same dialog but was never a print attempt, so a completed
   *  purchase from one of those must not open the system print dialog: a
   *  cook who clicked "Add more recipes," bought Pro, and landed back on
   *  /print to find the browser's print sheet already open over it, as if
   *  they'd clicked Print, is the bug this guards against.
   *
   *  Same reasoning applies to the save right below: a completed purchase
   *  is not a Save click, so it must not be the thing that first writes an
   *  unsaved project to the account (see the "save then autosave" rule —
   *  nothing reaches Firestore before an explicit Save). It only continues
   *  a save that was already agreed to, via `autosaveEnabledForCurrentMode`
   *  — the same gate the debounced autosave effect uses — so a project
   *  that's already been saved once keeps saving through a purchase, but
   *  one that never was doesn't get its first save from a purchase alone. */
  function continueProCheckout(cycle: ProBillingCycle, trigger: string = proUpgradeTrigger) {
    // Covers checkout itself being torn down by a reload (a bank redirect, 3-D
    // Secure) the same way `rememberProUpgradeIntent` covers the sign-in step
    // before it — see that function's doc comment. Cleared the moment
    // `onSettled` actually runs, since that only happens when checkout
    // resolved in this same session and needs no persisted fallback.
    if (trigger === "print_button") rememberPendingPrintAfterCheckout();
    void purchaseProAndContinue(cycle, (outcome) => {
      forgetPendingPrintAfterCheckout();
      setShowProUpgradeDialog(false);
      setAddMoreChoiceOpen(false);
      if (outcome !== "purchased" && outcome !== "already-active") return;
      if (outcome === "purchased") {
        track("pro_feature_used", {
          feature:
            trigger === IMAGE_IMPORT_LIMIT_TRIGGER
              ? "image_imports"
              : trigger === IMPORT_LIMIT_TRIGGER
                ? "imports"
                : trigger === REMOVE_BRANDING_TRIGGER
                  ? "no_branding"
                  : trigger === MULTI_RECIPE_FOUND_TRIGGER
                    ? "batch_print"
                    : proLockFeature(),
        });
        if (cookPilotUser && autosaveEnabledForCurrentMode) void handleSaveProject();
      }
      if (trigger === "print_button") void handlePrint();
    });
  }

  /**
   * `deferred`: this call is not running inside the cook's click — a print
   * queued while the layout measured, or the `print=1` auto-print. Must stay
   * free of `await` before `printNow`, or a real click loses its gesture too.
   */
  async function handlePrint({ deferred = false }: { deferred?: boolean } = {}) {
    // The press spinner (see `pressPrint`) is for a click that prints;
    // `printNow` turns it back on in this same task when that is what happens.
    releasePrintPress();
    if (cookbookPurchaseBusy || proBusy) return;
    // With no recipes there is nothing to measure, so the layout never reports
    // ready and this waited forever: Buy & download on a brand-new book span and
    // never reached sign-in or checkout (2026-11-08). A book can be bought
    // first and filled after.
    if (!printLayoutReady && recipeCount > 0) {
      // Remember it and let the effect below fire once the layout settles,
      // instead of turning them away — the button shows a spinner meanwhile.
      setPrintPending(true);
      return;
    }
    setPrintPending(false);
    const gate = purchaseGate({
      // Consult the freshly-written unlock marker, not just the React-state
      // `cookbookLocked`: the purchase continuation below re-runs handlePrint
      // synchronously, before the `projectUnlocked` state has re-rendered, so
      // the closed-over `cookbookLocked` is still true. Without this second
      // check the re-run would re-enter the purchase and recurse forever.
      cookbookLocked: cookbookLocked && !isCookbookProjectUnlocked(cookbookProjectId),
      proLocked,
    });
    if (gate === "unlock-cookbook") {
      // No interstitial paywall dialog — a click on Export goes straight to
      // checkout, which states the price and collects the email itself (same
      // shape as the Pro branch below). A completed purchase re-runs
      // handlePrint, which now clears the gate and exports. Signed out, the
      // hook asks for sign-in instead of opening checkout.
      void purchaseCookbookAndContinue((freshPurchase) => {
        // Bought before it has any recipes: there's nothing to print yet, so
        // say what comes next instead of opening an empty export.
        if (recipeCount === 0) {
          if (freshPurchase && cookPilotUser) void handleSaveProject();
          setToastTone("info");
          setToastMessage("Your cookbook is paid for. Add recipes, then print it.");
          return;
        }
        if (freshPurchase) setCookbookJustPurchased(true);
        // Buying a book is asking us to keep it.
        //
        // Saving is otherwise something a cook asks for by pressing Save, and
        // that is right for a book they are still deciding about — but nobody
        // pays $19.99 for a copy that lives in one browser.
        if (freshPurchase && cookPilotUser) void handleSaveProject();
        void handlePrint();
      });
      return;
    }
    if (gate === "unlock-pro") {
      // A real Pro upsell screen, unlike the cookbook's single-purchase
      // straight-to-checkout flow — Pro unlocks many things at once, so it
      // earns a dialog instead of firing checkout on the spot. The button
      // itself never reveals this in its label (always "Print") — pressing
      // it is what decides whether the job goes straight through or opens
      // this. See components/ProUpgradeDialog.tsx.
      track("pro_feature_encountered", {
        feature: proLockFeature(),
        source: "print_button",
      });
      openProUpgradeDialog("print_button");
      return;
    }
    // An unlocked cookbook export lands on the "Print your cookbook" screen,
    // where the format is chosen at download time (the $19.99 unlocks every
    // format forever). Plain cards print immediately, as before.
    if (cookbookMode) {
      openCookbookPrintDialog();
      return;
    }
    // A deck handed over from an app opens in a new Safari tab, whose first
    // print needs no tap: that is the whole point of sending it here.
    if (deferred && printNeedsLiveGesture() && !ARRIVED_BY_HANDOFF) {
      // Safari would meet a print fired from here with its "blocked from
      // automatically printing" alert, or silently drop it. The cards are
      // ready now, so say so and let the next tap print them for real.
      setToastTone("info");
      setToastMessage("Your cards are ready. Tap Print.");
      return;
    }
    printNow();
  }

  /**
   * The cards as a file, from the arrow on Print.
   *
   * A download is a print that lands in a folder, so it meets the same Pro
   * gate first (`/api/card-export` applies it again where the browser cannot
   * change it). Unlike Print it does not resume after an upgrade: the dialog
   * closes on the deck, and the menu is one press away.
   */
  async function handleDownloadCards(output: ExportOutput) {
    if (cardDownloadBusy || !items?.length) return;
    if (proLocked) {
      track("pro_feature_encountered", { feature: proLockFeature(), source: "download_button" });
      openProUpgradeDialog("download_button");
      return;
    }
    const recipeCount = items.filter((item) => item.recipe).length;
    choosePrintPrimary(output);
    setCardDownloadBusy(true);
    try {
      const { skippedPhotos } = await downloadCards({
        project: cardDownloadProject({ sections, meta: projectMeta.meta, layout: currentLayoutSettings() }),
        output,
        revenueCatUserId,
      });
      track("card_download_started", { output, recipeCount });
      const skippedMessage = skippedPhotosMessage(skippedPhotos);
      if (skippedMessage) {
        track("card_download_photos_skipped", { output, count: skippedPhotos.length });
        setToastTone("info");
        setToastMessage(skippedMessage);
      }
      // A download is an export like Print: the same one-time dialog,
      // whichever of print or download comes first.
      offerFeedbackDialog(600);
    } catch (error) {
      const failure = error instanceof CardExportError ? error : null;
      track("card_download_failed", {
        output,
        ...(failure?.status === undefined ? {} : { status: failure.status }),
        ...(failure?.reason === undefined ? {} : { reason: failure.reason }),
        ...(failure?.rendererStatus === undefined ? {} : { rendererStatus: failure.rendererStatus }),
      });
      showErrorToast(failure?.message ?? "The download couldn't be made. Try again in a moment.");
    } finally {
      setCardDownloadBusy(false);
    }
  }

  // A cookbook's main button is always Print: its downloads are its own dialog.
  const printPrimary: PrintPrimaryAction = cookbookMode ? "print" : storedPrintPrimary;

  /** The split button's main half when the last thing used was a download. */
  function renderDownloadPrimary(output: ExportOutput, className: string) {
    return (
      <button
        type="button"
        className={className}
        disabled={printBlocked || cardDownloadBusy}
        onClick={() => void handleDownloadCards(output)}
      >
        {cardDownloadBusy ? <SpinnerIcon size={ICON_SIZE.md} /> : <DownloadIcon size={ICON_SIZE.md} />}
        Download {PRINT_ACTION_LABEL[output]}
      </button>
    );
  }

  function openCookbookPrintDialog() {
    track("cookbook_print_options_shown", { preset: activePreset.id });
    track("cookbook_ready_shown", { freshPurchase: cookbookJustPurchased });
    setShowCookbookPrintDialog(true);
  }

  /**
   * Chosen a format on the "Save your cookbook" screen: render it server-side
   * and hand back the finished file.
   *
   * This used to flip on the format's print geometry and fire `window.print()`,
   * which meant the export's correctness depended on the cook picking "Save as
   * PDF" in a dialog we cannot influence — send it to a printer instead and
   * every page comes back rescaled, because the book bleeds to the sheet edge
   * and printers reserve an unprintable margin. There is no dialog now and
   * nothing to pick. The dialog stays open so another format is one click away.
   */
  async function exportCookbookAs(
    presetId: CookbookPresetId,
    photoFinish: "standard" | "edge" = "standard",
    singleFile = false,
  ) {
    projectMeta.setCookbookPreset(presetId);
    track("cookbook_preset_selected", { preset: presetId });
    // A chapter photo page still waiting for its photo (a book of the cook's
    // own photos) is set to None rather than holding up the download:
    // printed, it would be a placeholder, and the cook asked for the book. The
    // book changes to match, so the screen shows what was printed. A recipe
    // never waits like this: one with no photo already shows none.
    const cleared = withoutEmptyPhotos(projectMeta.meta, sheets);
    if (cleared.sectionIds.length > 0) {
      track("cookbook_export_cleared_empty_photos", {
        preset: presetId,
        count: cleared.sectionIds.length,
      });
      for (const id of cleared.sectionIds) projectMeta.updateSection(id, { artPhotoMode: "none" });
    }
    const project = currentExportProject(cleared.meta);
    if (!project) return;
    setCookbookExportNeedsAuth(false);
    setCookbookExportNeedsAccount(false);
    setCookbookExportError(null);
    setExportingPreset(presetId);
    setCookbookExportProgress("preparing");
    setLastCookbookExport(null);
    setCookbookCoverPending(null);
    try {
      // A partner's book is unlocked on screen at once; the server's unlock, which the PDF
      // renderer checks, may still be on its way.
      if (!(await cookbookAccessReady())) throw new Error("Cookbook unlock isn't ready");
      const pages = await prepareCookbookPages(
        project,
        presetId,
        cookbookPdfFileName(projectMeta.meta.cover?.title, presetId),
        setCookbookExportProgress,
        photoFinish,
        singleFile,
      );
      // A real, cook-initiated download the instant the interior is ready —
      // not bundled with a cover that doesn't exist yet. Lulu (and every other
      // printer) only states the real spine width after seeing this file, so
      // a hardcover's cover waits for that number rather than being rendered
      // from our own estimate right now. A spiral book's cover has no spine
      // and follows straight after (`coverStepAfterInterior`).
      downloadPreparedFile(pages.file);
      setLastCookbookExport({ presetId, files: [pages.file] });
      track("cookbook_export_ready", {
        preset: presetId,
        files: 1,
        recipeCount: items?.filter(isRecipeEntry).length ?? 0,
        ...(cookbookProjectId ? { cookbookId: cookbookProjectId } : {}),
      });
      track("cookbook_export_download_started", { preset: presetId, role: "pages" });
      const coverStep = coverStepAfterInterior(getCookbookPreset(presetId), pages.coversInline);
      if (coverStep !== "none") setCookbookCoverPending(pages);
      // A spiral book's cover is one size, so it follows the interior with
      // nothing to ask. Left pending until it lands, so a failure still offers
      // the cover's own Download button to try again.
      if (coverStep === "download") await renderCookbookCover(pages);
    } catch (error) {
      track("cookbook_export_failed", { preset: presetId, role: "pages", ...cookbookExportFailure(error) });
      setCookbookExportError(
        error instanceof CookbookPdfError
          ? error.message
          : "The cookbook couldn't be exported. Try again.",
      );
      setCookbookExportNeedsAuth(error instanceof CookbookPdfError && error.needsAuth);
      setCookbookExportNeedsAccount(error instanceof CookbookPdfError && error.needsAccount);
    } finally {
      setExportingPreset(null);
    }
  }

  /** The cover, rendered only once the cook has the size the printer actually
      wants — `coverSheet` comes from the "Cover size" fields shown at that
      point, live at the moment of this click, not whatever was on screen when
      the interior was requested. */
  async function downloadCookbookCover(coverSheet?: CoverSheetSpec) {
    const pages = cookbookCoverPending;
    if (!pages) return;
    await renderCookbookCover(pages, coverSheet);
  }

  async function renderCookbookCover(pages: PreparedCookbookPages, coverSheet?: CoverSheetSpec) {
    const presetId = pages.preset;
    setCookbookExportError(null);
    setExportingPreset(presetId);
    setCookbookExportProgress("rendering-cover");
    try {
      const cover = await prepareCookbookCover(pages, coverSheet, setCookbookExportProgress);
      if (!cover) throw new CookbookPdfError("This format doesn't require a separate cover.", { stage: "no_cover" });
      downloadPreparedFile(cover);
      setLastCookbookExport({ presetId, files: [pages.file, cover] });
      setCookbookCoverPending(null);
      track("cookbook_export_download_started", { preset: presetId, role: "cover" });
    } catch (error) {
      track("cookbook_export_failed", { preset: presetId, role: "cover", ...cookbookExportFailure(error) });
      setCookbookExportError(
        error instanceof CookbookPdfError
          ? `Your interior pages PDF downloaded, but the cover couldn't be prepared. ${error.message}`
          : "Your interior pages PDF downloaded, but the cover couldn't be prepared. Try again.",
      );
    } finally {
      setExportingPreset(null);
    }
  }

  /**
   * The book, as the renderer needs it. Deliberately `assemblePrintProject` —
   * the same builder the autosave uses — so the exported PDF is assembled from
   * exactly the object that gets saved, and the two can't describe different
   * books. Unlike `currentProject` it does not require being signed in: someone
   * who paid for a cookbook should not meet a sign-in wall on the way to
   * downloading it.
   */
  function currentExportProject(meta: ProjectMeta = projectMeta.meta): PrintProject | null {
    if (!items?.length) return null;
    /**
     * Two fields the SAVE carries and a render must not, dropped here by name
     * rather than by having been forgotten — which is what they were before
     * this read `projectContentFromMeta` alongside the save.
     *
     * `stashedCookbook` is an entire second book. The renderer never draws it,
     * and sending it means uploading every set-aside recipe over two hops to
     * print a book that does not contain them (the same reasoning
     * `coverWrapProject` gives for stripping it again).
     *
     * `projectTitle` is the library's name for this project, not the book's.
     * What goes on the cover is the cover's own title, which is what `title`
     * below passes.
     */
    const { stashedCookbook: _setAside, projectTitle: _libraryName, ...fromMeta } =
      projectContentFromMeta(meta, currentLayoutSettings());
    return assemblePrintProject({
      ...fromMeta,
      id: cookbookProjectId,
      ownerUid: cookPilotUser?.uid ?? "",
      title: fromMeta.cover?.title,
      sections: meta === projectMeta.meta ? sections : buildSections(items, meta),
      // This export IS the book, whatever the live view is set to. A cook who
      // switched to recipe cards and then exported the stashed book still gets
      // a book.
      kind: "cookbook",
      settings: { ...fromMeta.settings, cookbookMode: true },
    });
  }

  function handleMobilePrint() {
    setMobileDrawer(null);
    void handlePrint();
  }

  // The Print button is truly *disabled* while a purchase is settling (a real
  // async operation the click can't preempt) or while the deck is empty (there
  // is nothing a print could do). It is NOT disabled for a measuring layout: a
  // click then is queued (see `printPending`), so the button stays live and
  // just shows a spinner until the layout is ready.
  /**
   * Would a print right now produce something that hasn't been paid for?
   *
   * Drives the print-time watermark (see `.rp-print-locked` in print.css). Both
   * paywalls used to stop at a button label, and the deck on screen is what a
   * browser print captures — so Cmd-P produced the finished article from either
   * a locked premium theme or an unpurchased cookbook. Nothing about the
   * on-screen preview changes; this only marks the paper.
   */
  const printWatermarked = proLocked || cookbookLocked;

  // Nothing on the deck yet — recipe cards read `navItems`, a cookbook reads
  // `spreads` (cookbookView is itself `spreads.length > 0`, so this only ever
  // fires in the recipe-cards case, but checking both keeps this correct if
  // that relationship ever changes).
  const nothingToPrint = navItems.length === 0 && spreads.length === 0;
  const printBlocked = proBusy || cookbookPurchaseBusy || nothingToPrint;
  // A cookbook with no recipes yet has nothing worth buying, so Buy & download
  // steps back to a secondary button until the first one lands. A brand-new
  // book should point at Add recipes, not at checkout.
  const printEmphasis = cookbookMode && recipeCount === 0 ? "btn-secondary" : "btn-primary";
  // `printAwaitingBrowser` is the second or so between asking to print and
  // knowing whether the browser took it. Nothing is on screen during that gap
  // when the answer turns out to be no, and a button that looks untouched is
  // what a refused print has always looked like. Deliberately NOT keyed on
  // `nothingToPrint` — a spinner reads as "working", and a disabled button
  // sitting on an empty deck isn't.
  const printSpinner = proBusy || cookbookPurchaseBusy || printPending || printAwaitingBrowser;

  // Always the current `handlePrint`, for the auto-print effect below.
  //
  // That effect fires exactly once, on a 350ms timer, and `handlePrint` is a
  // fresh closure every render over eight changing values. Listing it as a
  // dependency — what the lint rule asks for — actively breaks the feature:
  // the effect re-runs on the very next render, its cleanup clears the pending
  // timeout, and `autoPrintAttemptedRef` (already true by then) stops it
  // rescheduling, so the print dialog never opens at all. Reading the latest
  // function off a ref instead means the effect depends only on the conditions
  // that should actually re-trigger it, and still calls the current closure.
  const handlePrintRef = useRef(handlePrint);
  useEffect(() => {
    handlePrintRef.current = handlePrint;
  });

  // Fire a print queued while the layout was still measuring, the moment it's
  // ready. Guarded on `printPending` so it only runs for a click that's
  // actually waiting, and `handlePrint` clears the flag as it proceeds so this
  // fires once, not on every subsequent settle.
  useEffect(() => {
    if (printPending && printLayoutReady && !proBusy && !cookbookPurchaseBusy) {
      void handlePrintRef.current({ deferred: true });
    }
  }, [printPending, printLayoutReady, proBusy, cookbookPurchaseBusy]);

  const moveProjectItem = projectMeta.moveItem;

  /**
   * Show the loading state the moment a DIFFERENT project is asked for.
   *
   * `projectLoading` is seeded from `useState(Boolean(accountProjectId))`,
   * which only runs when this page mounts. Opening a project from the account
   * menu while already on /print is a client-side navigation: the query
   * changes, the component does not remount, and the initialiser never runs
   * again. So the deck went on painting the project already open until the
   * load below finished and swapped it — the flash of the wrong book.
   *
   * Keyed on the id rather than on a boolean, so re-landing on the project
   * that is already open stays quiet instead of flashing a loader at someone
   * who is already looking at what they asked for.
   */
  /**
   * Whether an import was waiting for this page when it mounted.
   *
   * A lazy `useState` initializer, so it is answered on the first render and
   * never changes afterwards: the effect below consumes the payload, and a
   * value that flipped back to false at that moment would pull the workspace
   * out from under the recipes it had just let in.
   */
  const [importInbound] = useState(() => hasPendingImport());

  const loadedProjectIdRef = useRef<string | null>(accountProjectId);
  useEffect(() => {
    if (!accountProjectId) return;
    if (loadedProjectIdRef.current === accountProjectId) return;
    loadedProjectIdRef.current = accountProjectId;
    setProjectLoading(true);
  }, [accountProjectId]);

  /**
   * Which project's recipes are actually sitting in the deck right now.
   *
   * `projectLoading` above cannot answer this on its own, because an effect
   * runs AFTER the commit it belongs to: for the one render between the URL
   * changing and that effect firing, the page is asked for project B while
   * still holding project A's content and still believing it is not loading.
   * The browser is free to paint that render, and it does — the flash.
   *
   * What it flashes depends on what was open. Switching books, it is a frame
   * of the previous book; arriving from a workspace with nothing in it, `items`
   * is `[]` and it is a frame of the empty state, which reads as "your cookbook
   * is gone" for exactly as long as the load takes.
   *
   * So the deck's identity is compared during RENDER, where there is no gap to
   * paint into. The ref advances in `applyProject`, when content genuinely
   * arrives — not when the load is merely requested, or the same frame would
   * be uncovered again one step later.
   */
  const appliedProjectIdRef = useRef<string | null>(null);
  const projectContentPending =
    Boolean(accountProjectId) && appliedProjectIdRef.current !== accountProjectId;

  useEffect(() => {
    if (!accountProjectId || !cookPilotAuthReady || !projectMeta.hydrated || !queue.hydrated) return;

    /**
     * A book filed on this device by leaving the workspace (lib/localProjects).
     * Consulted whether or not anyone is signed in, because a book on the shelf
     * belongs to the browser, not to an account — which is the whole reason the
     * shelf exists.
     */
    const shelved = loadLocalProject(accountProjectId);
    /**
     * This tab's own working copy, when it is this very book: a tab reopened
     * after closing recovers it from the device mirrors. Taken now, before
     * anything below replaces it.
     */
    const workingCopy =
      projectMeta.meta.projectId === accountProjectId ? workingCopyAsProject(queue.items, projectMeta.meta) : null;

    /**
     * Loads a project into the working copy.
     *
     * `source` decides what happens to the SAVE identity afterwards, which is
     * the only way the two sources differ:
     *
     *  - `account` — this document already exists in Firestore under this id, so
     *    adopt its revision and identity and start from a clean "Saved" state.
     *  - `shelf` — it doesn't exist in any account yet, so leave the save
     *    identity unset. For a signed-in cook that means the next autosave takes
     *    the ADOPTION path (`adoptAnonymousProject`), which migrates the book's
     *    anonymous photo assets and re-keys its cookbook unlock — exactly what
     *    moving a device-local book into an account has to do. Deliberately no
     *    `LOADED_BASELINE` sentinel either: that sentinel exists to stop a freshly
     *    loaded account document re-saving itself unchanged, and here the save
     *    is the point. Opening a shelved book while signed in files it to the
     *    account, which is the product's rule for cookbooks.
     */
    const applyProject = (project: PrintProject, source: "account" | "shelf" | "recovered", account?: PrintProject) => {
        // The deck now holds this project. Read during render to keep the
        // previous project (or an empty workspace) off screen until here.
        appliedProjectIdRef.current = accountProjectId;
        const loadedItems = project.sections.flatMap((section) => section.items);
        queue.replaceAll(loadedItems);
        setJobIds(loadedItems.map((item) => item.id));
        // Every part of the saved book, read the way the save wrote it (see
        // `metaFromProject`, tested as a round trip with the save).
        projectMeta.replaceMeta(metaFromProject(project));
        if (isPrintCardSize(project.settings.cardSize)) setCardSize(project.settings.cardSize);
        if (isRecipePrintTemplate(project.settings.template)) setTemplate(project.settings.template);
        setDoubleSided(project.settings.doubleSided);
        setShowPhoto(project.settings.showPhoto);
        setShowSourceUrl(project.settings.showSourceUrl);
        setShowDescription(project.settings.showDescription ?? true);
        setShowCutLines(project.settings.showCutLines);
        setThemeLooks(normalizeThemeLooks(project.settings.themeLooks, project.settings));
        if (source === "recovered" && account) {
          // The device's copy is on screen; the account's document is still
          // where it belongs. Take that document's identity and revision, and
          // leave no baseline, so the autosave sees these edits for what they
          // are and writes them up. See lib/unsavedLocalCopy.
          projectRevisionRef.current = Number(account.revision ?? 0);
          savedProjectIdRef.current = account.id;
          setSavedProjectId(account.id);
          setLastSavedAt(Number(account.updatedAt) || null);
          rememberWorkingBase(account.id, projectRevisionRef.current);
          markWorkingCopyEdited();
          lastSavedFingerprintRef.current = null;
          lastAttemptedFingerprintRef.current = null;
          lastSavedCookbookModeRef.current = savedProjectOpensAsCookbook(account);
        }
        if (source === "account") {
          projectRevisionRef.current = Number(project.revision ?? 0);
          savedProjectIdRef.current = project.id;
          setSavedProjectId(project.id);
          setLastSavedAt(Number(project.updatedAt) || null);
          rememberWorkingBase(project.id, projectRevisionRef.current);
          lastSavedFingerprintRef.current = LOADED_BASELINE;
          // Whatever this document loaded as IS the last thing it was saved
          // as — the same value just used to set `cookbookMode` above, so a
          // reopened project starts agreeing with itself.
          lastSavedCookbookModeRef.current = savedProjectOpensAsCookbook(project);
          setSaveStatus("saved");
        }
    };

    // Signed out there is no account to ask, so the shelf is the only answer
    // available — and for a book built or bought while signed out, it is the
    // right one. Only when the shelf has nothing either is "sign in" the honest
    // thing to say.
    if (!cookPilotUser) {
      if (shelved) {
        applyProject(shelved, "shelf");
        setProjectLoading(false);
        setProjectAccess(null);
        return;
      }
      setProjectLoading(false);
      setProjectAccess("needs-auth");
      return;
    }

    let cancelled = false;
    setProjectLoading(true);
    setProjectAccess(null);
    loadPrintProject(cookPilotUser.uid, accountProjectId)
      .then((project) => {
        if (cancelled) return;
        // The account copy is authoritative when it exists; the shelf is the
        // fallback for a book that hasn't been adopted into this account yet.
        if (project) {
          // …unless this device holds that same version plus edits the account
          // never received (the tab closed before autosave landed). Then the
          // device copy opens, and saves itself. Freshest first: the live
          // working copy, then what was filed on the way out.
          const unsaved = newerLocalCopy(project, [workingCopy, shelved]);
          if (unsaved) {
            applyProject(unsaved, "recovered", project);
            track("unsaved_edits_recovered", { source: unsaved === workingCopy ? "working_copy" : "shelf" });
            return;
          }
          applyProject(project, "account");
          return;
        }
        if (shelved) {
          applyProject(shelved, "shelf");
          return;
        }
        setProjectAccess("missing");
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn("RecipePrinter: could not open project", error);
        /**
         * A failed read is the absence of an answer, not proof the account
         * lacks the book — so this must NOT fall back to the shelf.
         *
         * It used to, on the reasoning that showing a copy we are holding beats
         * showing an error page about it. The reasoning was right about what a
         * cook wants to see and wrong about what the fallback does, because
         * this page has no way to show a shelved book without also arming a
         * write of it. `applyProject(…, "shelf")` deliberately leaves the save
         * identity unset, which routes the next autosave — and there is always
         * a next autosave, within 1.5s, with no edit required — through
         * `adoptAnonymousProject`, which takes the destination's revision
         * rather than checking it and therefore cannot conflict.
         *
         * So the old fallback spent a transient failure replacing a book edited
         * on another device with whatever this one last filed on its way out.
         * A book edited on a laptop and then opened on a phone with one bar is
         * the whole scenario.
         *
         * The `failed` screen below already says the true thing ("Your project
         * is safe, so it's worth another try") and its action is a reload,
         * which is a real fix for a read that failed once. The shelf copy is
         * untouched on disk and still listed in /projects either way.
         */
        setProjectAccess("failed");
      })
      .finally(() => {
        if (!cancelled) setProjectLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // The hydration methods are stable; the URL/account are the load identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountProjectId, cookPilotAuthReady, cookPilotUser?.uid, projectMeta.hydrated, queue.hydrated]);

  // A working copy keeps its project id in session/local storage, but only the
  // ?project= loader above knows that id already has a saved document behind it.
  // Arriving on /print without the param — the workspace's Print button, a
  // reload, a return visit — therefore left `savedProjectIdRef` null on a book
  // that was already saved, and the next autosave took the adoption path. So
  // reattach to the existing document before any save can run.
  useEffect(() => {
    if (accountProjectId) {
      setProjectAttachChecked(true);
      return;
    }
    if (!cookPilotAuthReady || !projectMeta.hydrated) return;
    // Signed out there is nothing to attach to, and — this is the part that
    // matters — nothing has been checked. Claiming otherwise used to leave the
    // flag standing at `true` from the signed-out session, so the save that
    // fires on signing in read a check belonging to no account and went ahead
    // without one. Every consumer of this flag is already paired with a
    // signed-in test, so leaving it unset here costs nothing and makes signing
    // in wait for its own answer.
    if (!cookPilotUser) return;
    if (savedProjectIdRef.current) {
      setProjectAttachChecked(true);
      return;
    }
    let cancelled = false;
    // Identity and revision only — the local copy is the newer draft here, so
    // its content must still autosave up to the document it belongs to. This
    // used to call `loadPrintProject`, which meant fetching the entire book to
    // read two numbers and throw the rest away, on every signed-in load of the
    // app's main screen.
    loadPrintProjectHead(cookPilotUser.uid, cookbookProjectId)
      .then((head) => {
        if (cancelled || !head) return;
        // This device still holds edits the account never got: a save failed
        // (offline, or a book too big for one document) and the page reloaded.
        // Marking the copy as in step and saying "Saved" here meant nothing
        // ever wrote them, and reopening the book from Projects after the tab
        // closed opened the account's older copy over them. So the edits stay
        // marked unsaved and are written against the version they were made
        // from: if the account has moved on since, that is the conflict prompt,
        // not an overwrite.
        const unsavedFrom = unsavedEditsBase(head.id);
        if (unsavedFrom !== null) {
          projectRevisionRef.current = unsavedFrom;
          savedProjectIdRef.current = head.id;
          setSavedProjectId(head.id);
          setLastSavedAt(head.updatedAt ?? null);
          // Null, not LOADED_BASELINE: the live document differs from what the
          // account holds, so the autosave writes it.
          lastSavedFingerprintRef.current = null;
          lastSavedCookbookModeRef.current = cookbookMode;
          return;
        }
        projectRevisionRef.current = head.revision;
        savedProjectIdRef.current = head.id;
        rememberWorkingBase(head.id, head.revision);
        setSavedProjectId(head.id);
        setLastSavedAt(head.updatedAt ?? null);
        // The other reattach path (the `?project=` loader above) sets these
        // same three right after finding its match; this one didn't, which
        // is the whole bug report — a refresh restored the ID (autosave
        // correctly kept targeting the real document) but never told
        // `saveStatus` or the header about it, so the Save button came back
        // for a project that was never actually unsaved.
        setSaveStatus("saved");
        // `LOADED_BASELINE` is a sentinel the autosave effect below already
        // knows how to consume: it seeds the real fingerprint from the
        // live document on its first pass instead of comparing against
        // nothing, which is what a bare `null` here would do — declaring
        // an untouched reload "changed" and firing a real save at nothing.
        lastSavedFingerprintRef.current = LOADED_BASELINE;
        // `loadPrintProjectHead` reads identity and revision only (see its
        // own doc comment) — not settings, so there's no saved `cookbookMode`
        // to read here the way the full-project loader above has one. The
        // live value is the right stand-in: nothing has changed it since
        // the save this is reattaching to, or there'd be a real edit to
        // autosave in the first place.
        lastSavedCookbookModeRef.current = cookbookMode;
      })
      .catch((error) => {
        console.warn("RecipePrinter: could not match the working copy to a saved project", error);
      })
      .finally(() => {
        if (!cancelled) setProjectAttachChecked(true);
      });
    return () => {
      cancelled = true;
    };
    // projectMeta.hydrated gates the id; the hydration methods themselves are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountProjectId, cookPilotAuthReady, cookPilotUser?.uid, projectMeta.hydrated, cookbookProjectId]);

  useEffect(() => {
    if (accountProjectId || !queue.hydrated) return;
    // Read the already-hydrated in-memory queue rather than re-reading (and
    // re-parsing) sessionStorage — the hook hydrated it from the same source on
    // mount. `queue.items` is read as a one-shot snapshot at hydration (and on
    // any ?ids= change), NOT a reactive dependency: re-running on every parse
    // would reset `initialQueueIdsRef` and clobber the merged/edited selection.
    const fullQueue = queue.items;
    initialQueueIdsRef.current = new Set(fullQueue.map((it) => it.id));
    const byId = new Map(fullQueue.map((it) => [it.id, it]));
    const idsFromUrl = idsParam.split(",").map((s) => s.trim()).filter(Boolean);
    const ids =
      (idsFromUrl.length > 0 ? idsFromUrl : readCurrentPrintJobIds()) ??
      fullQueue.filter((it) => it.status === "ready").map((it) => it.id);
    // Preserve the order from the current print job, keeping only ids that
    // resolve to a ready recipe or one of the book's own pages — the same set
    // `items` would project (see `projectPrintJob`).
    const printIds = ids.filter((id) => {
      const it = byId.get(id);
      return Boolean(it && it.status === "ready" && (it.recipe || isBookPage(it)));
    });
    setJobIds(printIds);
    // queue.items is read as an intentional snapshot (see above), not a trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountProjectId, idsParam, queue.hydrated]);

  /**
   * Capture → app handoff: finish the import a visitor started on a landing page.
   *
   * This used to happen on the home page, which is where the SEO capture blocks
   * pushed to. It lands here now because this is where the recipe becomes a
   * thing you can look at: the same paste used to arrive as a row in a list with
   * a Clear all over it, on a page that empties itself on arrival, which taught
   * brand-new visitors that the app holds a cart before it had shown them a
   * single printed card.
   *
   * Deliberately declared AFTER the job bootstrap above, and gated on the same
   * `queue.hydrated`, so effects run in that order: the bootstrap snapshots
   * `initialQueueIdsRef` from the hydrated queue first, which is what makes the
   * item this adds afterwards read as `isOursToAwait`. Get that the wrong way
   * round and the import is born already excluded, and never shows a placeholder
   * or a page.
   *
   * Consumed exactly once per mount, and consume-and-delete at the storage layer
   * (see lib/pendingImport), so a refresh can't re-import.
   *
   * On the home page this raced the mount-clear, and only a ref ordering kept
   * the two apart. Nothing here clears anything, so there is no race left.
   */
  useEffect(() => {
    if (!queue.hydrated || consumedPendingImportRef.current) return;
    consumedPendingImportRef.current = true;
    let cancelled = false;
    void takePendingImport().then((pending) => {
      if (cancelled || !pending) return;
      // The homepage's Cookbook tab carries its choice the same way "New
      // cookbook" from the library does — `cookbookIntent` on project meta,
      // set by `startNewProject({ cookbook: true })` right before the
      // handoff. Consumed HERE rather than left to the separate
      // cookbookIntent effect further down: that one waits on `items` to
      // finish hydrating, and the recipe this same pending import is about
      // to start parsing can resolve before it gets there. A roundup link or
      // a multi-recipe photo blooms into every recipe it found only while
      // `cookbookMode` is already true (see `singleRecipeOnlyRef` in
      // lib/queue.ts) — so the scaffold has to land before `queue.addX`
      // below, not sometime after it.
      //
      // `offerAfter: true`, unlike the library's "New cookbook" flow: the
      // homepage tab dropped its own pricing banner in favor of this dialog
      // doing that job once the book is actually built, over the finished
      // article rather than a bare choice of tabs.
      // The book is switched on inside `beginCookbookBuild`'s timer, after
      // the import below has already started, so the queue's own cookbook
      // gate still reads "cards" for it. Saying so here keeps the import
      // meter off a recipe that is landing in a book (lib/importMeter).
      const intoNewBook = Boolean(projectMeta.meta.cookbookIntent && !projectMeta.meta.cookbookMode);
      if (intoNewBook) {
        projectMeta.clearCookbookIntent();
        // A book made from recipe cards had its own dialog first, so it skips
        // the welcome (see MakeCookbookDialog).
        beginCookbookBuild({ offerAfter: !projectMeta.meta.bookFromCards, followImport: pending.kind !== "empty" });
      }
      const importOptions = { meterExempt: intoNewBook };
      // A cookbook begun with nothing in it: the book is built above, and
      // there is no recipe to add.
      if (pending.kind === "empty") return;
      // A landing page's capture block means "start me a fresh recipe",
      // never "add to whatever is already open" — the whole point of that
      // page is a free, single-recipe import (see SeoCapture's own file
      // comment). Import one, then use Back to return to the SEO page you
      // came from (the project you just built is still sitting on /print)
      // and submit a second link there, and it used to land in that SAME
      // project — which on the free tier meant either silently growing a
      // batch-print job nobody paid for, or (an earlier version of this
      // fix) refusing the second recipe outright. Neither is right: the
      // cook didn't ask to combine two recipes, they asked to import a
      // different one. Clearing first makes the second import replace the
      // first, the same "fresh start" the capture block always promised —
      // and it only applies on the free tier, where nothing could have
      // been printed as a batch anyway; Pro and cookbook mode keep
      // accumulating recipes across imports, same as before.
      //
      // Recomputed here rather than reusing the outer `multiRecipeAddLocked`
      // on purpose: that one is derived from `items`, which is itself
      // projected through `jobIds` — and `jobIds` is only set by a LATER
      // bootstrap effect that reads a separately-persisted job-id list,
      // which can still be empty on a brand-new mount even once the queue
      // itself already holds the earlier recipe. `queue.items` doesn't go
      // through that second hop: `useQueue`'s hydration sets it in the same
      // batch as `hydrated`, so it's already correct the moment this effect
      // (gated on `queue.hydrated`) runs — which is exactly the fresh-mount
      // case this happens in (Back always remounts this page).
      const recipeCountNow = queue.items.filter(
        (it) => it.status === "ready" && Boolean(it.recipe),
      ).length;
      //
      // This runs before the purchase SDK has answered, so a Pro member is
      // told apart by what this browser last knew (`captureImportStartsFresh`).
      // Without that, every import a Pro member sent from a landing page
      // wiped the recipes they had paid to print together.
      const startsFresh = captureImportStartsFresh({
        customerInfo: effectiveCustomerInfo.customerInfo,
        cookbookMode,
        template,
        selectedPremiumTemplate,
        cardSize,
        recipeCount: recipeCountNow,
        entitlementLoaded: customerInfoStatus === "ok",
        rememberedPro: importsKnownUnlimited(),
      });
      if (startsFresh) queue.clear();
      if (pending.kind === "url") queue.addUrl(pending.url, importOptions);
      else if (pending.kind === "text") queue.addText(pending.text, importOptions);
      // A library pick of several was allowed by the page it was made on,
      // which had already read the account as Pro (see `pickedAsMulti`).
      else if (pending.kind === "ready")
        queue.addReadyRecipes(pending.recipes, { ...importOptions, pickedAsMulti: pending.recipes.length > 1 });
      // Files, not data URLs: the decode now happens HERE, inside `runParse`,
      // so the placeholder row goes up first and the photo is worked on in
      // front of the cook instead of behind a spinner on the page they left.
      else if (pending.kind === "imageFiles") queue.addImageFiles(pending.files, pending.label, importOptions);
      else if (pending.kind === "images") queue.addImages(pending.images, pending.label, importOptions);
    });
    return () => {
      cancelled = true;
    };
    // The queue's add methods are stable; `hydrated` is the only real trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.hydrated]);

  /**
   * Whether this project exists in the account — not merely whether someone is
   * signed in. `savedProjectId` is set by a save, by adopting an anonymous
   * draft, and by opening a project from the profile; it is null for a draft
   * nobody has kept yet.
   *
   * Two things hang off it. The bar shows the project's NAME only once there is
   * a project to name (until then the name is a stand-in derived from the first
   * recipe, and renaming it would change something nothing remembers). And
   * saving becomes automatic: once a copy exists, every later edit belongs to
   * it, and asking someone to press Save again to keep a book they already told
   * us to keep is asking them to do our bookkeeping.
   */
  const savedToProfile = Boolean(cookPilotUser) && savedProjectId !== null;

  /**
   * Which projects write themselves to the account, without being asked: the
   * ones somebody asked us to keep, and only those. One rule, both kinds.
   *
   * Once a copy exists, every edit after that is an edit to a thing in your
   * library, so it goes there on its own. Until then nothing is written and the
   * bar makes no claim. What starts the first copy is `keptAutomatically` (a
   * cookbook, or a second recipe) or a signed-out cook signing in to keep it.
   *
   * Cookbooks used to be exempt — `isCookbookDocument` was ORed in here, so a
   * book autosaved from its first edit on the reasoning that building one was
   * deliberate enough to count as asking. Two things were wrong with that. A
   * card job that had once been a cookbook still carries the book in
   * `stashedCookbook`, so it counted too: printing a few cards, looking at what
   * a cookbook would be, and coming back put an ordinary print job into the
   * autosaving state — which is where the header went quiet and said "Saved"
   * about a document nobody had asked for. And a save that happens without
   * being asked is a save nobody watches: when one silently stopped landing,
   * there was no button and no moment where a cook could have noticed.
   */
  const autosaveEnabled = savedToProfile;

  /**
   * `autosaveEnabled` alone answers "has this document ever been saved" —
   * not "has THIS MODE of it." Comparing `lastSavedCookbookModeRef` (set on
   * every successful save and on load — see its own comment) against the
   * CURRENT `cookbookMode` is what closes the gap: a cards project already
   * saved keeps autosaving cards edits normally (the two already agree), but
   * the moment `cookbookMode` flips to `true` in memory without a save
   * having happened yet, they disagree and every automatic save site below
   * stands down until an explicit Save press brings them back into
   * agreement. Explicit saves (a button press, a completed purchase, the
   * sign-in-intent replay) are untouched by this — they should always be
   * allowed to save regardless of which mode was last agreed to, since an
   * explicit save is exactly what restores agreement.
   */
  const autosaveEnabledForCurrentMode = autosaveEnabled && lastSavedCookbookModeRef.current === cookbookMode;

  /**
   * The two kinds of job a signed-in cook never has to ask us to keep.
   *
   * A cookbook is kept from the moment it exists: it is deliberate, and it is
   * the thing most worth not losing. A card job is kept once it has a second
   * recipe: one recipe is a quick print that should not feel like a project,
   * two is something a cook is putting together and will want back. Neither
   * has a Save button. Below that (one card) nothing is written until the job
   * grows or somebody presses the save cloud, and a job saved once stays kept
   * (`everKeptProjectId`).
   *
   * This is the one save nobody presses. It fires once per project, after the
   * build reveal has finished so the book that lands is the finished one and
   * not the empty shell, and it hands over to the ordinary autosave the moment
   * it lands (`savedProjectId` is set, and `lastSavedCookbookModeRef` now
   * agrees with the mode). It is level-triggered, not an event on "a recipe
   * was added": a job that reaches two recipes while signed out is kept the
   * moment its cook signs in, and a job restored with several recipes is not a
   * quick print either.
   *
   * The reasons cookbooks lost this before are answered differently. A card
   * job that was once a cookbook no longer counts as one — the switch back to
   * recipe cards is gone, and this reads `cookbookMode`, never the stash. And
   * the save is not silent: the header says "Saving…" then "Saved", the first save of a card job says so in a toast,
   * and a failure surfaces in the header with a retry.
   */
  const keptOnItsOwnRef = useRef<string | null>(null);
  useEffect(() => {
    if (savedProjectId) setEverKeptProjectId(savedProjectId);
  }, [savedProjectId]);
  const keptAutomatically = keepsItself({
    cookbookMode,
    recipeCount: items?.length ?? 0,
    cardsFromCookbook: projectMeta.meta.cardsFromCookbook,
    askedToKeep: everKeptProjectId !== null && everKeptProjectId === cookbookProjectId,
  });
  useEffect(() => {
    if (!cookPilotUser || !keptAutomatically || savedToProfile) return;
    if (projectLoading || !projectAttachChecked || cookbookBuilding || !items) return;
    if (!hasSomethingToSave({ itemCount: items.length, cookbook: cookbookMode })) return;
    if (keptOnItsOwnRef.current === cookbookProjectId) return;
    keptOnItsOwnRef.current = cookbookProjectId;
    // A save is already carrying this job (a sign-in intent replayed just
    // before this ran). It reports itself, and a failure has its own retry.
    if (saveInFlightRef.current) return;
    quietFirstSaveRef.current = cookbookMode;
    void handleSaveProject();
    // handleSaveProject reads the latest render state, like the autosave below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cookPilotUser,
    keptAutomatically,
    savedToProfile,
    projectLoading,
    projectAttachChecked,
    cookbookBuilding,
    items,
    cookbookProjectId,
  ]);

  /* ── Linked recipes ──────────────────────────────────────────────────────
     A recipe used in a cookbook and in the cards printed from it is one
     recipe: an edit in either reaches the other (lib/linkedRecipes). */

  /**
   * The Pro dialog's "go back to free" link (Amelia, 2026-12-07): puts back
   * exactly the Pro choices that stopped Print or download, so the next press
   * goes through. A Pro theme becomes Document, 4×6 becomes Full page, and
   * Customize theme's Pro changes and any part's own text size go back to
   * normal; the theme's free background choice stays. Never recipes: more
   * than one recipe gets no link (lib/proUpgradeCopy `lockRevertLabel`).
   *
   * It doesn't print by itself: on an iPhone Print only works inside the
   * cook's own press (lib/printGesture), and this press changed the deck.
   * The toast says it's ready and carries Undo, which puts every one back.
   */
  function revertProChoices() {
    const before = { template, cardSize, themeLooks };
    const resizedParts: Array<{ page: string; element: string; textSize: number }> = [];
    if (fontScaleLocked) {
      for (const [page, look] of Object.entries(projectMeta.meta.pageLooks ?? {})) {
        for (const [element, style] of Object.entries(look.elements ?? {})) {
          if (style.textSize !== undefined && style.textSize !== 1) {
            resizedParts.push({ page, element, textSize: style.textSize });
          }
        }
      }
    }
    const freeLook = {
      fontScale: DEFAULT_FONT_SCALE,
      photoScale: DEFAULT_PHOTO_SCALE,
      accent: null,
      posterColor: null,
      utensil: null,
      stacked: false,
      titleFont: null,
      textFont: null,
    };
    const nextTemplate = themeLocked ? "document" : template;
    if (themeLocked) pickTemplate(nextTemplate);
    if (cardSizeLocked) setCardSize("letter");
    // The theme the deck ends on, so a Document look someone once customized
    // can't put a new lock in place of the old one.
    if (fontScaleLocked || themeLocked) setThemeLooks((looks) => withLook(looks, nextTemplate, freeLook));
    for (const part of resizedParts) projectMeta.setElementStyle(part.page, part.element, { textSize: undefined });
    setShowProUpgradeDialog(false);
    const verb = proUpgradeTrigger === "download_button" ? "download" : "print";
    const message = `Back to free settings. Ready to ${verb}.`;
    showToast(message, {
      label: "Undo",
      run: () => {
        if (before.template !== nextTemplate) pickTemplate(before.template);
        setCardSize(before.cardSize);
        setThemeLooks(before.themeLooks);
        for (const part of resizedParts) projectMeta.setElementStyle(part.page, part.element, { textSize: part.textSize });
      },
    });
  }
  /** "Updated in … too" is said once per project, not on every keystroke. */
  const toldLinkedPushRef = useRef<string | null>(null);
  const linkedRecipes = useLinkedRecipes({
    uid: cookPilotUser?.uid ?? null,
    savedProjectId: savedToProfile ? savedProjectId : null,
    ready: queue.hydrated && !projectLoading && projectAttachChecked && items !== null,
    items: items ?? null,
    getQueue: queue.getItems,
    commitQueue: queue.restoreItems,
    // The same field changed here and somewhere else. The version on screen
    // was kept; Undo puts the other one back instead (as an edit, so it syncs
    // out and can itself be undone).
    onConflicts: (conflicts) => {
      const message =
        conflicts.length === 1
          ? `Kept your change to ${conflicts[0]!.title}. It was also changed in another project.`
          : `Kept your changes to ${conflicts.length} recipes. They were also changed in another project.`;
      showToast(message, {
        label: "Undo",
        run: () => {
          for (const { itemId, conflicts: fields } of conflicts) {
            const current = queue.getItems().find((item) => item.id === itemId);
            if (!current?.recipe) continue;
            const theirs = Object.fromEntries(fields.map(({ field, theirs: value }) => [field, value]));
            queue.updateRecipe(itemId, applyRemoteFields(current.recipe, theirs));
          }
        },
      });
    },
    // An edit here just changed the same recipe in another saved project. Said
    // once, with the way back: Undo takes the edit back here, and that reaches
    // the other project the same way.
    onPushed: (names) => {
      if (toldLinkedPushRef.current === cookbookProjectId) return;
      toldLinkedPushRef.current = cookbookProjectId;
      const step = latestHistoryStep();
      const message = `Updated in ${names.length === 1 ? names[0] : `${names.length} projects`} too.`;
      showToast(message, {
        label: "Undo",
        run: () => {
          if (step !== null && latestHistoryStep() === step) undoEdit();
        },
      });
    },
  });
  /**
   * The organizer's Replace (lib/organizeReplace): every changed recipe in one
   * synchronous burst, so the edit history takes it as ONE step and a linked
   * recipe syncs out like any edit. The toast carries the only way back from
   * across the book at once, which is what earns it a toast (lib/useToast).
   */
  const replaceInRecipes = useCallback(
    (changes: Array<{ id: string; recipe: Recipe }>, count: number) => {
      const before = changes
        .map(({ id }) => queue.getItems().find((item) => item.id === id))
        .filter((item): item is QueueItem & { recipe: Recipe } => Boolean(item?.recipe))
        .map((item) => ({ id: item.id, recipe: item.recipe }));
      for (const { id, recipe } of changes) queue.updateRecipe(id, recipe);
      const step = latestHistoryStep();
      const recipes = changes.length === 1 ? "1 recipe" : `${changes.length} recipes`;
      const message = count === 1 ? `Replaced 1 match in ${recipes}` : `Replaced ${count} matches in ${recipes}`;
      showToast(message, {
        label: "Undo",
        run: () => {
          if (step !== null && latestHistoryStep() === step) undoEdit();
          else for (const { id, recipe } of before) queue.updateRecipe(id, recipe);
        },
      });
    },
    // `queue.updateRecipe` and `getItems` are stable; the toast setters are state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queue.updateRecipe, queue.getItems],
  );
  /** The rail's quiet line under a linked recipe: where else it is. */
  const linkedNote = useCallback(
    (itemId: string): string | null => {
      const names = linkedRecipes.alsoIn(itemId);
      if (names.length === 0) return null;
      return names.length === 1 ? `Also in ${names[0]}` : `Also in ${names[0]} and ${names.length - 1} more`;
    },
    [linkedRecipes],
  );

  const savedRecipesSource = useMemo(
    () =>
      cookPilotUser && !swapDialogOpen
        ? {
            uid: cookPilotUser.uid,
            currentProjectId: cookbookProjectId,
            // Recipes the cook already has: previewed in full on any plan, the
            // same as a book's recipes printed as cards. Printing more than one
            // card is what asks for Pro; a book's free size still applies.
            onAdd: (copies: QueueItem[]) => queue.addReadyRecipes(copies, { pickedAsMulti: true }),
          }
        : null,
    // `addReadyRecipes` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cookPilotUser, swapDialogOpen, cookbookProjectId],
  );

  /** Recipe cards offer "Make a cookbook" from their ⋯, unless they were
      printed from a cookbook in the first place. Signed in only: the recipes a
      free book can't hold yet wait in the saved card project, and buying the
      book needs an account anyway. */
  const makeCookbookOffered =
    Boolean(cookPilotUser) && !cookbookMode && !projectMeta.meta.cardsFromCookbook && recipeCount > 0;

  const [makeCookbookOpen, setMakeCookbookOpen] = useState(false);
  /** Free cards' "Add more" offers a cookbook beside Pro (AddMoreChoiceDialog).
      Signed out too: a free cook's cards hold fewer recipes than a free book,
      so none are left waiting in a card project nobody saved. */
  const addMoreCookbookOffered = !cookbookMode && !projectMeta.meta.cardsFromCookbook && recipeCount > 0;
  const [addMoreChoiceOpen, setAddMoreChoiceOpen] = useState(false);
  // A plan chosen on the Add more paywall by a signed-out cook: the Pro
  // dialog opens on sign-in for it rather than on its own plan step.
  const [proSignInCycle, setProSignInCycle] = useState<ProBillingCycle | undefined>(undefined);
  const [printCardsOpen, setPrintCardsOpen] = useState(false);
  const [printCardsInitialIds, setPrintCardsInitialIds] = useState<string[]>([]);
  /** Opens "Print as recipe cards" with these recipes ticked: the rail's
      selection, or the recipe on screen. */
  function openPrintAsCards(ids?: string[]) {
    const initial =
      ids ??
      (effectiveRailSelection.size > 0
        ? orderedRailSelection()
        : activeNavItem?.kind === "recipe"
          ? [activeNavItem.recipeId]
          : []);
    setPrintCardsInitialIds(initial);
    setPrintCardsOpen(true);
  }

  /**
   * Opens the chosen recipes as a new card job, saved to Projects.
   *
   * With `keepInSync` (the dialog's checkbox, on by default) each recipe joins
   * (or starts) its shared record, so an edit on a card reaches the book and
   * the other way round. Without it the cards are separate copies, to trim for
   * a card without touching the book. The copies travel to /print through the ordinary
   * pending-import hand-off, by way of /print-cards, which sets the book aside
   * the way "New recipe cards" does. The book is saved on the way out, like
   * leaving by the logo. Signed out there is no account to share through, so
   * the cards are plain copies of a book nobody has saved.
   */
  async function printRecipesAsCards(itemIds: string[], keepInSync: boolean) {
    const chosen = itemIds
      .map((id) => items?.find((item) => item.id === id))
      .filter((item): item is QueueItem & { recipe: Recipe } => Boolean(item?.recipe) && item?.status === "ready");
    if (chosen.length === 0) return;
    const copies = await copiesForNewJob(chosen, keepInSync);
    // Cards kept in step with the book show the lines the book shows (see
    // `cardSwitchesFromCookbook`); separate copies start as any new cards do.
    if (copies.some((copy) => copy.link)) sessionStore.setJson(CARDS_FROM_COOKBOOK_KEY, cardSwitchesFromCookbook(fieldSwitches));
    else sessionStore.remove(CARDS_FROM_COOKBOOK_KEY);
    sessionStore.remove(BOOK_FROM_CARDS_KEY);
    track("print_as_cards", { recipeCount: copies.length, linked: copies.some((copy) => copy.link) });
    await leaveForNewJob(copies);
  }

  /**
   * "Make a cookbook" from a card job: a new cookbook holding these cards'
   * recipes, linked like "Print as recipe cards" the other way round.
   *
   * A free book holds ten (FREE_COOKBOOK_RECIPES): the first ones come in, and the
   * rest stay where they already are, in this card project. The book remembers
   * it (`fillFromProjectId`) and takes the rest from it once it is bought, so
   * nothing is held anywhere new, and nothing waits on a dialog being answered
   * or survives only in a page that checkout might reload. The welcome every new
   * book opens with says how many are waiting.
   */
  async function makeCookbookFromCards(keepInSync: boolean) {
    const recipes = (items ?? []).filter(
      (item): item is QueueItem & { recipe: Recipe } => Boolean(item.recipe) && item.status === "ready" && !isBookPage(item),
    );
    if (recipes.length === 0) return;
    const first = IMPORT_ALLOWANCE_LIVE && !proBookMember ? recipes.slice(0, FREE_COOKBOOK_RECIPES) : recipes;
    const waitingIds = recipes.slice(first.length).map((item) => item.id);
    const waiting = waitingIds.length;
    const copies = await copiesForNewJob(first, keepInSync);
    sessionStore.remove(CARDS_FROM_COOKBOOK_KEY);
    sessionStore.setJson(BOOK_FROM_CARDS_KEY, {
      projectId: savedToProfile && cookPilotUser ? cookbookProjectId : null,
      waitingIds,
      linked: keepInSync,
    });
    track("make_cookbook_from_cards", { recipeCount: recipes.length, waiting, linked: copies.some((copy) => copy.link) });
    await leaveForNewJob(copies);
  }

  /** The new job's copies of these recipes: linked to them when `linked` and
      signed in (lib/linkedRecipeStore), plain copies otherwise. */
  async function copiesForNewJob(
    chosen: Array<QueueItem & { recipe: Recipe }>,
    linked: boolean,
  ): Promise<QueueItem[]> {
    const owner = linked ? (cookPilotUser?.uid ?? null) : null;
    const { shareRecipe } = await import("@/lib/linkedRecipeStore");
    return Promise.all(
      chosen.map(async (item): Promise<QueueItem> => {
        const shared = recipeToShare(item.recipe, projectMeta.meta.itemPlacements?.[item.id], ownPhotosOnly);
        const joined = owner
          ? await shareRecipe(owner, {
              projectId: cookbookProjectId,
              member: savedToProfile,
              itemId: item.id,
              recipe: item.recipe,
              shared,
              link: item.link,
            })
          : { recipe: shared, link: undefined };
        return {
          id: newItemId(),
          method: item.method,
          source: item.source,
          originalUrl: item.originalUrl,
          status: "ready",
          title: joined.recipe.title || item.title,
          recipe: joined.recipe,
          ...(joined.link ? { link: joined.link } : {}),
          localPhotoId: joined.link ? undefined : item.localPhotoId,
          addedAt: Date.now(),
        };
      }),
    );
  }

  /** Hands the copies to a new job by way of /print-cards, which sets this
      project aside first, and saves this one on the way out, exactly as
      leaving by the logo does. */
  async function leaveForNewJob(copies: QueueItem[]) {
    if (!(await stashPendingImport({ kind: "ready", recipes: copies }))) throw new Error("Hand-off refused");
    if (autosaveEnabledForCurrentMode && queue.items.some((item) => item.status === "ready" && item.recipe)) {
      const worthSaving = shouldSaveOnLeave(
        {
          saveInFlight: saveInFlightRef.current,
          saveQueued: queuedSaveRef.current !== null,
          lastSavedFingerprint: lastSavedFingerprintRef.current,
        },
        () => printProjectFingerprint(items, projectMeta.meta, currentLayoutSettings()),
      );
      if (worthSaving) void handleSaveProject();
    }
    leavingHomeRef.current = true;
    setPrintCardsOpen(false);
    setMakeCookbookOpen(false);
    setAddMoreChoiceOpen(false);
    navigateAfterOverlayHistory(() => router.push("/print-cards"));
  }

  /**
   * A book made from recipe cards, now bought: the recipes that didn't fit the
   * free book come in from the card project they waited in. Only ever after a
   * confirmed purchase of THIS book (`isCookbookProjectUnlocked`), never while
   * the purchase check is still loading, and once: the marker is cleared first.
   */
  const fillingFromCardsRef = useRef(false);
  useEffect(() => {
    const sourceId = projectMeta.meta.fillFromProjectId;
    const owner = cookPilotUser?.uid;
    const bookBought = cookbookAccessStatus === "unlocked" || isCookbookProjectUnlocked(cookbookProjectId);
    if (fillingFromCardsRef.current) return;
    if (!waitingRecipesMayArrive({ waitingIn: sourceId, signedIn: Boolean(owner), cookbookMode, bookBought, pro: proBookMember })) return;
    if (!sourceId || !owner) return;
    fillingFromCardsRef.current = true;
    void (async () => {
      try {
        const [{ loadPrintProject }, { linkedRecipeId }] = await Promise.all([
          import("@/lib/printProjects"),
          import("@/lib/linkedRecipeStore"),
        ]);
        const source = await loadPrintProject(owner, sourceId);
        // Exactly the ones left out when the book was made, in the cards'
        // order. One the cook has since added to the book by hand (it is
        // linked to the same recipe) isn't added twice; one deleted from the
        // cards is simply gone.
        const waitingIds = new Set(projectMeta.meta.fillFromItemIds ?? []);
        const inBook = new Set(queue.getItems().flatMap((item) => (item.link ? [item.link.id] : [])));
        const rest = (source?.sections ?? [])
          .flatMap((section) => section.items)
          .filter(
            (item): item is QueueItem & { recipe: Recipe } =>
              waitingIds.has(item.id) && Boolean(item.recipe) && item.status === "ready" && !isBookPage(item),
          )
          .filter((item) => !inBook.has(item.link?.id ?? linkedRecipeId(sourceId, item.id)));
        const { shareRecipe } = await import("@/lib/linkedRecipeStore");
        // Kept the same as the cards, or separate copies: what the cook chose
        // when the book was made.
        const linked = projectMeta.meta.fillFromLinked !== false;
        const copies = await Promise.all(
          rest.map(async (item): Promise<QueueItem> => {
            if (!linked) {
              return {
                id: newItemId(),
                method: item.method,
                source: item.source,
                originalUrl: item.originalUrl,
                status: "ready",
                title: item.recipe.title || item.title,
                recipe: item.recipe,
                addedAt: Date.now(),
              };
            }
            const joined = await shareRecipe(owner, {
              projectId: sourceId,
              member: true,
              itemId: item.id,
              recipe: item.recipe,
              shared: item.recipe,
              link: item.link,
            });
            return {
              id: newItemId(),
              method: item.method,
              source: item.source,
              originalUrl: item.originalUrl,
              status: "ready",
              title: joined.recipe.title || item.title,
              recipe: joined.recipe,
              link: joined.link,
              addedAt: Date.now(),
            };
          }),
        );
        projectMeta.clearFillFrom();
        const added = copies.length > 0 ? queue.addReadyRecipes(copies, { pickedAsMulti: true }) : 0;
        if (added > 0) showToast(added === 1 ? "We added your other recipe." : `We added your other ${added} recipes.`);
      } catch (error) {
        // Tried again on the next visit: the marker is still there.
        fillingFromCardsRef.current = false;
        console.warn("RecipePrinter: could not add the rest of the cards' recipes", error);
      }
    })();
    // The queue and meta setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectMeta.meta.fillFromProjectId, cookPilotUser, cookbookMode, cookbookAccessStatus, cookbookProjectId, proBookMember]);


  /**
   * How many recipes a cookbook holds, at the top of the page rail, above Add
   * recipes. There is no separate name for the book here: its title is the one
   * on its cover, edited on the page itself. Whether it's saved is said in the
   * header, beside Buy & download, the same as for recipe cards
   * (`renderSaveControl`).
   */
  const bookStatusLine = (source: "rail" | "pages") => (
    <div className="recipe-page-rail__book">
      <p className="recipe-page-rail__book-meta">
        <span>
          {bookRoom === null
            ? `${recipeCount} ${recipeCount === 1 ? "recipe" : "recipes"}`
            : `${recipeCount} of ${FREE_COOKBOOK_RECIPES} free`}
        </span>
        {bookRoom !== null ? <span aria-hidden="true">·</span> : null}
        {bookRoom !== null ? (
          <button
            type="button"
            className="recipe-page-rail__book-buy"
            onClick={() => buyCookbookAndStay(source)}
            disabled={cookbookPurchaseBusy}
          >
            Buy now
          </button>
        ) : null}
      </p>
    </div>
  );
  const railBookHeader = cookbookMode ? bookStatusLine("rail") : null;


  // The moment the book changes, record that the working copy is ahead of its
  // saved revision (lib/workingBase), so a tab closed before the autosave below
  // lands still knows, when reopened, that its device copy holds edits. Before
  // the autosave effect on purpose: that effect's first pass after a load turns
  // LOADED_BASELINE into a real fingerprint, and the load itself is no edit.
  useEffect(() => {
    if (!savedProjectIdRef.current) return;
    if (lastSavedFingerprintRef.current === LOADED_BASELINE || lastSavedFingerprintRef.current === null) return;
    markWorkingCopyEdited();
    // savedProjectIdRef/lastSavedFingerprintRef are read as of this change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, projectMeta.meta, cardSize, template, doubleSided, showPhoto, showSourceUrl, showCutLines, showDescription]);

  useEffect(() => {
    if (projectLoading || !projectAttachChecked || !items) return;
    if (!hasSomethingToSave({ itemCount: items.length, cookbook: cookbookMode })) return;
    // A draft nobody asked to keep, or a mode nobody has saved yet. The
    // status this project does show is the draft effect's business, below.
    if (!autosaveEnabledForCurrentMode) return;
    // Lazily computed — the fingerprint is a JSON.stringify of the whole book, so
    // it's produced only where actually needed (the load baseline below, and once
    // per debounce settle inside the timer), never eagerly on every keystroke.
    const fingerprint = () =>
      printProjectFingerprint(items, projectMeta.meta, currentLayoutSettings());
    if (lastSavedFingerprintRef.current === LOADED_BASELINE) {
      lastSavedFingerprintRef.current = fingerprint();
      return;
    }
    if (saveStatus === "conflict") return;
    // Debounce the whole change: only when edits settle for 1.5s do we compute the
    // fingerprint and decide whether to save. The change-detection and retry guard
    // therefore run inside the timer, against that single settled fingerprint.
    const timer = window.setTimeout(() => {
      const fp = fingerprint();
      // Only autosave once per genuine content change — see `autosaveVerdict`,
      // which explains the retry storm this stands between the page and.
      if (
        autosaveVerdict(fp, lastSavedFingerprintRef.current, lastAttemptedFingerprintRef.current) !==
        "save"
      ) {
        return;
      }
      lastAttemptedFingerprintRef.current = fp;
      void handleSaveProject();
    }, 1500);
    return () => window.clearTimeout(timer);
    // handleSaveProject intentionally reads the latest render state after the debounce.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    items,
    projectMeta.meta,
    cardSize,
    template,
    doubleSided,
    showPhoto,
    showSourceUrl,
    showCutLines,
    // Was missing, and the fingerprint reads it: toggling the website blurb on
    // or off changed what a save WOULD write while leaving nothing to notice
    // the change, so that setting alone never triggered an autosave. It rode
    // along silently with the next unrelated edit, or was lost with the tab.
    showDescription,
    themeLooks,
    projectLoading,
    projectAttachChecked,
    autosaveEnabledForCurrentMode,
    saveStatus,
  ]);

  /**
   * A kept card job that has had every recipe removed leaves the account.
   * (A cookbook doesn't: it is saved empty, see `hasSomethingToSave`.)
   *
   * Nothing writes an empty card job (`currentProject` answers null for one, so
   * neither autosave nor Save can), which left the account holding the LAST
   * non-empty copy: delete the final recipe, reopen the book, and the recipe
   * was back. So instead of the empty version being saved, the saved version
   * goes, and the page is an unsaved draft again. Add a recipe and it is kept
   * afresh by the effect above, the same way any new book is.
   *
   * Narrow on purpose, because this removes a document:
   *  - `jobIds` empty, not `items`: `jobIds` shrinks only when a recipe is
   *    removed, while `items` also drops a recipe that is re-importing.
   *  - A real baseline: a book that OPENED empty never set one past
   *    `LOADED_BASELINE`, so a bad load can never be taken as a deletion.
   *  - Never a cookbook, and never a project that is paid for: the purchase
   *    is tied to that project.
   *  - Never over a save in flight or waiting, which would write it back.
   * Photos are kept (`keepAssets`): the cover may still use them when the book
   * is kept again.
   */
  useEffect(() => {
    if (!cookPilotUser || !savedToProfile) return;
    if (projectLoading || !projectAttachChecked || cookbookBuilding) return;
    if (jobIds === null || jobIds.length > 0) return;
    const baseline = lastSavedFingerprintRef.current;
    if (baseline === null || baseline === LOADED_BASELINE) return;
    if (saveStatus === "conflict" || saveStatus === "saving") return;
    const projectId = savedProjectIdRef.current;
    if (!projectId) return;
    // A cookbook is saved empty, so emptying one never takes it away.
    if (cookbookMode) return;
    if (isCookbookProjectUnlocked(projectId)) return;
    const uid = cookPilotUser.uid;
    const timer = window.setTimeout(() => {
      if (saveInFlightRef.current || queuedSaveRef.current) return;
      if (savedProjectIdRef.current !== projectId) return;
      savedProjectIdRef.current = null;
      setSavedProjectId(null);
      setLastSavedAt(null);
      projectRevisionRef.current = 0;
      forgetWorkingBase();
      lastSavedFingerprintRef.current = null;
      lastAttemptedFingerprintRef.current = null;
      keptOnItsOwnRef.current = null;
      setSaveStatus(null);
      deletePrintProject(uid, projectId, { keepAssets: true }).catch((error) => {
        console.warn("RecipePrinter: could not remove an emptied project", error);
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    cookPilotUser,
    savedToProfile,
    projectLoading,
    projectAttachChecked,
    cookbookBuilding,
    jobIds,
    saveStatus,
    cookbookMode,
  ]);

  // The effect that used to sit here cleared the save status whenever this
  // project was not autosaving, to stop a stale "Saved" standing after a sign
  // out. It also cleared the status of the FIRST save — the one press that
  // turns autosave on — so that press reported neither its progress nor its
  // failure. Signing out is handled where it happens: the account-change effect
  // above resets the save identity and the status together, which is the only
  // event that can make this project's status a lie about somebody else's.

  useEffect(() => {
    const online = () => {
      if (saveStatus === "offline") void handleSaveProject();
    };
    const offline = () => {
      // Same reasoning as the debounce effect: a mode that hasn't been
      // explicitly saved yet has nothing pending to report as "offline."
      if (autosaveEnabledForCurrentMode) setSaveStatus("offline");
    };
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveStatus, autosaveEnabledForCurrentMode]);

  // Flush a pending save when the tab goes away. `pagehide` is the reliable
  // teardown signal (fires on close/navigation, and on mobile bfcache freeze);
  // `visibilitychange` → hidden covers backgrounding the tab/app, which on
  // mobile is often the last callback before the page is discarded. Registered
  // once — the work is delegated to flushOnHideRef, which always holds the
  // current book.
  //
  // The cleanup flushes too, and that case is not covered by either event.
  // Every in-app exit from this page — the header logo, "Back to your recipes",
  // a link to /projects — is a client-side `next/link` navigation, which fires
  // NEITHER `pagehide` NOR `visibilitychange`: the document never goes away, only
  // this component does. So the one exit route people actually take was the one
  // route that never flushed, and an edit made inside the 1.5s autosave debounce
  // was dropped on the way out. Unmounting is itself a teardown — the same
  // reasoning (and the same fix) as the meta-write flush in lib/project.ts.
  //
  // Safe to fire on every unmount: `flushOnHideRef` no-ops unless autosave is on
  // and the fingerprint actually differs from the last saved one, and the request
  // it starts is not tied to this component's lifetime, so it completes after the
  // page is gone.
  useEffect(() => {
    const flush = () => flushOnHideRef.current();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, []);

  // Pulls recipes added via the Add recipe dialog into this print job once
  // they finish parsing — keeps running even after the dialog closes, so a
  // slow parse still lands here. `initialQueueIdsRef` excludes anything that
  // was already queued (but not selected for this job) before the dialog was
  // ever opened.
  useEffect(() => {
    const newlyReady = queue.items.filter(
      (item) =>
        item.status === "ready" &&
        item.recipe &&
        isOursToAwait(item.id) &&
        !(items ?? []).some((existing) => existing.id === item.id),
    );
    if (newlyReady.length === 0) return;
    setJobIds((current) => [...(current ?? []), ...newlyReady.map((item) => item.id)]);
    if (pendingAddSectionId && sections.some((section) => section.id === pendingAddSectionId)) {
      const insertAt = pendingAddIndex ?? itemIdsForSection(pendingAddSectionId).length;
      newlyReady.forEach((item, offset) => {
        moveProjectItem(item.id, pendingAddSectionId, insertAt + offset);
      });
    }
    // Swap recipe: the first recipe the swap brought in has taken the old
    // one's place (it was moved to that index above), so the old one goes now.
    const swapping = swapRef.current;
    const swappedIn = swapping?.baseline ? newlyReady.find((item) => !swapping.baseline!.has(item.id)) : undefined;
    if (swapping && swappedIn) {
      swapRef.current = null;
      setReplacing((current) => (current ? { ...current, landedId: swappedIn.id } : current));
      // Until the new recipe's page is drawn, its loading card stands where
      // the old one was: after the page before it.
      const oldIndex = navItems.findIndex((navItem) => navItem.recipeId === swapping.oldId);
      setPendingAddAfterRecipeId(oldIndex > 0 ? (navItems[oldIndex - 1]?.recipeId ?? null) : null);
      setJobIds((current) => (current ?? []).filter((jid) => jid !== swapping.oldId));
      queue.remove(swapping.oldId);
      setPendingFocusRecipeId(swappedIn.id);
    }
    setPendingFocusRecipeId((current) => current ?? newlyReady[0]!.id);
    setSettlingIds(new Set(newlyReady.map((item) => item.id)));
    // A cookbook recipe from the cook's own file (a photo they imported from,
    // their Paprika export) arrives with its photo as its image. Show it, even
    // in a book whose Photos are set to None, the way adding a photo by hand
    // does (lib/bookPhotos).
    if (cookbookMode) {
      newlyReady.forEach((item) => {
        if (arrivesWithOwnPhoto(item) && photoModeFor(item.id) === "none") {
          showNewPhoto(item.id);
        }
      });
    }
    // `photoModeFor`/`setItemPhotoMode` are read at arrival time only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.items, items, itemIdsForSection, isOursToAwait, moveProjectItem, pendingAddIndex, pendingAddSectionId, sections]);

  // A swap whose dialog added nothing new (a link already in the deck) is over:
  // the current recipe stays. One whose import failed still replaces it: the
  // cook asked for the old recipe to go, so the failure takes its place, the
  // way "Try another way" puts its import where the failed card stood. It used
  // to leave the old recipe and add the failure below it.
  useEffect(() => {
    const swapping = swapRef.current;
    if (!swapping?.baseline) return;
    const fresh = queue.items.filter((item) => !swapping.baseline!.has(item.id));
    const oldGone = !queue.items.some((item) => item.id === swapping.oldId);
    if (oldGone || fresh.length === 0) {
      swapRef.current = null;
      return;
    }
    if (fresh.every((item) => item.status === "error")) {
      swapRef.current = null;
      // Read before the remove, while the old recipe still has a place.
      const target = replacementTarget(swapping.oldId, sections);
      setPendingAddSectionId(target?.sectionId ?? null);
      setPendingAddIndex(target?.index ?? 0);
      setPendingAddAfterRecipeId(target?.anchorId ?? null);
      setJobIds((current) => (current ?? []).filter((jid) => jid !== swapping.oldId));
      queue.remove(swapping.oldId);
    }
    // `sections` is read only when a swap fails, at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.items]);

  // The old recipe stops standing in once the new one has its page, or once
  // the swap is off: the import failed, added nothing new, or was removed,
  // the old recipe went, or another Add took over (each clears `swapRef`).
  useEffect(() => {
    if (!replacing) return;
    if (replacing.landedId) {
      const landedId = replacing.landedId;
      if (navItems.some((navItem) => navItem.recipeId === landedId) || !queue.items.some((item) => item.id === landedId)) {
        setReplacing(null);
      }
      return;
    }
    // Not "no import yet": a link is added to the queue a beat after the
    // swap is armed. The swap-over effect above decides that, on a queue change.
    // Functional, because the arrival effect clears `swapRef` and marks the
    // landing in the same pass: a plain null here would undo that mark.
    if (!swapRef.current || !queue.items.some((item) => item.id === replacing.oldId)) {
      setReplacing((current) => (current?.landedId ? current : null));
    }
  }, [replacing, navItems, queue.items]);

  // Held just long enough for the animation to finish. A lingering class would
  // replay it on the next render the element happens to survive.
  useEffect(() => {
    if (settlingIds.size === 0) return;
    const timer = window.setTimeout(() => setSettlingIds(new Set()), 500);
    return () => window.clearTimeout(timer);
  }, [settlingIds]);

  // Bring the pending status into view as soon as the dialog hands the import
  // to the queue. This also works for retries because the same row changes back
  // from error to parsing in place.
  useEffect(() => {
    if (pendingImportItems.length === 0) return;
    const frame = window.requestAnimationFrame(() => {
      railScrollRef.current
        ?.querySelector<HTMLElement>("[data-pending-import]")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingImportItems.length]);

  // A freshly added chapter's rail row isn't reliably in the DOM by the next
  // frame — same race the pending-page scroll below retries for, since both
  // wait on a row that only exists once the rail has re-rendered off a
  // state update a few commits upstream of this effect. Retry across a
  // bounded run of frames rather than trusting the first one, then scroll to
  // the row and select the "New chapter" placeholder so typing a real name
  // replaces it outright.
  useEffect(() => {
    if (!pendingRailChapterFocusId) return;
    let frame = 0;
    let attempts = 0;
    const tryFocus = () => {
      const header = railScrollRef.current?.querySelector<HTMLElement>(
        `[data-rail-section="${pendingRailChapterFocusId}"] .recipe-page-rail__section-header`,
      );
      const input = header?.querySelector<HTMLInputElement>('input[aria-label="Chapter name"]');
      if (!header || !input) {
        attempts += 1;
        if (attempts < 30) frame = window.requestAnimationFrame(tryFocus);
        return;
      }
      header.scrollIntoView({ behavior: "smooth", block: "nearest" });
      input.focus();
      input.select();
      setPendingRailChapterFocusId(null);
    };
    frame = window.requestAnimationFrame(tryFocus);
    return () => window.cancelAnimationFrame(frame);
  }, [pendingRailChapterFocusId]);

  // Re-importing a recipe that's already in this print job doesn't add a
  // duplicate — the queue focuses the existing item (bumping `focusNonce`).
  // Mirror the home queue's cue here: scroll the deck to that recipe and shake
  // its rail row so it's obvious why nothing new appeared. Keyed on
  // `focusNonce` so a repeat import of the same recipe re-fires.
  //
  // And say so in a toast. The add dialog closes on submit, so a line inside
  // it went away with it, and the shake happens on a rail the dialog was
  // covering.
  useEffect(() => {
    if (queue.focusNonce === 0) return;
    const id = queue.focusedItemId;
    const existing = (items ?? []).find((it) => it.id === id);
    if (!id || !existing) return;
    setPendingFocusRecipeId(id);
    setRailShake({ recipeId: id, nonce: queue.focusNonce });
    showToast(
      `${existing.title || "That recipe"} is already in ${
        projectMeta.meta.cookbookMode ? "this cookbook" : "your recipe cards"
      }`,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.focusNonce]);

  // Drop the shake class once the animation has run so a later duplicate can
  // re-add it.
  useEffect(() => {
    if (!railShake) return;
    const timer = window.setTimeout(() => setRailShake(null), 600);
    return () => window.clearTimeout(timer);
  }, [railShake]);



  // Whether the "Print settings" trigger is reachable — purely card-format
  // concerns now (a back side to toggle, or 6x4's cut lines). Cookbook book
  // settings live inline in the Print setup panel (see `renderBookSettings`), so
  // in a cookbook there's nothing behind this trigger and it stays hidden.
  const hasPrintSettingsFields =
    !projectMeta.meta.cookbookMode && (hasRecipeBackSide || cardSize === "card-6x4");

  /* The Recipe cards / Cookbook segmented control lived here and is gone.
     It put a MODE control where navigation goes, and once the header started
     naming the open document the two answered "where am I?" differently — a
     book called "Grandma's Book" with a switch beside it insisting the answer
     was "Cookbook". Worse, a segmented control implies two views of one thing,
     and a free print job and a paid document with a cover, chapters and an
     owner are not that.

     Both halves are now what they always were — actions — and live with the
     other actions in the print panel: the kind control creates, "Print as
     recipe cards instead" leaves. Creating a SEPARATE book is "New cookbook" in
     the library. The header is left to say which document you're in and let you
     get back to the rest of them. */

  /** What the sign-in dialog says above its form when the save cloud opened
      it: what is being saved, and that it keeps saving after. Anything else
      keeps the dialog's own wording. */
  function signInIntro(): { title: string; body: string } | undefined {
    if (cookPilotLoginReason !== "save") return undefined;
    return cookbookMode
      ? {
          title: "Sign in to save your cookbook",
          body: "We'll keep it in Projects and save every change after that, so you can open it again on any device.",
        }
      : {
          title: "Sign in to save your recipe cards",
          body: "We'll keep them in Projects and save every change after that, so you can open them again on any device.",
        };
  }

  /**
   * How this project stands — shared by the desktop header and the mobile
   * topbar (see PrintDeck.tsx) so the two can't drift into reporting save
   * state differently.
   *
   * One cloud icon, the same on both layouts (Amelia, 2026-11-22):
   *
   * - a failure: the words as a button that retries, in the error colour,
   *   in the cloud's place, because it has to be read without pressing;
   * - not saved: a cloud with an arrow into it. Pressing it saves (signed in)
   *   or opens sign-in (signed out); from then on autosave owns the project;
   * - saving: the spinner in the same spot;
   * - saved: a cloud with a check, which says "Changes saved" and when.
   *
   * What is kept without pressing is unchanged: from the second recipe, and
   * from the start for a cookbook, a signed-in cook's job saves on its own
   * (`keptAutomatically`). A single card waits for the cloud to be pressed.
   */
  // `size` is the bar it is drawn in: `SiteHeader`'s 32px controls, the same
  // as the homepage's header (Amelia, 2026-10-11), or the phone bar's 30px.
  function renderSaveControl(size: "header" | "compact" = "compact") {
    if (saveStatus) {
      // A button only when there is something to retry — a focusable
      // control that does nothing when activated is worse than plain text.
      if (SAVE_FAILURES.has(saveStatus)) {
        return (
          <button
            type="button"
            className="rp-save-state rp-save-state--failed"
            onClick={handleRetrySave}
            aria-live="polite"
          >
            {SAVE_STATUS_LABEL[saveStatus]}
          </button>
        );
      }
    }
    const state = saveStatus === "saving" ? "saving" : savedToProfile ? "saved" : "unsaved";
    return (
      <SaveCloudButton
        state={state}
        savedAt={lastSavedAt}
        signedIn={Boolean(cookPilotUser)}
        // Signed out, an empty job still gets its door to sign-in; signed in,
        // an empty card job has nothing to write. A cookbook always does.
        disabled={Boolean(cookPilotUser) && !cookbookMode && !items?.length}
        onSave={() => void handleSaveProject()}
        size={size}
        // The name it goes by in Projects. Renaming sets the project's own
        // name and leaves a cookbook's cover alone; autosave carries it to the
        // account like any other edit.
        name={projectDisplayTitle(projectMeta.meta, items?.find((item) => item.recipe)?.recipe?.title)}
        onRename={(name) => {
          projectMeta.setProjectTitle(name);
          track("project_renamed", { from: "project", kind: cookbookMode ? "cookbook" : "printProject" });
        }}
      />
    );
  }

  /** Whole-job actions the "⋯" holds besides folded undo and redo. */
  const printAsCardsOffered = cookbookMode && recipeCount > 0;

  /**
   * The header's "⋯" (`PrintMoreMenu`): Make a cookbook, Print as recipe
   * cards, and on a phone, undo and redo when they don't fit. Only drawn when
   * it has one of those to hold; saving is the cloud beside it.
   */
  function renderMoreMenu(size: "header" | "compact", historyFolded = false) {
    if (!historyFolded && !printAsCardsOffered && !makeCookbookOffered) return null;
    return (
      <PrintMoreMenu
        size={size}
        printAsCards={printAsCardsOffered ? () => openPrintAsCards() : undefined}
        makeCookbook={makeCookbookOffered ? () => setMakeCookbookOpen(true) : undefined}
        history={
          historyFolded
            ? {
                canUndo: editHistory.canUndo,
                canRedo: editHistory.canRedo,
                onUndo: editHistory.undo,
                onRedo: editHistory.redo,
              }
            : undefined
        }
      />
    );
  }

  /** The phone bar: the same save cloud as the desktop header, then the "⋯". */
  function renderPhoneSaveControl(historyFolded: boolean) {
    return (
      <>
        {renderSaveControl("compact")}
        {renderMoreMenu("compact", historyFolded)}
      </>
    );
  }

  /**
   * The one place Pro is offered as a product, not as a lock icon on
   * whichever control a cook happened to reach first.
   *
   * Every other Pro touchpoint (a theme tile's crown, "Add more recipes"
   * turning gold, the size picker) marks something ELSE as gated — which
   * teaches "this one thing needs Pro," not "Pro is a thing I could just
   * go get." This button is reachable the same way regardless of what a
   * cook is doing when they think of it, which is the only way "anytime"
   * actually holds. Reuses the exact same dialog and `openProUpgradeDialog`
   * every gated control already opens, so nothing here is a second upgrade
   * flow — only a second door into the one that exists. Hidden once Pro
   * is actually active; the point is to be found, not to nag someone who
   * already bought it.
   *
   * Also hidden in cookbook mode. Pro and cookbook are two separate
   * purchases — `computeProLocks` already waives every theme, card-size and
   * multi-recipe gate the moment `cookbookMode` is true, so there is nothing
   * left in here for Pro to unlock. A cook who owns neither would otherwise
   * see an "Upgrade to Pro" door standing open in a room where nothing is
   * actually locked.
   */
  function renderProUpgradeButton(size: "header" | "compact" = "compact") {
    if (cookbookMode || hasProEntitlement(effectiveCustomerInfo.customerInfo)) return null;
    // The crown alone on a phone, the size of the buttons beside it: the bar
    // has undo, redo, the "⋯" and the account to fit as well.
    if (size === "compact") {
      return (
        <button
          type="button"
          className="icon-button rp-history-button rp-history-button--compact rp-upgrade-icon"
          aria-label={saleLive ? "Claim offer" : "Upgrade to Pro"}
          title={saleLive ? "Claim offer" : "Upgrade to Pro"}
          onClick={() => openProUpgradeDialog("topbar_button")}
        >
          <CrownIcon size={ICON_SIZE.md} />
        </button>
      );
    }
    return (
      <button
        type="button"
        className={`btn btn-premium btn-${size}`}
        onClick={() => openProUpgradeDialog("topbar_button")}
      >
        <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
        <span>{saleLive ? "Claim offer" : "Upgrade to Pro"}</span>
      </button>
    );
  }

  // Card-format print settings (behind the "Print settings" trigger). Cookbook
  // book settings are NOT here — they're inline in the panel (see
  // `renderBookSettings`), so a cookbook never opens this at all.
  function renderPrintSettingsFields() {
    return (
      <>
        {twoPerSheetOffered && (
          <Checkbox
              label="Print 2 cards per sheet"
              hint="Uncheck for 4×6 card stock."
              checked={twoPerSheet}
              onChange={(event) => {
                setTwoPerSheet(event.target.checked);
                // A sheet of two gets cut, so it starts with lines to cut
                // along (and the bleed that comes with them, TwoUpPrintPages).
                if (event.target.checked) setShowCutLines(true);
              }}
          />
        )}
        {cardSize === "card-6x4" && (
          <Checkbox
              label="Cut lines"
              hint="Only shows when printed."
              checked={showCutLines}
              onChange={(event) => setShowCutLines(event.target.checked)}
          />
        )}
        {/* Two-sided is a plain-card concept only: a bound cookbook flows
            overflow onto the next page, not the back of a leaf (see
            `continueOnBack`), so the toggle would do nothing there. */}
        {hasRecipeBackSide && !projectMeta.meta.cookbookMode && (
          <Checkbox
              label={
                <span className="recipe-checkbox-label-row">
                  Two-sided
                  {/* Always here, on or off: the instruction is "how to set
                      this up once it's on," which is worth knowing while
                      deciding whether to turn it on at all, not only after.
                      It used to sit below as a permanent banner shown only
                      once the toggle was already on — this hint replaces
                      that, and doesn't wait for the same condition its
                      predecessor did. */}
                  <span className="recipe-hint">
                    <button
                      type="button"
                      className="recipe-hint__trigger"
                      aria-label="How to set up two-sided printing"
                      /* Empty on purpose: every actionable element gets a
                         native hover title for free from ActionTitles
                         (components/ActionTitles.tsx), built off aria-label
                         — which duplicated this button's own bubble right
                         beside it. `title=""` is the escape hatch that
                         component already checks for (an element that
                         already has a `title` attribute is left alone), so
                         this stays the only tooltip. */
                      title=""
                      /* Inside the checkbox's own <label>, so a plain click
                         would toggle the checkbox via the browser's normal
                         label-activates-control behavior — this is a hint,
                         not a second control, so it swallows the click
                         rather than fire that. */
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                      }}
                    >
                      <InfoIcon size={ICON_SIZE.sm} />
                    </button>
                    <span className="recipe-hint__bubble" role="tooltip">
                      {/* The period lives INSIDE the <strong>, not after it
                          — the closing tag is a break opportunity in this
                          narrow a box, and with the period on the outside
                          it would wrap onto its own line by itself. */}
                      Turn on two-sided printing in your printer&apos;s settings, flipped on the{" "}
                      <strong>long edge.</strong>
                    </span>
                  </span>
                </span>
              }
              hint="Longer recipes print on the back."
              checked={doubleSided}
              onChange={(event) => setDoubleSided(event.target.checked)}
          />
        )}
      </>
    );
  }

  // "New cookbook" was chosen back in the library. Honour it here, on arrival —
  // otherwise the cook lands in recipe cards after explicitly asking for a
  // cookbook and has to go find the switch.
  //
  // Deliberately does NOT wait for recipes. It used to, because the library
  // sent an empty-handed cook to the importer first and this was the far side
  // of that detour; the detour is gone (see `startNew` in app/projects/page.tsx)
  // and the book is now scaffolded the moment it is asked for, empty or not. A
  // book with no recipes in it is not a broken state — it is a cover, a
  // dedication and a back cover, which is exactly what someone starting a
  // cookbook wants to see.
  //
  // `items === null` is the job still hydrating, not an empty one; scaffolding
  // then would fire before a saved book's own `cookbookMode` had arrived and
  // rebuild over it. Consumed first so a failed scaffold can't loop, and so
  // returning to this project later doesn't re-scaffold over their work.
  useEffect(() => {
    if (!projectMeta.meta.cookbookIntent) return;
    if (items === null || projectLoading || projectMeta.meta.cookbookMode) return;
    projectMeta.clearCookbookIntent();
    // The same welcome the homepage's Cookbook tab gets, over the finished
    // book. It is the cookbook's onboarding as well as its price, and a cook
    // starting one from the library needs that as much as one from the home.
    beginCookbookBuild({ offerAfter: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectMeta.meta.cookbookIntent, projectMeta.meta.cookbookMode, items === null, projectLoading]);

  usePrintSettingsPersistence(params, {
    // Unknown until the working copy is read: until then nothing is written,
    // so a book's theme can't be stored as the cards' one (or the reverse).
    cookbookMode: projectMeta.hydrated ? Boolean(projectMeta.meta.cookbookMode) : null,
    cardSize,
    setCardSize,
    template,
    setTemplate,
    doubleSided,
    setDoubleSided,
    showCutLines,
    setShowCutLines,
    twoPerSheet,
    setTwoPerSheet,
    showPhoto,
    setShowPhoto,
    showSourceUrl,
    setShowSourceUrl,
    themeLooks,
    setThemeLooks,
  });

  // Auto-open the print dialog when the user chose Print instead of Preview.
  useEffect(() => {
    if (
      shouldPrint &&
      !arrivalPassPending &&
      items &&
      items.length > 0 &&
      printLayoutReady &&
      (!selectedPremiumTemplate || revenueCatUserId) &&
      (!projectMeta.meta.cookbookMode || revenueCatUserId) &&
      !autoPrintAttemptedRef.current
    ) {
      autoPrintAttemptedRef.current = true;
      const t = window.setTimeout(() => void handlePrintRef.current({ deferred: true }), 350);
      return () => window.clearTimeout(t);
    }
  }, [
    items,
    revenueCatUserId,
    selectedPremiumTemplate,
    shouldPrint,
    template,
    customerInfo,
    printLayoutReady,
    arrivalPassPending,
    projectMeta.meta.cookbookMode,
  ]);

  useEffect(() => {
    if (cookPilotRedirectError) showErrorToast(cookPilotRedirectError);
  }, [cookPilotRedirectError]);

  useEffect(() => {
    if (!cookPilotUser || revenueCatUserId !== cookPilotUser.uid) return;
    setShowCookPilotLogin(false);
  }, [cookPilotUser, revenueCatUserId]);

  useEffect(() => {
    if (!cookPilotUser) {
      setMirroredEntitlements(null);
      setMirrorSyncedAtMs(null);
      setFirstCookbookGrantedAt(null);
      return;
    }
    let cancelled = false;
    loadRecipePrinterUserProfile(cookPilotUser.uid)
      .then((profile) => {
        if (cancelled) return;
        setMirroredEntitlements(profile.mirroredEntitlements);
        setMirrorSyncedAtMs(profile.syncedAtMs);
        setFirstCookbookGrantedAt(profile.firstCookbookGrantedAt);
        setProfileSettledUid(cookPilotUser.uid);
      })
      .catch((error) => {
        if (cancelled) return;
        setProfileSettledUid(cookPilotUser.uid);
        console.warn("RecipePrinter: could not load account profile", error);
        // Leave mirroredEntitlements/mirrorSyncedAtMs at whatever they were —
        // a Firestore read failure here shouldn't discard an already-loaded
        // fallback the live-SDK path might still need a moment from now.
      });
    return () => {
      cancelled = true;
    };
    // Same again: keyed on the uid, so a token refresh does not re-read the
    // profile document for an account that has not changed. /projects already
    // keys its account effects this way and documents why.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookPilotUser?.uid]);

  // WebKit fits the page's WIDTH to the printable area, never its height, so a
  // 6x4 card needs a print box shaped for that (see `.rp-webkit-print` in
  // print.css). A class rather than a CSS engine hack: there is no reliable one.
  useEffect(() => {
    if (!isWebKitPrinter()) return;
    const root = document.documentElement;
    root.classList.add("rp-webkit-print");
    return () => root.classList.remove("rp-webkit-print");
  }, []);

  useEffect(() => {
    function handleBeforePrint() {
      // Also fires late, after a tap on Safari's "blocked from automatically
      // printing" alert, which is why it re-renders the deck.
      // Synchronous on purpose: window.print() does not yield, so a normal
      // state update would not have committed before the snapshot is taken.
      //
      // This is now the Ctrl+P path rather than the usual one. Our own Print
      // button renders the full deck BEFORE it calls `print()`, so the spinner
      // can be on screen while that happens (see `printNow`) — by the time this
      // runs the flag is already true and React bails out of the update, so the
      // book is rendered once, not twice. What this still owns is the print
      // nobody asked us about: a cook pressing Ctrl+P gives us no click to hang
      // the preparation off, and a windowed deck would print placeholders.
      flushSync(() => setRenderAllPages(true));
      // Past Safari's wait-for-the-network check, so Firestore can reconnect
      // and send anything queued while the Print button had it closed.
      resumeFirestoreAfterPrint();
    }
    window.addEventListener("beforeprint", handleBeforePrint);
    return () => window.removeEventListener("beforeprint", handleBeforePrint);
  }, []);

  useEffect(() => {
    function handleAfterPrint() {
      setRenderAllPages(false);
      resumeFirestoreAfterPrint();
      // Chrome on macOS sometimes doesn't hand keyboard/mouse focus back to
      // the page once a native panel (the OS "system dialog" print sheet,
      // reached via Print -> Advanced) closes - the tab looks normal but
      // stops receiving input until something forces a refocus. A reload
      // does it, which is why "refresh a few times" was the only fix a cook
      // found; asking the window to refocus itself here is the same fix
      // without losing their place.
      window.focus();
      if (!printRequestedRef.current) return;
      printRequestedRef.current = false;
      // Undo the cookbook filename override once the print dialog closes.
      if (previousDocTitleRef.current !== null) {
        document.title = previousDocTitleRef.current;
        previousDocTitleRef.current = null;
      }
      const postPrintAction = postPrintActionRef.current;
      postPrintActionRef.current = "donate";
      const prompt = postPrintPrompt(postPrintAction, !shouldShowPostPrintDialog());
      // The cookbook's own post-export screen replaces the donate/feedback nudge
      // (afterprint fires whether the user saved, printed, or cancelled, so it
      // can't stand in for "you exported a cookbook"). Only plain-card prints
      // get that nudge.
      if (cookbookMode) return;
      if (!prompt) return;
      offerFeedbackDialog(150);
    }

    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
    // template/cardSize/cookbook state are read inside the handler, so the
    // listener has to be re-registered when they change or it would report a
    // stale configuration.
  }, [template, cardSize, cookbookMode, activePreset.id]);

  // The opener CARD's own photo edit wiring — entirely independent of the
  // facing/art page below. Drives a PLAIN ImagePicker (no placement row: the
  // dialog is just "this slot's photo, or a collage, or none" — deleting the
  // photo is the None tile the plain picker already offers).
  const buildCardPhotoEdit = (section: Section | undefined) => {
    const ownImages = section ? bookSectionImages(section) : [];
    // Nothing ticked until the cook taps a tile. (The printed page still falls
    // back to the chapter's own recipe photos while the collage is empty; see
    // `defaultSectionGridImages` — that fallback is the renderer's, not this
    // dialog's, and stays untouched here.) Every tap writes "grid" — a single
    // ticked photo is a one-photo collage, not a different stored mode; see
    // ImagePicker's own note on why there's no separate single/multi switch.
    const gridImages = section?.cardGridImages ?? [];
    return {
      photoUrl: section ? slotPickerPhoto(section, "card", resolveCardPhotoMode(section, photoStyle)) : undefined,
      recipeImages: ownImages,
      // Reached only by the "None" tile now — clears the photo outright.
      onPhotoChange: (url: string | undefined) => {
        if (!section || url !== undefined) return;
        projectMeta.setCardPhoto(section.id, "none");
      },
      gridImages,
      onGridChange: (urls: string[]) => {
        if (!section) return;
        projectMeta.setCardPhoto(section.id, "grid", { gridImages: urls });
      },
      gridMax: 9,
    };
  };

  // The facing/art page's own photo edit wiring — same shape as the card's
  // above, entirely independent of it (see `buildCardPhotoEdit`).
  const buildArtPhotoEdit = (section: Section | undefined) => {
    const ownImages = section ? bookSectionImages(section) : [];
    // See buildCardPhotoEdit: nothing ticked until the cook taps a tile.
    const gridImages = section?.artGridImages ?? [];
    return {
      photoUrl: section ? slotPickerPhoto(section, "art", resolveArtPhotoMode(section, photoStyle)) : undefined,
      recipeImages: ownImages,
      onPhotoChange: (url: string | undefined) => {
        if (!section || url !== undefined) return;
        projectMeta.setArtPhoto(section.id, "none");
      },
      gridImages,
      onGridChange: (urls: string[]) => {
        if (!section) return;
        projectMeta.setArtPhoto(section.id, "grid", { gridImages: urls });
      },
      gridMax: 9,
    };
  };
  /**
   * The one place every "add a recipe" entry point goes through — the rail's
   * header button, the mobile toolbar's Recipe button, and the empty-deck's
   * own Add recipes button all call this rather than opening the dialog
   * directly, so the multi-recipe Pro gate lives in exactly one place rather
   * than being re-checked (and possibly re-derived slightly differently) at
   * each button. The gate only applies once there is already a recipe to add
   * a second one to — an empty project's first recipe is always free — and
   * never in cookbook mode, which has always supported many recipes under
   * its own, separate per-project purchase (see hasMultiRecipeEntitlement's
   * doc comment). A cookbook's own per-chapter "Add recipes" button bypasses
   * this function entirely (it sets the pending-add state directly), which
   * is correct for the same reason.
   */
  /**
   * The Add dialog's "Adding to" choice: every chapter, plus the recipes in no
   * chapter when there are any (or when that is where this add was aimed).
   * Only in a book with at least one named chapter. Picking one sends the
   * recipe to the END of that chapter; the default stays wherever
   * `addRecipeTarget` aimed it from the page on screen.
   */
  const addChapterTarget = (() => {
    if (!cookbookMode || !sections.some((section) => section.title?.trim())) return undefined;
    let hasUngrouped = false;
    const options = sections.flatMap((section) => {
      if (section.title?.trim()) return [{ id: section.id, label: section.title.trim() }];
      if (hasUngrouped || (section.items.length === 0 && section.id !== pendingAddSectionId)) return [];
      hasUngrouped = true;
      return [{ id: section.id, label: NOT_IN_A_CHAPTER_LABEL }];
    });
    return {
      options,
      value: pendingAddSectionId,
      onChange: (sectionId: string) => {
        const section = sections.find((candidate) => candidate.id === sectionId);
        if (!section) return;
        setPendingAddSectionId(section.id);
        setPendingAddIndex(section.items.length);
        // The loading placeholder follows the chapter's last recipe, or sits
        // after the opener of an empty chapter (see `AddRecipeTarget`).
        setPendingAddAfterRecipeId(
          section.items[section.items.length - 1]?.id ?? (section.title?.trim() ? section.id : null),
        );
      },
    };
  })();

  /**
   * Opens the import-limit paywall when a free card-mode cook has no imports
   * left, and says so. Cookbooks and Pro have no allowance to run out of. It
   * goes by the server's last answer to this browser (refreshed whenever an
   * import box or the header ring mounts, and after every import), so it is
   * true from the moment the last import lands.
   */
  function importPaywallIfSpent(): boolean {
    if (cookbookMode || hasProEntitlement(effectiveCustomerInfo.customerInfo)) return false;
    if (!importsSpent()) return false;
    openProUpgradeDialog(IMPORT_LIMIT_TRIGGER);
    return true;
  }
  // "Add more" and "Try another way" clicked before the account's Pro status
  // has answered wait for it, rather than showing a Pro member the upgrade
  // dialog (lib/proStatusGate.ts).
  const proKnown = proStatusKnown({
    authReady: cookPilotAuthReady,
    signedIn: Boolean(cookPilotUser),
    liveStatus: customerInfoStatus,
    profileSettled: Boolean(cookPilotUser) && profileSettledUid === cookPilotUser?.uid,
  });
  const whenProKnown = useRunWhenKnown<
    { kind: "add"; navItem: NavItem | null } | { kind: "replace"; id: string } | { kind: "swap" }
  >(proKnown, (intent) =>
    intent.kind === "add"
      ? openAddRecipeBelow(intent.navItem)
      : intent.kind === "replace"
        ? tryAnotherImportWay(intent.id)
        : swapRecipe(),
  );
  function openAddRecipeBelow(navItem: NavItem | null = activeNavItem) {
    if (!proKnown) {
      whenProKnown({ kind: "add", navItem });
      return;
    }
    // Out of free imports: the paywall, not a form to fill in and be refused
    // from. Checked first, so the dialog names the limit they actually hit
    // rather than "print multiple recipes".
    if (importPaywallIfSpent()) return;
    if (multiRecipeAddLocked) {
      track("pro_feature_encountered", { feature: "batch_print", source: "add_more_recipes" });
      // Pro or a cookbook (Amelia, 2026-12-07): a cook who wants more than
      // one recipe may really want a book. Cards printed from a cookbook
      // already have one, so they go straight to Pro.
      if (addMoreCookbookOffered) setAddMoreChoiceOpen(true);
      else openProUpgradeDialog("add_more_recipes");
      return;
    }
    // A full free preview: straight to this book's checkout, the way Print
    // reads "Buy & download", and on to the add the cook asked for once it's
    // bought. Cancelling leaves the book exactly as it was.
    if (bookCapReached) {
      buyBookThenAdd(() => openAddRecipeDialogAt(navItem));
      return;
    }
    openAddRecipeDialogAt(navItem);
  }
  /** The checkout every add on a full free preview goes through first: this
      Add button and Organize's chapter Add buttons. */
  function buyBookThenAdd(then: () => void) {
    track("cookbook_preview_full", { recipeCount, price: cookbookPrice });
    void purchaseCookbookAndContinue(then);
  }
  /**
   * A blank page, straight after the page being looked at, where a recipe
   * added from here would go (`addRecipeTarget`). Not an import and not a
   * recipe, so no paywall or free-preview cap applies.
   */
  function addBlankPage(navItem: NavItem | null = activeNavItem) {
    const target = addRecipeTarget(navItem, sections);
    const id = queue.addBlankPage();
    setJobIds((current) => [...(current ?? []), id]);
    const sectionId = target?.sectionId ?? sections[0]?.id;
    if (sectionId) moveProjectItem(id, sectionId, target?.index ?? itemIdsForSection(sectionId).length);
    setPendingFocusRecipeId(id);
  }
  /**
   * Swap recipe: the Add dialog, aimed at the recipe on screen rather than the
   * slot after it. Nothing is removed when it opens. The current recipe goes
   * only once the new one has landed (the arrival effect above), so cancelling
   * or a link that's already here leaves it untouched. A failed import takes
   * its place, as a successful one would.
   *
   * Not behind the multi-recipe gate: the deck still holds one recipe after,
   * which is why this is the free account's way to a different recipe. It is
   * still an import, so a spent allowance still meets the paywall.
   */
  function swapRecipe(recipeId?: string) {
    if (!proKnown) {
      whenProKnown({ kind: "swap" });
      return;
    }
    if (importPaywallIfSpent()) return;
    // The recipe whose toolbar was pressed, else the one on screen.
    const named = recipeId && items?.some((item) => item.id === recipeId) ? recipeId : null;
    const onScreen =
      named ?? (activeRecipeId && items?.some((item) => item.id === activeRecipeId) ? activeRecipeId : null);
    const oldId = onScreen ?? items?.find((item) => item.status === "ready" && item.recipe)?.id ?? null;
    if (!oldId) {
      openAddRecipeBelow();
      return;
    }
    const target = replacementTarget(oldId, sections);
    setPendingAddSectionId(target?.sectionId ?? null);
    setPendingAddIndex(target?.index ?? 0);
    // The loading card waits beside the recipe it's replacing.
    setPendingAddAfterRecipeId(oldId);
    swapRef.current = { oldId, baseline: null };
    setSwapDialogOpen(true);
    setShowAddRecipeDialog(true);
  }
  /** Something was committed in a Swap dialog: from here, the next new recipe replaces. */
  function armSwap() {
    const swapping = swapRef.current;
    if (swapping && !swapping.baseline) {
      const baseline = new Set(queue.items.map((item) => item.id));
      swapRef.current = { oldId: swapping.oldId, baseline };
      setReplacing({ oldId: swapping.oldId, baseline });
    }
  }
  useEffect(() => {
    if (!openAddOnArrival) return;
    setOpenAddOnArrival(false);
    // A recipe already on its way in started the book; leave it be.
    if (recipeCount > 0) {
      setAddDialogPrimarySource(null);
      return;
    }
    setAddingFirstRecipe(true);
    openAddRecipeBelow(null);
    // Once per arrival: the flag is the only trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddOnArrival]);
  function openAddRecipeDialogAt(navItem: NavItem | null) {
    swapRef.current = null;
    setSwapDialogOpen(false);
    const target = addRecipeTarget(navItem, sections);
    setPendingAddSectionId(target?.sectionId ?? sections[0]?.id ?? null);
    setPendingAddIndex(target?.index ?? 0);
    setPendingAddAfterRecipeId(target?.anchorId ?? null);
    setShowAddRecipeDialog(true);
  }
  /**
   * A failed parse has no useful same-input retry. Clear its terminal
   * placeholder and reopen the shared source picker so the cook can choose a
   * link, recipe app, image, or pasted text without meeting a second recovery
   * UI. This bypasses the normal "add another" gate only for the failed slot
   * itself — being replaced isn't being added to. It does NOT bypass the gate
   * for a free account that already has a real recipe sitting somewhere else:
   * that recipe was never the failed item, so removing the failed item
   * doesn't free up anything for it to be replacing.
   */
  function tryAnotherImportWay(id: string) {
    if (!proKnown) {
      whenProKnown({ kind: "replace", id });
      return;
    }
    if (importPaywallIfSpent()) return;
    if (multiRecipeAddLocked) {
      track("pro_feature_encountered", { feature: "batch_print", source: "add_more_recipes" });
      openProUpgradeDialog("add_more_recipes");
      return;
    }
    swapRef.current = null;
    setSwapDialogOpen(false);
    // Read before the remove, while the failed item still has a place.
    const target = replacementTarget(id, sections);
    queue.remove(id);
    setPendingAddSectionId(target?.sectionId ?? null);
    setPendingAddIndex(target?.index ?? 0);
    setPendingAddAfterRecipeId(target?.anchorId ?? null);
    setShowAddRecipeDialog(true);
  }
  // ── Rail multi-select (cookbook) ─────────────────────────────────────────
  function makeSectionFromSelection(
    selection: ReadonlySet<string> = effectiveRailSelection,
    /** Open the new chapter's title on the page. Off from the phone's pages
        sheet, which opens the chapter and its name itself: the page's title
        field, behind the sheet, took the focus from it. */
    { editOnPage = true }: { editOnPage?: boolean } = {},
  ) {
    const ids = orderedRailSelection(selection);
    if (ids.length === 0) return;
    const sectionId = projectMeta.addSection("New chapter");
    ids.forEach((id, index) => moveProjectItem(id, sectionId, index));
    clearRailSelection();
    if (!editOnPage) {
      track("cookbook_section_created_from_selection", { count: ids.length });
      return;
    }
    setEditingSectionId(sectionId);
    setEditingSectionTitle("New chapter");
    setNewSectionTitleId(sectionId);
    setPendingFocusNavId(sectionId);
    track("cookbook_section_created_from_selection", { count: ids.length });
  }
  // Set one recipe's photo mode. Picking the book default clears the override so
  // the page keeps following the book; anything else pins an explicit choice.
  // The recipe usually moves to a different page (its full-page photo appears or
  // vanishes), so follow it there and keep it selected — and, if we're mid-edit,
  // keep it in edit mode across the jump.
  /**
   * A placement chosen for a recipe that has no photo yet, as a counter the
   * card's picker watches. Choosing "In page" or "Full page" IS the request
   * for a photo — the placement on its own points at nothing, and the cook is
   * left to find the small button that would have supplied one. The counter
   * rather than a boolean so choosing the same placement twice still opens it.
   */
  const [photoDialog, setPhotoDialog] = useState<{ key: string; tick: number } | null>(null);
  /**
   * Open the photo dialog for one page from outside it.
   *
   * The dialog belongs to the toolbar button now, so everything else that
   * should open it — double-clicking the picture, or choosing a placement for a
   * recipe that has no photo yet — asks through here rather than growing a
   * second copy of the dialog. A counter rather than a boolean, so asking twice
   * in a row still opens it.
   */
  function openPhotoDialog(key: string) {
    setPhotoDialog((current) =>
      current?.key === key ? { key, tick: current.tick + 1 } : { key, tick: 1 },
    );
  }
  const photoDialogSignal = (key: string) =>
    photoDialog?.key === key ? photoDialog.tick : undefined;
  /**
   * Turns the signal back into a one-shot pulse once the picker has acted on
   * it. Left set, the same tick was still there the next time the deck
   * scrolled this page's picker back into view — a fresh mount with no memory
   * of ever having opened it — so the stale signal opened the dialog again on
   * every arrival, whether or not the cook had since closed it.
   */
  const clearPhotoDialogSignal = (key: string) =>
    setPhotoDialog((current) => (current?.key === key ? null : current));

  /**
   * A photo just landed on a recipe showing none. It takes the book's Photos
   * (see `photoModeForNewPhoto`): following the book when that is where it
   * ends up, so a later book-wide change still moves it, and the layout half
   * only, so the photo it holds stays.
   */
  function showNewPhoto(recipeId: string) {
    const mode = photoModeForNewPhoto(photoStyle);
    if (mode === photoStyle) {
      projectMeta.setItemPlacement(recipeId, { pageLayout: undefined, showPhoto: undefined });
    } else {
      projectMeta.setItemPhotoMode(recipeId, mode);
    }
  }

  /** A recipe's own photo choice: its layout, and for an in-page photo,
      whether it goes across the top. That half is kept only where it differs
      from the book's, so a later book-wide choice still moves it. */
  function setRecipePhotoChoice(recipeId: string, choice: PhotoChoice) {
    const { mode, above } = photoChoiceParts(choice);
    setRecipePhotoMode(recipeId, mode);
    if (mode === "card") {
      projectMeta.setItemPlacement(recipeId, { photoAbove: above === bookPhotoAbove ? undefined : above });
    }
  }

  function setRecipePhotoMode(recipeId: string, mode: PhotoStyle) {
    notePhotoChoice(recipeId, mode);
    if (showEmptyFields && activeRecipeId === recipeId) keepEditingRef.current = recipeId;
    setPendingFocusRecipeId(recipeId);
    const item = items?.find((candidate) => candidate.id === recipeId);
    const image = item ? bookImageOf(item) : undefined;
    // With no photo yet, go and get one: a recipe without one shows none,
    // whatever its layout (see `photoOnFor` in usePrintSheets).
    if (mode !== "none" && !image) {
      openPhotoDialog(recipeId);
    }
    // Clearing the override lets the page follow the book — but only when the
    // book default would actually RESOLVE to the mode just chosen. "Full page"
    // falls back to a plain card for a recipe with no photo yet (see
    // `cookbookResolution`), so clearing here snapped the choice straight back
    // to None: the one placement you might pick in order to add a photo was
    // the one placement you could not pick until you had one.
    // In a book of the cook's own photos it can always follow the book: the
    // photo the cook adds lives on the placement, and `showNewPhoto` puts the
    // book's layout back once it lands. Clearing the whole placement would
    // also drop that photo, so only the layout half is cleared there.
    if (mode === photoStyle && (mode !== "full" || image || ownPhotosOnly)) {
      if (ownPhotosOnly) {
        projectMeta.setItemPlacement(recipeId, { pageLayout: undefined, showPhoto: undefined });
      } else {
        projectMeta.setItemPlacement(recipeId, undefined);
      }
      return;
    }
    // A book of the cook's own photos has one photo per recipe (`photoUrl`)
    // for both placements, so it never stores a separate full-page copy.
    const hero = mode === "full" && !ownPhotosOnly ? image : undefined;
    projectMeta.setItemPhotoMode(recipeId, mode, hero);
  }

  /**
   * The photo a book of the cook's own photos shows for one recipe: picked
   * from the recipe's imported image, uploaded, or removed (`undefined`).
   *
   * Stored on the RECIPE, as a choice (`imageChosen`), so it follows the recipe
   * into every format it is linked into: the cards printed from this book show
   * the same photo. It used to be stored on the book (`placement.photoUrl`),
   * which a recipe card never reads; a choice still kept there is cleared as
   * this one replaces it. The photo the recipe was imported with stays on
   * offer in the picker through `photoHistory`; one being replaced does not.
   */
  function chooseBookPhoto(recipeId: string, url: string | undefined) {
    const placement = projectMeta.meta.itemPlacements?.[recipeId];
    const item = items?.find((candidate) => candidate.id === recipeId);
    const recipe = item?.recipe;
    if (!item || !recipe) return;
    const previous = bookImageOf(item);
    if (url === previous && recipe.imageChosen) return;
    queue.updateRecipe(recipeId, { ...recipe, image: url ?? "", imageChosen: true });
    // The import's photo is still recorded (photoHistory), though the picker
    // no longer offers it (recipePhotoChoices); one the cook
    // picked or uploaded and is now replacing is changed, not kept.
    const kept = placement?.photoHistory ?? [];
    const history = historyAfterReplacing(recipe, kept) ?? [];
    const historyChanged = history.length !== kept.length || history.some((entry, index) => entry !== kept[index]);
    if (placement?.photoUrl !== undefined || historyChanged) {
      projectMeta.setItemPlacement(recipeId, { photoUrl: undefined, photoHistory: history.length ? history : undefined });
    }
    if (url && photoModeFor(recipeId) === "none") showNewPhoto(recipeId);
  }
  /**
   * Counts a per-recipe photo choice toward the streak, and once it is long
   * enough, points the cook at the book-wide control: the panel opens (or, on a
   * phone, the "Every recipe" sheet) with the Photos tiles highlighted and the
   * tip under them. Once per device, marked when shown, so a reload before
   * answering does not bring it back.
   */
  function notePhotoChoice(recipeId: string, mode: PhotoStyle) {
    if (!cookbookMode) return;
    const streak = recordPhotoChoice(photoStyleStreakRef.current, recipeId, mode);
    photoStyleStreakRef.current = streak;
    if (photoStyleTip || photoStyleTipSeen()) return;
    // The recipe just changed still reads its old mode here, so it is left out.
    const remaining = (items ?? []).filter(
      (item) => item.id !== recipeId && photoModeFor(item.id) !== mode,
    ).length;
    if (!shouldOfferBookPhotoStyle(streak, remaining)) return;
    setPendingPhotoStyleTip({ mode, remaining });
  }

  // Shows an earned tip once the Photo dialog it was earned in has closed.
  useEffect(() => {
    if (!pendingPhotoStyleTip || openPhotoPickers > 0) return;
    const { mode, remaining } = pendingPhotoStyleTip;
    setPendingPhotoStyleTip(null);
    markPhotoStyleTipSeen();
    const phone = isDeckMobile();
    setPhotoStyleTip({ mode, surface: phone ? "sheet" : "panel" });
    track("photo_style_tip_shown", { mode, remaining });
    if (phone) {
      setMobileDrawer(null);
      setBookSheet("recipes");
    } else {
      setSidePanelsHidden(false);
    }
    // Everything else here is a stable setter, or declared further down.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPhotoStyleTip, openPhotoPickers]);

  function dismissPhotoStyleTip() {
    if (photoStyleTip) track("photo_style_tip_answered", { mode: photoStyleTip.mode, accepted: false });
    setPhotoStyleTip(null);
  }

  /**
   * The panel's Page tab for the page the deck is on. Every kind of page is
   * laid out the same way (see components/print/PageSettings): its name, how
   * it looks as picture tiles, its words as fields, its switches, where it
   * lives, and removing it. Anything the page's toolbar or inline editing can
   * do is here too, through the same setters, so the two can't disagree.
   */
  function renderPageSettings() {
    const page = activeNavItem;
    if (!page) return <PageSettings page={null} name="" />;
    const photoKey = photoDialogKey(page, () => coverSideFromNavItem(page));
    const choosePhoto = photoKey ? () => openPhotoDialog(photoKey) : undefined;
    const remove = { label: removeLabelFor(page), onRemove: () => requestDeleteNavItem(page) };
    const photoButton = (label: string) =>
      choosePhoto ? (
        <button type="button" className="btn btn-secondary btn-compact" onClick={choosePhoto}>
          {label}
        </button>
      ) : null;

    // ── Covers and the dedication ──────────────────────────────────────────
    if (page.kind === "cover") {
      const side = coverSideFromNavItem(page);
      const cover = coverForSide(side);
      if (!cover) return <PageSettings page={page} name={coverName(side)} remove={remove} />;
      const set = (patch: Partial<CoverConfig>) => setCoverForSide(side, { ...cover, ...patch });
      const ownImage = cover.pageType === "image";
      const layout =
        cover.layout ?? (cover.gridImages?.length ? "collage" : cover.imageUrl ? "photo" : "typographic");
      // A collage is "Text on a photo" with more photos in it.
      const look = ownImage ? "own-image" : cover.pageType === "blank" ? null : layout === "typographic" ? "typographic" : "photo";
      const hasPhotos = Boolean(cover.imageUrl || cover.gridImages?.length);
      const imageKey = `page-image:${side}`;
      const fields: PageField[] =
        side === "front"
          ? [
              { id: "title", label: "Title", value: cover.title, onCommit: (v) => set({ title: v }) },
              { id: "subtitle", label: "Subtitle", value: cover.subtitle ?? "", onCommit: (v) => set({ subtitle: v }) },
              { id: "author", label: "Author", value: cover.author ?? "", onCommit: (v) => set({ author: v }) },
              { id: "edition", label: "Edition", value: cover.edition ?? "", onCommit: (v) => set({ edition: v }) },
            ]
          : side === "dedication"
            ? [
                { id: "heading", label: "Heading", value: cover.title, onCommit: (v) => set({ title: v }) },
                { id: "message", label: "Message", value: cover.blurb ?? "", multiline: true, onCommit: (v) => set({ blurb: v }) },
                { id: "signature", label: "Signature", value: cover.author ?? "", onCommit: (v) => set({ author: v }) },
              ]
            : [
                { id: "closing", label: "Closing line", value: cover.blurb ?? "", multiline: true, onCommit: (v) => set({ blurb: v }) },
                { id: "credit", label: "Credit", value: cover.author ?? "", onCommit: (v) => set({ author: v }) },
              ];
      return (
        <PageSettings
          page={page}
          name={coverName(side)}
          look={{
            label: "Look",
            value: look,
            // A front cover whose photo sits under the title isn't text on a photo.
            options:
              coverSidePlacement(side, cover, Boolean(projectMeta.meta.quietTheme)) === "card"
                ? COVER_LOOKS.map((option) =>
                    option.id === "photo" ? { ...option, label: "With a photo", preview: "text-with-photo" } : option,
                  )
                : COVER_LOOKS,
            onChange: (id) => {
              if (id === "own-image") {
                set({ pageType: "image" });
                if (!cover.pageImageUrl) openPhotoDialog(imageKey);
                return;
              }
              // Back to a photo page keeps the collage it had, if it had one.
              const nextLayout = id === "photo" ? (cover.gridImages?.length ? "collage" : "photo") : "typographic";
              set({ pageType: undefined, layout: nextLayout });
              // Nothing to show yet: go straight to choosing it.
              if (id === "photo" && !hasPhotos) openPhotoDialog(`cover:${side}`);
            },
          }}
          lookAction={
            ownImage
              ? renderPageImagePicker(imageKey, cover.pageImageUrl, (url) => set({ pageImageUrl: url }))
              : look === "photo"
                ? photoButton(hasPhotos ? "Change photos" : "Choose photos")
                : null
          }
          // Your own image has no words on it; they are kept for going back.
          fields={ownImage ? undefined : fields}
          remove={remove}
        />
      );
    }

    // ── The book's own pages ───────────────────────────────────────────────
    // A themed page like the dedication: blank until the cook puts words or a
    // photo on it, or makes it their own image.
    if (page.kind === "blank") {
      const ownPage = items?.find((item) => item.id === page.recipeId);
      if (!ownPage) return null;
      const content: BookPageContent = ownPage.pageContent ?? {};
      const set = (patch: BookPageContent) =>
        queue.updateBookPage(ownPage.id, { pageContent: { ...content, ...patch } });
      const ownImage = content.pageType === "image";
      const hasPhotos = Boolean(content.imageUrl || content.gridImages?.length);
      const layout =
        content.layout ?? (content.gridImages?.length ? "collage" : content.imageUrl ? "photo" : "typographic");
      const look = ownImage ? "own-image" : layout === "typographic" ? "typographic" : "photo";
      const imageKey = `page-image:${ownPage.id}`;
      const photosKey = `page-photos:${ownPage.id}`;
      return (
        <PageSettings
          page={page}
          name="Page"
          title={content.title?.trim() || undefined}
          look={{
            label: "Look",
            value: look,
            options: COVER_LOOKS,
            onChange: (id) => {
              if (id === "own-image") {
                set({ pageType: "image" });
                if (!content.pageImageUrl) openPhotoDialog(imageKey);
                return;
              }
              set({ pageType: undefined, layout: id === "photo" ? (content.gridImages?.length ? "collage" : "photo") : "typographic" });
              if (id === "photo" && !hasPhotos) openPhotoDialog(photosKey);
            },
          }}
          lookAction={
            ownImage ? (
              renderPageImagePicker(imageKey, content.pageImageUrl, (url) => set({ pageImageUrl: url }))
            ) : look === "photo" ? (
              <>
              <button type="button" className="btn btn-secondary btn-compact" onClick={() => openPhotoDialog(photosKey)}>
                {hasPhotos ? "Change photos" : "Choose photos"}
              </button>
              <ImagePicker
                hideTrigger
                title="Page photo"
                current={content.imageUrl}
                images={coverPhotoCandidates}
                gridImages={(content.gridImages ?? []).filter(Boolean)}
                // A collage picker: photos come and go through `onGridChange`.
                onSelect={() => {}}
                // The same row as every page's: None hides the photos and
                // keeps them (lib/photoChoices).
                layoutChoice={{
                  label: "Photo layout",
                  value: coverShowsPhoto(content) ? "background" : "none",
                  options: BOOK_PAGE_PHOTO_LAYOUTS,
                  onChange: (id) => set(coverWithPhotoLayout(content, id === "none" ? "none" : "shown")),
                }}
                onGridChange={(urls) =>
                  set({
                    gridImages: urls.length ? urls : undefined,
                    imageUrl: undefined,
                    layout: urls.length ? "collage" : "typographic",
                  })
                }
                gridCrop={(url, index) =>
                  elementPhotoCrop(ownPageAddress(ownPage.id), collagePhotoElement("photo", index), url, 1)
                }
                openSignal={photoDialogSignal(photosKey)}
                onOpenSignalConsumed={() => clearPhotoDialogSignal(photosKey)}
              />
              </>
            ) : null
          }
          fields={
            ownImage
              ? undefined
              : [
                  { id: "heading", label: "Heading", value: content.title ?? "", onCommit: (v) => set({ title: v || undefined }) },
                  { id: "message", label: "Message", value: content.blurb ?? "", multiline: true, onCommit: (v) => set({ blurb: v }) },
                  { id: "signature", label: "Signature", value: content.author ?? "", onCommit: (v) => set({ author: v }) },
                ]
          }
          remove={remove}
        />
      );
    }

    // ── Chapter openers ────────────────────────────────────────────────────
    if (page.kind === "divider") {
      const section = sections.find((candidate) => candidate.id === page.recipeId);
      if (!section) return null;
      const mode = resolveCardPhotoMode(section, photoStyle);
      return (
        <PageSettings
          page={page}
          name="Chapter"
          title={sectionDisplayTitle(section) || section.title}
          look={{
            label: "Look",
            // One photo or a collage: both are "With a photo".
            value: mode === "none" ? "none" : "photo",
            options: CHAPTER_LOOKS,
            onChange: (id) => {
              const next: SlotPhotoMode = id === "none" ? "none" : section.cardGridImages?.length ? "grid" : "photo";
              projectMeta.updateSection(section.id, { cardPhotoMode: next });
              if (next !== "none" && !section.cardPhotoUrl && bookSectionImages(section).length === 0) {
                openPhotoDialog(`card:${section.id}`);
              }
            },
          }}
          lookAction={mode === "none" ? null : photoButton("Change photos")}
          fields={[
            {
              id: "title",
              label: "Title",
              value: section.title ?? "",
              onCommit: (v) => projectMeta.updateSection(section.id, { title: v || undefined, titleOverride: undefined }),
            },
            {
              id: "subtitle",
              label: "Subtitle",
              value: section.subtitle ?? "",
              onCommit: (v) => projectMeta.updateSection(section.id, { subtitle: v || undefined }),
            },
            {
              id: "intro",
              label: "Description",
              value: section.intro ?? "",
              multiline: true,
              onCommit: (v) => projectMeta.setSectionIntro(section.id, v),
            },
          ]}
          toggles={[
            {
              id: "numbered",
              label: "Number this chapter",
              checked: Boolean(section.numberAsChapter),
              onChange: (on) => projectMeta.updateSection(section.id, { numberAsChapter: on || undefined }),
            },
            {
              id: "facing",
              label: "Photo page beside it",
              checked: sectionHasArtPage(section, bookSectionImages(section), photoStyle),
              onChange: (on) => {
                if (on) {
                  projectMeta.setArtPhoto(section.id, "photo", {
                    photoUrl: section.artPhotoUrl ?? bookSectionImages(section)[0],
                  });
                } else {
                  setArtPhoto(section.id, "none");
                  setArtCaption(section.id, undefined);
                }
              },
            },
          ]}
          remove={remove}
        />
      );
    }

    // ── The contents ───────────────────────────────────────────────────────
    if (page.kind === "toc") {
      return (
        <PageSettings
          page={page}
          name="Contents"
          fields={
            page.continued
              ? undefined
              : [
                  { id: "kicker", label: "Label", value: projectMeta.meta.tocKicker ?? "", onCommit: (v) => projectMeta.setTocKicker(v) },
                  { id: "heading", label: "Heading", value: projectMeta.meta.tocTitle ?? "", onCommit: (v) => projectMeta.setTocTitle(v) },
                ]
          }
          note="The list is made from your chapters and recipes, so it updates as you change them."
          remove={remove}
        />
      );
    }

    // ── A chapter's photo page, or a recipe's full-page photo ──────────────
    if (page.kind === "section-photo" || page.kind === "image") {
      const section = page.kind === "section-photo" ? sections.find((candidate) => candidate.id === page.recipeId) : undefined;
      return (
        <PageSettings
          page={page}
          name="Photo page"
          title={page.label}
          look={null}
          fields={
            section
              ? [{ id: "caption", label: "Caption", value: section.artCaption ?? "", onCommit: (v) => setArtCaption(section.id, v || undefined) }]
              : undefined
          }
          note={page.kind === "image" ? "This photo faces its recipe. Removing the page puts the photo back on the recipe." : undefined}
          remove={remove}
        />
      );
    }

    // ── Recipes ────────────────────────────────────────────────────────────
    const recipeItem = items?.find((item) => item.id === page.recipeId && item.recipe);
    const recipe = recipeItem?.recipe;
    if (!recipeItem || !recipe) return <PageSettings page={page} name="Recipe" remove={remove} />;
    const placement = projectMeta.meta.itemPlacements?.[recipeItem.id];
    // Written through the page's own inline edit, so a field typed here is
    // stored exactly as the same field typed on the page would be.
    const edit = (target: RecipeCardEditTarget) => (value: string) =>
      queue.updateRecipe(recipeItem.id, applyRecipeTargetEdit(recipe, target, value, showDescription));
    const photoMode = photoModeFor(recipeItem.id);
    return (
      <PageSettings
        page={page}
        name="Recipe"
        title={recipe.title}
        look={{
          label: "Photo",
          value: photoChoiceFor(recipeItem.id),
          options: RECIPE_LOOKS,
          onChange: (id) => setRecipePhotoChoice(recipeItem.id, id as PhotoChoice),
        }}
        lookAction={photoMode === "none" ? null : photoButton(bookImageOf(recipeItem) ? "Change photo" : "Add photo")}
        fields={[
          { id: "title", label: "Title", value: recipe.title, onCommit: edit({ kind: "title" }) },
          { id: "time", label: "Time", value: formatRecipeTime(recipe.totalTime || recipe.cookTime || recipe.prepTime) ?? "", onCommit: edit({ kind: "cookTime" }) },
          { id: "servings", label: "Servings", value: String(recipe.servings ?? recipe.yield ?? ""), onCommit: edit({ kind: "servings" }) },
          { id: "oven", label: "Oven", value: formatOvenTemp(recipe.ovenTemp), onCommit: edit({ kind: "ovenTemp" }) },
          // Description and notes as one field while the theme prints them as
          // one paragraph; otherwise each its own, with Contributor, Source and
          // Category where the theme shows them (lib/recipeFields.ts).
          ...(usesHeadnote(fieldSwitches, cookbookMode)
            ? [{ id: "note", label: "Note", value: composeNote(recipe.description, recipe.note, showDescription), multiline: true, onCommit: edit({ kind: "description" }) }]
            : (["description", "contributedBy", "contributor", "category", "note"] as const)
                .filter((field) => fieldShown(fieldSwitches, field, cookbookMode))
                .map((field) => ({
                  id: field,
                  label: RECIPE_FIELDS[field].name,
                  value: fieldValue(recipe, field),
                  multiline: field === "description" || field === "note",
                  onCommit: edit({ kind: "field", field }),
                }))),
          { id: "link", label: "Link", value: recipe.sourceUrl ?? "", onCommit: edit({ kind: "sourceUrl" }) },
        ]}
        toggles={[
          {
            id: "link-shown",
            label: "Show the link on the page",
            checked: Boolean(recipe.sourceUrl) && recipeLinkOn(showSourceUrl, true, placement),
            disabled: !recipe.sourceUrl,
            // Choosing what the book already does drops the override, so the
            // recipe follows the book again (as the toolbar's toggle does).
            onChange: (shown) =>
              projectMeta.setItemPlacement(recipeItem.id, {
                showSourceUrl: shown === showSourceUrl ? undefined : shown,
              }),
          },
        ]}
        chapter={(() => {
          const options = projectMeta.meta.sections.map((section) => ({
            id: section.id,
            title: section.title?.trim() || NOT_IN_A_CHAPTER_LABEL,
          }));
          const currentId =
            projectMeta.meta.sections.find((section) => section.itemIds.includes(recipeItem.id))?.id ?? "";
          return {
            currentId,
            currentTitle: options.find((option) => option.id === currentId)?.title ?? NOT_IN_A_CHAPTER_LABEL,
            options,
            onMove: (sectionId: string) => moveRecipeToSection(recipeItem.id, sectionId),
            onNewChapter: () => moveRecipeToNewSection(recipeItem.id),
          };
        })()}
        remove={remove}
      />
    );
  }

  /** The picker for a page that is the cook's own image: which picture, and
      nothing else, since the image is the whole page. */
  function renderPageImagePicker(key: string, current: string | undefined, onPick: (url: string | undefined) => void) {
    // The panel's own plain button, like every other button in it; the picker
    // draws no trigger and opens on the signal.
    return (
      <>
        <button type="button" className="btn btn-secondary btn-compact" onClick={() => openPhotoDialog(key)}>
          {current ? "Change image" : "Choose image"}
        </button>
        <ImagePicker
          hideTrigger
          current={current}
          images={Array.from(new Set([...(current ? [current] : []), ...coverPhotoCandidates]))}
          onSelect={onPick}
          openSignal={photoDialogSignal(key)}
          onOpenSignalConsumed={() => clearPhotoDialogSignal(key)}
        />
      </>
    );
  }

  // The per-recipe photo placement toggle (cookbook): an always-present
  // None / In-page / Full-page switch that sits next to the Edit button, so
  // placement is one click away in every mode (not only when the photo is off).
  // The floating "Photo" button on the page still opens the fuller dialog
  // (placement + which photo). Shared desktop + mobile.
  // What a recipe's page shows as its photo: in a book of the cook's own
  // photos, the one they added, or the imported one the book allows (see
  // lib/bookPhotos.ts). A website's photo belongs to whoever published the
  // recipe, so it is only offered once the cook turns on website photos for
  // the book.
  const recipePhotoShown = (recipeId: string) => {
    const recipeItem = items?.find((item) => item.id === recipeId);
    return ownPhotosOnly ? (recipeItem ? bookImageOf(recipeItem) : undefined) : recipeItem?.recipe?.image;
  };
  /**
   * A photo element's crop on a page (lib/pageLooks.tsx `usePhotoFocus`), for
   * the photo dialog's Edit photo: read back only for the photo it was made
   * on, written with that photo. The frame takes the photo's box as the deck
   * draws it now, or `fallbackAspect` when the page isn't drawn.
   */
  const elementPhotoCrop = (page: string, element: string, url: string, fallbackAspect: number) => {
    const style = ownPageElements(projectMeta.meta.pageLooks, page)?.[element];
    const own = !style?.focusFor || style.focusFor === url;
    const box =
      typeof document === "undefined"
        ? null
        : document.querySelector<HTMLElement>(
            `img[data-photo-page="${CSS.escape(page)}"][data-photo-element="${CSS.escape(element)}"]`,
          );
    const measured = box && box.clientWidth > 0 && box.clientHeight > 0 ? box.clientWidth / box.clientHeight : 0;
    return {
      aspect: measured || fallbackAspect,
      value: {
        focusX: own ? (style?.focusX ?? 50) : 50,
        focusY: own ? (style?.focusY ?? 50) : 50,
        zoom: own ? (style?.zoom ?? 1) : 1,
      },
      onChange: (next: PhotoCrop) =>
        projectMeta.setElementStyle(page, element, {
          focusX: next.focusX,
          focusY: next.focusY,
          zoom: next.zoom > 1 ? next.zoom : undefined,
          focusFor: url,
        }),
    };
  };
  /**
   * The crop the photo dialog's Edit photo changes, for the place the recipe's
   * photo prints now: the full page's own crop (`heroCrop`, the same one a drag
   * on the full page makes) when it's Full page, otherwise the recipe page's
   * photo element (lib/pageLooks.tsx `usePhotoFocus`). Each is kept with the
   * photo it was made on, so a replaced photo starts centred. The frame takes
   * the shape the photo prints in: the page for Full page, else the photo's
   * box as the deck draws it now.
   */
  const recipePhotoCrop = (recipeId: string, url: string | undefined) => {
    if (!url) return undefined;
    if (cookbookMode && photoChoiceFor(recipeId) === "full") {
      const placement = projectMeta.meta.itemPlacements?.[recipeId];
      const crop = heroCrop(placement, url);
      return {
        aspect: previewDims.w / previewDims.h,
        value: { focusX: crop.focusX ?? 50, focusY: crop.focusY ?? 50, zoom: crop.zoom ?? 1 },
        onChange: (next: PhotoCrop) =>
          projectMeta.setItemPlacement(recipeId, {
            heroFocusX: next.focusX,
            heroFocusY: next.focusY,
            heroZoom: next.zoom > 1 ? next.zoom : undefined,
            heroCropFor: url,
          }),
      };
    }
    return elementPhotoCrop(recipePageAddress(recipeId), "photo", url, 4 / 3);
  };
  const renderPagePhotoControl = (recipeId: string) => {
    const recipe = items?.find((item) => item.id === recipeId && item.recipe)?.recipe;
    // Every recipe page, photo or not. This used to bail on `!recipe.image`,
    // which hid the placement switch from exactly the recipes whose placement
    // you might want to set before finding a photo for them — and left the
    // toolbar looking as though the control had been taken out.
    if (!recipe) return null;
    const own = recipe.image;
    const recipeItem = items?.find((item) => item.id === recipeId);
    const shown = recipePhotoShown(recipeId);
    const offered = ownPhotosOnly ? importedBookPhotoOf(recipeItem) : own;
    return (
      <ImagePicker
        current={shown}
        // Only the photo on the page: Change changes it (recipePhotoChoices).
        images={recipePhotoChoices({ shown, offered })}
        crop={recipePhotoCrop(recipeId, shown)}
        onSelect={(url) =>
          ownPhotosOnly
            ? chooseBookPhoto(recipeId, url)
            : updateRecipeAndRevealPhoto(recipeId, { ...recipe, image: url ?? "", imageChosen: true })
        }
        // A cookbook page offers None / In page / Full page. A recipe card
        // has no facing page, so it offers None / In card: whether THIS card
        // shows its photo, over the "Include recipe photo" setting.
        placement={
          cookbookMode
            ? photoChoiceFor(recipeId)
            : (projectMeta.meta.itemPlacements?.[recipeId]?.showPhoto ?? showPhoto)
              ? "card"
              : "none"
        }
        placementOptions={
          cookbookMode
            ? BOOK_PHOTO_OPTIONS.map((option) => ({ id: option.id, label: option.short, hint: option.hint }))
            : PHOTO_STYLE_OPTIONS.filter((option) => option.id !== "full").map((option) => ({
                id: option.id,
                label: option.id === "card" ? "In card" : option.short,
                hint: option.id === "card" ? "The photo in this card's header" : option.hint,
              }))
        }
        // A card's None / In card only means something once there is a photo,
        // so its dialog leads with the photo.
        placementBelow={!cookbookMode}
        onPlacementChange={(mode) => {
          if (cookbookMode) return setRecipePhotoChoice(recipeId, mode as PhotoChoice);
          // The only card there is IS every card, and "Every recipe" is not
          // offered for it, so its choice is the setting itself: remembered on
          // this device, and what the next import starts with. Among several
          // cards, one switched off is that card's own exception.
          if (recipeCount === 1) return setAllShowPhoto(mode === "card");
          return projectMeta.setItemPlacement(recipeId, { showPhoto: mode === "card" });
        }}
        // Says which job it is doing: there is nothing to change yet when the
        // recipe came in without a photo.
        label={shown ? "Photo" : "Add photo"}
        className="recipe-page-toolbar__photo"
        onOpenChange={notePhotoPickerOpen}
        openSignal={photoDialogSignal(recipeId)}
        onOpenSignalConsumed={() => clearPhotoDialogSignal(recipeId)}
      />
    );
  };
  // A full-page photo's own control, offering the same None / In page / Full
  // page placement as the recipe page facing it. A recipe has one photo, so a
  // photo chosen here replaces THE recipe's photo, everywhere it shows (its
  // page, the cards and books it is linked into), as the recipe page's picker
  // does (Amelia, 2026-12-03). It used to set a full-page-only copy
  // (`heroImageUrl`), which is cleared as this replaces it. Repositioning and
  // zoom stay ON the artwork: direct manipulation, not a dialog.
  const renderImagePagePhotoControl = (recipeId: string) => {
    const pageRecipe = items?.find((item) => item.id === recipeId)?.recipe;
    const own = pageRecipe?.image;
    const placement = projectMeta.meta.itemPlacements?.[recipeId];
    // A book of the cook's own photos keeps one photo per recipe, the same one
    // the recipe page's picker sets; the full page shows it (or a placeholder).
    const pageItem = items?.find((item) => item.id === recipeId);
    const shown = ownPhotosOnly
      ? pageItem
        ? bookImageOf(pageItem)
        : undefined
      : (placement?.heroImageUrl ?? own);
    // Only an imported image the book allows (see `renderPagePhotoControl`).
    const offered = ownPhotosOnly ? importedBookPhotoOf(pageItem) : own;
    return (
      <ImagePicker
        current={shown}
        // Only this recipe's own photo (plus upload) — never a grid of OTHER
        // recipes' images, which isn't what "change this photo" means.
        images={recipePhotoChoices({ shown, offered })}
        crop={recipePhotoCrop(recipeId, shown)}
        onSelect={(url) => {
          if (!url) return setRecipePhotoMode(recipeId, "none");
          if (ownPhotosOnly) return chooseBookPhoto(recipeId, url);
          if (!pageRecipe) return;
          updateRecipeAndRevealPhoto(recipeId, { ...pageRecipe, image: url, imageChosen: true });
          projectMeta.setItemPlacement(recipeId, { heroImageUrl: undefined });
        }}
        placement={photoChoiceFor(recipeId)}
        placementOptions={BOOK_PHOTO_OPTIONS.map((option) => ({
          id: option.id,
          label: option.short,
          hint: option.hint,
        }))}
        onPlacementChange={(mode) => setRecipePhotoChoice(recipeId, mode as PhotoChoice)}
        openSignal={photoDialogSignal(recipeId)}
        onOpenSignalConsumed={() => clearPhotoDialogSignal(recipeId)}
        label="Photo"
        className="recipe-page-toolbar__photo"
        onOpenChange={notePhotoPickerOpen}
      />
    );
  };

  // The cover's photo control, in the page toolbar rather than floating on the
  // artwork. Same button, same dialog, same place as a recipe's — a title page
  // is a page with a picture on it, and there is no reason its picture is
  // changed somewhere else.
  const renderCoverPhotoControl = (side: "front" | "back" | "dedication") => {
    const cover = coverForSide(side) ?? defaultCover();
    const gridImages = (cover.gridImages ?? []).filter(Boolean);
    const candidates = coverPhotoCandidates;
    return (
      <ImagePicker
        title={`${coverName(side)} photo`}
        current={cover.imageUrl}
        images={candidates}
        gridImages={gridImages}
        // A collage picker: photos come and go through `onGridChange`. The
        // layout row's None stands in for the None tile.
        onSelect={() => {}}
        onGridChange={(urls) =>
          setCoverForSide(side, {
            ...cover,
            gridImages: urls.length ? urls : undefined,
            imageUrl: undefined,
            layout: urls.length ? "collage" : "typographic",
          })
        }
        // The page's layout: behind the words, in the page under them
        // (lib/bookTheme.tsx), or None. None hides the photos and keeps them,
        // so choosing a layout again brings back exactly what was there
        // (lib/photoChoices; Amelia, 2026-11-29). The same on every
        // cover-like page. With no photo it reads None, unless the cook has
        // just picked a placement and is choosing the photo.
        layoutChoice={{
          label: "Photo layout",
          value:
            cover.imageUrl || gridImages.length
              ? coverShowsPhoto(cover)
                ? coverSidePlacement(side, cover, Boolean(projectMeta.meta.quietTheme))
                : "none"
              : (cover.photoPlacement ?? "none"),
          options: COVER_PHOTO_PLACEMENTS,
          onChange: (id) => {
            if (id === "none") {
              setCoverForSide(side, coverWithPhotoLayout(cover, "none"));
              return;
            }
            const placed = cover.imageUrl || gridImages.length ? coverWithPhotoLayout(cover, "shown") : cover;
            setCoverForSide(side, { ...placed, photoPlacement: id as "card" | "background" });
          },
        }}
        gridCrop={(url, index) =>
          elementPhotoCrop(
            side === "front" ? "cover" : side === "back" ? "backCover" : "dedication",
            collagePhotoElement("photo", index),
            url,
            1,
          )
        }
        openSignal={photoDialogSignal(`cover:${side}`)}
        onOpenSignalConsumed={() => clearPhotoDialogSignal(`cover:${side}`)}
        label={cover.imageUrl || gridImages.length ? "Photo" : "Add photo"}
        className="recipe-page-toolbar__photo"
      />
    );
  };

  const [activeNavIndex, setActiveNavIndex] = useState(0);
  /**
   * The still-importing or failed card the deck is showing, if any.
   *
   * These live outside the sheets pipeline, so `activeNavIndex` cannot name
   * them and the rail had no way to mark them. Selecting one clears itself the
   * moment the cook navigates to a real page (see `goToSlide` below), because
   * two rows claiming to be the current one is worse than neither.
   */
  const [activeImportId, setActiveImportId] = useState<string | null>(null);
  /**
   * Scrolling to another page gives the "current" mark back to that page.
   *
   * The skip is for the one case where the two agree rather than compete: the
   * auto-scroll below selects the placeholder AND parks `activeNavIndex` on
   * the slot it will occupy, in the same pass. Without this the park read as
   * "the cook moved" and cleared the selection it had just made, which is why
   * a failed import came up dimmed.
   */
  const keepImportSelectionRef = useRef(false);
  useEffect(() => {
    if (keepImportSelectionRef.current) {
      keepImportSelectionRef.current = false;
      return;
    }
    setActiveImportId(null);
  }, [activeNavIndex]);
  // Publish the setter through a ref in an effect rather than during render, so
  // the ref callers (`activeNavIndexResetRef.current?.(0)`) always read a value
  // from a committed render (setActiveNavIndex is stable, so this is a one-time
  // settle in practice).
  useEffect(() => {
    activeNavIndexResetRef.current = setActiveNavIndex;
  }, [setActiveNavIndex]);
  // The bottom bar's Pages and Every recipe tiles: book-wide settings, one
  // sheet each, kept apart from the structure list above.
  const [bookSheet, setBookSheet] = useState<MobileBookSheet>(null);
  // The phone's page overview, from the page count in the top bar. Adding a
  // chapter or a blank page lives there; the toolbar's Add adds a recipe.
  const [pagesPanelOpen, setPagesPanelOpen] = useState(false);
  // A chapter's menu from a phone's long press (lib/useLongPress), the menu
  // right-click opens in the desktop rail. Recipes are moved in the Pages
  // view's Organize: tick them, then Move to chapter.
  const [phoneMenu, setPhoneMenu] = useState<{ kind: "chapter"; x: number; y: number; id: string } | null>(null);
  const openChapterPhoneMenu = useCallback(
    (point: { x: number; y: number }, id: string) => setPhoneMenu({ kind: "chapter", ...point, id }),
    [],
  );
  const closePagesPanel = useCallback(() => setPagesPanelOpen(false), []);
  const togglePagesPanel = () => {
    setSizeMenuOpen(false);
    setBookSheet(null);
    setPagesPanelOpen((open) => !open);
  };

  // On a phone the tip lives in the "Every recipe" sheet. Closing the sheet
  // without answering is an answer, and leaving the tip in state would bring
  // it back the next time the sheet is opened for something else.
  useEffect(() => {
    if (bookSheet === null && photoStyleTip?.surface === "sheet") {
      dismissPhotoStyleTip();
    }
    // Only a change of sheet should answer for the cook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookSheet]);

  // The print-setup panel is a persistent sidebar on desktop and a modal
  // drawer on mobile, so it can only claim to be a dialog in the second case.
  // While it is one, it gets a real focus trap and Escape-to-close — it
  // previously carried `aria-modal` on an `<aside>`, where the attribute is
  // silently ignored (it's only honoured on role dialog/alertdialog), so the
  // promise of modality was never actually kept for assistive tech.
  const configPanelRef = useRef<HTMLElement>(null);
  useModalFocus(configPanelRef, () => setMobileDrawer(null), { disabled: !mobileDrawer });
  /**
   * And Back closes it, like every other overlay in the app.
   *
   * This drawer and the structure sheet are the two overlays that do not go
   * through `Dialog`, which is where `useBackDismiss` is applied for everything
   * else — so they were the two where the device Back gesture fell through to
   * the router instead. On /print that is not a surprise, it is a loss: leaving
   * lands on the home page, which files the project and starts clean, so a Back
   * meant to shut a drawer read as the recipes having been deleted. These are
   * also the only two overlays that are MOBILE-ONLY, which is precisely where
   * Back is the close gesture and there is no Escape key to reach for instead.
   */
  useBackDismiss(Boolean(mobileDrawer), () => setMobileDrawer(null));
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false);


  /* `<= 1`, not `=== 1`: an empty deck behaves exactly like a one-page deck —
     one thing centred, nothing to scroll between — and it needs the same top
     padding, or the empty-state page sits lower than the page it stands in for.
     The rule's other effects (`scroll-snap-align: start` on slides) are no-ops
     when there are no slides. */
  const singleRecipePrintView =
    (items?.filter((item) => Boolean(item.recipe)).length ?? 0) <= 1;

  // Cookbook "book view": the deck shows two-page SPREADS, so a deck slide is a
  // spread (not a single page). `activeNavIndex` then indexes `spreads`, and the
  // controls/editing target a FOCUSED page within the active spread.
  const cookbookView = spreads.length > 0;
  /**
   * The box a deck page occupies — the SAME question `ScaledPage` answers.
   *
   * This said "the deck previews at Letter, always", and it was true until
   * cookbook pages moved onto the preset's own sheet. ScaledPage followed that
   * change and this did not, so for a cookbook the deck sized every page it
   * drew at the preset's sheet while computing its fit scale, its centring pad
   * and its free-scroll threshold from Letter. Off by half an inch of page
   * height on hardcover.
   *
   * Nothing showed it as a wrong size, because the deck also MEASURES the real
   * slide centres to decide what is on screen. It showed up as the two
   * disagreeing: a scroll aimed at where the padding said a page rests, landing
   * where the page actually was, and snap pulling it back the difference. Which
   * is why it was cookbooks only — a card project has one answer to this
   * question and always did.
   */
  const previewDims = cookbookMode
    ? presetCardDims(getCookbookPreset(projectMeta.meta.cookbookPreset))
    : PAGE_DIMS[previewCardSize];
  // A phone shows a book like a PDF: a spread's two pages one above the
  // other, each the full width of the screen, rather than both shrunk to fit
  // side by side. So a slide there is one page wide.
  const deckMobile = useDeckMobile();
  const stackSpreads = cookbookView && deckMobile;
  const spreadWidth = stackSpreads ? previewDims.w : previewDims.w * 2;
  // Sheet index → its representative nav item index (the first nav item on it).
  const navIndexForSheet = useMemo(() => {
    const map = new Map<number, number>();
    navItems.forEach((navItem, index) => {
      if (!map.has(navItem.sheetIndex)) map.set(navItem.sheetIndex, index);
    });
    return map;
  }, [navItems]);

  /**
   * Deck zoom. 1 is "fit this window", which is where the deck has always sat;
   * the buttons step out from there in 10% notches. Deliberately not persisted:
   * it is how you are looking at the page right now, not a fact about the
   * document.
   */
  const [deckZoom, setDeckZoom] = useState(1);
  const stepDeckZoom = useCallback((direction: 1 | -1) => {
    setDeckZoom((current) =>
      Math.min(
        DECK_ZOOM_MAX,
        Math.max(DECK_ZOOM_MIN, Math.round((current + direction * 0.1) * 10) / 10),
      ),
    );
  }, []);

  const {
    canvasSide,
    setCanvasSide,
    deckScale,
    deckRef,
    slideRefs,
    goToSlide,
    goToDeckElement,
  } = useDeckScroller({
    activeNavIndex,
    setActiveNavIndex,
    // Scrolling onto an import card selects THAT card. The deck used to answer
    // with the nearest page instead, which both marked the recipe above it and
    // re-centred on that recipe, carrying you back off the thing you had just
    // scrolled down to read.
    onImportSlideChange: setActiveImportId,
    navItemsLength: cookbookView ? spreads.length : navItems.length,
    cardSize: previewCardSize,
    sheetsLength: sheets.length,
    continueOnBack,
    singleRecipePrintView,
    pageWidth: cookbookView ? spreadWidth : PAGE_DIMS[previewCardSize].w,
    pageHeight: cookbookView ? previewDims.h : PAGE_DIMS[previewCardSize].h,
    layoutKey: sidePanelsHidden ? "rp" : "",
    zoom: deckZoom,
    zoomRange: DECK_ZOOM_BOUNDS,
    onZoomChange: setDeckZoom,
  });

  // The page (sheet) inside the active spread the controls act on. Clicking a
  // page focuses it; defaults to the recto (right) page. Reset when the active
  // spread changes so focus never leaks across spreads.
  const [focusedSheetIndex, setFocusedSheetIndex] = useState<number | null>(null);
  // When a click navigates to another spread AND wants a specific page focused
  // (e.g. the left/verso page of a two-page spread — the dedication facing the
  // contents), the `activeNavIndex` change below would otherwise reset focus to
  // the default recto. Stash the intended page here so the reset honors it.
  const pendingFocusSheetRef = useRef<number | null>(null);
  useEffect(() => {
    if (pendingFocusSheetRef.current !== null) {
      setFocusedSheetIndex(pendingFocusSheetRef.current);
      pendingFocusSheetRef.current = null;
    } else {
      setFocusedSheetIndex(null);
    }
  }, [activeNavIndex]);
  // Focus a specific page within a spread, navigating there first if needed.
  // Direct focus when already on the spread; otherwise the ref survives the
  // navigation reset so the left page can be reached from another spread.
  /** Scroll the deck to an import's card, and mark its rail row as the one
      being shown. Both kinds carry their id on the slide, so the row points at
      its own card the same way a page row points at its page. */
  /** Navigate to a page, and give the "current" mark back from any import
      card that was holding it. The rail reaches `goToSlide` directly, so
      wrapping it here is what covers every row that navigates. */
  const goToPageSlide = (index: number) => {
    setActiveImportId(null);
    goToSlide(index);
  };

  const selectImport = (item: QueueItem) => {
    const selector =
      item.status === "error"
        ? `[data-failed-import-id="${item.id}"]`
        : `[data-pending-import-id="${item.id}"]`;
    if (goToDeckElement(selector)) setActiveImportId(item.id);
  };

  const focusSheetInSpread = (spreadIndex: number, sheetIndex: number | null) => {
    // Any call here means "show me a real page", so the import row gives the
    // mark back. Clearing on `activeNavIndex` alone was not enough: choosing
    // the page you were already on does not change the index, so the failed
    // row and the page row both read as current.
    setActiveImportId(null);
    if (spreadIndex === activeNavIndex) {
      if (sheetIndex != null) setFocusedSheetIndex(sheetIndex);
      return;
    }
    pendingFocusSheetRef.current = sheetIndex;
    goToSlide(spreadIndex, sheetIndex);
  };
  const activeSpread = cookbookView ? spreads[activeNavIndex] ?? null : null;
  const focusedSheet = cookbookView
    ? activeSpread &&
      focusedSheetIndex !== null &&
      (activeSpread.left === focusedSheetIndex || activeSpread.right === focusedSheetIndex)
      ? focusedSheetIndex
      : activeSpread
        ? // Default to the LEFT (verso) page — you read a spread left-to-right —
          // EXCEPT an image spread (full-bleed photo on the left) whose editable
          // recipe lives on the right, so focus follows the recipe there.
          activeSpread.left != null && sheets[activeSpread.left]?.layoutKind === "image"
          ? activeSpread.right ?? activeSpread.left
          : activeSpread.left ?? activeSpread.right
        : null
    : null;
  const activeNavItem: NavItem | null = cookbookView
    ? focusedSheet !== null && navIndexForSheet.has(focusedSheet)
      ? navItems[navIndexForSheet.get(focusedSheet)!]
      : null
    : navItems[activeNavIndex] ?? null;
  const activeRecipeId = activeNavItem?.recipeId ?? null;

  const activeRecipeItem =
    activeRecipeId && items
      ? items.find((item) => item.id === activeRecipeId && item.recipe)
      : null;

  // The page you're on counts as part of a multi-select: once at least one other
  // recipe is Cmd-clicked, the recipe currently open joins the group too — so a
  // selection of two others while viewing a third reads (and acts on) all three.
  const activeSelectableRecipeId =
    activeNavItem?.kind === "recipe" ? activeNavItem.recipeId : null;
  const railSelection = useRailSelection({
    sections,
    organizeMode,
    enterOrganizeMode,
    activeSelectableRecipeId,
  });
  const {
    effectiveRailSelection,
    clearRailSelection,
    orderedRailSelection,
  } = railSelection;

  // Set when a recipe is moved by a placement change while being edited, so the
  // inline editor keeps it in edit mode as focus follows it to its new page.
  const keepEditingRef = useRef<string | null>(null);
  /**
   * Choosing a photo for one recipe is choosing to SHOW it on that recipe.
   *
   * Photos have a book-wide default and a per-recipe override, and picking a
   * custom photo only ever wrote the photo — never the override. So with the
   * book default off, going to the trouble of uploading a picture for one
   * recipe appeared to do nothing at all: it was stored, and then hidden by a
   * setting the cook had made before they had a photo to show. The only way to
   * see it was to turn photos on for the whole book, which is the opposite of
   * what "just this one" means.
   *
   * Only when this recipe is currently showing NO photo. A recipe already set
   * to a full-page spread has made a more specific choice than this one, and
   * replacing its picture must not quietly demote it to an in-card thumbnail.
   */
  const updateRecipeAndRevealPhoto = useCallback(
    (id: string, next: Recipe) => {
      const previous = items?.find((item) => item.id === id)?.recipe;
      queue.updateRecipe(id, next);
      /**
       * Keep the photo being replaced, so it stays pickable.
       *
       * The recipe photo picker's candidate list for a recipe is literally
       * `[recipe.image]`, and choosing a custom photo overwrites that — so the
       * imported photo left the dialog the moment it was replaced, with no way
       * back short of re-importing the recipe.
       */
      if (previous?.image && previous.image !== next.image) {
        // Only the photo the recipe arrived with: a photo the cook chose and
        // is now replacing is changed, not piled up in the picker.
        const kept = projectMeta.meta.itemPlacements?.[id]?.photoHistory ?? [];
        const history = historyAfterReplacing(previous, kept);
        if (history && (kept.length !== 1 || kept[0] !== history[0])) {
          projectMeta.setItemPlacement(id, { photoHistory: history });
        }
      }
      /**
       * Typing a link into one recipe is choosing to SHOW it on that recipe,
       * for the same reason as a photo above: the book-wide "Recipe link"
       * setting starts off, so a link typed before anyone found the setting
       * was stored and then hidden. Written as this recipe's own override,
       * never the book-wide setting, so one recipe's link does not switch
       * links on for the rest of the book.
       *
       * Cookbook only: a recipe card has no per-recipe placement.
       */
      if (
        cookbookMode &&
        next.sourceUrl &&
        next.sourceUrl !== previous?.sourceUrl &&
        !recipeLinkOn(showSourceUrl, true, projectMeta.meta.itemPlacements?.[id])
      ) {
        projectMeta.setItemPlacement(id, { showSourceUrl: true });
      }
      if (!next.image || next.image === previous?.image) return;
      if (cookbookMode) {
        if (photoModeFor(id) === "none") showNewPhoto(id);
        return;
      }
      /* Picking a photo is choosing to show it on THIS card: with "Include
         recipe photo" off, or this card switched off by itself, it turns on
         just this card, not every card in the set. */
      if (!(projectMeta.meta.itemPlacements?.[id]?.showPhoto ?? showPhoto)) {
        projectMeta.setItemPlacement(id, { showPhoto: true });
      }
    },
    // `setItemPhotoMode` and `updateRecipe` are stable; the rest is read fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, photoModeFor, cookbookMode, showPhoto, showSourceUrl, queue.updateRecipe, projectMeta.setItemPhotoMode],
  );

  /**
   * The room the phone layout keeps under the deck for the fixed bottom bar,
   * read off the bar itself. It was a guessed height (132px, 156 with the tip
   * line), which left a band of empty grey above a bar that was shorter, and
   * would have hidden the page's foot behind one that is taller (the home
   * indicator's safe area pads it). On the page root, where the shell and the
   * toast read it. Zero on desktop, where the bar is not shown and nothing
   * reads it.
   */
  const mobileBarObserverRef = useRef<ResizeObserver | null>(null);
  const mobileBarRef = useCallback((bar: HTMLDivElement | null) => {
    mobileBarObserverRef.current?.disconnect();
    mobileBarObserverRef.current = null;
    const root = bar?.closest<HTMLElement>(".recipe-print-page");
    if (!bar || !root) return;
    const update = () =>
      root.style.setProperty("--rp-mobile-bar-reserve", `${bar.getBoundingClientRect().height}px`);
    update();
    // Not in jsdom (the page's own tests) or very old browsers, which keep the
    // first measurement.
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    mobileBarObserverRef.current = observer;
  }, []);

  const { showEmptyFields, toggleShowEmptyFields, restoreHeadings, addField, activeInlineEdit } =
    useRecipeInlineEditor({
    items,
    updateRecipe: updateRecipeAndRevealPhoto,
    activeRecipeId,
    activeRecipeItem,
    resetKey: String(activeNavIndex),
    keepEditingRef,
    includeDescription: showDescription,
    onLinesDeleted: reportLinesDeleted,
    // Pro already prints without the line, so there's nothing to click.
    onRemoveBranding: brandHidden ? undefined : () => openProUpgradeDialog(REMOVE_BRANDING_TRIGGER),
  });
  // Delete/Backspace on the selected recipe opens a confirm dialog rather
  // than deleting immediately — but only when focus isn't inside an editable
  // field (inline title/ingredient/step editing uses real inputs, where
  // Backspace/Delete need to keep deleting characters) and no other dialog is
  // already up.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target;
      const isEditable =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (isEditable) return;
      /**
       * Selected text means the keystroke is aimed at words, not at the recipe.
       *
       * Dragging across two steps selects across two separate textareas, so the
       * drag ends outside the field it began in: the inline editor commits and
       * closes, focus falls back to the document, and `isEditable` above is
       * false by the time the cook presses Backspace to delete what they just
       * highlighted. Watched in a session replay — someone selecting a few
       * steps to delete them got the delete-this-recipe confirm instead, and
       * took it.
       */
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.toString().trim()) return;
      if (!activeNavItem) return;
      if (
        showAddRecipeDialog ||
        pendingDelete ||
        showDonateDialog ||
        showFeedbackDialog ||
        showCookPilotLogin
      ) {
        return;
      }
      event.preventDefault();
      requestDeleteNavItem(activeNavItem);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    activeNavItem,
    showAddRecipeDialog,
    pendingDelete,
    showDonateDialog,
    showFeedbackDialog,
    showCookPilotLogin,
    requestDeleteNavItem,
  ]);
  /**
   * Go and wait at the loading page.
   *
   * What people actually do here is verify: add one recipe, look at how it came
   * out, then add the next. The deck is where you look at it, so a deck that
   * stays on the previous card breaks that loop at exactly the moment it
   * matters — you asked for a recipe and got shown the one before it.
   *
   * This used to be mobile-only, on the reasoning that a desktop cook can see
   * the import running in the rail and moving the deck under them would be
   * taking their view away. That holds for something arriving unbidden. It does
   * not hold here: the placeholder is the direct answer to a thing they just
   * pressed, and following it is what they asked for. The rail still scrolls its
   * own pending row into view (see the effect above), so both halves now agree
   * about where the new recipe is.
   *
   * Where the placeholder goes is `pendingAddAfterRecipeId`'s business
   * (PrintDeck); this only follows it there.
   */
  useEffect(() => {
    const afterScaffold = followImportAfterScaffoldRef.current;
    followImportAfterScaffoldRef.current = false;
    if (parsingImportCount === 0) {
      // Already parsed by the time the book was built (a ready-made recipe, or
      // a fast parse): its page exists, so follow the page instead.
      if (afterScaffold) {
        const arrived = (items ?? []).filter((item) => isOursToAwait(item.id));
        const newest = arrived[arrived.length - 1];
        if (newest) setPendingFocusRecipeId(newest.id);
      }
      return;
    }
    // The placeholder mounts on the render that raises this count, so it is not
    // in the DOM during this pass. One frame is enough; the retry covers a
    // deck still re-measuring after the insert, which lands a frame or two
    // later and would otherwise leave the cook staring at the old page.
    let frame = 0;
    let attempts = 0;
    const tryScroll = () => {
      if (goToDeckElement("[data-pending-page]")) {
        // The placeholder is the current card while it loads, so it comes out
        // of the deck's dimmed state — and because a failure keeps the same
        // item id, the error card it becomes is readable the moment it
        // appears rather than sitting at 0.4 until someone finds it.
        keepImportSelectionRef.current = true;
        setActiveImportId(parsingImports[0]?.id ?? null);
        // Claim the slot the recipe is about to take, WITHOUT scrolling to it.
        //
        // This is what stops the deck moving again once the page arrives. The
        // placeholder is that recipe's page while it loads, so the cook is
        // already where they asked to be, and two things would otherwise
        // disagree: `useDeckScroller` re-centres on `activeNavIndex` whenever
        // the deck gains a page, and the just-added-recipe effect below jumps
        // to it. Both compare against `activeNavIndex` — pointing it at the
        // slot now makes the first a no-op and the second skip its scroll,
        // instead of bolting a "do not scroll" flag onto either.
        //
        // In a book that is the spread the loading page stands on
        // (`pendingBookPage`), which for a recipe opening a new spread is the
        // one after the anchor's. Parked on the anchor's own spread instead,
        // the deck snapped back up to it when the recipe landed, then scrolled
        // down again to a page that had appeared somewhere else.
        const slot = pendingSlotIndexIn(navItems, pendingAddAfterRecipeId);
        const anchorNav = cookbookView ? navItems[slot - 1] : undefined;
        const bookPage = anchorNav
          ? pendingBookPage({
              spreads,
              sheets,
              anchorSheet: anchorNav.sheetIndex,
              anchorId: anchorNav.recipeId,
              fullPagePhotos: photoStyle === "full",
            })
          : null;
        setActiveNavIndex(
          bookPage?.spread ??
            deckIndexForPendingSlot({ cookbookView, slot, navItems, spreads }),
        );
        return;
      }
      if ((attempts += 1) > 8) return;
      frame = window.requestAnimationFrame(tryScroll);
    };
    frame = window.requestAnimationFrame(tryScroll);
    return () => window.cancelAnimationFrame(frame);
    // navItems/anchor are read at park time only; re-running on every layout
    // change would re-park a deck the cook has since scrolled away from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsingImportCount, followImportTick, goToDeckElement]);

  // Jump to a just-added recipe once its page actually exists in the deck
  // (mirrors PowerPoint landing on a freshly inserted slide).
  useEffect(() => {
    const pendingId = pendingFocusNavId ?? pendingFocusRecipeId;
    if (!pendingId) return;
    // Not against the frame still on screen. Choosing None for a Full page
    // recipe takes its photo page out, and the held layout still has it, so
    // the recipe's old page number landed on the NEXT recipe once the new
    // layout swapped in. An open Photo dialog went with it and showed (and
    // set) that recipe instead, which read as None needing two presses.
    if (!layoutCurrent) return;
    const landing = landingForRecipe({ cookbookView, recipeId: pendingId, navItems, spreads });
    if (!landing) return;
    const targetIndex = landing.slide;
    // If the recipe didn't actually move pages, no navigation reset fires to
    // consume the keep-editing ref, so clear it here to avoid a stale skip.
    if (targetIndex === activeNavIndex) keepEditingRef.current = null;
    // The loading card was the current one; the page it became is now. On
    // cards the deck is already parked on that slot, so `goToSlide` changes
    // nothing that would clear it, and the rail was left marking no page.
    setActiveImportId(null);
    // Select the arrived page itself, not just its spread (see
    // `landingForRecipe`).
    if (landing.sheet !== null) {
      if (targetIndex === activeNavIndex) setFocusedSheetIndex(landing.sheet);
      else pendingFocusSheetRef.current = landing.sheet;
    }
    goToSlide(targetIndex, landing.sheet);
    if (pendingFocusNavId) setPendingFocusNavId(null);
    if (pendingFocusRecipeId === pendingId) setPendingFocusRecipeId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFocusNavId, pendingFocusRecipeId, navItems, cookbookView, spreads, layoutCurrent]);
  /**
   * Close the rail's Add overflow on an outside click. Escape also clears any
   * organizer selection; normal recipe clicks manage selection themselves.
   *
   * The one dismissal in the app that deliberately is NOT `useMenuDismiss`, so
   * it does not read as the last copy nobody got round to. Two reasons, either
   * of which would be enough:
   *
   * - The Add menu is PORTALLED to the body (see `recipe-page-rail__add-menu`
   *   in PageRail), so "inside" is not `contains` on one ref — the hook's whole
   *   containment test. Teaching it a second ref or a selector to cover this
   *   one caller is how a shared thing becomes a confusing one.
   * - Escape here does two jobs. It shuts the menu AND clears the rail
   *   selection, which is page state the rail's own menus have no business
   *   touching.
   */
  useEffect(() => {
    const hasSelection = effectiveRailSelection.size >= 2;
    if (!addMenuOpen && !hasSelection) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      // The menu itself is portalled to the body, so containment in the add row
      // no longer covers it — a click on "Add chapter" would close the menu
      // before its own handler ran.
      const inMenu =
        target instanceof Element && target.closest(".recipe-page-rail__add-menu") !== null;
      if (addMenuOpen && !inMenu && !addMenuRef.current?.contains(target)) setAddMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setAddMenuOpen(false);
      clearRailSelection();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [addMenuOpen, clearRailSelection, effectiveRailSelection.size]);
  // Selection is a cookbook-only, page-scoped concern: drop it whenever we leave
  // cookbook mode or the recipe set changes, so stale ids can't linger.
  useEffect(() => {
    clearRailSelection();
  }, [clearRailSelection, cookbookMode, items]);

  /**
   * A bookmarked project link that cannot be opened. Must come BEFORE the
   * loading gate below: `items` is still null in every one of these cases, so
   * that gate would otherwise render a spinner that never resolves.
   */
  if (projectAccess) {
    const copy = {
      "needs-auth": {
        title: "Sign in to see your project",
        body: "Your projects are saved to your account. Sign in and this one will be right here.",
        action: "Sign in",
      },
      missing: {
        title: "We couldn't find that project",
        body: "It might be saved to a different account. Signing in with that one will bring it back.",
        action: "Try another account",
      },
      failed: {
        title: "That project didn't load",
        body: "Something went wrong on the way to your account. Your project is safe, so it's worth another try.",
        action: "Try again",
      },
    }[projectAccess];
    return (
      <div className="h-full flex flex-col">
        <SiteHeader sticky chrome />
        <div className="flex-1 flex flex-col items-center justify-center gap-cp-4 text-center px-cp-6">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--cp-accent-warm)]">
            <BookIcon size={28} className="text-[var(--cp-on-accent-warm)]" />
          </div>
          <p className="font-bold text-cp-h2">{copy.title}</p>
          <p className="text-ink-soft max-w-sm leading-relaxed">{copy.body}</p>
          <div className="flex flex-wrap items-center justify-center gap-cp-3">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (projectAccess === "failed") {
                  window.location.reload();
                  return;
                }
                setCookPilotLoginReason("default");
                setShowCookPilotLogin(true);
              }}
            >
              {copy.action}
            </button>
            <Link href="/" className="btn btn-secondary">
              Back to your recipes
            </Link>
          </div>
        </div>
        {showCookPilotLogin && !cookPilotUser && (
          <CookPilotLoginDialog
            onClose={() => {
              setShowCookPilotLogin(false);
              cancelSaveAfterLogin();
            }}
            onAuthenticated={() => setShowCookPilotLogin(false)}
            reason={cookPilotLoginReason === "save" ? "default" : cookPilotLoginReason}
            intro={signInIntro()}
          />
        )}
      </div>
    );
  }

  /**
   * Recipes are already on their way in from the importer, so this render will
   * be an empty deck for a beat and then a filling one.
   *
   * Read once, synchronously, at mount — before the effect that collects the
   * payload has run, and deliberately without consuming it.
   */
  if (
    // `items === null` is the print job not yet read out of sessionStorage. It
    // earns a whole-page screen when the deck is about to be REPLACED, because
    // the alternative is a frame of the wrong contents. It does not earn one
    // when an import is inbound: the deck is empty either way, and the rail
    // already shows a placeholder per recipe the moment the payload lands. Both
    // together is the doubled wait — "Preparing…" over the whole page, then the
    // per-recipe loading underneath it — where the first screen says nothing
    // the second does not say better, and says it by hiding the workspace.
    (items === null && !importInbound) ||
    projectLoading ||
    projectContentPending ||
    cookbookAccessStatus === "loading"
  ) {
    return (
      <div className="h-full flex flex-col">
        <SiteHeader sticky chrome />
        <RecipeLoadingState
          className="flex-1"
          label={accountProjectId ? "Loading your project…" : "Preparing…"}
        />
      </div>
    );
  }

  /**
   * No "nothing to print" screen. An empty queue is not a failure, and the
   * three ways this page CAN fail — signed out, wrong account, load error —
   * already have their own screens above (`projectAccess`). What is left is
   * simply a workspace with nothing in it yet, which is what it now looks
   * like: same rail, same canvas, same settings, and an empty page in the
   * middle. Being thrown out to a not-found screen for deleting your own last
   * recipe read as having broken something.
   */
  return (
    <ThemeArtProvider value={themeArt}>
    <RecipeFieldsProvider value={fieldSwitches}>
    <QuietThemeProvider quiet={cookbookMode && Boolean(projectMeta.meta.quietTheme)}>
    <BookUploadsProvider photos={projectMeta.meta.uploadedPhotos ?? NO_UPLOADS} onAdd={projectMeta.addUploadedPhotos}>
    <div
      className={`h-dvh rp-print-frame recipe-print-page ${printWatermarked ? "rp-print-locked" : ""} ${
        // A Pro benefit: no "Printed with RecipePrinter" line, on any theme.
        // On the page root, not the shell, because the off-screen measurers
        // (`measurers` below) must lay cards out exactly as the deck does.
        brandHidden ? "recipe-print-page--pro" : ""
      } ${accentRoot.className} ${fontRoot.className}${background ? "" : " recipe-background-off"}`}
      // The theme's accent and fonts, if the cook changed them: every page
      // here (deck, rail, measurers, what prints) takes them from the root
      // (lib/themeAccent.ts, lib/themeFonts.ts).
      style={{ ...accentRoot.style, ...fontRoot.style }}
    >
      {measurers}
      {/* The header sits in its own wrapper so `.recipe-print-page` stays a
          two-row grid (topbar, then the deck's `1fr` row). Keep it to two
          children. A signed-out cook is asked to make an account when they
          press Save, not by a standing bar here. */}
      <div className="recipe-print-topbar">
        <SiteHeader
          sticky
          chrome
          /*
            The wordmark stays, for cookbooks too. A cookbook's own name lives
            at the top of the page rail, above Add recipes (see `railBookHeader`),
            where it sits with the count. The right says how it stands and what you can DO to it, in
            the order you'd reach for them: how it stands, then the action that
            finishes it.
          */
          lead={renderProUpgradeButton("header")}
          hideUsageBadge={cookbookMode}
          actions={
              <>
                {/* How this project stands, to the LEFT of the action rather
                    than out by the avatar — it reads as part of the same
                    sentence as Print, and the avatar goes back to being only
                    the account. See `renderSaveControl`'s own doc comment
                    for why the control and the state are one thing. Shared
                    with the mobile topbar (PrintDeck.tsx), and gated the same
                    way: `renderSaveControl` already decides when there is
                    something to save (a cookbook always, cards from two). An
                    extra "has a recipe" check here hid Save on an empty book
                    on desktop only, leaving a signed-out cook no way to keep
                    it. */}
                {/* "Saved" is a state, read first, before the undo and redo
                    that change it: cookbooks since 2026-11-04, and cards too
                    since 2026-11-13 (Amelia: on every toolbar). The Save
                    button it replaces sits in the same spot, so pressing it
                    doesn't move anything. */}
                {renderSaveControl("header")}
                {historyControls("header")}
                {/* Make a cookbook and Print as recipe cards, when there is
                    one to offer. Saving is the cloud before undo and redo. */}
                {renderMoreMenu("header")}

                {/* Print is always here, as it is on a phone's bottom bar:
                    the page is for printing, and a button that appears only
                    once a recipe lands makes the header jump. With nothing to
                    print it is disabled (`printBlocked` covers an empty deck). */}

                {/*
                  One button, not two. Buying and printing are not separate
                  actions here — if the book has not been paid for, printing IS
                  the purchase, and the label has always said so. Splitting them
                  would put a Purchase button beside a Print button that does the
                  same thing when pressed, and leave someone unsure which one had
                  just charged them.
                */}
                <span className="recipe-print-split">
                {printPrimary !== "print" ? (
                  renderDownloadPrimary(printPrimary, "btn btn-primary btn-header")
                ) : (
                <button
                  type="button"
                  className={`btn ${printEmphasis} btn-header`}
                  disabled={printBlocked}
                  onPointerDown={pressPrint}
                  onPointerEnter={warmPrint}
                  onFocus={warmPrint}
                  onPointerLeave={coolPrint}
                  onBlur={coolPrint}
                  onClick={() => void handlePrint()}
                >
                  {printSpinner ? (
                    <SpinnerIcon size={ICON_SIZE.md} />
                  ) : cookbookMode ? (
                    <DownloadIcon size={ICON_SIZE.md} />
                  ) : (
                    <PrintIcon size={ICON_SIZE.md} />
                  )}
                  {/* A cookbook's button says Download, not Print: every
                      destination in its dialog ends in a PDF the cook prints
                      themselves; nothing calls print() (Amelia, 2026-11-12).
                      "Buy & download" still says money is involved for a cookbook
                      that hasn't been paid for — a button that charges has to
                      say so before it is pressed, however clearly the price
                      was stated on the way in: someone reopening a book days
                      later has not just read that dialog. RecipePrinter Pro is
                      different on purpose: the label never reveals whether the
                      current setup is Pro-locked. Pressing "Print" either
                      prints or opens the upgrade flow, decided by the same
                      gate this button's onClick already calls — see
                      `purchaseGate` in handlePrint. A locked setup is already
                      marked where the choice was made (the theme, the card
                      size, Add more recipes), not re-announced here.

                      The price is deliberately NOT in the label. `cookbookPrice`
                      is a hardcoded fallback, not the customer's price — see
                      `COOKBOOK_PRICE_FALLBACK`, which exists because loading the
                      live one would configure the purchase SDK for anyone who
                      merely opens a cookbook. Printing a number here would quote
                      the wrong currency and the wrong amount to anyone outside
                      the US, and would go stale the moment the product's price
                      changes. Checkout states the authoritative price. */}
                  {cookbookLocked ? (hasGiftCredit ? "Unlock & download" : "Buy & download") : cookbookMode ? "Download" : "Print"}
                </button>
                )}
                {/* The other ways out, whichever one the main half is not.
                    Cards only: a cookbook's Print already ends in its own
                    download. */}
                {!cookbookMode && (
                  <PrintDownloadMenu
                    compact
                    primary={printPrimary}
                    disabled={printBlocked || cardDownloadBusy}
                    onPrint={() => void handlePrint()}
                    onDownload={(output) => void handleDownloadCards(output)}
                  />
                )}
                </span>
              </>
          }
          onNavigateHome={() => handleNavigateHome()}
        />
      </div>

      {/* Print preview / printed content */}
    <>
      <main
        className={`recipe-print-shell px-cp-6 print:p-0 ${
          previewMeasuring ? "recipe-print-shell--measuring" : ""
        } ${showCookbookOfferDialog || bookHiddenUntilBuilt ? "recipe-print-shell--entering-cookbook" : ""} ${
          bookHiddenUntilBuilt ? "recipe-print-shell--building-book" : ""
        } ${
          organizeMode ? "recipe-print-shell--organizing" : ""
        } ${organizeWide ? "recipe-print-shell--organize-wide" : ""} ${
          organizeAnimating ? "recipe-print-shell--organize-animating" : ""
        } ${
          // The organizer is the whole page; panels hidden before it can't
          // fold it away.
          sidePanelsHidden && !organizeWide ? "recipe-print-shell--rail-collapsed recipe-print-shell--panel-collapsed" : ""
        }`}
        style={
          {
            "--rail-user-w": railWidths.pages ? `${railWidths.pages}px` : undefined,
            "--organize-rail-user-w": railWidths.organize ? `${railWidths.organize}px` : undefined,
            "--panel-user-w": railWidths.settings ? `${railWidths.settings}px` : undefined,
          } as CSSProperties
        }
      >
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
          pendingAddAfterRecipeId={pendingAddAfterRecipeId}
          pendingAddSectionId={pendingAddSectionId}
          pendingImportItems={pendingImportItems}
          setPendingAddSectionId={setPendingAddSectionId}
          setPendingAddIndex={setPendingAddIndex}
          setPendingAddAfterRecipeId={setPendingAddAfterRecipeId}
          setShowAddRecipeDialog={setShowAddRecipeDialog}
          setAddDialogFrom={setAddDialogFrom}
          openAddRecipeBelow={openAddRecipeBelow}
          addSectionDivider={addSectionDivider}
          addBlankPage={() => addBlankPage()}
          makeSectionFromSelection={makeSectionFromSelection}
          moveRecipesToSection={moveRecipesToSection}
          removeRecipesFromChapter={removeRecipesFromChapter}
          railSortMode={railSortMode}
          applyRailSort={applyRailSort}
          addMenuOpen={addMenuOpen}
          setAddMenuOpen={setAddMenuOpen}
          addMenuRef={addMenuRef}
          linkedNote={linkedNote}
          printAsCards={cookbookMode ? (ids) => openPrintAsCards(ids) : undefined}
          replaceInRecipes={cookbookMode ? replaceInRecipes : undefined}
        />

        {/* Center: large preview of the selected page */}
        <PrintDeck
          saveControl={({ historyFolded }) => renderPhoneSaveControl(historyFolded)}
          historyControls={historyControls("compact")}
          proUpgradeButton={renderProUpgradeButton()}
          textSizeProMarked={!cookbookMode && !hasProEntitlement(effectiveCustomerInfo.customerInfo)}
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
                  setPendingAddSectionId(sectionId);
                  setPendingAddIndex(ids.length);
                  setPendingAddAfterRecipeId(ids.at(-1) ?? sectionId);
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
            hasProEntitlement(effectiveCustomerInfo.customerInfo)
              ? undefined
              : () => openProUpgradeDialog(IMAGE_IMPORT_LIMIT_TRIGGER)
          }
          pendingAddAfterRecipeId={pendingAddAfterRecipeId}
          openAddRecipeBelow={openAddRecipeBelow}
          chapterBlankAddLabel={chapterBlankAddRecipeLabel({ cookbookMode, recipeCount, bookCapReached, gift: hasGiftCredit })}
          renderAllPages={renderAllPages || cardDeckDrawn}
        />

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
          customizeProMarked={!cookbookMode && !hasProEntitlement(effectiveCustomerInfo.customerInfo)}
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
          customerInfo={effectiveCustomerInfo.customerInfo}
          setToastMessage={setToastMessage}
          hasPrintSettingsFields={hasPrintSettingsFields}
          cardSettingsFields={renderPrintSettingsFields()}
          websitePhotosField={websitePhotosField}
          /* The Page tab is hidden for now: people found the Book/Page split
             confusing. Restore by passing `renderPageSettings()` in a cookbook. */
          pageSettings={PAGE_SETTINGS_TAB_ENABLED && cookbookMode ? renderPageSettings() : undefined}
        />

        <div ref={mobileBarRef} className="recipe-mobile-actions no-print">
          {/* No tip line above the tools (Amelia, 2026-11-10): the bar is the
              tools and Print. "Pinch the page to zoom in" and its siblings
              used to sit here. */}
          <div className="recipe-mobile-toolbar">
            <button
              type="button"
              className="recipe-mobile-toolbar__btn"
              // Straight to adding a recipe, in a cookbook too (Amelia,
              // 2026-11-29). A chapter or a blank page is added from Pages.
              onClick={() => openAddRecipeBelow()}
            >
              {/* The crown REPLACES the plus rather than sitting in a corner
                  over it — a corner badge needs room to hang off, which
                  a 92px-wide scrolling tile row doesn't reliably have (see
                  the clipping this fixed vs. reintroduced). Swapping the
                  glyph itself says the same thing — this action needs Pro —
                  without needing any of that room. */}
              <span className="recipe-mobile-toolbar__btn-icon">
                {multiRecipeAddLocked ? (
                  <CrownIcon size={ICON_SIZE.lg} className="text-[var(--cp-premium-bright)]" />
                ) : (
                  <PlusIcon size={ICON_SIZE.lg} />
                )}
              </span>
              {/* "Add recipe" for a blank project, "Add more" once there is
                  one — the desktop rail's same rule, read off the same count
                  (an import still parsing counts), so the two never disagree.
                  A full free preview says "Buy & add", as the rail does: this
                  tile goes to the same checkout. */}
              {phoneAddTileLabel({ cookbookMode, recipeCount, bookCapReached, gift: hasGiftCredit })}
            </button>
            {/* Pages: the same overview the page count's caret opens, a strip of
                every page under the top bar (MobilePagesPanel), with Organize
                in it. One toggle, two ways to reach it. */}
            {cookbookMode && (
              <button
                type="button"
                className={`recipe-mobile-toolbar__btn ${pagesPanelOpen ? "is-active" : ""}`}
                aria-expanded={pagesPanelOpen}
                onClick={togglePagesPanel}
              >
                <span className="recipe-mobile-toolbar__btn-icon">
                  <PagesIcon size={ICON_SIZE.lg} />
                </span>
                Pages
              </button>
            )}
            {/* The page in front of the cook, as the desktop panel's Page tab
                has it: a phone has no panel, so without this a page's look
                and words could only be reached from its toolbar. Hidden with
                that tab, so a phone and a desktop offer the same settings. */}
            {PAGE_SETTINGS_TAB_ENABLED && cookbookMode && activeNavItem && (
              <button
                type="button"
                className={`recipe-mobile-toolbar__btn ${bookSheet === "page" ? "is-active" : ""}`}
                aria-pressed={bookSheet === "page"}
                aria-haspopup="dialog"
                onClick={() => {
                  setSizeMenuOpen(false);
                  setBookSheet((open) => (open === "page" ? null : "page"));
                }}
              >
                <span className="recipe-mobile-toolbar__btn-icon">
                  <SettingsIcon size={ICON_SIZE.lg} />
                </span>
                This page
              </button>
            )}
            {/* Size is a recipe-card concept only — hidden in cookbook mode,
                where every page is a bound letter page. */}
            {!projectMeta.meta.cookbookMode && (
              <button
                type="button"
                className={`recipe-mobile-toolbar__btn ${sizeMenuOpen ? "is-active" : ""}`}
                aria-haspopup="dialog"
                aria-expanded={sizeMenuOpen}
                onClick={() => setSizeMenuOpen((open) => !open)}
              >
                <span className="recipe-mobile-toolbar__btn-icon">
                  <SizeIcon size={ICON_SIZE.lg} />
                </span>
                Size
              </button>
            )}
            <button
              type="button"
              className={`recipe-mobile-toolbar__btn ${mobileDrawer === "template" ? "is-active" : ""}`}
              aria-pressed={mobileDrawer === "template"}
              onClick={() => {
                setSizeMenuOpen(false);
                setMobileDrawer((drawer) => (drawer === "template" ? null : "template"));
              }}
            >
              <span className="recipe-mobile-toolbar__btn-icon">
                <TemplateIcon size={ICON_SIZE.lg} />
              </span>
              Themes
            </button>
            {/* What every recipe in the book carries: its link and its photo
                layout, one sheet, as the desktop panel's "Every recipe" group
                holds them. Cookbook mode only; recipe cards keep their own
                Show Photo and Links toggles below. */}
            {/* One button for what applies to every recipe, in cards as in a
                cookbook. Cards had two loose tiles here, Show Photo and Links,
                which read as acting on the page in view and crowded the bar;
                they now sit in this sheet, as they sit under "Every recipe" in
                the desktop panel. With exactly one recipe possible there is no
                "every" (`singleRecipeOnly`): that page's own toolbar covers it. */}
            {/* Recipe cards have no "Every recipe" (Amelia, 2026-11-04): a link
                a card doesn't want is deleted on the page, and the one choice
                left for every card is its Photos, so the button says that. */}
            {(cookbookMode || cardPhotosSheet) && (
              <button
                type="button"
                className={`recipe-mobile-toolbar__btn ${bookSheet === "recipes" ? "is-active" : ""}`}
                aria-pressed={bookSheet === "recipes"}
                aria-haspopup="dialog"
                onClick={() => {
                  setSizeMenuOpen(false);
                  setBookSheet((open) => (open === "recipes" ? null : "recipes"));
                }}
              >
                <span className="recipe-mobile-toolbar__btn-icon">
                  <ImageIcon size={ICON_SIZE.lg} />
                </span>
                Photos
              </button>
            )}
          </div>
          {/* Print sits DOWN here, under the tools, not up in the top bar.
              It is the thing this page is for and the last thing you do, and
              on a phone the bottom of the screen is where your thumb already
              is. Save stays at the top: it is housekeeping, not the finish. */}
          <div className="recipe-print-split recipe-print-split--wide">
          {printPrimary !== "print" ? (
            renderDownloadPrimary(printPrimary, "btn btn-primary recipe-mobile-actions__print")
          ) : (
          <button
            type="button"
            /* The SAME button the desktop header uses, widened — not a
               hand-rolled one that happens to look similar. The custom class
               only carries the full-width shape now; every colour, radius and
               weight comes from the same `.btn` emphasis class
               (`printEmphasis`), so the two can never drift. */
            className={`btn ${printEmphasis} recipe-mobile-actions__print`}
            onPointerDown={pressPrint}
            onClick={handleMobilePrint}
            disabled={printBlocked}
          >
            {printSpinner ? (
              <SpinnerIcon size={ICON_SIZE.md} />
            ) : cookbookMode ? (
              <DownloadIcon size={ICON_SIZE.md} />
            ) : (
              <PrintIcon size={ICON_SIZE.md} />
            )}
            {cookbookLocked ? (hasGiftCredit ? "Unlock & download" : "Buy & download") : cookbookMode ? "Download" : "Print"}
          </button>
          )}
          {!cookbookMode && (
            <PrintDownloadMenu
              primary={printPrimary}
              disabled={printBlocked || cardDownloadBusy}
              onPrint={handleMobilePrint}
              onDownload={(output) => void handleDownloadCards(output)}
            />
          )}
          </div>
        </div>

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
            customerInfo={effectiveCustomerInfo.customerInfo}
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

      </main>
    </>

      {/* An import found more recipes than this account or book can take:
          which ones, or the way to all of them. Behind the upgrade dialog it
          opens, never under it: closing that comes straight back here, and
          buying adds them all (the `recipeChoice` effect). */}
      {recipeChoice &&
        queue.hydrated &&
        recipeChoiceAnchorPresent &&
        recipeChoiceLimit !== null &&
        needsChoice(recipeChoice.recipes.length, recipeChoiceLimit) &&
        !showProUpgradeDialog && (
          <FoundRecipesDialog
            key={recipeChoice.itemId}
            choice={recipeChoice}
            limit={recipeChoiceLimit}
            cookbook={cookbookMode}
            bookPrice={cookbookPrice}
            bookWasPrice={isSaleDiscount(cookbookOffer.discount) ? cookbookFullPrice : null}
            busy={cookbookMode && cookbookPurchaseBusy}
            phone={deckMobile}
            onAdd={(chosen) => {
              addChosen(recipeChoice, chosen);
              holdRecipeChoice(null);
            }}
            onCancel={() => {
              queue.addChosenRecipes(recipeChoice, []);
              holdRecipeChoice(null);
            }}
            onGetAll={() => {
              if (cookbookMode) {
                // Bought, the book has no cap and the effect adds them all.
                void purchaseCookbookAndContinue(() => {});
              } else {
                openProUpgradeDialog(MULTI_RECIPE_FOUND_TRIGGER);
              }
            }}
          />
        )}
      {bookCapDialog && (
        <BookCapDialog
          found={bookCapDialog.found}
          kept={bookCapDialog.kept}
          freeRecipes={FREE_COOKBOOK_RECIPES}
          price={cookbookPrice}
          wasPrice={isSaleDiscount(cookbookOffer.discount) ? cookbookFullPrice : null}
          willAddRest={Boolean(bookCapDialog.withheld?.length)}
          busy={cookbookPurchaseBusy}
          onClose={() => setBookCapDialog(null)}
          onBuy={() => {
            const withheld = bookCapDialog.withheld ?? null;
            void purchaseCookbookAndContinue(() => {
              setBookCapDialog(null);
              if (withheld?.length) setAddAfterBookBought(withheld);
            });
          }}
        />
      )}
      <PrintDialogs
        showDonateDialog={showDonateDialog}
        onCloseDonateDialog={() => setShowDonateDialog(false)}
        onOpenFeedbackDialog={() => setShowFeedbackDialog(true)}
        onSwapRecipe={() => {
          setShowDonateDialog(false);
          printDifferentRecipe();
        }}
        showDeleteRecipeDialog={pendingDelete !== null}
        deleteItemTitle={pendingDelete?.title ?? "this item"}
        deleteItemDescription={
          pendingDelete?.kind === "section"
            ? "The chapter page and grouping will be removed from this cookbook."
            : pendingDelete?.kind === "cover"
              ? "You can add it back from the page list at any time."
              : pendingDelete?.kind === "recipes" && pendingDelete.ids.length > 1
                ? "They'll be removed from this cookbook."
                : cookbookMode
                  ? "It'll be removed from this cookbook."
                  : "It'll be removed from your pages."
        }
        deletePrimaryLabel={
          pendingDelete?.kind === "section"
            ? "Delete chapter"
            : pendingDelete?.kind === "cover"
              ? pendingDelete.side === "dedication"
                ? "Remove dedication"
                : pendingDelete.side === "back"
                  ? "Remove back cover"
                  : "Remove cover"
              : pendingDelete?.kind === "recipes" && pendingDelete.ids.length > 1
                ? "Delete recipes"
                : "Delete recipe"
        }
        deleteVerb={pendingDelete?.kind === "cover" ? "Remove" : "Delete"}
        sectionRecipeCount={pendingDelete?.kind === "section" ? pendingDelete.recipeIds.length : undefined}
        onCancelDeleteRecipe={() => setPendingDelete(null)}
        onConfirmDeleteRecipe={confirmPendingDelete}
        onConfirmDeleteSectionRecipes={confirmDeleteSectionRecipes}
      />
      <CookbookWelcomeDialog
        open={showCookbookOfferDialog}
        cover={projectMeta.meta.cover ?? defaultCover()}
        price={cookbookPrice}
        fullPrice={cookbookFullPrice !== cookbookPrice ? cookbookFullPrice : undefined}
        discount={cookbookOffer.discount}
        hasRecipes={recipeCount > 0}
        partner={isPartner && !partnerAllowanceUsed}
        pro={proBookMember}
        onClose={() => {
          // The X, Escape and the backdrop only dismiss the panel. The cook
          // just watched this book get built; closing the thing sitting on top
          // of it is not a decision to throw it away.
          track("cookbook_onboarding_dismissed", { price: cookbookPrice, via: "close" });
          setShowCookbookOfferDialog(false);
        }}
        onLookAround={() => {
          // Same as closing, but chosen: told apart so the funnel can show
          // whether people who look first come back to add a recipe.
          track("cookbook_onboarding_dismissed", { price: cookbookPrice, via: "look_around" });
          setShowCookbookOfferDialog(false);
        }}
        onStart={() => {
          setShowCookbookOfferDialog(false);
          // The button says "Start adding recipes", so it does: straight into
          // Add recipes. Only closing left a new cook in an empty book with no
          // idea where adding happens. No page is aimed at, so the recipe goes
          // where an unplaced one always does (see `addRecipeTarget`).
          //
          // Only an empty book, though. A cook who arrived here by importing a
          // recipe (still parsing counts) is already started, and lands on the
          // book that recipe began rather than on "Add your first recipe". The
          // button reads "Take a look" for them (`hasRecipes`).
          if (recipeCount > 0) return;
          setAddingFirstRecipe(true);
          openAddRecipeBelow(null);
        }}
      />
      {showProUpgradeDialog && (
        <ProUpgradeDialog
          busy={proBusy}
          cookPilotUser={cookPilotUser}
          {...proUpgradeDialogCopy}
          onClose={() => {
            // Closing after picking a plan but before finishing sign-in must
            // drop the stored intent — otherwise signing in later through an
            // unrelated flow (e.g. pressing Save) would surprise-launch a
            // checkout for a plan the cook never actually committed to.
            forgetProUpgradeIntent();
            setShowProUpgradeDialog(false);
          }}
          onSignInRequired={handleProSignInRequired}
          onChoose={continueProCheckout}
          // Building a book instead: this job's recipes into a new cookbook
          // (the ⋯ menu's "Make a cookbook"), or, with nothing to carry over
          // or no account to save the cards in, this job becomes the book,
          // as the homepage's Cookbook tab makes one.
          onMakeCookbook={
            cookbookMode
              ? undefined
              : () => {
                  track("pro_dialog_cookbook_clicked", { trigger: proUpgradeTrigger });
                  if (makeCookbookOffered) setMakeCookbookOpen(true);
                  else beginCookbookBuild({ offerAfter: true });
                }
          }
          onRevert={revertProChoices}
          signInFor={proSignInCycle}
        />
      )}
      {/* A redeemed gift cookbook is spent only when the cook says so. The
          left button buys this book as usual and keeps the credit. */}
      <ConfirmDialog
        open={giftCreditPrompt !== null}
        tone="primary"
        autoFocusConfirm
        title="Unlock this book with your gift?"
        description={
          (giftCreditPrompt?.credits ?? 0) > 1
            ? `You were given ${giftCreditPrompt?.credits} cookbooks. One covers this book, so there's nothing to pay. Or pay for this one and keep them for later.`
            : "The cookbook you were given covers this one, so there's nothing to pay. Or pay for this book and keep the gift for another."
        }
        confirmLabel="Use my gift"
        cancelLabel="Pay instead"
        onCancel={() => answerGiftCreditPrompt("pay")}
        onClose={() => answerGiftCreditPrompt("cancel")}
        onConfirm={() => answerGiftCreditPrompt("use")}
      />
      <CookbookReadyDialog
        open={showCookbookPrintDialog}
        justPurchased={cookbookJustPurchased}
        onClose={() => {
          setShowCookbookPrintDialog(false);
          setCookbookJustPurchased(false);
          setLastCookbookExport(null);
          setCookbookCoverPending(null);
          setCookbookExportError(null);
        }}
        onExport={(presetId, photoFinish, singleFile) =>
          void exportCookbookAs(presetId, photoFinish, singleFile)
        }
        lastExport={lastCookbookExport}
        awaitingCover={cookbookCoverPending}
        onDownloadCover={(coverSheet) => void downloadCookbookCover(coverSheet)}
        onDownloadFile={(file) => {
          downloadPreparedFile(file);
          track("cookbook_export_download_started", {
            preset: activePreset.id,
            role: file.role,
          });
        }}
        onExportAnother={() => {
          setLastCookbookExport(null);
          setCookbookCoverPending(null);
          setCookbookExportError(null);
        }}
        recipeCount={items?.filter(isRecipeEntry).length ?? 0}
        exportingPreset={exportingPreset}
        exportProgress={cookbookExportProgress}
        exportError={cookbookExportError}
        exportNeedsAuth={cookbookExportNeedsAuth}
        exportNeedsAccount={cookbookExportNeedsAccount}
        onSignIn={() => {
          track("protect_prompt_clicked", { source: "cookbook_export" });
          setCookPilotLoginReason("purchase");
          setShowCookPilotLogin(true);
        }}
        onPrinterClick={(printer, url) => {
          track("cookbook_printer_clicked", { printer, preset: activePreset.id });
          window.open(url, "_blank", "noopener,noreferrer");
        }}
      />
      {/* More than three recipes in a book nobody has signed in to keep: point
          at the avatar once, dismissable. Not over a dialog or the build. */}
      <SignInToSaveHint
        show={
          cookbookMode &&
          cookPilotAuthReady &&
          !cookPilotUser &&
          (items?.filter((item) => isRecipeEntry(item) && Boolean(item.recipe)).length ?? 0) > SIGN_IN_HINT_AFTER_RECIPES &&
          !cookbookBuilding &&
          !showCookbookOfferDialog &&
          !showAddRecipeDialog &&
          !showCookPilotLogin
        }
      />
      {addMoreCookbookOffered && (
        <AddMoreChoiceDialog
          open={addMoreChoiceOpen}
          onClose={() => setAddMoreChoiceOpen(false)}
          proBusy={proBusy}
          onPro={(cycle) => {
            // The plan was chosen on the paywall: straight to checkout, or to
            // sign-in and then checkout, never a second plan screen.
            setProUpgradeTrigger("add_more_recipes");
            if (cookPilotUser) {
              continueProCheckout(cycle, "add_more_recipes");
              return;
            }
            setAddMoreChoiceOpen(false);
            track("auth_started_from_upgrade", { trigger: "add_more_recipes" });
            rememberProUpgradeIntent("add_more_recipes", cycle);
            setProSignInCycle(cycle);
            setShowProUpgradeDialog(true);
          }}
          onCookbook={() => makeCookbookFromCards(Boolean(cookPilotUser))}
          cookbookPrice={cookbookPrice}
          cookbookFullPrice={cookbookFullPrice !== cookbookPrice ? cookbookFullPrice : undefined}
          cookbookDiscount={cookbookOffer.discount}
          partner={isPartner}
        />
      )}
      {makeCookbookOffered && (
        <MakeCookbookDialog
          open={makeCookbookOpen}
          onClose={() => setMakeCookbookOpen(false)}
          recipeCount={(items ?? []).filter((item) => item.recipe && item.status === "ready" && !isBookPage(item)).length}
          price={cookbookPrice}
          fullPrice={cookbookFullPrice !== cookbookPrice ? cookbookFullPrice : undefined}
        discount={cookbookOffer.discount}
          partner={isPartner}
          pro={proBookMember}
          onMake={makeCookbookFromCards}
        />
      )}
      {cookbookMode && (
        <PrintAsCardsDialog
          open={printCardsOpen}
          onClose={() => setPrintCardsOpen(false)}
          recipes={sections.flatMap((section) =>
            section.items
              .filter((item) => item.status === "ready" && item.recipe)
              .map((item) => ({ item, chapterTitle: section.title?.trim() ?? "" })),
          )}
          initialIds={printCardsInitialIds}
          onPrint={printRecipesAsCards}
        />
      )}
      {/* "Your recipes" in the Add dialog: signed in only (it reads the
          account's projects), and not for "Change recipe", which takes one. */}
      <SavedRecipesContext.Provider value={savedRecipesSource}>
      <AddRecipeDialog
        open={showAddRecipeDialog}
        onClose={() => {
          setShowAddRecipeDialog(false);
          setAddDialogFrom("new");
          setAddingFirstRecipe(false);
          setAddDialogPrimarySource(null);
          setSwapDialogOpen(false);
          // Closed without adding anything: the swap never happened.
          if (swapRef.current && !swapRef.current.baseline) swapRef.current = null;
        }}
        title={addingFirstRecipe ? "Add your first recipe" : swapDialogOpen ? "Print a different recipe" : undefined}
        replacing={swapDialogOpen && !addingFirstRecipe}
        primarySource={swapDialogOpen ? undefined : addDialogPrimarySource ?? undefined}
        items={queue.items}
        onAddUrl={(url) => {
          armSwap();
          queue.addUrl(url);
        }}
        onAddImageFiles={(files, label) => {
          armSwap();
          queue.addImageFiles(files, label);
        }}
        onAddText={(text) => {
          armSwap();
          queue.addText(text);
        }}
        onAddReadyRecipes={(recipes) => {
          armSwap();
          const replacesId = swapRef.current?.oldId;
          return queue.addReadyRecipes(recipes, replacesId ? { replacesId } : undefined);
        }}
        lastSource={projectMeta.meta.lastImportSource ?? "url"}
        onSourceUsed={projectMeta.setLastImportSource}
        libraryLocked={multiRecipeAddLocked && !swapDialogOpen}
        librarySingleSelect={swapDialogOpen || (singleRecipeOnly && !multiRecipeAddLocked)}
        onLibraryLockedTap={() => {
          track("pro_feature_encountered", { feature: "batch_print", source: "add_more_recipes" });
          openProUpgradeDialog("add_more_recipes");
        }}
        chapterTarget={addChapterTarget}
        from={addDialogFrom}
        bookRecipes={
          addChapterTarget
            ? {
                // Finished recipes only: one still importing has nothing to
                // show yet and lands where it was aimed anyway.
                recipes: sections.flatMap((section) =>
                  section.items
                    .filter((item) => item.status === "ready")
                    .map((item) => ({ item, chapterTitle: section.title?.trim() ?? "", sectionId: section.id })),
                ),
                // The same commit a rail drag makes, so it gets the same undo.
                onMove: (itemIds, sectionId) => {
                  const destination = projectMeta.meta.sections.find((section) => section.id === sectionId);
                  if (!destination) return;
                  projectMeta.moveItems(itemIds, sectionId, destination.itemIds.length);
                },
              }
            : undefined
        }
      />
      </SavedRecipesContext.Provider>
      <FeedbackDialog
        open={showFeedbackDialog}
        onClose={() => setShowFeedbackDialog(false)}
        initialType="print_issue"
      />
      {showCookPilotLogin && !cookPilotUser && (
        <CookPilotLoginDialog
          onClose={() => {
            setShowCookPilotLogin(false);
            cancelSaveAfterLogin();
          }}
          onAuthenticated={() => setShowCookPilotLogin(false)}
          reason={cookPilotLoginReason === "save" ? "default" : cookPilotLoginReason}
          intro={signInIntro()}
        />
      )}
      {toastMessage && (
        <div
          className={`recipe-toast no-print ${toastTone === "error" ? "recipe-toast--error" : ""}`}
          /* A failure interrupts; a confirmation does not. Screen readers get
             the same distinction the colour makes for everyone else. */
          role={toastTone === "error" ? "alert" : "status"}
          aria-live={toastTone === "error" ? "assertive" : "polite"}
        >
          <span>{toastMessage}</span>
          {toastAction && (
            <button
              type="button"
              className="recipe-toast__action"
              onClick={() => {
                // An action is for its own toast only (lib/useToast), so the
                // toast goes with it.
                toastAction.run();
                clearToast();
              }}
            >
              {toastAction.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => {
              setToastMessage(null);
            }}
          >
            <XIcon size={ICON_SIZE.sm} />
          </button>
        </div>
      )}
    </div>
    </BookUploadsProvider>
    </QuietThemeProvider>
    </RecipeFieldsProvider>
    </ThemeArtProvider>
  );
}
