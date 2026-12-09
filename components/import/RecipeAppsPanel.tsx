"use client";

import { PAPRIKA_EXPORT_GROUPS } from "@/lib/paprikaExportSteps";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useCookPilotAuth } from "@/components/CookPilotAuth";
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
import { Dialog } from "@/components/Dialog";
import type { QueueItem } from "@/types/recipe";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  CookPilotLogoIcon,
  ICON_SIZE,
  InfoIcon,
  PaprikaLogoIcon,
  SpinnerIcon,
  UploadIcon,
} from "@/components/icons";
import { track } from "@/lib/analytics";
import { AnchoredMenu } from "@/components/AnchoredMenu";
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

const COOKPILOT_SITE_URL = "https://cookpilotapp.com/";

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

type SourceId = "cookpilot" | "paprika" | "saved";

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
const OPEN_HTML_FOLDER = "Open HTML export folder";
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
// left off instead of making them re-enter it every time. Module-scoped for the
// same reason the libraries themselves are: the panel unmounts on every tab
// change.
let lastOpenSource: SourceId | null = null;

/**
 * One open button, split the way Print and Download are: the main half opens
 * the file, the arrow offers the other way in. Paprika's HTML export is a
 * folder, and a browser's file window can open files or folders but never
 * both, so the folder needs its own window; this keeps that one button
 * rather than two side by side (Amelia, 2026-12-08). Without `more` it's a
 * plain button.
 */
