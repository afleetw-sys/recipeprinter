"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@/components/Dialog";
import { MobileSheet } from "@/components/print/MobileSheet";
import { IconButton } from "@/components/Controls";
import { AlertIcon, ArrowLeftIcon, CheckIcon, CropIcon, ICON_SIZE, ImageIcon, PencilIcon, UploadIcon, XIcon } from "@/components/icons";
import { PhotoCropEditor, type PhotoCropTarget } from "@/components/PhotoCropEditor";
import { friendlyPhotoUploadError } from "@/lib/friendlyErrors";
import { partitionImageFiles } from "@/lib/imageImport";
import { storePickedPhotoFile } from "@/lib/photoStorage";
import { useDeckMobile } from "@/lib/useDeckScroller";
import { softPhotoMessage, useMeasuredPrintResolution } from "@/lib/printResolution";
import { StudioCrown } from "@/components/print/StudioFieldGate";

/** Same breakpoint the print workspace already switches its own chrome on
    (the rail-vs-filmstrip deck, the config panel's drawer) — reused here
    rather than picked fresh, so "mobile" never means two different widths
    on the same page. Reactive (unlike `isDeckMobile()` alone) because this
    decides which of two different component trees to mount, not just a
    CSS class to toggle. */
function useIsMobileSheet(): boolean {
  return useDeckMobile();
}

/**
 * Every photo the cook has uploaded into this book, kept by the book
 * (`ProjectMeta.uploadedPhotos`) so a picker can always offer them.
 */
interface BookUploads {
  photos: readonly string[];
  onAdd: (urls: string[]) => void;
}
const BookUploadsContext = createContext<BookUploads>({ photos: [], onAdd: () => {} });

export function BookUploadsProvider({
  photos,
  onAdd,
  children,
}: BookUploads & { children: ReactNode }) {
  const value = useMemo(() => ({ photos, onAdd }), [photos, onAdd]);
  return <BookUploadsContext.Provider value={value}>{children}</BookUploadsContext.Provider>;
}

