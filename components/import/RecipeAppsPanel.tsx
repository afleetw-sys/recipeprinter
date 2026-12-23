"use client";

import { PAPRIKA_EXPORT_GROUPS } from "@/lib/paprikaExportSteps";
import { PRINT_ALL_CONTEXT } from "@/lib/proUpgradeCopy";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useCookPilotAuth } from "@/components/CookPilotAuth";
import { useLocalHistory } from "@/lib/localRecipeHistory";
import { rememberedRecipeAppsSource, rememberRecipeAppsSource, type RecipeAppsSourceId } from "@/lib/recipeAppsSource";
import { LogoMark } from "@/components/Logo";
import { CookPilotImportSource, prewarmCookPilotImport } from "@/components/CookPilotRecipePicker";
import { SavedRecipesSource, useSavedRecipesSource } from "@/components/import/SavedRecipesSource";
import {
  PaprikaImportSource,
  readPaprikaExport,
  readPaprikaHtmlFolder,
} from "@/components/import/PaprikaImportSource";
import type { PaprikaExportFile } from "@/lib/paprikaHtmlImport";
import { isHtmlPath } from "@/lib/paprikaImport";
import type { LibraryCommitRef } from "@/components/import/RecipeSourceList";
import {
  getCachedCookPilotTotal,
  loadCookPilotRecipeTotal,
} from "@/lib/cookpilotRecipes";
import { cachedPaprikaLibrary } from "@/lib/paprikaLibrary";
import { useSingleRecipeOnly } from "@/lib/useSingleRecipeOnly";
import { useStandaloneProUpgrade } from "@/lib/useStandaloneProUpgrade";
import type { QueueItem } from "@/types/recipe";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CookPilotLogoIcon,
  ICON_SIZE,
  InfoIcon,
  PaprikaLogoIcon,
  UploadIcon,
} from "@/components/icons";
import { track } from "@/lib/analytics";
import { SplitOpenButton } from "@/components/import/SplitOpenButton";
import {
  magicOf,
  pickerDropped,
  pickerOpened,
  pickerPicked,
  pickerRead,
  type PaprikaPickerKind,
  type PaprikaPickerSurface,
} from "@/lib/paprikaPickerLog";
import type { PaprikaReadResult } from "@/components/import/PaprikaImportSource";

export { prewarmCookPilotImport };

/**
 * "Recipe apps": the libraries you can bring recipes over from.
 *
 * This replaced a tab that was just CookPilot, and the shape is deliberately an
 * integrations list rather than another row of segments. The two sources have
 * nothing in common at the point of connection — one is an account you sign
 * into, the other is a file you export — and a segmented switch would have had
 * to pretend otherwise. A list can say what each one needs, and what state it
 * is in, in its own words.
 *
 * Recipes from both can go into one print list. Each source keeps its own
 * loaded library in module state (lib/cookpilotRecipes.ts, lib/paprikaLibrary.ts),
 * so moving between them costs nothing and loses nothing, and the ids they
 * produce are namespaced by source so they can never collide.
 */

type SourceId = RecipeAppsSourceId;

/** A page about one app's export opens straight on that app's file instead of
    the list of apps (see `primarySource`). Paprika is the only one so far. */
export type PrimaryImportSource = "paprika";

/** What a Paprika export is called on disk. A dropped file has had no filter,
    so every file goes through this check too. */
const PAPRIKA_FILE_NAME = /\.(paprikarecipes?|zip)$/i;
/** Open file shows only exports (and a zipped HTML export); the HTML export
    folder is the arrow's other way in. Safari can grey out a real
    .paprikarecipes when Paprika claims the extension under its own file type
    (Kurt, Mac Safari, 2026-12-07); the HTML export folder is that person's way
    in now. */