function SplitOpenButton({
  label,
  ariaLabel,
  icon,
  onOpen,
  more,
  busy = false,
  variant,
}: {
  label: string;
  ariaLabel?: string;
  icon?: ReactNode;
  onOpen: () => void;
  more?: { label: string; onSelect: () => void };
  busy?: boolean;
  variant: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const className = variant === "primary" ? "btn btn-primary" : "btn btn-secondary btn-compact";
  const main = (
    <button
      type="button"
      onClick={onOpen}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label={ariaLabel}
      className={className}
    >
      {busy ? <SpinnerIcon size={variant === "primary" ? ICON_SIZE.md : ICON_SIZE.sm} /> : icon}
      {label}
    </button>
  );
  if (!more) return main;
  return (
    <span className="recipe-print-split">
      {main}
      <button
        ref={anchorRef}
        type="button"
        className={className}
        disabled={busy}
        aria-label="More ways to open"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDownIcon size={variant === "primary" ? ICON_SIZE.md : ICON_SIZE.sm} />
      </button>
      {open && (
        <AnchoredMenu anchorRef={anchorRef} onClose={() => setOpen(false)} label="Ways to open" align="end">
          <button
            type="button"
            role="menuitem"
            className="cp-menu__item"
            onClick={() => {
              setOpen(false);
              more.onSelect();
            }}
          >
            {more.label}
          </button>
        </AnchoredMenu>
      )}
    </span>
  );
}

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

function IntegrationCard({
  name,
  description,
  status,
  note,
  icon,
  action,
  onOpen,
  moreAction,
  help,
  helpLabel,
  helpOpen = false,
  onToggleHelp,
  error,
  errorAction,
  busy = false,
}: {
  name: string;
  description: string;
  /** A short state worth knowing, as a chip. Omitted when there is nothing
      true to say: Paprika used to read "No file yet", which is not a state so
      much as the absence of one, and every visitor saw it forever. */
  status?: string;
  /** A passing state that is not worth a chip, like a check in flight. */
  note?: string;
  /** The product's own mark, at whatever size suits it. CookPilot's is a
      transparent glyph that wants room around it; Paprika's is a square app
      icon. Passing a node rather than a component is what lets each one arrive
      as it actually exists. */
  icon: ReactNode;
  /** What pressing the button does, in its own words. Deliberately not one
      shared verb: you sign into CookPilot and you open a file from Paprika,
      and "Connect" describes neither of those honestly. */
  action: string;
  onOpen: () => void;
  /** A second way in, under the action's arrow: Paprika's HTML export is a
      folder, which the file window can't pick. */
  moreAction?: { label: string; onSelect: () => void };
  /** An explainer folded into the card, opened by the ⓘ beside the action.
      Paprika's export steps used to live on the screen the button reached;
      there is no such screen any more, so they live here. */
  help?: ReactNode;
  helpLabel?: string;
  helpOpen?: boolean;
  onToggleHelp?: () => void;
  /** Shown under the action, where the thing that failed was started. */
  error?: string | null;
  /** The next step the error points to, as a button beside it. */
  errorAction?: { label: string; onSelect: () => void };
  /** Whether the action is mid-flight. */
  busy?: boolean;
}) {
  return (
    <li className="flex flex-col gap-cp-3 rounded-xl border border-line bg-card p-cp-3">
      {/* Mark, then the words, then the action: the order you read the card
          in, so the button arrives once you know what it will do. The card
          used to be one wide button with a chevron; the button is a real
          control of its own now, which is why nothing outside it is clickable
          — a button inside a button is not something a screen reader or a
          keyboard can make sense of. */}
      <span className="h-11 w-11 flex-shrink-0 overflow-hidden rounded-xl bg-page grid place-items-center text-ink">
        {icon}
      </span>

      <div className="min-w-0">
        {/* Chips take the shared `rounded-lg`, the radius every other chip in
            the product uses, rather than a pill. */}
        <div className="flex flex-wrap items-center gap-x-cp-2 gap-y-0.5">
          <span className="text-cp-body font-bold leading-snug">{name}</span>
          {status && (
            <span className="inline-flex items-center rounded-lg bg-[var(--cp-accent-soft)] px-2 py-0.5 text-cp-caption font-bold text-ink">
              {status}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-cp-caption text-ink-soft">{description}</p>
        {note && <p className="mt-0.5 text-cp-caption text-ink-soft">{note}</p>}
      </div>

      {/* `mt-auto` so the two buttons sit on one line when the descriptions
          wrap to different heights, which they do at most widths. */}
      <div className="mt-auto flex flex-col gap-cp-2">
        {/* On a phone the how-to sits ABOVE the action: you read how to get
            the file before you are asked to open it. Side by side (sm+) it
            moves to the RIGHT of the action, so the action keeps the same spot
            as the button on cards with no how-to. Wraps rather than squeezing
            when the card is narrow. */}
        <div className="flex flex-col items-start gap-cp-2 sm:flex-row sm:flex-wrap sm:items-center">
          {help && onToggleHelp && (
            /* The icon sits BESIDE the words, not instead of them. On its own
               an ⓘ is a guess; with the label it is a signpost, and the label
               on its own read as a second action equal to the button. */
            <button
              type="button"
              onClick={onToggleHelp}
              aria-haspopup="dialog"
              className="btn-ghost btn-compact sm:order-last"
            >
              <InfoIcon size={ICON_SIZE.md} />
              {helpLabel}
            </button>
          )}
          <SplitOpenButton
            label={action}
            onOpen={onOpen}
            busy={busy}
            // Opens with the product's name, and keeps the visible words inside
            // the accessible name so voice control can say what it reads.
            ariaLabel={`${action} from ${name}`}
            more={moreAction}
            variant="secondary"
          />
        </div>

        {error && <ErrorWithAction error={error} action={errorAction} />}
      </div>

      {/* Over the page, not a step on the way to it. These are instructions
          for something you do in ANOTHER app, so they should hand the page
          back exactly as they found it rather than navigating anywhere. */}
      {help && onToggleHelp && (
        <Dialog
          open={helpOpen}
          onClose={onToggleHelp}
          portal
          dismissOnBackdropClick
          labelledBy={`${name}-help-title`}
          className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center dialog-scrim p-cp-4"
          panelClassName="relative w-full max-w-md rounded-2xl border border-line bg-card p-cp-6 shadow-cp-lg"
        >
          <h2
            id={`${name}-help-title`}
            className="text-cp-dialog-title font-extrabold tracking-[-0.02em]"
          >
            {helpLabel}
          </h2>
          <div className="mt-cp-4">{help}</div>
          <button
            type="button"
            onClick={onToggleHelp}
            className="btn btn-secondary btn-compact mt-cp-5"
          >
            Got it
          </button>
        </Dialog>
      )}
    </li>
  );
}

/**
 * The Paprika page's way in: the export file is the action, so it gets the
 * whole box rather than one card among the apps. Drop it here or choose it;
 * the export steps fold open underneath for anyone who hasn't made one yet.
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
            : "Drop your .paprikarecipes file here, or choose it from your computer."}
        </p>
        <div className="mt-cp-1">
          <SplitOpenButton
            label="Open Paprika export"
            icon={<UploadIcon size={ICON_SIZE.md} />}
            onOpen={onChoose}
            busy={reading}
            more={onChooseFolder ? { label: OPEN_HTML_FOLDER, onSelect: onChooseFolder } : undefined}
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
  onLockedTap,
  primarySource,
}: {
  items: QueueItem[];
  onAddRecipes: (recipes: QueueItem[]) => number;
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
  /** Opens the Pro upgrade dialog — only ever called while `locked`. */
  onLockedTap?: () => void;
  /** Only this app, as a drop zone instead of the list of apps: for a page
      (or a cookbook started from one) that is about that app's export.
      CookPilot is not offered; the cook's own RecipePrinter recipes are a
      quiet link under the drop zone. */
  primarySource?: PrimaryImportSource;
}) {
  // /print's extras for the RecipePrinter tile (leave out the open project,
  // add straight into it). The tile itself needs only an account.
  const savedRecipes = useSavedRecipesSource();
  // A Paprika-only panel never reopens CookPilot because it was last open
  // elsewhere; it reopens the Paprika file only if one is still loaded.
  const [source, setSource] = useState<SourceId | null>(() =>
    primarySource
      ? lastOpenSource === "paprika" && cachedPaprikaLibrary()
        ? "paprika"
        : null
      : lastOpenSource,
  );
  // Paprika holds ONE library at a time, so there is nothing to choose between
  // on this screen: the button opens the system file dialog and the next
  // screen is the recipes in the file you picked. It used to take you to a
  // page whose only content was a second button saying the same thing.
  const paprikaInputRef = useRef<HTMLInputElement>(null);
  const paprikaFolderInputRef = useRef<HTMLInputElement>(null);
  const canPickFolder = useCanPickFolder();
  const [paprikaReading, setPaprikaReading] = useState(false);
  const [paprikaError, setPaprikaError] = useState<string | null>(null);
  // Set with the one-page error: the folder button goes beside it.
  const [paprikaOfferFolder, setPaprikaOfferFolder] = useState(false);
  // Which button opened the window, for lib/paprikaPickerLog.ts.
  const paprikaSurfaceRef = useRef<PaprikaPickerSurface>("card");
  const [helpOpen, setHelpOpen] = useState(false);

  // Skips the first run: the count arrives as 0 on mount, and reacting to that
  // would throw away the source `lastOpenSource` had just restored.
  const seenReselects = useRef(reselects);
  useEffect(() => {
    if (seenReselects.current === reselects) return;
    seenReselects.current = reselects;
    setSource(null);
    lastOpenSource = null;
  }, [reselects]);
  // Bumped when the open Paprika file changes, so the row below re-reads it.
  const [libraryNonce, setLibraryNonce] = useState(0);
  const { user, ready } = useCookPilotAuth();
  // /print hands in its own handler, tied to the print job it would resume. On
  // every other page "upgrade to Pro" opens the same dialog right here, rather
  // than sending the cook off to /account to find it.
  const { openProUpgrade, proUpgradeDialog, proMessage, proJustActivated } =
    useStandaloneProUpgrade("recipe_apps_upgrade");
  const onUpgradeTap = onLockedTap ?? openProUpgrade;

  // Fallback answer for `singleSelect`, used only when the caller didn't
  // supply one (see the prop's own doc comment) — see the hook's own doc for
  // why this can't just live here: this isn't the only direct renderer of
  // these sources any more.
  const selfCheckedSingleRecipeOnly = useSingleRecipeOnly();
  const effectiveSingleSelect = singleSelect ?? (selfCheckedSingleRecipeOnly && !proJustActivated);

  function open(next: SourceId | null) {
    lastOpenSource = next;
    setSource(next);
  }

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
  const cookPilotNote = ready ? undefined : "Checking your account…";
  // Signed in with nothing in CookPilot is where most RecipePrinter-first
  // accounts start. The picker would open on an empty list, so the card points
  // at the app instead.
  const cookPilotEmpty = Boolean(ready && user && cookPilotTotal === 0);
  // One short line (Amelia, 2026-11-22): the card's name and button carry the
  // rest, and that the account is shared is not news worth a sentence here.
  const cookPilotDescription = !user
    ? "Sign in to bring over your saved recipes."
    : cookPilotEmpty
      ? "Recipes you save in CookPilot show up here."
      : "Bring over your saved CookPilot recipes.";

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
      // Stays on the card. A file that will not read has nothing to show
      // on the next screen, and sending someone there to read the reason
      // puts the message a page away from the button that retries it.
      setPaprikaError(result.message);
      return;
    }
    setLibraryNonce((value) => value + 1);
    open("paprika");
  }

  if (source === "saved" && ready && user) {
    return (
      <div className="flex flex-col gap-cp-4">
        <button
          type="button"
          className="btn-ghost btn-compact self-start"
          onClick={() => open(null)}
        >
          <ChevronLeftIcon size={ICON_SIZE.sm} />
          {primarySource ? "Back" : "Recipe apps"}
        </button>
        <SavedRecipesSource
          uid={user.uid}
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

  if (source === "cookpilot" || source === "paprika") {
    return (
      <div className="flex flex-col gap-cp-4">
        <button
          type="button"
          className="btn-ghost btn-compact self-start"
          onClick={() => open(null)}
        >
          <ChevronLeftIcon size={ICON_SIZE.sm} />
          {primarySource ? "Back" : "Recipe apps"}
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
            // A replacement chosen from in here fails in here. The card is not
            // on screen to carry the message.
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

  if (primarySource === "paprika") {
    return (
      <div className="flex flex-col gap-cp-4">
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
        {/* The cook's own recipes stay a press away when signed in, but
            quietly: the export is what this page is for. */}
        {ready && user && (
          <button type="button" className="btn-ghost btn-compact self-start" onClick={() => open("saved")}>
            <LogoMark size={16} rounded={4} />
            Your RecipePrinter recipes
          </button>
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

  return (
    <div className="flex flex-col gap-cp-4">
      <h3 className="field-label mb-0">Bring recipes from</h3>
      {/* Side by side, and stacked on a phone where two of these would be too
          narrow to read. */}
      <ul className="grid gap-cp-2 sm:grid-cols-2">
        {/* Paprika leads every list of recipe apps: it is the app most cooks
            come from (Amelia, 2026-12-01). */}
        <IntegrationCard
          name="Paprika"
          description="Open your Paprika export here, then pick the recipes you want."
          status={paprikaStatus}
          // Inset in the 44px tile like CookPilot's, rather than filling it.
          // Smaller than CookPilot's 22 rather than equal to it: that mark is
          // an open glyph on nothing, this is a solid app icon, so matching
          // their box sizes would not have matched their weight.
          icon={<PaprikaLogoIcon size={26} />}
          // What the button says depends on whether there is a library open.
          // The file is cached between visits, so "Open file" was asking for
          // one that had already been given: picking again was the only route
          // back to recipes that were sitting there the whole time.
          action={paprikaLibrary ? "Choose recipes" : "Open file"}
          onOpen={paprikaLibrary ? () => open("paprika") : choosePaprikaFile("card")}
          moreAction={
            paprikaLibrary || !choosePaprikaFolder
              ? undefined
              : { label: OPEN_HTML_FOLDER, onSelect: choosePaprikaFolder("card") }
          }
          busy={paprikaReading}
          error={paprikaError}
          errorAction={paprikaErrorAction}
          helpLabel="How to export"
          helpOpen={helpOpen}
          onToggleHelp={() => setHelpOpen((value) => !value)}
          help={
            <PaprikaExportSteps />
          }
        />
        {/* The cook's own recipes, from their other RecipePrinter projects:
            one more app to bring recipes from. Whenever they're signed in, on
            every page (Amelia, 2026-11-22). */}
        {ready && user && (
          <IntegrationCard
            name="RecipePrinter"
            description="From your cookbooks and recipe cards."
            icon={<LogoMark size={26} rounded={7} />}
            action="Choose recipes"
            onOpen={() => open("saved")}
          />
        )}
        <IntegrationCard
          name="CookPilot"
          description={cookPilotDescription}
          status={cookPilotStatus}
          note={cookPilotNote}
          icon={<CookPilotLogoIcon size={22} />}
          // Pressing this while signed out lands on a sign-in screen, not a
          // recipe list (see CookPilotImportSource's `!user` branch) — the
          // button has to say so rather than promise the wrong next screen.
          action={!user ? "Sign in" : cookPilotEmpty ? "Get CookPilot" : "Choose recipes"}
          onOpen={
            cookPilotEmpty
              ? () => window.open(COOKPILOT_SITE_URL, "_blank", "noopener,noreferrer")
              : () => open("cookpilot")
          }
        />
      </ul>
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

/** " · 120 recipes" once a library has been loaded this session, nothing
    before that — the row shouldn't fetch just to have a number to show. */

