"use client";

import { useEffect, useRef, useState } from "react";
import type { ImportTab } from "@/types/recipe";
import { IMAGE_SUBMIT_LABEL, ImportPanel, PDF_SUBMIT_LABEL, type ImportCommitRef } from "@/components/ImportPanel";
import { ChapterSelect } from "@/components/print/ChapterSelect";
import { BookRecipePicker, type BookRecipe } from "@/components/BookRecipePicker";
import { ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";
import type { PrimaryImportSource } from "@/components/import/RecipeAppsPanel";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Dialog } from "@/components/Dialog";
import { track } from "@/lib/analytics";
import type { QueueItem } from "@/types/recipe";

// A lighter version of the homepage's import panel, for adding to a print job
// or a cookbook without leaving the deck.
//
// One action: the panel's own submit is hidden and the footer's Add drives it,
// so there is no Add-then-Done pair to tell apart. It used to stay open and
// keep a running list of what had been added, which was the deck's own rail
// rebuilt inside the dialog that was covering it.
export function AddRecipeDialog({
  open,
  onClose,
  items,
  onAddUrl,
  onAddImageFiles,
  onAddText,
  onAddReadyRecipes,
  lastSource,
  onSourceUsed,
  libraryLocked = false,
  librarySingleSelect = false,
  bookRoom = null,
  onLibraryLockedTap,
  chapterTarget,
  bookRecipes,
  from = "new",
  title,
  replacing = false,
  primarySource,
  step,
}: {
  open: boolean;
  /** `added` when it closed because something went in (Add, or a form that
      submits itself); absent for the X, Escape and the backdrop. */
  onClose: (added?: boolean) => void;
  items: QueueItem[];
  onAddUrl: (url: string) => void;
  onAddImageFiles: (files: File[], label: string) => void;
  onAddText: (text: string) => void;
  onAddReadyRecipes: (recipes: QueueItem[]) => number | Promise<number>;
  /** The source this project was last filled from, and therefore the one this
      opens on. See `PrintProjectSettings.lastImportSource`. */
  lastSource: ImportTab;
  /** A recipe was actually added from this source. Only an add reports — see
      `setLastImportSource`. */
  onSourceUsed: (source: ImportTab) => void;
  /** See `ImportPanel`'s own `libraryLocked` doc. */
  libraryLocked?: boolean;
  /** See `ImportPanel`'s own `librarySingleSelect` doc. */
  librarySingleSelect?: boolean;
  /** See `ImportPanel`'s own `bookRoom` doc. */
  bookRoom?: number | null;
  /** Opens the Pro upgrade dialog — only ever called while `libraryLocked`. */
  onLibraryLockedTap?: () => void;
  /**
   * Which chapter the recipe goes into, shown so the cook can see it and
   * change it. Without this, where a recipe landed depended on the page that
   * happened to be on screen, which nothing ever said. Absent for a book with
   * no chapters, where there is nothing to choose.
   */
  chapterTarget?: {
    options: { id: string; label: string }[];
    value: string | null;
    onChange: (sectionId: string) => void;
    /** "Add chapter" in the menu: makes an empty chapter and aims the add
        at it, the same menu the Move button opens. */
    onNewChapter?: () => void;
  };
  /**
   * The recipes the book already holds, so a chapter can take some of them
   * instead of only new imports. Offered while `chapterTarget` names a chapter
   * and some recipe sits outside it. `onMove` puts the ticked ones at the end
   * of that chapter.
   */
  bookRecipes?: {
    /** Each with the id of the section it is in now. */
    recipes: (BookRecipe & { sectionId: string })[];
    onMove: (itemIds: string[], sectionId: string) => void;
  };
  /** Opened from a chapter's "Add existing": the book's own recipes instead
      of the import tabs. Ignored when there is nothing to bring in. */
  from?: "new" | "book";
  /** In place of the usual title: "Print a different recipe" for Change recipe. */
  title?: string;
  /** Opened from "Change recipe": what comes in takes the current recipe's
      place, so the dialog says so and its button reads Replace. */
  replacing?: boolean;
  /** Opens on this app's export alone (see ImportPanel's own
      `primarySource`): a book started from the Paprika cookbook page. */
  primarySource?: PrimaryImportSource;
  /** Opened as the new cookbook welcome's last step: "Step 3 of 3" over the
      title. Otherwise it is the same dialog (Amelia, 2026-12-22). */
  step?: { at: number; of: number };
}) {
  const openingSource: ImportTab = primarySource ? "apps" : lastSource;
  const [bookSelection, setBookSelection] = useState<Set<string>>(() => new Set());
  const targetSectionId = chapterTarget?.value ?? null;
  const movableRecipes = targetSectionId
    ? (bookRecipes?.recipes ?? []).filter((recipe) => recipe.sectionId !== targetSectionId)
    : [];
  const offersBook = Boolean(chapterTarget && targetSectionId && movableRecipes.length > 0);
  // New or existing is chosen before the dialog opens, from its own menu
  // item (the desktop rail's "Add new" / "Add existing", the phone's "New
  // recipe" / "Existing recipe"), never as a switch inside it (Amelia,
  // 2026-12-03).
  const fromBook = offersBook && from === "book";
  useEffect(() => {
    if (!open) setBookSelection(new Set());
    setBookError(null);
    setLibraryError(null);
    setAskingToAdd(null);
  }, [open]);
  /** Filled in by the import panel; lets Add finish the entry in the form. */
  const commitImportRef: ImportCommitRef = useRef(null);
  /** How many ticked recipes the "Add 3 recipes?" question is about, while it
      is up. Some cooks take ticking for adding, so closing on recipes ticked
      and not added asks first (Amelia, 2026-12-23). */
  const [askingToAdd, setAskingToAdd] = useState<number | null>(null);
  /** Done is adding the recipes ticked in a library, which takes a moment. */
  const [finishing, setFinishing] = useState(false);
  /** A URL field needs one line; a paste box and a dropzone need a dialog. */
  const [mode, setMode] = useState<ImportTab>(openingSource);
  const [pdfAttached, setPdfAttached] = useState(false);
  /** "Add existing recipes" pressed with nothing ticked says so. */
  const [bookError, setBookError] = useState<string | null>(null);
  /** The recipe-app tab's refusal, shown above Add rather than under a long
      library (see ImportPanel's `onLibraryError`). */
  const [libraryError, setLibraryError] = useState<string | null>(null);
  /**
   * Put the mirror back to what the sheet will next OPEN on.
   *
   * `mode` is a mirror of the panel's own tab, kept only so the sheet AROUND
   * the panel can be styled — the paste box needs a taller one. But the panel
   * lives inside `Dialog`, which renders nothing while closed, so it remounts
   * on the way back in and takes its tab from `initialMode` afresh, while this
   * copy still said whatever was last chosen.
   *
   * Reopening after using Text therefore dressed the sheet as the paste box
   * around a Link field, and `.recipe-add-dialog__panel--paste .field` stretched
   * the one-line URL input to the paste box's full 340px. The fix is not that
   * neither survives the close — it is that both land on the same answer, and
   * the answer is `lastSource`, which is also what the panel remounts with.
   */
  useEffect(() => {
    if (!open) setMode(openingSource);
  }, [open, openingSource]);

  /* Which door this import came through, for `recipe_import_submitted`. Every
     import now finishes on this page, so the event's own `$current_url` cannot
     tell this dialog apart from the paste field at the end of the rail, or from
     a handoff off the home page. */
  function handleAddUrl(url: string) {
    track("recipe_import_submitted", { surface: "dialog", source: "url" });
    onSourceUsed("url");
    onAddUrl(url);
  }

  function handleAddImageFiles(files: File[], label: string) {
    track("recipe_import_submitted", { surface: "dialog", source: "image" });
    onSourceUsed("image");
    onAddImageFiles(files, label);
  }

  function handleAddText(text: string) {
    track("recipe_import_submitted", { surface: "dialog", source: "text" });
    onSourceUsed("text");
    onAddText(text);
  }

  function tickedCount(): number {
    // Already on their way in: Add was pressed.
    if (finishing) return 0;
    if (fromBook) return movableRecipes.filter((recipe) => bookSelection.has(recipe.item.id)).length;
    return commitImportRef.current?.ticked() ?? 0;
  }

  /** The X, Escape and Back. `false` when it asked instead of closing. */
  function requestClose(): void | false {
    const ticked = tickedCount();
    if (ticked === 0) {
      onClose();
      return;
    }
    setAskingToAdd(ticked);
    return false;
  }

  /** The footer's Add, and the question's: one path, so every limit, paywall
      and refusal is the same from both. */
  async function submit() {
    if (fromBook) {
      if (bookSelection.size === 0 || !targetSectionId) {
        setBookError("Tick the recipes you want to add.");
        return;
      }
      // In book order, not the order they were ticked in.
      const ids = movableRecipes
        .map((recipe) => recipe.item.id)
        .filter((id) => bookSelection.has(id));
      bookRecipes?.onMove(ids, targetSectionId);
      onClose(true);
      return;
    }
    const result = commitImportRef.current?.commit();
    if (result instanceof Promise) {
      setFinishing(true);
      let ok = false;
      try {
        ok = await result;
      } finally {
        setFinishing(false);
      }
      if (!ok) return;
    } else if (result === false) {
      return;
    }
    onClose(true);
  }

  return (
    <Dialog
      open={open}
      onClose={requestClose}
      // A press outside never closes this dialog (it would lose a pasted
      // recipe), but with recipes ticked it is someone who thinks they're done.
      onBackdropPress={() => {
        if (tickedCount() > 0) requestClose();
      }}
      labelledBy="recipe-add-dialog-title"
      className="recipe-add-dialog no-print"
      backdropClassName="recipe-add-dialog__backdrop"
      panelClassName={`recipe-add-dialog__panel ${
        mode === "text" ? "recipe-add-dialog__panel--paste" : ""
      }`}
    >
      <div className="recipe-add-dialog__header">
        {/* With a chapter to aim at, the title says where: "Add recipes to
            [Desserts ▾]", the chapter picked right in it rather than on a
            line of its own under the header. */}
        <div className="recipe-add-dialog__heading">
        {step && (
          <p className="recipe-add-dialog__step">
            Step {step.at} of {step.of}
          </p>
        )}
        <div className="recipe-add-dialog__title">
          <h2 id="recipe-add-dialog-title">
            {title ?? (fromBook ? "Add existing recipes" : "Add recipes")}
            {chapterTarget ? " to" : ""}
          </h2>
          {chapterTarget && (
            <ChapterSelect
              variant="inline"
              label="Adding to"
              heading="Add recipes to"
              value={chapterTarget.value}
              options={chapterTarget.options.map((option) => ({ id: option.id, title: option.label }))}
              onSelect={chapterTarget.onChange}
              onNewChapter={chapterTarget.onNewChapter}
            />
          )}
        </div>
        </div>
        <button
          type="button"
          className="recipe-add-dialog__close icon-close-btn"
          aria-label="Close"
          onClick={() => void requestClose()}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>
      </div>
      <div className="recipe-add-dialog__body">
        {fromBook ? (
          <>
            <BookRecipePicker
              recipes={movableRecipes}
              selectedIds={bookSelection}
              onSelectedIdsChange={(ids) => {
                setBookSelection(ids);
                setBookError(null);
              }}
            />
            {bookError && <p className="field-error mt-cp-3" role="alert">{bookError}</p>}
          </>
        ) : (
        <ImportPanel
          commitRef={commitImportRef}
          onSubmitted={() => onClose(true)}
          hideSubmit
          showAllModes
          /* Read once per open: `Dialog` renders nothing while closed, so the
             panel is a fresh mount every time the sheet appears. */
          initialMode={openingSource}
          primarySource={primarySource}
          onModeChange={setMode}
          onPdfAttachedChange={setPdfAttached}
          onLibraryError={setLibraryError}
          items={items}
          onAddUrl={handleAddUrl}
          onAddImageFiles={handleAddImageFiles}
          onAddText={handleAddText}
          onAddReadyRecipes={(recipes) => {
            if (recipes.length > 0) {
              track("recipe_import_submitted", {
                surface: "dialog",
                source: recipes[0]!.method,
              });
              // The recipe-app sources add from their own lists, on Add, so
              // this is their equivalent of the three handlers above.
              onSourceUsed("apps");
            }
            return onAddReadyRecipes(recipes);
          }}
          libraryLocked={libraryLocked}
          librarySingleSelect={librarySingleSelect}
          bookRoom={bookRoom}
          onLibraryLockedTap={onLibraryLockedTap}
        />
        )}
      </div>

      {/* One action. The panel's own submit is hidden (`hideSubmit`) and this
          button drives it, so there is no "Add, then Done" pair to work out
          the difference between: adding IS finishing. Whatever is happening to
          the recipe afterwards shows on the deck this dialog was covering.

          On the recipe-apps tab it adds what is ticked in the open library, and
          answers `false` if some of it did not come over, so the message
          saying so stays on screen.

          It answers `false` when the panel refused what was in the form — an
          unreadable photo, a link that isn't one, or nothing at all on any tab.
          Closing over that message was how a photo we would not accept, or an
          empty link box, came to look like something added: the dialog went
          away, and nothing anywhere said no. The X is the way out empty. */}
      <div className="recipe-add-dialog__footer">
        {libraryError && !fromBook && (
          <p className="field-error mb-cp-3" role="alert">
            {libraryError}
          </p>
        )}
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={finishing}
          onClick={() => void submit()}
        >
          {finishing && <SpinnerIcon size={ICON_SIZE.md} />}
          {fromBook
            ? "Add to chapter"
            : mode === "image"
              ? pdfAttached
                ? PDF_SUBMIT_LABEL
                : IMAGE_SUBMIT_LABEL
              : replacing
                ? "Replace"
                : "Add"}
        </button>
      </div>
      {/* Inside the dialog, so closing both at once closes this one first
          (lib/useBackDismiss). Its X and Escape go back to the ticks. */}
      <ConfirmDialog
        open={askingToAdd !== null}
        title={
          replacing
            ? "Print this recipe instead?"
            : `Add ${askingToAdd} ${askingToAdd === 1 ? "recipe" : "recipes"}?`
        }
        description={
          askingToAdd === 1
            ? "You picked a recipe but haven't added it yet."
            : "You picked these recipes but haven't added them yet."
        }
        tone="primary"
        autoFocusConfirm
        cancelLabel={replacing ? "Don't replace" : "Don't add"}
        confirmLabel={replacing ? "Replace" : "Add"}
        onClose={() => setAskingToAdd(null)}
        onCancel={() => {
          setAskingToAdd(null);
          onClose();
        }}
        onConfirm={() => {
          setAskingToAdd(null);
          void submit();
        }}
      />
    </Dialog>
  );
}