const PAPRIKA_ACCEPT = ".paprikarecipes,.paprikarecipe,.zip";
const NOT_A_PAPRIKA_FILE =
  "That doesn't look like a Paprika export. Look for a file ending in .paprikarecipes, or the folder Paprika's HTML export makes.";
/** The second half of every Paprika open button. */
const CHOOSE_FOLDER = "Choose folder";
/** One page out of an HTML export: its recipes and photos are in the folder
    around it, which a single file can't reach. Shown with a button that opens
    that folder, so the next step is right there. */
const ONE_HTML_PAGE = "That's one page of Paprika's HTML export. Its recipes are in the folder it came in.";
const OPEN_THE_FOLDER = "Open the whole folder";
const ONE_HTML_PAGE_NO_FOLDERS =
  "That's one page of Paprika's HTML export. Open the whole folder on a computer, or zip the folder and open the zip.";

/**
 * Whether this browser can pick a folder: desktops can, phones can't (iOS
 * has no folder choosing at all). Checked after mount, so the server's HTML
 * and the first render agree.
 */
function useCanPickFolder(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => {
    const input = document.createElement("input");
    setCan("webkitdirectory" in input && window.matchMedia?.("(pointer: fine)").matches === true);
  }, []);
  return can;
}

/** A folder dropped from Finder or Explorer, or null for files. Read during
    the drop event itself: the browser takes the items away once it ends. */
function droppedFolder(dataTransfer: DataTransfer): FileSystemDirectoryEntry | null {
  const items = dataTransfer.items;
  if (!items) return null;
  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i].webkitGetAsEntry?.();
    if (entry?.isDirectory) return entry as FileSystemDirectoryEntry;
  }
  return null;
}

/** A dropped folder's files, with paths inside it. Stops at a size no export
    reaches, so dropping a whole Documents folder by mistake can't hang the tab. */
async function filesInFolder(folder: FileSystemDirectoryEntry): Promise<PaprikaExportFile[]> {
  const files: PaprikaExportFile[] = [];
  const readAll = (reader: FileSystemDirectoryReader) =>
    new Promise<FileSystemEntry[]>((resolve, reject) => {
      const all: FileSystemEntry[] = [];
      // A reader hands entries over in batches until it hands over none.
      const next = () =>
        reader.readEntries((batch) => {
          if (batch.length === 0) resolve(all);
          else {
            all.push(...batch);
            next();
          }
        }, reject);
      next();
    });
  const walk = async (directory: FileSystemDirectoryEntry, prefix: string) => {
    for (const entry of await readAll(directory.createReader())) {
      if (files.length > 20_000) return;
      if (entry.isDirectory) {
        await walk(entry as FileSystemDirectoryEntry, `${prefix}${entry.name}/`);
      } else {
        const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
        files.push({ path: `${prefix}${entry.name}`, blob: file });
      }
    }
  };
  await walk(folder, `${folder.name}/`);
  return files;
}

// Which source was last open, so returning to this tab picks up where the cook
// left off instead of making them re-enter it every time. Kept outside the
// panel, which unmounts on every tab change (lib/recipeAppsSource).

/** A field error with, when there is one, the button that does what it says
    to do next. */
function ErrorWithAction({ error, action }: { error: string; action?: { label: string; onSelect: () => void } }) {
  return (
    <div className="flex flex-col items-start gap-cp-2">
      <p className="field-error" role="alert">
        {error}
      </p>
      {action && (
        <button type="button" className="btn btn-secondary btn-compact" onClick={action.onSelect}>
          {action.label}
        </button>
      )}
    </div>
  );
}

/**
 * One app in the list: its mark, its name and a caret, all one button.
 * Pressing it opens that app's own screen, which says what it needs: a file
 * to open, a sign-in, or the recipes already there (Amelia, 2026-12-23).
 */