export function ImagePicker({
  current,
  images,
  onSelect,
  gridImages,
  onGridChange,
  gridMax = 6,
  placement,
  placementOptions,
  onPlacementChange,
  placementBelow = false,
  layoutChoice,
  openSignal,
  onOpenSignalConsumed,
  onOpenChange,
  allowAdd,
  label = "Choose photo",
  title,
  className = "",
  hideTrigger = false,
  crop,
  gridCrop,
  photoSize,
}: {
  current?: string;
  images: string[];
  onSelect: (url: string | undefined) => void;
  /** Current photos in the collage, in display order. */
  gridImages?: string[];
  /** Replaces the whole collage selection. Presence alone puts the whole
      existing-photos section into tap-to-add/remove mode — there is no
      separate single-vs-multiple switch; picking just one photo IS the
      one-tile case of this. Absent (recipe photos, which have no collage
      concept) keeps the plain tap-one-and-close picker below. */
  onGridChange?: (urls: string[]) => void;
  /** Most photos a collage holds; the grid layout tops out here. */
  gridMax?: number;
  /** Recipe-photo mode: the current placement id (`none` hides the source
      section). Presence of `placementOptions` turns the dialog into the
      per-recipe Photo picker — placement on top, then this recipe's photo vs a
      custom one. */
  placement?: string;
  placementOptions?: Array<{ id: string; label: string; hint?: string }>;
  onPlacementChange?: (id: string) => void;
  /** Photos first, then the placement row. A recipe card's only placements
      are None and In card, which mean nothing until there is a photo to show
      or hide, so it leads with the photo. A cookbook page keeps placement on
      top: In page and Full page are a real layout choice made first. */
  placementBelow?: boolean;
  /** A page-layout choice that goes with the photos, above them: where a
      front cover's photo sits (lib/bookTheme.tsx). Unlike `placementOptions`
      it leaves the picker an ordinary one. An option with the id `none`
      takes the place of the None tile. */
  layoutChoice?: {
    label: string;
    value: string;
    options: Array<{ id: string; label: string }>;
    onChange: (id: string) => void;
  };
  /** Opens the dialog from outside. Choosing "In page" or "Full page" for a
      recipe that has no photo yet is a request for a photo, so the thing that
      asks for one opens by itself instead of leaving a placement set to
      nothing. Each new value opens it once; closing is still the dialog's. */
  openSignal?: number;
  /** Fired the instant a truthy `openSignal` has been acted on. The signal
      lives in the caller (so it survives this component being torn down and
      rebuilt as the deck scrolls a page in and out of view), and nothing else
      ever clears it — without this callback, scrolling back to a page whose
      dialog had been opened once, then closed, remounted this picker with
      that same old signal still set and reopened the dialog on arrival,
      every time. Telling the caller to clear it turns the signal back into a
      one-shot pulse instead of a standing "open me" that outlives the click
      that made it. */
  onOpenSignalConsumed?: () => void;
  /** Told when the dialog opens and when it goes away, whether it was closed
      or this picker was unmounted while open (the deck unmounts pages it
      scrolls away from), so every open is matched by exactly one close. */
  onOpenChange?: (open: boolean) => void;
  /** Asked before a photo comes in (the file chooser opening, a file
      dropped): false means it doesn't, and whoever said no shows why (a
      cookbook cover without Studio opens the Studio dialog; Amelia,
      2026-12-16). Photos already on file still go through `onSelect` /
      `onGridChange`, which ask for themselves. */
  allowAdd?: () => boolean;
  label?: string;
  /** The dialog's heading: which page's photo this is ("Front cover photo"). */
  title?: string;
  className?: string;
  /** No button of its own: the caller draws one in its own style and opens
      the dialog with `openSignal` (the settings panel's plain buttons). */
  hideTrigger?: boolean;
  /** Recipe-photo mode: the current photo's crop on the page and the shape
      of the place it prints. Given, the photo shows larger with Replace photo
      and Edit photo beside it, and Edit photo turns the dialog into the crop
      editor until Done. */
  crop?: PhotoCropTarget;
  /** Collage mode: each picked photo's crop on the page, by the photo and its
      place in the collage. Given, every photo on the page has a pencil that
      opens the crop editor for it. */
  gridCrop?: (url: string, index: number) => PhotoCropTarget | undefined;
  /** Recipe-photo mode, for a photo whose size can change: a way from here to
      the setting. One size for every recipe, so it isn't set in this dialog
      (Amelia, 2026-12-23). `note` says so when there are other recipes. */
  photoSize?: { note?: string; onCustomize: () => void };
}) {
  const [open, setOpen] = useState(false);
  // The photo the crop editor is open on, or null for the picker itself.
  const [editing, setEditing] = useState<string | null>(null);
  // The crop editor was opened by uploading a photo to a single-photo picker,
  // so its Done finishes the whole pick (closes) rather than going back to it.
  const [editingUpload, setEditingUpload] = useState(false);
  useEffect(() => {
    if (!open) setEditing(null);
  }, [open]);
  useEffect(() => {
    if (!editing) setEditingUpload(false);
  }, [editing]);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  useEffect(() => {
    if (!open) return;
    onOpenChangeRef.current?.(true);
    return () => onOpenChangeRef.current?.(false);
  }, [open]);
  useEffect(() => {
    if (openSignal) {
      setOpen(true);
      onOpenSignalConsumed?.();
    }
    // Only `openSignal` should retrigger this — `onOpenSignalConsumed` is a
    // fresh closure every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal]);
  const isMobile = useIsMobileSheet();
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  // Recipe-photo mode: placement (None/In-page/Full-page) on top, then the
  // source (this recipe's photo vs a custom one), or the other way round with
  // `placementBelow`. `none` = no photo, so the source section collapses.
  const recipeMode = Boolean(placementOptions && onPlacementChange);
  // Always surface the currently-chosen photo as a selectable tile, even when it
  // isn't one of the passed candidates — e.g. a section cover / cover photo the
  // cook UPLOADED (a Storage URL, not a recipe image). Without this the photo is
  // visibly on the page yet the picker shows nothing selected, reading as "no
  // photo". Skipped in recipe-photo mode, which passes its own candidates: the
  // recipe's current photo plus the ones it has worn before (`photoHistory`),
  // so the current one is already among them.
  // Grid mode is just whatever the caller passed `onGridChange` for — the
  // cover and both chapter-opener photo slots always do, recipe photos never
  // do (a recipe has one photo, no collage). No separate on/off switch: the
  // grid IS the picker for anything collage-capable, whether the cook ends up
  // tapping one tile or several.
  const gridMode = Boolean(onGridChange);
  // The cook's own uploads: offered in every picker, on the page or not, so
  // picking one again never takes it away (`BookUploadsProvider`).
  const uploads = useContext(BookUploadsContext);
  /** Keeps photos the book would otherwise lose track of: an upload, or a
      photo leaving the page that isn't one of the passed candidates (an
      upload from before the book kept them). */
  function keepUploads(urls: Array<string | undefined>) {
    // A recipe has one photo: a new one replaces the old, which is not kept.
    if (recipeMode) return;
    const fresh = urls.filter(
      (url): url is string => Boolean(url) && !images.includes(url!) && !uploads.photos.includes(url!),
    );
    if (fresh.length > 0) uploads.onAdd(Array.from(new Set(fresh)));
  }
  // A photo stored the OLD way — `current`, from before every collage-capable
  // slot went through `gridImages` — reads as one ticked tile here, same as
  // any other. Without this, opening the picker on a cover/chapter that still
  // has a single `imageUrl`/`photoUrl` (nothing yet forced it through
  // `onGridChange`) showed every tile unselected, as if the page had no photo
  // at all. Tapping it runs it through `toggleInGrid` like anything else,
  // which is what actually migrates the data: the very next `onGridChange`
  // commits the merged array and the caller drops `imageUrl` for good.
  const selectedGrid = gridMode
    ? Array.from(new Set([...(current ? [current] : []), ...(gridImages ?? []).filter(Boolean)]))
    : (gridImages ?? []).filter(Boolean);
  const uniqueImages = Array.from(
    new Set(
      [
        ...(current && !recipeMode ? [current] : []),
        // The same reason, for the collage: a photo uploaded or dropped straight
        // into the grid is not one of the passed candidates either, and with no
        // tile of its own it could be added and then never taken back out.
        ...(gridMode ? selectedGrid : []),
        ...(recipeMode ? [] : uploads.photos),
        ...images,
      ].filter(Boolean),
    ),
  );
  /* "None" hides the photo, so there is nothing to pick a photo FOR — unless
     there is no photo yet, in which case hiding the picker is the thing that
     traps you: the dialog offers three placements, two of them do nothing
     visible without a photo, and the one control that would give you one is
     the control being hidden. With no photo, the upload always shows. */
  // The same for a page's own layout row: None there hides the page's photos
  // too, and keeps them (lib/photoChoices).
  const hasPhotos = Boolean(current) || (gridImages ?? []).some(Boolean);
  const placementNone =
    (recipeMode && placement === "none" && Boolean(current)) || (layoutChoice?.value === "none" && hasPhotos);
  // How the recipe's photo measures where the page draws it now: In page or
  // Full page, whichever is chosen (lib/printResolution).
  const printCheck = useMeasuredPrintResolution(
    recipeMode && !placementNone ? current : undefined,
    placement === "full" ? "full-page" : "in-page",
  );
  const layoutOffersNone = Boolean(layoutChoice?.options.some((option) => option.id === "none"));
  // A recipe's photo with a crop to edit shows larger, its buttons beside it.
  // A photo that failed to load falls back to the grid's Unavailable tile.
  const showCurrentRow = Boolean(recipeMode && crop && current && !failedImages.has(current));
  const otherImages = showCurrentRow ? uniqueImages.filter((image) => image !== current && !failedImages.has(image)) : [];

  /** Whether the page can crop this photo here: it is on the page, and the
      page gave a crop for it. Such a photo opens Edit photo when clicked in the
      dialog, as a second click on a photo on the page does (Amelia,
      2026-12-19). */
  function croppable(image: string): boolean {
    if (gridMode) {
      const index = selectedGrid.indexOf(image);
      return index !== -1 && Boolean(gridCrop?.(image, index));
    }
    return image === current && Boolean(crop);
  }

  /** The pencil on a photo the dialog can edit: drawn on the tile, so
      pressing it presses the tile, which opens Edit photo. A photo you can
      edit looks it (Amelia, 2026-12-21). */
  const pencil = (
    <span className="image-picker__pencil" aria-hidden>
      <PencilIcon size={ICON_SIZE.sm} />
    </span>
  );

  function choose(action: () => void) {
    action();
    setError(null);
    setOpen(false);
  }

  function toggleInGrid(image: string) {
    if (!onGridChange) return;
    if (selectedGrid.includes(image)) {
      // The page's only photo, picked again: it stays. Taking the photo off
      // the page is the None tile's job, not a second tap on the photo.
      if (selectedGrid.length === 1) return;
      keepUploads([image]);
      onGridChange(selectedGrid.filter((url) => url !== image));
    } else if (selectedGrid.length < gridMax) {
      onGridChange([...selectedGrid, image]);
    } else {
      // A full collage keeps its photos pressable and says why one more won't
      // go in, rather than greying them out (docs/design-system.md).
      setError(`A collage holds ${gridMax} photos. Take one out to add this one.`);
      return;
    }
    setError(null);
  }

  function markImageFailed(image: string) {
    setFailedImages((current) => {
      if (current.has(image)) return current;
      const next = new Set(current);
      next.add(image);
      return next;
    });
  }

  function removeFailedImage(image: string) {
    if (gridMode && onGridChange) {
      onGridChange(selectedGrid.filter((url) => url !== image));
      return;
    }
    if (current === image || recipeMode) onSelect(undefined);
    setOpen(false);
  }

  /**
   * The one upload path, shared by the Upload tile's file input and by dropping
   * files onto the open dialog.
   *
   * Grid mode takes as many as the collage still has room for and stays open so
   * the cook can keep curating; a single-photo picker takes the first image and
   * closes, the same as choosing an existing tile does.
   */
  async function addFiles(list: FileList | null) {
    // `placementNone` hides the upload control, since the photo is set to
    // hidden and there is nothing to pick one for. A drop follows it rather
    // than uploading into a placement that shows nothing; the panel is already
    // saying, in that state, to pick a placement first.
    if (uploading || placementNone) return;
    const { images: files, rejected } = partitionImageFiles(list);
    if (files.length === 0) {
      if (rejected > 0) setError("Those files aren't photos we can read. Choose JPG or PNG images.");
      return;
    }
    setError(null);
    setUploading(true);
    try {
      if (gridMode && onGridChange) {
        const room = Math.max(0, gridMax - selectedGrid.length);
        if (room === 0) {
          setError(`The collage already holds ${gridMax} photos. Remove one to add another.`);
          return;
        }
        const added: string[] = [];
        for (const file of files.slice(0, room)) added.push(await storePickedPhotoFile(file));
        keepUploads(added);
        onGridChange([...selectedGrid, ...added]);
        // One new photo goes straight to Edit photo; Done comes back here.
        if (added.length === 1 && gridCrop) setEditing(added[0]);
      } else {
        const url = await storePickedPhotoFile(files[0]);
        keepUploads([url, current]);
        onSelect(url);
        // A new photo opens in Edit photo wherever its page can crop it, and
        // Done closes the picker: a recipe's, and a page that is the cook's
        // own image. It follows the crop the page offers for the new photo,
        // not the kind of picker, so every page that crops asks the same way.
        // A page with no crop for it closes as choosing a tile does (the
        // effect after `editTarget`).
        setEditing(url);
        setEditingUpload(true);
      }
    } catch (uploadError) {
      console.warn("RecipePrinter: image upload failed", uploadError);
      setError(friendlyPhotoUploadError(uploadError));
    } finally {
      setUploading(false);
    }
  }

  /* Drag and drop.
     The listeners sit on the window rather than on the panel because the dialog
     owns the whole screen while it is open, and a photo released just beside the
     panel would otherwise hit the browser's own default: navigating the tab to
     the dropped file, taking the unsaved book with it. Catching the drop
     anywhere is both the forgiving target and the guard against that, which is
     why they stay attached even when `addFiles` will refuse the file. */
  const addFilesRef = useRef(addFiles);
  const allowAddRef = useRef(allowAdd);
  useEffect(() => {
    addFilesRef.current = addFiles;
    allowAddRef.current = allowAdd;
  });
  useEffect(() => {
    if (!open) {
      setDragging(false);
      return;
    }
    // dragenter/dragleave fire per element crossed, so a plain boolean flickers
    // off every time the pointer moves between the panel and a tile. Count the
    // crossings instead and only clear at zero.
    let depth = 0;
    const carriesFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const onEnter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      // Without this the drop event never fires at all.
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      depth = 0;
      setDragging(false);
      if (!carriesFiles(event)) return;
      if (allowAddRef.current && !allowAddRef.current()) return;
      void addFilesRef.current(event.dataTransfer?.files ?? null);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      setDragging(false);
    };
  }, [open]);

  const editTarget = !editing
    ? undefined
    : gridMode
      ? selectedGrid.includes(editing)
        ? gridCrop?.(editing, selectedGrid.indexOf(editing))
        : undefined
      : editing === current
        ? crop
        : undefined;
  // The upload landed but the page offers no crop for it: nothing to edit, so
  // finish the pick as before.
  useEffect(() => {
    if (editingUpload && editing && editing === current && !editTarget) setOpen(false);
  }, [editingUpload, editing, current, editTarget]);
  // A page whose photo can sit in more than one place keeps a crop for each
  // (lib/pageLooks `photoCropFor`), so Edit photo says which one this is.
  const shownLayouts = layoutChoice?.options.filter((option) => option.id !== "none") ?? [];
  const cropLayout = shownLayouts.length > 1 ? shownLayouts.find((option) => option.id === layoutChoice?.value) : undefined;
  const otherLayouts = shownLayouts.filter((option) => option !== cropLayout).map((option) => option.label);
  const layoutNote = cropLayout
    ? `This is the ${cropLayout.label} crop. ${otherLayouts.join(" and ")} ${otherLayouts.length > 1 ? "keep their" : "keeps its"} own.`
    : undefined;
  const editorContent =
    editing && editTarget ? (
      <PhotoCropEditor
        url={editing}
        aspect={editTarget.aspect}
        crop={editTarget.value}
        onChange={editTarget.onChange}
        note={layoutNote}
      />
    ) : null;
  // Edit photo goes back to the photos it was opened from, as they were;
  // Close still closes the whole dialog.
  const back = editorContent ? () => setEditing(null) : undefined;
  const headingTitle = editorContent
    ? "Edit photo"
    : title ?? (gridMode ? "Choose photos" : recipeMode ? "Recipe photo" : "Choose an image");
  // No subtitle on any picker: each section is headed, and the upload tile or
  // drop box says how to add a photo.

  // On mobile, closing has to stay blocked during an upload the same way
  // the desktop Dialog's `closeDisabled` blocks it — MobileSheet (shared
  // with Size/Book/Themes) has no such prop of its own, so this wraps
  // `onClose` instead of adding one just for this one caller.
  const closeSheet = () => {
    if (!uploading) setOpen(false);
  };

  // The file input behind both the Upload/Change tile and the empty-state box.
  const uploadInput = (
    <input
      type="file"
      accept="image/*"
      hidden
      disabled={uploading}
      multiple={gridMode}
      // Ask before the chooser opens, not after a photo is picked.
      onClick={(event) => {
        if (allowAddRef.current && !allowAddRef.current()) event.preventDefault();
      }}
      onChange={(event) => {
        // Read the selection before clearing: `value = ""` empties the
        // live FileList too. `addFiles` copies it out synchronously,
        // before its first await, so this order is safe.
        void addFiles(event.target.files);
        // Clear so picking the SAME file again still fires onChange,
        // otherwise a retry after an error is a silent no-op.
        event.target.value = "";
      }}
    />
  );

  // Its own piece so it can sit above the photos or below them. A card's
  // None / In card (`placementBelow`) only shows or hides its photo, so with no
  // photo it isn't offered. A cookbook page keeps it: its placement sets the
  // page layout before there is a photo.
  const placementSection =
    recipeMode && placementOptions && (current || !placementBelow) ? (
      <section
        className={`image-picker__placement ${placementBelow ? "image-picker__placement--below" : ""}`}
        aria-label="Where the photo goes"
      >
        <h3>{placementBelow ? "On this card" : "Photo layout"}</h3>
        <div className="image-picker__placement-row" role="group">
          {placementOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`image-picker__placement-btn ${placement === option.id ? "is-active" : ""}`}
              aria-pressed={placement === option.id}
              onClick={() => onPlacementChange?.(option.id)}
            >
              <span className="image-picker__placement-label">{option.label}</span>
              {/* A full-page photo is a book layout: Studio's. */}
              {option.id === "full" && <StudioCrown tool="layout" tooltip="Full-page photos are part of Studio" />}
            </button>
          ))}
        </div>
        {photoSize && current && !placementNone && (
          <div className="image-picker__size">
            {photoSize.note && <span>{photoSize.note}</span>}
            <button type="button" className="btn btn-secondary btn-compact" onClick={() => choose(photoSize.onCustomize)}>
              Customize image size
            </button>
          </div>
        )}
      </section>
    ) : null;

  const layoutSection = layoutChoice ? (
    <section className="image-picker__placement" aria-label={layoutChoice.label}>
      <h3>{layoutChoice.label}</h3>
      <div className="image-picker__placement-row" role="group">
        {layoutChoice.options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`image-picker__placement-btn ${layoutChoice.value === option.id ? "is-active" : ""}`}
            aria-pressed={layoutChoice.value === option.id}
            onClick={() => layoutChoice.onChange(option.id)}
          >
            <span className="image-picker__placement-label">{option.label}</span>
          </button>
        ))}
      </div>
    </section>
  ) : null;

  // Shared by both chromes below: the drop veil, the placement row (recipe
  // mode only), the photo grid (or the "hidden" note in its place), and any
  // error. Only the HEADING and the grid-mode footer differ — the desktop
  // Dialog draws its own heading inline and the footer sits in its own
  // flow; MobileSheet takes both as `title`/`subtitle` and `footer` props
  // instead, so it can render the same grabber-handle sheet chrome every
  // other mobile picker already uses (Size, Book, Themes).
  const pickerContent = (
    <>
      {/* Painted over the whole screen, matching the window-wide drop target
          below, so the dialog says plainly that letting go here works. */}
      {dragging && !uploading && !placementNone && (
        <div className="image-picker__dropveil" aria-hidden>
          <div className="image-picker__dropveil-card">
            <UploadIcon size={26} />
            <span>{gridMode ? "Drop photos to add them to the collage" : "Drop a photo to use it"}</span>
          </div>
        </div>
      )}

      {!placementBelow && placementSection}
      {layoutSection}

        {placementNone ? (
          <p className="image-picker__placement-note">
            {recipeMode
              ? "This recipe’s photo is hidden."
              : (gridImages ?? []).filter(Boolean).length > 1
                ? "The photos are hidden."
                : "The photo is hidden."}{" "}
            Pick a layout {placementBelow ? "below" : "above"} to show it.
          </p>
        ) : (
        <>
        <section className="image-picker__existing" aria-label="Photos">
          <div className="image-picker__existing-head">
            <h3>{gridMode ? (gridCrop ? "Tap to add or edit" : "Tap to add or remove") : recipeMode ? "This recipe's photo" : "Your photos"}</h3>
          </div>

          {showCurrentRow && current && crop ? (
            <>
              <div className="image-picker__current-row">
                <button
                  type="button"
                  className="image-picker__current"
                  style={{ aspectRatio: String(crop.aspect) }}
                  onClick={() => setEditing(current)}
                  aria-label="Edit photo"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    referrerPolicy="no-referrer"
                    src={current}
                    alt="This recipe's photo"
                    onError={() => markImageFailed(current)}
                    style={{
                      objectPosition: `${crop.value.focusX}% ${crop.value.focusY}%`,
                      ...(crop.value.zoom > 1
                        ? {
                            transform: `scale(${crop.value.zoom})`,
                            transformOrigin: `${crop.value.focusX}% ${crop.value.focusY}%`,
                          }
                        : {}),
                    }}
                  />
                </button>
                <div className="image-picker__current-actions">
                  <label className={`btn btn-secondary btn-compact image-picker__replace ${uploading ? "is-busy" : ""}`}>
                    <UploadIcon size={ICON_SIZE.md} />
                    <span>{uploading ? "Adding…" : "Replace photo"}</span>
                    {uploadInput}
                  </label>
                  <button type="button" className="btn btn-secondary btn-compact" onClick={() => setEditing(current)}>
                    <CropIcon size={ICON_SIZE.md} />
                    <span>Edit photo</span>
                  </button>
                </div>
              </div>
              {otherImages.length > 0 && (
                <>
                  <h3 className="image-picker__others-head">Other photos</h3>
                  <div className="image-picker__grid">
                    {otherImages.map((image) => (
                      <button
                        key={image}
                        type="button"
                        className="image-picker__photo"
                        onClick={() => choose(() => onSelect(image))}
                        aria-label="Use this photo"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img referrerPolicy="no-referrer" src={image} alt="" onError={() => markImageFailed(image)} />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          ) : recipeMode && uniqueImages.length === 0 ? (
            // Nothing to choose from yet, so the whole section is the way in:
            // one big box to click or drop on, not a lone tile.
            <label className={`dropzone image-picker__dropzone ${dragging ? "is-dragging" : ""} ${uploading ? "is-busy" : ""}`}>
              <UploadIcon size={26} />
              <span className="text-cp-body">{uploading ? "Adding…" : "Choose or drop a photo"}</span>
              <span className="text-cp-caption font-medium text-ink-soft">JPG or PNG from your phone or computer</span>
              {uploadInput}
            </label>
          ) : (
          <div className="image-picker__grid">
            {/* Upload leads, None follows: adding a photo is what someone opens
                this for far more often than clearing one. The two still sit
                together, ahead of the photos already on file, since both are
                ways to have no existing photo selected. */}
            <label
              className={`image-picker__photo image-picker__photo--action image-picker__photo--upload ${
                uploading ? "is-busy" : ""
              }`}
            >
              <UploadIcon size={20} />
              <span className="image-picker__tile-label">
                {uploading ? "Adding…" : !gridMode && current ? "Replace" : "Upload"}
              </span>
              {uploadInput}
            </label>

            {/* Cover/plain pickers keep a "None" tile to clear the photo,
                unless the layout row above already offers None (the front
                cover), where a second None would only repeat it. */}
            {!recipeMode && !layoutOffersNone && (
              <button
                type="button"
                className={`image-picker__photo image-picker__photo--action ${
                  !current && selectedGrid.length === 0 ? "is-active" : ""
                }`}
                onClick={() =>
                  choose(() => {
                    keepUploads([current, ...selectedGrid]);
                    onSelect(undefined);
                  })
                }
                aria-label="No photo"
                aria-pressed={!current && selectedGrid.length === 0}
              >
                <span className="image-picker__none-icon" aria-hidden />
                <span className="image-picker__tile-label">None</span>
              </button>
            )}

            {uniqueImages.map((image, index) => {
              const failed = failedImages.has(image);
              if (failed) {
                const isSelectedFailedImage = current === image || selectedGrid.includes(image) || recipeMode;
                // A stale unselected candidate has no useful recovery action;
                // simply stop offering it. Selected stale URLs remain visible
                // as an explicit removable state so the saved config can heal.
                if (!isSelectedFailedImage) return null;
                return (
                  <button
                    key={image}
                    type="button"
                    className="image-picker__photo image-picker__photo--unavailable"
                    onClick={() => removeFailedImage(image)}
                    aria-label="Remove unavailable photo"
                  >
                    <ImageIcon size={ICON_SIZE.md} />
                    <span className="image-picker__tile-label">Unavailable</span>
                    <span className="image-picker__remove-label">Remove</span>
                  </button>
                );
              }
              if (gridMode) {
                const order = selectedGrid.indexOf(image);
                const inGrid = order !== -1;
                const editable = croppable(image);
                const tile = (
                  <button
                    key={image}
                    type="button"
                    className={`image-picker__photo ${inGrid ? "is-active" : ""}`}
                    onClick={() => (editable ? setEditing(image) : toggleInGrid(image))}
                    aria-label={
                      editable
                        ? `Edit photo ${order + 1}`
                        : inGrid
                        ? selectedGrid.length === 1
                          ? `Photo ${index + 1}, on the page`
                          : `Remove photo ${index + 1} from collage`
                        : `Add photo ${index + 1} to collage`
                    }
                    aria-pressed={inGrid}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img referrerPolicy="no-referrer" src={image} alt="" onError={() => markImageFailed(image)} />
                    {inGrid && <span className="image-picker__order">{order + 1}</span>}
                    {editable && pencil}
                  </button>
                );
                // Clicking the photo edits it, so taking it out of the collage
                // is its own button. The page's only photo has none: None
                // takes the photo off the page.
                if (!editable || selectedGrid.length === 1) return tile;
                // Beside the tile, not in it: a button can't hold a button.
                return (
                  <div key={image} className="image-picker__tile">
                    {tile}
                    <button
                      type="button"
                      className="image-picker__edit"
                      onClick={() => toggleInGrid(image)}
                      aria-label={`Remove photo ${order + 1} from collage`}
                    >
                      <XIcon size={ICON_SIZE.sm} />
                    </button>
                  </div>
                );
              }
              // A recipe has one photo, so there is nothing to tick: its photo
              // is shown as it is, and Replace swaps it for a new one (Amelia,
              // 2026-12-03). Only an imported photo the page isn't showing yet
              // is a button, to put it on.
              if (recipeMode) {
                return current === image ? (
                  croppable(image) ? (
                    <button
                      key={image}
                      type="button"
                      className="image-picker__photo image-picker__photo--current"
                      onClick={() => setEditing(image)}
                      aria-label="Edit photo"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img referrerPolicy="no-referrer" src={image} alt="" onError={() => markImageFailed(image)} />
                      {pencil}
                    </button>
                  ) : (
                    <span key={image} className="image-picker__photo image-picker__photo--current">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img referrerPolicy="no-referrer" src={image} alt="This recipe's photo" onError={() => markImageFailed(image)} />
                    </span>
                  )
                ) : (
                  <button
                    key={image}
                    type="button"
                    className="image-picker__photo"
                    onClick={() => choose(() => onSelect(image))}
                    aria-label="Use this photo"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img referrerPolicy="no-referrer" src={image} alt="" onError={() => markImageFailed(image)} />
                  </button>
                );
              }
              return (
                <button
                  key={image}
                  type="button"
                  className={`image-picker__photo ${current === image ? "is-active" : ""}`}
                  onClick={() =>
                    croppable(image)
                      ? setEditing(image)
                      : choose(() => {
                          if (current !== image) keepUploads([current]);
                          onSelect(image);
                        })
                  }
                  aria-label={croppable(image) ? "Edit photo" : `Use existing photo ${index + 1}`}
                  aria-pressed={current === image}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img referrerPolicy="no-referrer" src={image} alt="" onError={() => markImageFailed(image)} />
                  {current === image && (
                    <span className="image-picker__check"><CheckIcon size={ICON_SIZE.sm} /></span>
                  )}
                  {croppable(image) && pencil}
                </button>
              );
            })}
          </div>
          )}
          {printCheck?.soft && (
            <p className="image-picker__soft-note">
              <AlertIcon size={ICON_SIZE.sm} />
              <span>{softPhotoMessage(printCheck)}</span>
            </p>
          )}
        </section>
        </>
        )}
        {placementBelow && placementSection}
        {error && <p className="field-error" role="alert">{error}</p>}
    </>
  );


  const editFooter = editorContent && editTarget ? (
    <div className="image-picker__footer">
      <button
        type="button"
        className="btn btn-ghost btn-compact"
        disabled={editTarget.value.zoom === 1 && editTarget.value.focusX === 50 && editTarget.value.focusY === 50}
        onClick={() => editTarget.onChange({ focusX: 50, focusY: 50, zoom: 1 })}
      >
        Reset
      </button>
      <button type="button" className="btn btn-primary btn-compact" onClick={() => (editingUpload ? setOpen(false) : setEditing(null))}>
        Done
      </button>
    </div>
  ) : null;

  const gridFooter = gridMode ? (
    <div className="image-picker__footer">
      <span className="image-picker__count">
        {selectedGrid.length === 0
          ? "No photos yet"
          : `${selectedGrid.length} photo${selectedGrid.length === 1 ? "" : "s"} selected`}
        {selectedGrid.length >= gridMax && " · grid full"}
      </span>
      <button type="button" className="btn btn-primary btn-compact" onClick={closeSheet}>
        Done
      </button>
    </div>
  ) : null;

  return (
    <>
      {!hideTrigger && (
      <button
        type="button"
        className={`image-picker__trigger no-print ${className}`}
        // Don't let mousedown pull focus off a currently-edited field (e.g. the
        // section/chapter title textarea): that blur would commit-and-close the
        // edit before this picker ever opens. The click still fires.
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        aria-haspopup="dialog"
      >
        <ImageIcon size={ICON_SIZE.md} />
        <span>{label}</span>
      </button>
      )}

      {isMobile ? (
        <MobileSheet
          open={open}
          onClose={closeSheet}
          title={headingTitle}
          onBack={back}
          footer={editFooter ?? gridFooter}
          className="image-picker-sheet"
          // Every call site (a recipe card, a cover, a chapter opener) sits
          // deep inside the scaled/transformed print deck — see the portal
          // prop's own doc comment on MobileSheet for why that breaks a
          // plain `position: fixed` sheet.
          portal
        >
          {editorContent ?? pickerContent}
        </MobileSheet>
      ) : (
        <Dialog
          open={open}
          onClose={() => setOpen(false)}
          closeDisabled={uploading}
          labelledBy="image-picker-title"
          dismissOnBackdropClick
          portal
          className="image-picker"
          backdropClassName="image-picker__backdrop"
          panelClassName="image-picker__panel"
        >
          {/* Scrolls on its own so Done and the count below stay put while the
              grid scrolls under them, instead of travelling off screen with a
              long list of photos. */}
          <div className="image-picker__scroll">
            <div className="image-picker__heading">
              <div className="image-picker__title">
                {back && (
                  <IconButton className="image-picker__back" onClick={back} aria-label="Back">
                    <ArrowLeftIcon size={ICON_SIZE.md} />
                  </IconButton>
                )}
                <h2 id="image-picker-title">{headingTitle}</h2>
              </div>
              <IconButton className="image-picker__close" onClick={() => setOpen(false)} aria-label="Close">
                <XIcon size={ICON_SIZE.md} />
              </IconButton>
            </div>
            {editorContent ?? pickerContent}
          </div>
          {editFooter ?? gridFooter}
        </Dialog>
      )}
    </>
  );
}
