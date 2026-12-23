"use client";

/**
 * The photo controls on the print page (the `photos` feature,
 * docs/print-architecture.md; roadmap Initiative 1, A-3): every page's photo
 * button and picker (recipe, chapter opener and its photo page, image page,
 * cover), the book-wide Photos choice, the per-recipe photo choice, crops,
 * and the tip that points a cook at "Every recipe". Moved out of the page
 * unchanged.
 */
import type { DesignSheet } from "@/components/print/designSheet";
import { Dispatch, MutableRefObject, useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { ImagePicker } from "@/components/ImagePicker";
import { CHAPTER_PAGE_LAYOUTS, CHAPTER_PHOTO_LAYOUTS, COVER_PHOTO_PLACEMENTS, coverName, coverSidePlacement } from "./photoOptions";
import { bookPhotoChoice } from "@/lib/bookPhotoChoice";
import { BOOK_PHOTO_OPTIONS, PHOTO_STYLE_OPTIONS, photoChoiceParts, type PhotoChoice } from "@/components/print/photoStyle";
import { type PhotoStyle, resolveCardPhotoMode, resolveArtPhotoMode } from "@/lib/project";
import { coverShowsPhoto, coverWithPhotoLayout, slotPickerPhoto } from "@/lib/photoChoices";
import { isDeckMobile } from "@/lib/useDeckScroller";
import { markPhotoStyleTipSeen, photoStyleTipSeen, recordPhotoChoice, shouldOfferBookPhotoStyle, type PhotoStyleStreak } from "@/lib/photoStyleStreak";
import type { PhotoStyleTipState } from "@/components/print/PhotoStyleTip";
import { track } from "@/lib/analytics";
import { collagePhotoElement, ownPageElements, photoCropElements, photoCropFor, recipePageAddress, sectionPageAddress } from "@/lib/pageLooks";
import type { PhotoCrop } from "@/components/PhotoCropEditor";
import type { CoverConfig, QueueItem, Recipe, Section } from "@/types/recipe";
import { hasWebsitePhoto, heroCrop, historyAfterReplacing, recipePhotoChoices } from "@/lib/bookPhotos";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { MobileBookSheet } from "@/components/print/MobileStructureSheet";
import { useBookSettingsStore, useDeckFocusStore, usePrintJobStore, useProjectMetaStore, useQueueStore } from "@/app/print/state/stores";
import { newPhotoWrite } from "@/lib/book/recipeEdit";
import { applyPlacementWrites } from "@/app/print/state/recipeEdit";

export interface PhotoControlsDeps {
  cookbookMode: boolean;
  photoChoiceFor: (recipeId: string) => PhotoChoice;
  bookImageOf: (item: QueueItem) => string | undefined;
  photoStyle: PhotoStyle;
  bookPhotoAbove: boolean;
  sections: Section[];
  photoDialogSignal: (key: string) => number | undefined;
  clearPhotoDialogSignal: (key: string) => void;
  bookSectionImages: (section: Section) => string[];
  showEmptyFields: boolean;
  activeRecipeId: string | null;
  keepEditingRef: MutableRefObject<string | null>;
  openPhotoDialog: (key: string) => void;
  ownPhotosOnly: boolean;
  photoModeFor: (recipeId: string) => PhotoStyle;
  setMobileDrawer: Dispatch<SetStateAction<DesignSheet | null>>;
  setBookSheet: Dispatch<SetStateAction<MobileBookSheet>>;
  setSidePanelsHidden: Dispatch<SetStateAction<boolean>>;
  coverPhotoCandidates: string[];
  previewDims: { w: number; h: number; };
  importedBookPhotoOf: (item: QueueItem | undefined) => string | undefined;
  updateRecipeAndRevealPhoto: (id: string, next: Recipe) => void;
  recipeCount: number;
  coverForSide: (side: "front" | "back" | "dedication") => CoverConfig | undefined;
  defaultCover: () => CoverConfig;
  setCoverForSide: (side: "front" | "back" | "dedication", cover: CoverConfig | undefined) => void;
  /** Studio's gate for page layout (features/upgrade/studioGate.ts). Asked only
      for a full-page photo spread, which exists only in a book; a photo on the
      recipe page itself is a recipe card's choice, so it never asks (the
      plan's rule: a card feature is Pro, a book-only one is Studio). */
  allowPageLayout?: () => boolean;
  /** Studio's gate for the cover tool, asked before a photo comes into a
      cover-like page's picker (not after it is picked; Amelia, 2026-12-16). */
  allowCover?: () => boolean;
}

export function usePhotoControls({ cookbookMode, photoChoiceFor, bookImageOf, photoStyle, bookPhotoAbove, sections, photoDialogSignal, clearPhotoDialogSignal, bookSectionImages, showEmptyFields, activeRecipeId, keepEditingRef, openPhotoDialog, ownPhotosOnly, photoModeFor, setMobileDrawer, setBookSheet, setSidePanelsHidden, coverPhotoCandidates, previewDims, importedBookPhotoOf, updateRecipeAndRevealPhoto, recipeCount, coverForSide, defaultCover, setCoverForSide, allowPageLayout = () => true, allowCover = () => true }: PhotoControlsDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setPendingFocusRecipeId } = useDeckFocusStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { items } = usePrintJobStore();
  const projectMeta = useProjectMetaStore();
  const { showPhoto, setShowSourceUrl, setShowPhoto } = useBookSettingsStore();
  const queue = useQueueStore();
  const websitePhotos = Boolean(projectMeta.meta.websitePhotos);
  // A book recipe whose only photo is a website's, held back while "Use
  // website photos" is off: nothing shows, so its tiles say None until the
  // cook picks something for it (Amelia, 2026-12-11).
  const photoHeldBack = useCallback(
    (item: QueueItem) => cookbookMode && ownPhotosOnly && !websitePhotos && hasWebsitePhoto(item) && !bookImageOf(item),
    [cookbookMode, ownPhotosOnly, websitePhotos, bookImageOf],
  );
  const shownChoiceFor = useCallback(
    (recipeId: string): PhotoChoice => {
      const item = items?.find((candidate) => candidate.id === recipeId);
      if (item && photoHeldBack(item) && !projectMeta.meta.itemPlacements?.[recipeId]?.pageLayout) return "none";
      return photoChoiceFor(recipeId);
    },
    [items, photoHeldBack, projectMeta.meta.itemPlacements, photoChoiceFor],
  );
  // Picking a photo option other than None for a recipe whose photo is held
  // back asks first whether to use website photos (`websitePhotosAsk`).
  const [websiteAsk, setWebsiteAsk] = useState<
    { scope: "book"; choice: PhotoChoice } | { scope: "recipe"; recipeId: string; choice: PhotoChoice } | null
  >(null);
  // Which tile the book-wide Photos control shows as chosen: the one every
  // recipe uses, or none when they differ (lib/bookPhotoChoice.ts). A cookbook
  // counts every recipe; recipe cards count the cards with a photo, each one's
  // In card / None over the "Include recipe photo" setting.
  const bookPhotoStyle = useMemo<PhotoChoice | null>(
    () =>
      bookPhotoChoice<PhotoChoice>(
        (items ?? []).map((item) => ({
          mode: cookbookMode
            ? shownChoiceFor(item.id)
            : (projectMeta.meta.itemPlacements?.[item.id]?.showPhoto ?? showPhoto)
              ? "card"
              : "none",
          hasPhoto: Boolean(bookImageOf(item)),
        })),
        cookbookMode ? (photoStyle === "card" && bookPhotoAbove ? "above" : photoStyle) : showPhoto ? "card" : "none",
        cookbookMode,
      ),
    [items, cookbookMode, shownChoiceFor, projectMeta.meta.itemPlacements, showPhoto, photoStyle, bookPhotoAbove, bookImageOf],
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
  function applyBookPhotoStyle(choice: PhotoChoice, websiteAsked = false) {
    const { mode, above } = photoChoiceParts(choice);
    // Full page and Above the recipe are Studio's page layouts.
    if ((mode === "full" || above) && !allowPageLayout()) return;
    if (!websiteAsked && choice !== "none" && items?.some(photoHeldBack)) {
      setWebsiteAsk({ scope: "book", choice });
      return;
    }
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
          elementPhotoCrop(
            sectionPageAddress(section.id),
            collagePhotoElement("photo", index),
            url,
            1,
            section.cardPhotoPlacement === "card" ? "card" : "background",
          )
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
  /** A photo just landed on a recipe showing none (`newPhotoWrite`). */
  function showNewPhoto(recipeId: string) {
    applyPlacementWrites(projectMeta, recipeId, [newPhotoWrite(photoStyle)]);
  }
  /** A recipe's own photo choice: its layout, and for an in-page photo,
      whether it goes across the top. That half is kept only where it differs
      from the book's, so a later book-wide choice still moves it. */
  function setRecipePhotoChoice(recipeId: string, choice: PhotoChoice, websiteAsked = false) {
    const { mode, above } = photoChoiceParts(choice);
    if ((mode === "full" || above) && !allowPageLayout()) return;
    const item = items?.find((candidate) => candidate.id === recipeId);
    if (!websiteAsked && choice !== "none" && item && photoHeldBack(item)) {
      setWebsiteAsk({ scope: "recipe", recipeId, choice });
      return;
    }
    setRecipePhotoMode(recipeId, mode);
    if (mode === "card") {
      projectMeta.setItemPlacement(recipeId, { photoAbove: above === bookPhotoAbove ? undefined : above });
    }
  }
  // Set one recipe's photo mode. Picking the book default clears the override so
  // the page keeps following the book; anything else pins an explicit choice.
  // The recipe usually moves to a different page (its full-page photo appears or
  // vanishes), so follow it there and keep it selected — and, if we're mid-edit,
  // keep it in edit mode across the jump.
  function setRecipePhotoMode(recipeId: string, mode: PhotoStyle) {
    if (mode === "full" && !allowPageLayout()) return;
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
  // "Customize image size" in a recipe's Photo dialog: opens Recipe design's
  // Layout at its Photo size. A count, so asking again opens it again.
  const [photoSizeRequest, setPhotoSizeRequest] = useState(0);
  function openPhotoSize() {
    setPhotoSizeRequest((count) => count + 1);
    if (isDeckMobile()) {
      setBookSheet(null);
      setMobileDrawer("customize");
    } else {
      setSidePanelsHidden(false);
    }
  }
  function dismissPhotoStyleTip() {
    if (photoStyleTip) track("photo_style_tip_answered", { mode: photoStyleTip.mode, accepted: false });
    setPhotoStyleTip(null);
  }
  /** The picker for a page that is the cook's own image: which picture, and
      its crop (Edit photo), since the image is the whole page. `page` is the
      page's address (lib/pageLooks.tsx), where the page keeps that crop. */
  function renderPageImagePicker(
    key: string,
    page: string,
    current: string | undefined,
    onPick: (url: string | undefined) => void,
  ) {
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
          crop={current ? elementPhotoCrop(page, "photo", current, previewDims.w / previewDims.h) : undefined}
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
  const elementPhotoCrop = (page: string, element: string, url: string, fallbackAspect: number, layout?: string) => {
    // The crop the page draws in `layout` (lib/pageLooks `photoCropFor`).
    const value = photoCropFor(ownPageElements(projectMeta.meta.pageLooks, page), element, url, layout);
    const box =
      typeof document === "undefined"
        ? null
        : document.querySelector<HTMLElement>(
            `img[data-photo-page="${CSS.escape(page)}"][data-photo-element="${CSS.escape(element)}"]`,
          );
    const measured = box && box.clientWidth > 0 && box.clientHeight > 0 ? box.clientWidth / box.clientHeight : 0;
    return {
      aspect: measured || fallbackAspect,
      value,
      onChange: (next: PhotoCrop) => {
        for (const target of photoCropElements(element, layout)) {
          projectMeta.setElementStyle(page, target, {
            focusX: next.focusX,
            focusY: next.focusY,
            zoom: next.zoom > 1 ? next.zoom : undefined,
            focusFor: url,
          });
        }
      },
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
        // A full-page photo fills its page, so it has no size to pick.
        photoSize={
          cookbookMode && photoChoiceFor(recipeId) === "full"
            ? undefined
            : { note: recipeCount > 1 ? "Photos are the same size on every recipe." : undefined, onCustomize: openPhotoSize }
        }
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
            ? shownChoiceFor(recipeId)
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
            coverSidePlacement(side, cover, Boolean(projectMeta.meta.quietTheme)),
          )
        }
        openSignal={photoDialogSignal(`cover:${side}`)}
        onOpenSignalConsumed={() => clearPhotoDialogSignal(`cover:${side}`)}
        allowAdd={allowCover}
        label={cover.imageUrl || gridImages.length ? "Photo" : "Add photo"}
        className="recipe-page-toolbar__photo"
      />
    );
  };

  // The question itself. For one recipe the other way is adding their own
  // photo; for the book it's keeping only their own, when some recipe has one.
  const ownPhotoInBook = Boolean(items?.some((item) => !photoHeldBack(item) && bookImageOf(item)));
  const websitePhotosAsk = (
    <ConfirmDialog
      open={websiteAsk !== null}
      tone="primary"
      title="Use website photos?"
      description={
        <>
          Photos on recipe websites belong to whoever took them. Use them only if you have the rights, like in a
          book just for your family.{" "}
          <a href="/terms#copyright-in-recipes" target="_blank" rel="noopener noreferrer" className="underline">
            About photos
          </a>
        </>
      }
      confirmLabel="Use website photos"
      autoFocusConfirm
      cancelLabel={
        websiteAsk?.scope === "recipe" ? "Add my own photo" : ownPhotoInBook ? "Only my photos" : "Cancel"
      }
      onClose={() => setWebsiteAsk(null)}
      onCancel={() => {
        const ask = websiteAsk;
        setWebsiteAsk(null);
        if (!ask) return;
        track("website_photos_answered", { scope: ask.scope, used: false });
        if (ask.scope === "recipe") setRecipePhotoChoice(ask.recipeId, ask.choice, true);
        else if (ownPhotoInBook) applyBookPhotoStyle(ask.choice, true);
      }}
      onConfirm={() => {
        const ask = websiteAsk;
        setWebsiteAsk(null);
        if (!ask) return;
        track("website_photos_answered", { scope: ask.scope, used: true });
        projectMeta.setWebsitePhotos(true);
        if (ask.scope === "recipe") setRecipePhotoChoice(ask.recipeId, ask.choice, true);
        else applyBookPhotoStyle(ask.choice, true);
      }}
    />
  );
  return { websitePhotosAsk, shownChoiceFor, recipePhotoShown, setRecipePhotoMode, showNewPhoto, renderPageImagePicker, elementPhotoCrop, setRecipePhotoChoice, photoStyleTip, dismissPhotoStyleTip, photoSizeRequest, setBookShowSourceUrl, renderPagePhotoControl, renderCardPhotoControl, renderArtPhotoControl, renderCoverPhotoControl, renderImagePagePhotoControl, bookPhotoStyle, applyBookPhotoStyle, setAllShowPhoto };
}