function AppRow({
  name,
  status,
  icon,
  onOpen,
}: {
  name: string;
  /** How many recipes are waiting there, as a chip. Omitted when there is
      nothing to report. */
  status?: string;
  /** The product's own mark, at whatever size suits it: CookPilot's is an
      open glyph that wants room around it, Paprika's a solid app icon. */
  icon: ReactNode;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-cp-3 rounded-xl border border-line bg-card p-cp-3 text-left transition-colors hover:border-line-strong"
      >
        <span className="h-9 w-9 flex-shrink-0 overflow-hidden rounded-lg bg-page grid place-items-center text-ink">
          {icon}
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-cp-2 gap-y-0.5">
          <span className="text-cp-body font-bold leading-snug">{name}</span>
          {status && (
            <span className="inline-flex items-center rounded-lg bg-[var(--cp-accent-soft)] px-2 py-0.5 text-cp-caption font-bold text-ink">
              {status}
            </span>
          )}
        </span>
        <ChevronRightIcon size={ICON_SIZE.md} className="flex-shrink-0 text-ink-soft" />
      </button>
    </li>
  );
}

/**
 * Paprika's own screen until a file is open, from the list of apps and on the
 * Paprika pages. Drop the export here or choose it; the export steps fold open underneath for anyone who hasn't made one yet.
 */
/** Paprika's export steps, one short list per device. Shared with the
    Paprika landing pages through lib/paprikaExportSteps.ts. */
function PaprikaExportSteps() {
  return (
    <div className="flex flex-col gap-cp-2 text-cp-caption text-ink-soft">
      {PAPRIKA_EXPORT_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="font-bold text-ink">{group.title}</p>
          <ol className="paprika-export-steps mt-cp-1">
            {group.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

function PaprikaDropZone({
  reading,
  error,
  errorAction,
  onChoose,
  onChooseFolder,
  onDropFile,
  onDropFolder,
}: {
  reading: boolean;
  error: string | null;
  errorAction?: { label: string; onSelect: () => void };
  onChoose: () => void;
  /** Only where a folder can be picked (see `useCanPickFolder`). */
  onChooseFolder?: () => void;
  onDropFile: (file: File) => void;
  onDropFolder: (folder: FileSystemDirectoryEntry) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [howOpen, setHowOpen] = useState(false);

  return (
    <div className="flex flex-col gap-cp-3">
      <div
        className={`dropzone cursor-auto ${dragging ? "is-dragging" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
          setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const folder = droppedFolder(event.dataTransfer);
          if (folder) {
            onDropFolder(folder);
            return;
          }
          const file = event.dataTransfer.files?.[0];
          if (file) onDropFile(file);
        }}
      >
        <PaprikaLogoIcon size={32} />
        <h3 className="text-cp-body font-extrabold">Open your Paprika export</h3>
        <p className="text-cp-caption font-medium text-ink-soft">
          {onChooseFolder
            ? "Drop your .paprikarecipes file or HTML export folder here, or choose it from your computer."
            : "Choose your .paprikarecipes file to see its recipes."}
        </p>
        <div className="mt-cp-1">
          <SplitOpenButton
            label="Open Paprika export"
            icon={<UploadIcon size={ICON_SIZE.md} />}
            onOpen={onChoose}
            busy={reading}
            more={onChooseFolder ? { label: CHOOSE_FOLDER, onSelect: onChooseFolder } : undefined}
            variant="primary"
          />
        </div>
      </div>
      {error && <ErrorWithAction error={error} action={errorAction} />}
      <div>
        <button
          type="button"
          className="btn-ghost btn-compact"
          aria-expanded={howOpen}
          aria-controls="paprika-export-how"
          onClick={() => setHowOpen((open) => !open)}
        >
          <InfoIcon size={ICON_SIZE.md} />
          How to export from Paprika
        </button>
        {howOpen && (
          <div id="paprika-export-how" className="mt-cp-2">
            <PaprikaExportSteps />
          </div>
        )}
      </div>
    </div>
  );
}

export function RecipeAppsPanel({
  items,
  onAddRecipes,
  commitLabel,
  commitLeavesPage = false,
  onCommitEmpty,
  commitRef,
  reselects = 0,
  locked = false,
  singleSelect,
  bookRoom = null,
  onLockedTap,
  primarySource,
  openSaved = false,
  onViewChange,
}: {
  items: QueueItem[];
  onAddRecipes: (recipes: QueueItem[]) => number | Promise<number>;
  /** What the surrounding panel's submit button says — see ImportPanel. */
  commitLabel: string;
  /** And whether pressing it navigates, which decides its icon. */
  commitLeavesPage?: boolean;
  onCommitEmpty?: () => void;
  /** Handed to whichever library is open. Given by the add dialog, whose Done
      adds the selection, so the library drops its own Add button. See
      `LibraryCommitRef`. Nothing registers on the list of apps, so Done there
      just closes. */
  commitRef?: LibraryCommitRef;
  /** Bumped when the Recipe apps tab is pressed while already on it. Closes
      the open library and shows the sources again. */
  reselects?: number;
  /** See `RecipeSourceList`'s own `locked` doc — passed straight through to
      whichever source is open. Only /print's rail can ever reach this
      (recipeCount only exceeds one there — see `openAddRecipeBelow`), so the
      homepage front door never needs its own answer the way `singleSelect`
      below does. */
  locked?: boolean;
  /** See `PaprikaImportSource`'s own `singleSelect` doc. Left `undefined`
      rather than defaulted to `false`: /print already knows its own
      entitlement precisely (mirror-fallback and all — see `computeProLocks`)
      and always passes a real boolean, which wins outright. The homepage
      front door deliberately stays free of Firebase/RevenueCat itself (see
      PrinterWorkspace.tsx's own comment), so when it leaves this unset,
      `useSingleRecipeOnly` fills in for it. */
  singleSelect?: boolean;
  /** See `ImportPanel`'s own `bookRoom` doc. */
  bookRoom?: number | null;
  /** Opens the Pro upgrade dialog — only ever called while `locked`. */
  onLockedTap?: () => void;
  /** Only this app, as a drop zone instead of the list of apps: for a page
      (or a cookbook started from one) that is about that app's export.
      CookPilot is not offered; the cook's own RecipePrinter recipes are one
      of ImportPanel's other ways in, beside Link, Photo and Text (Amelia,
      2026-12-20), opened through `openSaved`. */
  primarySource?: PrimaryImportSource;
  /** Open the cook's RecipePrinter recipes: ImportPanel's other-ways row
      asked for them. */
  openSaved?: boolean;
  /** What is on screen, and whether the cook has RecipePrinter recipes to
      offer, for ImportPanel's other-ways row. */
  onViewChange?: (view: { source: RecipeAppsSourceId | null; yourRecipes: boolean }) => void;
}) {
  // /print's extras for the RecipePrinter tile (leave out the open project,
  // add straight into it). The tile itself needs only an account.
  const savedRecipes = useSavedRecipesSource();
  // A Paprika-only panel never reopens CookPilot because it was last open
  // elsewhere; it reopens the Paprika file only if one is still loaded.
  const [source, setSource] = useState<SourceId | null>(() =>
    primarySource
      ? rememberedRecipeAppsSource() === "paprika" && cachedPaprikaLibrary()
        ? "paprika"
        : null
      : rememberedRecipeAppsSource(),
  );
  // Paprika holds ONE library at a time: its screen asks for a file until one
  // is open, then shows that file's recipes.
  const paprikaInputRef = useRef<HTMLInputElement>(null);
  const paprikaFolderInputRef = useRef<HTMLInputElement>(null);
  const canPickFolder = useCanPickFolder();
  const [paprikaReading, setPaprikaReading] = useState(false);
  const [paprikaError, setPaprikaError] = useState<string | null>(null);
  // Set with the one-page error: the folder button goes beside it.
  const [paprikaOfferFolder, setPaprikaOfferFolder] = useState(false);
  // Which button opened the window, for lib/paprikaPickerLog.ts.
  const paprikaSurfaceRef = useRef<PaprikaPickerSurface>("dropzone");

  // Skips the first run: the count arrives as 0 on mount, and reacting to that
  // would throw away the source it had just restored.
  const seenReselects = useRef(reselects);
  useEffect(() => {
    if (seenReselects.current === reselects) return;
    seenReselects.current = reselects;
    setSource(null);
    rememberRecipeAppsSource(null);
  }, [reselects]);
  // Bumped when the open Paprika file changes, so the row below re-reads it.
  const [libraryNonce, setLibraryNonce] = useState(0);
  const { user, ready } = useCookPilotAuth();
  // Signed out, the recipes this browser imported (lib/localRecipeHistory)
  // are Your recipes until they sign in (Amelia, 2026-12-11).
  const localHistory = useLocalHistory();
  const yourRecipes = ready && (Boolean(user) || localHistory.length > 0);
  // /print hands in its own handler, tied to the print job it would resume. On
  // every other page "upgrade to Pro" opens the same dialog right here, rather
  // than sending the cook off to /account to find it.
  const { openProUpgrade, proUpgradeDialog, proMessage, proJustActivated } =
    // Locked rows mean this account already has its one free recipe.
    useStandaloneProUpgrade("recipe_apps_upgrade", { context: PRINT_ALL_CONTEXT });
  const onUpgradeTap = onLockedTap ?? openProUpgrade;

  // Fallback answer for `singleSelect`, used only when the caller didn't
  // supply one (see the prop's own doc comment) — see the hook's own doc for
  // why this can't just live here: this isn't the only direct renderer of
  // these sources any more.
  const selfCheckedSingleRecipeOnly = useSingleRecipeOnly();
  const effectiveSingleSelect = singleSelect ?? (selfCheckedSingleRecipeOnly && !proJustActivated);

  function open(next: SourceId | null) {
    clearPaprikaError();
    rememberRecipeAppsSource(next);
    setSource(next);
  }

  useEffect(() => {
    if (openSaved && yourRecipes && source !== "saved") open("saved");
    // `open` only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSaved, yourRecipes, source]);

  useEffect(() => {
    onViewChange?.({ source, yourRecipes });
  }, [onViewChange, source, yourRecipes]);

  // ── How many recipes CookPilot holds ──────────────────────────────────
  // The LIBRARY total, from the server-side aggregation, not a tally of what
  // has been paged in. This chip used to count the loaded summaries, which is
  // one page: it read "30 recipes" for a library of 65 and only corrected
  // itself once you went in and scrolled to the end.
  //
  // `getCountFromServer` counts in Firestore and returns a number without
  // reading the documents, so asking for it here costs a single aggregation
  // query rather than the library.
  const [cookPilotTotal, setCookPilotTotal] = useState<number | null>(() =>
    user ? getCachedCookPilotTotal(user.uid) : null,
  );
  useEffect(() => {
    // No CookPilot card to put the count on.
    if (!ready || !user || primarySource) return;
    let live = true;
    loadCookPilotRecipeTotal(user.uid).then((total) => {
      if (live) setCookPilotTotal(total);
    });
    return () => {
      live = false;
    };
  }, [ready, user, primarySource]);

  // A chip only when there is something to report. Not being signed in is the
  // starting state for everybody, and "Not connected" spent a chip saying so
  // on every first visit; the button already says what to do about it.
  //
  // The chip is the library, never the account. It used to read "Signed in",
  // and someone who had only ever signed in to RecipePrinter took that as a
  // claim they had signed in to a second app. One account covers both, so the
  // sign-in is not news here; how many recipes are waiting over there is. No
  // chip until the count is known, and none at zero.
  const cookPilotStatus = ready && user && cookPilotTotal
    ? `${cookPilotTotal} ${cookPilotTotal === 1 ? "recipe" : "recipes"}`
    : undefined;
  const paprikaLibrary = useMemo(
    () => cachedPaprikaLibrary(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [libraryNonce, source],
  );
  // Nothing at all until a file is open. The filename stays out of the chip:
  // an export is named by the app, not by the cook, and a chip is no place for
  // "Export 2026-09-01 11.12.03 All Recipes.paprikarecipes".
  const paprikaStatus = paprikaLibrary
    ? `${paprikaLibrary.entries.length} ${
        paprikaLibrary.entries.length === 1 ? "recipe" : "recipes"
      } loaded`
    : undefined;

  // Rendered by BOTH branches. It used to live only with the cards, so
  // "Change" from inside an open library called `click()` on a ref pointing at
  // nothing and the button did nothing at all.
  // Cancelling the dialog picks nothing and goes nowhere, which is the right
  // answer to a cancelled file dialog.
  const paprikaFileInput = (
    <input
          ref={paprikaInputRef}
          type="file"
          accept={PAPRIKA_ACCEPT}
          className="sr-only absolute h-px w-px overflow-hidden"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            pickerPicked(files, "file", paprikaSurfaceRef.current);
            // Reset first: choosing the SAME file again has to fire onChange, or
            // a retry after a failed read looks like nothing happened.
            event.target.value = "";
            if (files[0]) void openPaprikaFile(files[0]);
          }}
        />
  );
  // Paprika's other export format is a folder, which a file input can't pick.
  // `webkitdirectory` isn't in React's types, hence the spread.
  const paprikaFolderInput = canPickFolder ? (
    <input
      ref={paprikaFolderInputRef}
      type="file"
      className="sr-only absolute h-px w-px overflow-hidden"
      tabIndex={-1}
      aria-hidden
      {...{ webkitdirectory: "" }}
      onChange={(event) => {
        const files = Array.from(event.target.files ?? []);
        pickerPicked(files, "folder", paprikaSurfaceRef.current);
        event.target.value = "";
        if (files.length === 0) return;
        const paths = files.map((file) => ({ path: file.webkitRelativePath || file.name, blob: file as Blob }));
        void openPaprikaFolder(paths, paths[0].path.split("/")[0] || "Paprika export");
      }}
    />
  ) : null;
  function openPaprikaWindow(kind: PaprikaPickerKind, surface: PaprikaPickerSurface) {
    const input = kind === "file" ? paprikaInputRef.current : paprikaFolderInputRef.current;
    paprikaSurfaceRef.current = surface;
    pickerOpened(input, kind, surface);
    input?.click();
  }
  const choosePaprikaFile = (surface: PaprikaPickerSurface) => () => openPaprikaWindow("file", surface);
  const choosePaprikaFolder = canPickFolder
    ? (surface: PaprikaPickerSurface) => () => openPaprikaWindow("folder", surface)
    : undefined;
  const paprikaErrorAction =
    paprikaOfferFolder && choosePaprikaFolder
      ? { label: OPEN_THE_FOLDER, onSelect: () => openPaprikaWindow("folder", paprikaSurfaceRef.current) }
      : undefined;

  function clearPaprikaError() {
    setPaprikaError(null);
    setPaprikaOfferFolder(false);
  }

  async function openPaprikaFile(file: File) {
    clearPaprikaError();
    if (!PAPRIKA_FILE_NAME.test(file.name)) {
      const htmlPage = isHtmlPath(file.name);
      const reason = htmlPage ? "one page of an HTML export" : "not a Paprika export file name";
      track("recipe_import_started", { source: "paprika" });
      track("recipe_import_failed", { source: "paprika", category: "unreadable_file", reason });
      void magicOf(file).then((magic) => pickerRead({ ok: false, category: "unreadable_file", reason, magic }));
      setPaprikaError(htmlPage ? (canPickFolder ? ONE_HTML_PAGE : ONE_HTML_PAGE_NO_FOLDERS) : NOT_A_PAPRIKA_FILE);
      setPaprikaOfferFolder(htmlPage && canPickFolder);
      return;
    }
    setPaprikaReading(true);
    const result = await readPaprikaExport(file);
    setPaprikaReading(false);
    afterPaprikaRead(result, file);
  }

  async function openPaprikaFolder(files: PaprikaExportFile[], name: string) {
    clearPaprikaError();
    setPaprikaReading(true);
    const result = await readPaprikaHtmlFolder(files, name);
    setPaprikaReading(false);
    afterPaprikaRead(result);
  }

  function openDroppedPaprikaFile(file: File) {
    paprikaSurfaceRef.current = "dropzone";
    pickerDropped([file], "file");
    void openPaprikaFile(file);
  }

  async function openDroppedPaprikaFolder(folder: FileSystemDirectoryEntry) {
    paprikaSurfaceRef.current = "dropzone";
    clearPaprikaError();
    setPaprikaReading(true);
    let files: PaprikaExportFile[] = [];
    try {
      files = await filesInFolder(folder);
    } catch {
      // Unreadable is unreadable: the reader below says so in its own words.
    }
    pickerDropped(
      files.map((file) => file.blob as File),
      "folder",
      folder.name,
    );
    const result = await readPaprikaHtmlFolder(files, folder.name);
    setPaprikaReading(false);
    afterPaprikaRead(result);
  }

  function afterPaprikaRead(result: PaprikaReadResult, file?: File) {
    if (result.ok) pickerRead(result);
    else if (file) void magicOf(file).then((magic) => pickerRead({ ...result, magic }));
    else pickerRead(result);
    if (!result.ok) {
      // Shown where the file was chosen, beside the button that retries it.
      setPaprikaError(result.message);
      return;
    }
    setLibraryNonce((value) => value + 1);
    open("paprika");
  }

  if (source === "saved" && yourRecipes) {
    return (
      <div className="flex flex-col gap-cp-4">
        <button
          type="button"
          className="btn-ghost btn-compact self-start"
          onClick={() => open(null)}
        >
          <ChevronLeftIcon size={ICON_SIZE.sm} />
          {primarySource ? "Back" : "Apps"}
        </button>
        <SavedRecipesSource
          uid={user?.uid ?? null}
          currentProjectId={savedRecipes?.currentProjectId}
          onAdd={savedRecipes?.onAdd ?? onAddRecipes}
          items={items}
          commitLabel={commitLabel}
          commitRef={commitRef}
          // On /print a free account may pick several: they're previewed, and
          // printing more than one is what asks for Pro. Anywhere else the
          // picks go the way CookPilot's do, under the same limits.
          locked={savedRecipes ? false : locked}
          singleSelect={savedRecipes ? false : effectiveSingleSelect}
          onLockedTap={onUpgradeTap}
        />
      </div>
    );
  }

  if (source === "cookpilot" || (source === "paprika" && paprikaLibrary)) {
    return (
      <div className="flex flex-col gap-cp-4">
        <button
          type="button"
          className="btn-ghost btn-compact self-start"
          onClick={() => open(null)}
        >
          <ChevronLeftIcon size={ICON_SIZE.sm} />
          {primarySource ? "Back" : "Apps"}
        </button>

        {source === "cookpilot" ? (
          <CookPilotImportSource
            items={items}
            onAddRecipes={onAddRecipes}
            commitLabel={commitLabel}
            commitLeavesPage={commitLeavesPage}
            onCommitEmpty={onCommitEmpty}
            commitRef={commitRef}
            locked={locked}
            singleSelect={effectiveSingleSelect}
            onLockedTap={onUpgradeTap}
          />
        ) : (
          <PaprikaImportSource
            // Remounts when a new file is read, which is what clears the
            // selection made against the old one.
            key={libraryNonce}
            onChooseAnotherFile={choosePaprikaFile("library")}
            onChooseAnotherFolder={choosePaprikaFolder?.("library")}
            // A replacement chosen from in here fails in here: the drop zone is
            // not on screen to carry the message.
            replaceError={paprikaError}
            items={items}
            onAddRecipes={onAddRecipes}
            commitLabel={commitLabel}
            commitLeavesPage={commitLeavesPage}
            onCommitEmpty={onCommitEmpty}
            commitRef={commitRef}
            onLibraryChange={() => setLibraryNonce((value) => value + 1)}
            locked={locked}
            singleSelect={effectiveSingleSelect}
            bookRoom={bookRoom}
            onLockedTap={onUpgradeTap}
          />
        )}
        {paprikaFileInput}
        {paprikaFolderInput}
        {proMessage && (
          <p className="text-cp-caption text-ink-soft" role="status">
            {proMessage}
          </p>
        )}
        {proUpgradeDialog}
      </div>
    );
  }

  if (primarySource === "paprika" || source === "paprika") {
    return (
      <div className="flex flex-col gap-cp-4">
        {!primarySource && (
          <button type="button" className="btn-ghost btn-compact self-start" onClick={() => open(null)}>
            <ChevronLeftIcon size={ICON_SIZE.sm} />
            Apps
          </button>
        )}
        {/* Loaded earlier and still here: straight back to its recipes,
            rather than asking for the file again. */}
        {paprikaLibrary && (
          <button type="button" className="btn btn-secondary btn-compact self-start" onClick={() => open("paprika")}>
            <PaprikaLogoIcon size={18} />
            Back to your {paprikaLibrary.entries.length} Paprika{" "}
            {paprikaLibrary.entries.length === 1 ? "recipe" : "recipes"}
          </button>
        )}
        <PaprikaDropZone
          reading={paprikaReading}
          error={paprikaError}
          errorAction={paprikaErrorAction}
          onChoose={choosePaprikaFile("dropzone")}
          onChooseFolder={choosePaprikaFolder?.("dropzone")}
          onDropFile={openDroppedPaprikaFile}
          onDropFolder={(folder) => void openDroppedPaprikaFolder(folder)}
        />
        {paprikaFileInput}
        {paprikaFolderInput}
        {proMessage && (
          <p className="text-cp-caption text-ink-soft" role="status">
            {proMessage}
          </p>
        )}
        {proUpgradeDialog}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-cp-4">
      <h3 className="field-label mb-0">Bring recipes from</h3>
      {/* Side by side, and stacked on a phone where two of these would be too
          narrow to read. */}
      <ul className="grid gap-cp-2 sm:grid-cols-2">
        {/* Paprika leads every list of recipe apps: it is the app most cooks
            come from (Amelia, 2026-12-01). */}
        <AppRow
          name="Paprika"
          status={paprikaStatus}
          icon={<PaprikaLogoIcon size={24} />}
          onOpen={() => open("paprika")}
        />
        {/* The cook's own recipes, from their other RecipePrinter projects:
            one more app to bring recipes from. Whenever they're signed in, on
            every page (Amelia, 2026-11-22). */}
        {yourRecipes && (
          <AppRow name="RecipePrinter" icon={<LogoMark size={24} rounded={6} />} onOpen={() => open("saved")} />
        )}
        <AppRow
          name="CookPilot"
          status={cookPilotStatus}
          icon={<CookPilotLogoIcon size={22} />}
          onOpen={() => open("cookpilot")}
        />
      </ul>
      {proMessage && (
        <p className="text-cp-caption text-ink-soft" role="status">
          {proMessage}
        </p>
      )}
      {proUpgradeDialog}
    </div>
  );
}

/** " · 120 recipes" once a library has been loaded this session, nothing
    before that — the row shouldn't fetch just to have a number to show. */

