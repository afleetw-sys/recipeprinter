"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type DragEvent,
  type FormEvent,
  type MutableRefObject,
} from "react";
import { flushSync } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import { retryChunkLoad } from "@/lib/retryChunkLoad";
import type { ImportTab } from "@/types/recipe";
import type { QueueItem } from "@/types/recipe";
import { track, type ImportFailureCode } from "@/lib/analytics";
import { normalizeImportURL } from "@/lib/cookpilot";
import { warmImportMeter } from "@/lib/importMeter";
import { readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import { warmImportParsers } from "@/lib/wakeFunctions";
import { isPastedRecipeText, linkInCaption } from "@/lib/importUrl";
import { imageLabel, MAX_IMAGE_FILES, partitionImportFiles, validateImageFiles } from "@/lib/imageImport";
import { isPdf } from "@/lib/pdfImport";

/** The Image tab's submit, on every surface. Exported for the add dialog,
    whose own footer button stands in for this one. */
export const IMAGE_SUBMIT_LABEL = "Scan my photo";
export const PDF_SUBMIT_LABEL = "Scan my PDF";
import {
  AppsIcon,
  ArrowRightIcon,
  ICON_SIZE,
  ImageIcon,
  LinkIcon,
  MoreVerticalIcon,
  PaprikaLogoIcon,
  PlusIcon,
  SpinnerIcon,
  TextIcon,
  UploadIcon,
  XIcon,
} from "@/components/icons";
import { FrontDoorUpgradeHost } from "@/components/FrontDoorUpgrade";
import { ButtonToggle } from "@/components/ButtonToggle";
import type { LibraryCommitRef } from "@/components/import/RecipeSourceList";
import type { PrimaryImportSource } from "@/components/import/RecipeAppsPanel";
import type { RecipeAppsSourceId } from "@/lib/recipeAppsSource";
import { LogoMark } from "@/components/Logo";
import { useMenuDismiss } from "@/lib/useMenuDismiss";
import { readKeyboard } from "@/lib/keyboard";

/** The apps the "Works with…" line names, each linked to its guide on the
    homepage. Every one has its own page in lib/seoLandingPages. */
const SOURCE_GUIDES = [
  { name: "Instagram", href: "/print-instagram-recipes" },
  { name: "TikTok", href: "/print-tiktok-recipes" },
  { name: "Pinterest", href: "/print-pinterest-recipes" },
  { name: "Facebook", href: "/print-facebook-recipes" },
  { name: "YouTube", href: "/print-youtube-recipes" },
] as const;

// Compact import switch: a link and the recipe apps are first-class;
// lower-frequency sources live behind an overflow menu so the workspace rail
// stays quiet.

const MODES: {
  id: ImportTab;
  label: string;
  hint: string;
  icon: ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: "url", label: "Link", hint: "Import a recipe from a link", icon: LinkIcon },
  { id: "apps", label: "Apps", hint: "Import recipes from a recipe app", icon: AppsIcon },
  { id: "image", label: "Photo", hint: "Read a recipe from a photo, screenshot or PDF", icon: ImageIcon },
  // "Text", not "Paste Text": every other option in this row names the thing
  // you have, and one verb among three nouns read as the odd one out.
  { id: "text", label: "Text", hint: "Paste recipe text to import", icon: TextIcon },
];

const PRIMARY_MODES = MODES.filter((mode) => mode.id === "url" || mode.id === "apps");
const OVERFLOW_MODES = MODES.filter((mode) => mode.id === "image" || mode.id === "text");

/** Room left above and below the revealed controls: clear of the sticky site
    header at the top, and a breath off the keyboard at the bottom. */
const REVEAL_TOP_GAP = 72;
const REVEAL_BOTTOM_GAP = 16;
/** How long after the keyboard is up the page still follows it, and the most
    it waits for a keyboard at all. */
const REVEAL_SETTLE = 600;
const REVEAL_WATCH_MAX = 5_000;

/**
 * Scrolls `target` (a tab's submit button) up into the part of the screen you
 * can see, without pushing `anchor` (its field) off the top, and only when it
 * is not already showing.
 *
 * Measured against the visual viewport, not the window: Safari lays the
 * keyboard over the page, so a button can be inside the window and still be
 * under the keyboard. Focusing a field brings the keyboard up a moment later,
 * so it measures again each time the visible area changes until the keyboard
 * has settled.
 *
 * "A moment" is the phone's, not ours. This used to watch for one second, and
 * the keyboard took 1.1s on the Pixel emulator's Chrome, so a cook pressing the
 * Link tab on a slow phone (a Galaxy A13 replay, 2026-12-08) got the box left
 * under the keyboard. Chrome only scrolls a field into view itself when it was
 * tapped; this one was focused for them. So it watches for as long as the
 * field has the cursor, until shortly after the keyboard is up, and never past
 * `REVEAL_WATCH_MAX`, so a toolbar sliding later can't pull the page back.
 */
function revealAction(target: HTMLElement | null, anchor: HTMLElement | null) {
  if (!target) return;
  const reveal = () => {
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const targetBox = target.getBoundingClientRect();
    const anchorTop = (anchor ?? target).getBoundingClientRect().top;
    const below = targetBox.bottom + REVEAL_BOTTOM_GAP - bottom;
    const above = top + REVEAL_TOP_GAP - Math.min(anchorTop, targetBox.top);
    if (below > 0) {
      // Never so far that the field slides under the header.
      const room = Math.max(0, anchorTop - (top + REVEAL_TOP_GAP));
      window.scrollBy({ top: Math.min(below, room), behavior: "smooth" });
    } else if (above > 0) {
      window.scrollBy({ top: -above, behavior: "smooth" });
    }
  };
  reveal();
  const viewport = window.visualViewport;
  if (!viewport) return;
  const field = anchor ?? target;
  let settled = 0;
  const onResize = () => {
    reveal();
    // The keyboard slides in over a few frames; give it a moment to finish.
    if (readKeyboard().open) {
      window.clearTimeout(settled);
      settled = window.setTimeout(stop, REVEAL_SETTLE);
    }
  };
  const stop = () => {
    viewport.removeEventListener("resize", onResize);
    field.removeEventListener("blur", stop);
    window.clearTimeout(settled);
    window.clearTimeout(cap);
  };
  viewport.addEventListener("resize", onResize);
  field.addEventListener("blur", stop);
  const cap = window.setTimeout(stop, REVEAL_WATCH_MAX);
}

/** What a surface that owns the submit button can do with this panel. */
export type ImportCommitRef = MutableRefObject<{
  /** Submits whatever is in the form, or ticked in the open library. */
  commit: () => boolean | Promise<boolean>;
  /** Recipes ticked in the open library and not added yet. */
  ticked: () => number;
} | null>;

const loadRecipeApps = () => retryChunkLoad(() => import("@/components/import/RecipeAppsPanel"));

const RecipeAppsPanel = dynamic(() => loadRecipeApps().then((mod) => mod.RecipeAppsPanel), {
  ssr: false,
  loading: () => (
    <div className="h-40 grid place-items-center text-ink-soft rounded-2xl border border-dashed border-line-strong">
      <span className="inline-flex items-center gap-2">
        <SpinnerIcon size={ICON_SIZE.lg} />
        Opening your recipe apps…
      </span>
    </div>
  ),
});

export function ImportPanel({
  items,
  workspace = false,
  homeSpacing = false,
  mostSites = false,
  initialMode = "url",
  submitLabel = "Add",
  submitBusy = false,
  hideSubmit = false,
  showAllModes = false,
  modes,
  fieldCopy,
  onModeChange,
  onPdfAttachedChange,
  onLibraryError,
  autoFocusUrl = true,
  submitVariant = "primary",
  onAddUrl,
  onAddImageFiles,
  onAddText,
  onAddReadyRecipes,
  commitRef,
  onSubmitted,
  libraryLocked = false,
  librarySingleSelect,
  bookRoom = null,
  onStartEmpty,
  onLibraryLockedTap,
  primarySource,
}: {
  items: QueueItem[];
  workspace?: boolean;
  /** The home page's spacing and control sizes without its front-door
      behaviour: the cookbook welcome shows the same importer and must match
      it to the pixel (Amelia, 2026-12-16). */
  homeSpacing?: boolean;
  /** The landing pages' link box says "most recipe sites": a page about
      one way in is read as a promise, and some sites refuse every reader.
      The homepage keeps its open-ended line. */
  mostSites?: boolean;
  initialMode?: ImportTab;
  submitLabel?: string;
  /** Restricts which sources the toggle offers — the workspace rail and the
      Add-recipe dialog both want every source, so they leave this unset and
      get all four, and so does every SEO page (someone who lands on the
      link page holding a recipe to type out needs the Text tab too).
      `initialMode` must be one of these. A single entry drops the toggle
      row entirely: one source is a field, not a choice. */
  modes?: ImportTab[];
  /** One source's field, named by the page it sits on. A page about one
      source can say "Pinterest link" where the generic panel says "Recipe
      link", which tells someone holding a Pinterest URL that this box is for
      it. Applies only while that source is showing. */
  fieldCopy?: { mode: ImportTab; label?: string; placeholder?: string; uploadTitle?: string };
  /** The submit is busy taking you somewhere, so say so on the button.
      Owned by the surface, not by this panel: the panel's own work ends the
      moment it validates (see `handleSubmit`), and what takes the time happens
      after that, where the recipes are going. */
  submitBusy?: boolean;
  /** Drop the panel's own submit button: the surface around it owns the action
      (the add dialog puts one Add at the bottom instead of two buttons). */
  hideSubmit?: boolean;
  /** The recipe-app tab's refusal ("Tick the recipes you want to add."), for
      the surface that owns the button to show beside it. Given, the panel
      doesn't show it itself: under a library it sat at the foot of the whole
      list, out of sight of anyone scrolled up it (2026-12-06). */
  onLibraryError?: (message: string | null) => void;
  /** Show every source, whatever is already in the queue. The overflow exists to
      keep the workspace rail quiet; a dialog whose only job is adding has no
      rail to keep quiet. */
  showAllModes?: boolean;
  /** Which source is showing. The add dialog sizes itself to it: a paste box
      wants far more room than a URL field. */
  onModeChange?: (mode: ImportTab) => void;
  /** Whether the photo box holds a PDF, so a parent's own button can say "Read my PDF". */
  onPdfAttachedChange?: (attached: boolean) => void;
  /** Autofocus the URL input on mount. Off on SEO capture blocks, where the panel
      can sit below the fold and stealing focus would scroll the page on load. */
  autoFocusUrl?: boolean;
  /** The Add button's weight. Secondary where the panel isn't the screen's
      main action (the cookbook welcome, whose own button finishes it). */
  submitVariant?: "primary" | "secondary";
  onAddUrl: (url: string) => void;
  onAddImageFiles: (files: File[], label: string) => void;
  onAddText: (text: string) => void;
  onAddReadyRecipes: (recipes: QueueItem[]) => number | Promise<number>;
  /** Filled in by this panel with a function that submits whatever is in the
      form, so a parent's own "done" button can finish the job. On the Recipe
      apps tab that is the library's ticked recipes, which take a moment to
      read, so the answer can arrive as a promise. */
  commitRef?: ImportCommitRef;
  /** The form's own submit (Enter in a field) handed its entry off. A surface
      that closes on its own Add should close on this too, or Enter adds the
      recipe and leaves the dialog sitting there as if nothing happened. */
  onSubmitted?: () => void;
  /** This account already has the one recipe a free, non-cookbook plan can
      print (see `RecipeSourceList`'s own `locked` doc) — passed straight
      through to the "Recipe apps" tab's library pickers. */
  libraryLocked?: boolean;
  /** Free, non-cookbook, and the project is still empty — the library
      pickers cap selection to one instead of letting it pile up. Leave unset
      to let `RecipeAppsPanel` work it out itself from CookPilot auth state
      (what the homepage front door does — see its own doc comment there);
      pass a real boolean when the caller already knows its own entitlement
      precisely, which always wins. */
  librarySingleSelect?: boolean;
  /** How many more recipes an unbought cookbook's free preview can take
      (lib/cookbookFreeSize), or null when nothing caps it. A Paprika library
      bigger than that says so before anything is ticked. */
  bookRoom?: number | null;
  /** Start with nothing. When given, submitting an EMPTY form (or the library
      picker with nothing selected) calls this instead of asking for input —
      the Cookbook tab uses it so a book can begin with no recipes. Something
      typed that is not usable is still an error. */
  onStartEmpty?: () => void;
  /** Opens the Pro upgrade dialog — only ever called while `libraryLocked`. */
  onLibraryLockedTap?: () => void;
  /**
   * One app's export is THE way in here (the Paprika page, and a cookbook
   * started from the Paprika cookbook page). Recipe apps shows only that
   * app, as a drop zone, and the other sources drop from a tab row to a quiet
   * line of text buttons under it. Pass `initialMode="apps"` with it.
   */
  primarySource?: PrimaryImportSource;
}) {
  // Wake the free-import meter and the parsers now, so they have started by
  // the time the cook presses Add (see lib/wakeFunctions). Touching the panel
  // wakes them again if it has been a while.
  const warmImportBackend = useCallback(() => {
    warmImportMeter();
    warmImportParsers();
  }, []);
  useEffect(warmImportBackend, [warmImportBackend]);

  // The recipe-app sources and the import itself need CookPilot's Firebase,
  // Auth and App Check code, which is large and starts reCAPTCHA. It stays out
  // of the page bundle and is fetched as a head start: on idle for a browser
  // that has been signed in (it will want its account anyway), and otherwise on
  // the first press, key, paste or drop in this panel. Most visitors to a
  // landing page never touch the box, and loading it for them on idle was the
  // heaviest script those pages ran. Not on focus: the link field focuses
  // itself on load. Leaving the page mid-download fails the head start, and the
  // tab or the import loads the code again, so a failure is dropped.
  const recipeAppsWarm = useRef(false);
  const prewarmRecipeApps = useCallback(() => {
    if (recipeAppsWarm.current) return;
    recipeAppsWarm.current = true;
    loadRecipeApps()
      .then((mod) => mod.prewarmCookPilotImport())
      .catch(() => {
        recipeAppsWarm.current = false;
      });
  }, []);
  const onPanelIntent = useCallback(() => {
    warmImportBackend();
    prewarmRecipeApps();
  }, [warmImportBackend, prewarmRecipeApps]);
  useEffect(() => {
    if (!readCookPilotWasSignedIn()) return;
    if ("requestIdleCallback" in window) {
      const idleId = window.requestIdleCallback(prewarmRecipeApps, { timeout: 1_500 });
      return () => window.cancelIdleCallback(idleId);
    }
    const timer = globalThis.setTimeout(prewarmRecipeApps, 500);
    return () => globalThis.clearTimeout(timer);
  }, [prewarmRecipeApps]);

  const [mode, setMode] = useState<ImportTab>(initialMode);
  const copy = fieldCopy?.mode === mode ? fieldCopy : undefined;
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  // Thumbnails of the attached photos, so the box shows what was chosen and
  // not just a file name. A photo the browser cannot draw (HEIC outside
  // Safari) shows its name instead.
  const [imagePreviews, setImagePreviews] = useState<{ url: string; name: string; failed?: boolean }[]>([]);
  useEffect(() => {
    const next = imageFiles.map((file) => ({ url: URL.createObjectURL(file), name: file.name }));
    setImagePreviews(next);
    return () => next.forEach((preview) => URL.revokeObjectURL(preview.url));
  }, [imageFiles]);

  const [error, setError] = useState<string | null>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const overflowRef = useRef<HTMLDivElement | null>(null);
  const urlRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  // Whichever submit is showing: the link row has its own, every other tab
  // shares the one under the form, and only one is ever rendered.
  const submitRef = useRef<HTMLButtonElement | null>(null);

  // The fields are in the server-rendered HTML, so on a slow phone someone can
  // paste before React has taken the page over, and React 18 does not replay
  // that typing. State starts empty, so the next render wiped the link (or Enter
  // submitted an empty box and asked them to paste what they just pasted).
  // Whatever the browser already holds at mount is what they typed: adopt it.
  // Runs before any later render could reset the fields to the empty state.
  useEffect(() => {
    const typedUrl = urlRef.current?.value;
    if (typedUrl) setUrl(typedUrl);
    const typedText = textRef.current?.value;
    if (typedText) setText(typedText);
  }, []);

  // Focused from an effect on the next frame rather than by the `autoFocus`
  // attribute, which the Add-recipe dialog was quietly winning: `useModalFocus`
  // takes the first focusable element in the dialog on mount, child effects run
  // before their parent's, and this panel is the child — so the browser focused
  // the field and the trap immediately moved to the close button. A frame later
  // is after every mount effect, including the trap's.
  //
  // `preventScroll` because the same panel appears in an SEO capture block that
  // can sit below the fold; that one passes `autoFocusUrl={false}`, but focus
  // should not be able to scroll a page on load even if that changes.
  useEffect(() => {
    if (!autoFocusUrl || mode !== "url") return;
    const frame = requestAnimationFrame(() => {
      urlRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
    // Mount only: re-focusing whenever the mode changed would steal the cursor
    // back from someone who had just moved to another field.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Unfiltered by default (every existing caller), so this changes nothing
  // for the workspace rail or the Add-recipe dialog.
  const enabledModes = modes ? MODES.filter((option) => modes.includes(option.id)) : MODES;
  const enabledPrimary = modes ? PRIMARY_MODES.filter((option) => modes.includes(option.id)) : PRIMARY_MODES;
  const enabledOverflow = modes ? OVERFLOW_MODES.filter((option) => modes.includes(option.id)) : OVERFLOW_MODES;
  const overflowActive = enabledOverflow.some((option) => option.id === mode);
  // While the print list is empty, surface every import option so people learn
  // what's available; once a recipe is added, tuck the extras into the overflow.
  // Inside the add dialog that rule inverts — see `showAllModes`.
  const expanded = showAllModes || items.length === 0;

  /**
   * Does pressing submit go somewhere, or add to what is already on screen?
   *
   * On the front door it navigates: the recipe is finished on the print page,
   * so the button is a door and wears an arrow, TRAILING — an arrow points at
   * where it is taking you, and one sitting to the left of its own label points
   * back at the page you are on. Everywhere else it adds to the project you are
   * already looking at, and wears a leading plus, because a plus is a thing
   * being put in front of a name rather than a direction. Same order the SEO
   * capture blocks have always used for the same button.
   *
   * The `workspace` flag marks the front door: it is the only surface that has
   * ever set it.
   */
  /**
   * The arrow becomes a spinner while the door is opening.
   *
   * Only the arrow: the label stays put, because the button has not changed
   * what it is going to do and a word swapping under the cursor reads as a
   * different button rather than as the same one working. The spinner sits in
   * the arrow's own slot, so nothing moves.
   */
  // The Image tab's button always says what it does, on every surface (a
  // cookbook's "Start a cookbook" included), and does not change with the
  // number of photos.
  const pdfAttached = imageFiles.some(isPdf);
  useEffect(() => {
    onPdfAttachedChange?.(pdfAttached);
  }, [onPdfAttachedChange, pdfAttached]);
  const faceLabel = mode === "image" ? (pdfAttached ? PDF_SUBMIT_LABEL : IMAGE_SUBMIT_LABEL) : submitLabel;
  const submitFace = workspace ? (
    <>
      {faceLabel}
      {submitBusy ? (
        <SpinnerIcon size={ICON_SIZE.md} />
      ) : (
        <ArrowRightIcon size={ICON_SIZE.md} />
      )}
    </>
  ) : (
    <>
      {submitBusy ? <SpinnerIcon size={ICON_SIZE.md} /> : <PlusIcon size={ICON_SIZE.md} />}
      {faceLabel}
    </>
  );

  const closeOverflow = useCallback(() => setOverflowOpen(false), []);
  useMenuDismiss(overflowRef, closeOverflow, { enabled: overflowOpen });

  // Pressing the tab you are already on means "take me back to the top of
  // this", which for Recipe apps is the list of sources rather than whichever
  // library you had open. Counting the presses rather than flipping a flag, so
  // a second press works as well as the first.
  const [reselects, setReselects] = useState(0);
  // A Paprika-led panel's other-ways row (below): what the apps panel shows,
  // whether the cook has RecipePrinter recipes, and a press asking for them.
  const [appsView, setAppsView] = useState<{ source: RecipeAppsSourceId | null; yourRecipes: boolean }>({ source: null, yourRecipes: false });
  const [wantSaved, setWantSaved] = useState(false);
  const onAppsViewChange = useCallback((view: { source: RecipeAppsSourceId | null; yourRecipes: boolean }) => {
    setAppsView((current) => (current.source === view.source && current.yourRecipes === view.yourRecipes ? current : view));
    if (view.source === "saved") setWantSaved(false);
  }, []);

  // On the other tabs a second press is read the same way people were reading
  // it: as asking for the thing the tab is for. A phone replay (2026-12-04)
  // showed someone pressing the Link tab they were already on ten times and the
  // Photo tab twice, expecting each press to do something. So pressing Link or
  // Text again puts the cursor in the box, and Photo opens the photo picker,
  // and each also scrolls the tab's own button into view if it is off screen
  // or under the keyboard, because that button is the next step.
  //
  // Photo opens the picker on the FIRST press too, on a touch screen: a tile
  // marked Photo reads as "pick a photo", and the box it would otherwise
  // reveal is only a second place to press for the same picker. Not with a
  // mouse, where the box is also where photos are dropped and a file dialog
  // jumping open would be in the way.
  function chooseMode(nextMode: ImportTab) {
    const reselected = nextMode === mode;
    if (reselected) setReselects((count) => count + 1);
    const canAddPhoto = imageFiles.length < MAX_IMAGE_FILES && !pdfAttached;
    const touch = window.matchMedia?.("(pointer: coarse)").matches === true;
    const openPicker = nextMode === "image" && canAddPhoto && (reselected || touch);
    // The picker is the box's own file input, which only exists once the
    // Photo tab has rendered, and it has to be opened inside this press for
    // the browser to allow it. So render now, then open it.
    if (openPicker && !reselected) flushSync(() => setMode(nextMode));
    else setMode(nextMode);
    onModeChange?.(nextMode);
    setOverflowOpen(false);
    resetError();
    if (reselected) {
      const field = nextMode === "url" ? urlRef.current : nextMode === "text" ? textRef.current : null;
      field?.focus({ preventScroll: true });
      if (nextMode !== "apps") revealAction(submitRef.current ?? field, field ?? submitRef.current);
    }
    if (openPicker) photoInputRef.current?.click();
  }

  function resetError() {
    if (error) setError(null);
  }

  /**
   * `e` is optional so this can be called imperatively — see `commitRef`.
   *
   * Returns whether the entry was handed off. `false` means the form rejected
   * it and is now showing why, which is the signal a surface that closes on
   * submit needs: the add dialog used to close on top of every one of these
   * messages, so a photo it would not accept looked exactly like one it had.
   *
   * Nothing here waits on the import itself. Every source hands off the moment
   * it validates and reports what happens next where the recipes are — a photo
   * is read by the queue now (see `addImageFiles`), not here.
   */
  function handleSubmit(e?: FormEvent): boolean {
    e?.preventDefault();
    setError(null);

    if (mode === "url") {
      // A link pasted with the words round it ("RECIPE HERE: https://…") is
      // that link. See `linkInCaption`.
      const trimmed = linkInCaption(url) ?? url.trim();
      if (!trimmed) return onStartEmpty ? startEmpty(onStartEmpty) : fail("Paste a recipe link first.");
      // A whole recipe pasted into the link box. The normalizer below would
      // squeeze it into one "hostname" and send it to the URL parser; it is
      // text, so it goes where text goes. See `isPastedRecipeText`.
      if (isPastedRecipeText(trimmed)) {
        if (trimmed.length < 20) return fail("That doesn't look like a link. Copy it again and paste it here.");
        onAddText(trimmed);
        setUrl("");
        return true;
      }
      try {
        // Validate through the same normalizer the queue and parser use, so the
        // client gate can't reject a URL the pipeline would happily import (it
        // was stricter here — case-sensitive scheme check, no whitespace strip).
        new URL(normalizeImportURL(trimmed));
      } catch {
        return fail("That doesn't look like a link. Copy it again and paste it here.");
      }
      onAddUrl(trimmed);
      setUrl("");
      return true;
    }

    if (mode === "image") {
      // These turn photos away before a queue item exists, so unlike every
      // other image failure the queue never gets to report them. Emit the
      // started+failed pair ourselves so they don't vanish from the funnel
      // (this is where "Choose at least one photo" was hiding).
      // No empty start from here: a button that says "Scan my photo" asks for
      // one. A cookbook can still start empty from its other tabs and its own
      // start-empty link.
      if (imageFiles.length === 0) {
        trackImageFailure("no_files", "no usable photo selected");
        return fail("Please add an image to start.");
      }
      const validationError = validateImageFiles(imageFiles);
      if (validationError) {
        trackImageFailure(validationError.category, validationError.message);
        return fail(validationError.message);
      }
      onAddImageFiles(imageFiles, imageLabel(imageFiles));
      setImageFiles([]);
      return true;
    }

    const trimmed = text.trim();
    if (!trimmed && onStartEmpty) return startEmpty(onStartEmpty);
    if (!trimmed) return fail("Paste a recipe first.");
    if (trimmed.length < 20) return fail("Paste a bit more recipe text first.");
    onAddText(trimmed);
    setText("");
    return true;
  }

  function startEmpty(go: () => void): true {
    go();
    return true;
  }

  /** Shows why the entry was refused, and reports it as not handed off. */
  function fail(message: string): false {
    setError(message);
    return false;
  }

  function trackImageFailure(category: ImportFailureCode, reason: string) {
    track("recipe_import_started", { source: "image" });
    track("recipe_import_failed", { source: "image", category, reason });
  }

  // Shared by the file picker and drag-and-drop: never silently swallow a
  // selection. If the files aren't images, or the images don't validate, say so
  // rather than leaving the dropzone looking untouched. (Selection-time
  // problems aren't tracked — an import attempt only counts once the user hits
  // Add, which handleSubmit reports.)
  /**
   * Photos chosen or dropped ADD to the ones already attached. A recipe that
   * runs over two pages is photographed twice, and replacing the first page
   * with the second (what a second pick used to do) quietly lost half the
   * recipe. The box never invites more than one, it just doesn't refuse them;
   * each thumbnail has its own remove. A pick that would break the limits is
   * turned away without touching what is already attached.
   */
  function selectImageFiles(list: FileList | null) {
    const { images, rejected } = partitionImportFiles(list);
    if (images.length === 0) {
      if (rejected > 0) setError("Those files aren't photos we can read. Choose JPG or PNG images, or a PDF.");
      return;
    }
    const next = [...imageFiles, ...images];
    const validationError = validateImageFiles(next);
    if (validationError) {
      setError(validationError.message);
      return;
    }
    setImageFiles(next);
    resetError();
  }

  function removeImageFile(index: number) {
    setImageFiles((current) => current.filter((_, i) => i !== index));
    resetError();
  }

  /**
   * Lets a parent's own button (the add dialog's Add) commit the form through
   * the same code path the panel's submit uses, validation and all.
   *
   * Returns whether the parent may now close. An empty form is refused like any
   * other entry, with the reason on screen, on every source: an empty link box,
   * paste box or recipe-app pick used to close the dialog as though something
   * had gone in (2026-11-29). The dialog's X is the way to leave with nothing.
   */
  const appsCommitRef: LibraryCommitRef = useRef(null);
  const libraryError = mode === "apps" ? error : null;
  useEffect(() => {
    onLibraryError?.(libraryError);
  }, [libraryError, onLibraryError]);
  useEffect(() => {
    if (!commitRef) return;
    commitRef.current = {
      // Read when asked: a tick re-renders the library, not this panel.
      ticked: () => appsCommitRef.current?.ticked ?? 0,
      commit: () => {
        // Recipe apps: Add adds whatever is ticked in the open library.
        if (mode === "apps") {
          const library = appsCommitRef.current;
          if (!library) return fail("Choose a recipe app first.");
          setError(null);
          return library.commit().then((result) =>
            result === "nothing" ? fail("Tick the recipes you want to add.") : result,
          );
        }
        return handleSubmit();
      },
    };
    return () => {
      commitRef.current = null;
    };
  });

  function onDrop(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) selectImageFiles(e.dataTransfer.files);
  }

  return (
    <section
      // `-mx-3 p-3` below `lg`: the card grows outward by exactly the padding
      // it gains, so it gets breathing room inside its border while its
      // fields, labels and buttons stay on the same left edge as the headline
      // above them and the photographs below. Written here rather than in
      // globals.css because the padding utility on this element would win.
      className={`rp-import-panel panel -mx-3 p-3 lg:mx-0 lg:p-cp-6 animate-fade-up ${
        workspace || homeSpacing ? "rp-import-panel--workspace" : ""
      } ${mode === "apps" ? "rp-import-panel--apps" : ""}`}
      // The visible "Add a recipe" heading is gone: the mode buttons, the
      // field and its own button say what the panel is for, and on a front
      // door whose headline is already the pitch it was a third thing to read
      // before anything could be done. It stays as the panel's accessible
      // name, which a heading was the only thing providing.
      aria-label={workspace ? "Add a recipe" : "Import recipes"}
      onFocusCapture={warmImportBackend}
      onPointerDownCapture={onPanelIntent}
      onKeyDownCapture={onPanelIntent}
      onPasteCapture={onPanelIntent}
      onDropCapture={onPanelIntent}
    >
      {/* Mode toggle — one enabled source is a field, not a choice, so there
          is nothing to pick between and the row is skipped entirely. */}
      {enabledModes.length > 1 && !primarySource && (
        <div className="mode-toggle-shell">
          <ButtonToggle
            className={`mode-toggle ${expanded ? "mode-toggle--expanded" : ""}`}
            label="Import source"
            options={expanded ? enabledModes : enabledPrimary}
            value={mode}
            onChange={chooseMode}
          >
            {!expanded && enabledOverflow.length > 0 && (
              <div ref={overflowRef} className="mode-toggle-overflow">
                {/* Wears the option's own class so it sits in the row as a
                    sibling, but it opens a menu rather than choosing a mode, so
                    it is not one of the toggle's options. */}
                <button
                  type="button"
                  aria-label="More import options"
                  aria-haspopup="menu"
                  aria-expanded={overflowOpen}
                  className={`btn-toggle__option btn-toggle__option--icon ${
                    overflowActive ? "is-active" : ""
                  }`}
                  onClick={() => setOverflowOpen((open) => !open)}
                >
                  <MoreVerticalIcon size={18} />
                </button>

                {overflowOpen && (
                  <div className="cp-menu mode-toggle-menu" role="menu" aria-label="More import options">
                    {enabledOverflow.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={mode === id}
                        className={`cp-menu__item ${mode === id ? "is-active" : ""}`}
                        onClick={() => chooseMode(id)}
                      >
                        <Icon size={18} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </ButtonToggle>
        </div>
      )}

      {mode === "apps" ? (
        <div className={workspace || homeSpacing ? "mt-cp-5" : "mt-cp-4"}>
          <RecipeAppsPanel
            items={items}
            onAddRecipes={onAddReadyRecipes}
            /* The library pickers commit through a button of their own, so it
               says what every other source's submit says. Four import types
               that all end in the same words read as one panel with four ways
               in; four different verbs read as four different tools. */
            commitLabel={submitLabel}
            commitLeavesPage={workspace}
            reselects={reselects}
            locked={libraryLocked}
            singleSelect={librarySingleSelect}
            bookRoom={bookRoom}
            onCommitEmpty={onStartEmpty}
            /* With the submit hidden, the parent's own button finishes the
               job, so it commits the library's selection too and the library
               drops its own Add. */
            commitRef={hideSubmit && commitRef ? appsCommitRef : undefined}
            onLockedTap={onLibraryLockedTap}
            primarySource={primarySource}
            openSaved={wantSaved}
            onViewChange={primarySource ? onAppsViewChange : undefined}
          />
          {error && !onLibraryError && <p className="field-error mt-cp-3" role="alert">{error}</p>}
        </div>
      ) : (
      <form
        className={`flex flex-col ${workspace || homeSpacing ? "gap-cp-5 mt-cp-5" : "gap-cp-4 mt-cp-4"}`}
        onSubmit={(e) => {
          if (handleSubmit(e)) onSubmitted?.();
        }}
      >
        {mode === "url" && (
          <div className="flex flex-col">
            <label className="field-label" htmlFor="rp-url">
              {copy?.label ?? "Recipe link"}
            </label>
            {/* The button is shorter than the field, so it centers against it
                rather than sitting top-aligned.
                The line under the field is INSIDE this row and ordered last at
                `lg`. Stacked on a phone the row is the reading order, so a
                sibling after it landed under the BUTTON, a caption about the
                field sitting two controls away from it. Wrapping it to its own
                full-width line at `lg` puts it back under the field there, and
                because `align-items` centres within a flex LINE rather than
                the container, the button still centres against the field alone
                and does not drift when an error appears. */}
            <div className="flex flex-col gap-cp-2 lg:flex-row lg:flex-wrap lg:items-center lg:gap-cp-2">
              <input
                id="rp-url"
                /* `text`, not `url`. The browser's own `type="url"` check
                   demands a scheme, so it refused `allrecipes.com/…` and a link
                   that wrapped across lines on its way through a message — the
                   exact two inputs `normalizeImportURL` was written to repair,
                   and which `handleSubmit` below is careful not to reject. A
                   native gate in front of it made that care unreachable. */
                type="text"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck={false}
                className="field w-full lg:flex-1 lg:min-w-0"
                placeholder={copy?.placeholder ?? "Paste a recipe link"}
                ref={urlRef}
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  resetError();
                }}
              />
              {error ? (
                <p className="field-error lg:order-last lg:w-full" role="alert">
                  {error}
                </p>
              ) : (
              /* Where the platform list lives, and deliberately not in the
                 placeholder. A placeholder is gone the moment anyone types, and
                 at 327px on a phone this one was cut off at "TikTok, Pint" —
                 losing "any recipe site", which is the half that answers the
                 question a list provokes. Here it wraps, and it stays.

                 The social names are worth saying because nobody assumes a
                 printer can read them. These five are the complete set the
                 product claims — one landing page each, with its own how-to
                 (lib/seoLandingPages) — and there is no sixth to leave out.
                 Nothing here is platform-specific in the code: a link goes
                 through the generic extractor in app/api/parse and then
                 CookPilot's parser, so the list is a promise we have decided to
                 make rather than a set of branches. It ends on the open case
                 rather than a brand, so a closed list never becomes the answer
                 to "is mine supported?". */
                <p className="text-cp-caption text-ink-soft lg:order-last lg:w-full">
                  {/* Linked on the homepage only (`workspace`), where they
                      point Google and a curious visitor at each app's guide.
                      On those guides the same line would link a page to
                      itself and its siblings, inside the box people paste into.
                      They read as plain text, no underline, so the line stays
                      a quiet hint; a keyboard focus still underlines one. */}
                  {workspace ? (
                    <>
                      Works with{" "}
                      {SOURCE_GUIDES.map(({ name, href }) => (
                        <Fragment key={href}>
                          <Link href={href} className="text-current underline-offset-2 focus-visible:underline">
                            {name}
                          </Link>
                          {", "}
                        </Fragment>
                      ))}
                      {mostSites ? "and most recipe sites." : "and any recipe site."}
                    </>
                  ) : (
                    `Works with Instagram, TikTok, Pinterest, Facebook, YouTube, and ${mostSites ? "most recipe sites" : "any recipe site"}.`
                  )}
                </p>
              )}
              {!hideSubmit && (
                <button
                  ref={submitRef}
                  type="submit"
                  aria-busy={submitBusy || undefined}
                  className={`btn ${submitVariant === "secondary" ? "btn-secondary" : "btn-primary"} rp-import-submit mt-cp-2 w-full lg:mt-0 lg:w-auto lg:shrink-0`}
                >
                  {submitFace}
                </button>
              )}
            </div>
          </div>
        )}

        {mode === "image" && (
          <div>
            <label className="field-label">{copy?.label ?? "Recipe photos or PDF"}</label>
            {/* One box to start. Once a photo is attached the box shrinks into
                a small tile beside it (an animated width, see `.dropzone`), so
                another page can be added without the screen asking for one.
                Dropping works anywhere on the row. */}
            <div
              className={`dropzone-row ${imageFiles.length > 0 ? "is-attached" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={(e) => {
                if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
                setDragging(false);
              }}
              onDrop={onDrop}
            >
              {imagePreviews.map((preview, index) => (
                <span key={preview.url} className="dropzone__preview-wrap">
                  {preview.failed ? (
                    <span className="dropzone__preview dropzone__preview--name">{preview.name}</span>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className="dropzone__preview"
                      src={preview.url}
                      alt={preview.name}
                      onError={() =>
                        setImagePreviews((current) =>
                          current.map((entry, i) => (i === index ? { ...entry, failed: true } : entry)),
                        )
                      }
                    />
                  )}
                  <button
                    type="button"
                    className="dropzone__remove"
                    aria-label={`Remove ${preview.name}`}
                    onClick={() => removeImageFile(index)}
                  >
                    <XIcon size={ICON_SIZE.sm} />
                  </button>
                </span>
              ))}
              {imageFiles.length < MAX_IMAGE_FILES && !pdfAttached && (
                <label
                  className={`dropzone ${dragging ? "is-dragging" : ""} ${
                    imageFiles.length > 0 ? "dropzone--compact" : ""
                  }`}
                  title={imageFiles.length > 0 ? "Add another photo" : undefined}
                >
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*,application/pdf,.pdf"
                    multiple
                    aria-label={imageFiles.length > 0 ? "Add another photo" : "Choose recipe photos or a PDF"}
                    className="sr-only absolute h-px w-px overflow-hidden"
                    onChange={(e) => {
                      selectImageFiles(e.target.files);
                      // Clear the input so picking the SAME file again still fires
                      // onChange — otherwise a retry after an error is a silent
                      // no-op and the selection looks stuck at empty.
                      e.target.value = "";
                    }}
                  />
                  <UploadIcon size={26} />
                  {imageFiles.length === 0 && (
                    <>
                      <span className="text-cp-body">{copy?.uploadTitle ?? imageLabel(imageFiles)}</span>
                      <span className="text-cp-caption font-medium text-ink-soft">
                        {copy?.placeholder ?? "Snap a cookbook page or screenshot, drop several for one recipe, or choose a PDF"}
                      </span>
                    </>
                  )}
                </label>
              )}
            </div>
            {error && <p className="field-error" role="alert">{error}</p>}
          </div>
        )}

        {mode === "text" && (
          <div>
            <label className="field-label" htmlFor="rp-text">
              {copy?.label ?? "Recipe text"}
            </label>
            <textarea
              id="rp-text"
              className="field min-h-56"
              ref={textRef}
              placeholder={
                copy?.placeholder ??
                "Paste a full recipe with the title, ingredients, and steps.\n\nGrandma's Banana Bread\n\n2 cups flour\n3 ripe bananas\n…\n\nwww.example.com/banana-bread"
              }
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                resetError();
              }}
            />
            {error && <p className="field-error" role="alert">{error}</p>}
          </div>
        )}

        {mode !== "url" && !hideSubmit && (
          <button
            ref={submitRef}
            type="submit"
            aria-busy={submitBusy || undefined}
            className={`btn ${submitVariant === "secondary" ? "btn-secondary" : "btn-primary"} rp-import-submit w-full`}
          >
            {submitFace}
          </button>
        )}
      </form>
      )}

      {/* The other sources, still a press away but not competing with the
          export: text buttons, not the tab row. The export itself is listed
          only while another source is showing, as the way back to it. */}
      {primarySource && (
        <div className="mt-cp-4 flex flex-wrap items-center gap-x-cp-1 gap-y-cp-1">
          <span className="mr-cp-1 text-cp-small text-ink-soft">Or add recipes another way:</span>
          {/* Every way in but the one on screen: the export, the cook's own
              RecipePrinter recipes (Amelia, 2026-12-20: one of the row, not a
              link of its own under the drop zone), then the tabs. */}
          {enabledModes.some((option) => option.id === "apps") && !(mode === "apps" && appsView.source !== "saved") && (
            <button
              type="button"
              className="btn-ghost btn-compact"
              onClick={() => {
                setWantSaved(false);
                chooseMode("apps");
              }}
            >
              <PaprikaLogoIcon size={16} />
              Paprika export
            </button>
          )}
          {appsView.yourRecipes && !(mode === "apps" && appsView.source === "saved") && (
            <button
              type="button"
              className="btn-ghost btn-compact"
              onClick={() => {
                if (mode !== "apps") chooseMode("apps");
                setWantSaved(true);
              }}
            >
              <LogoMark size={16} rounded={4} />
              Your RecipePrinter recipes
            </button>
          )}
          {enabledModes
            .filter((option) => option.id !== mode && option.id !== "apps")
            .map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" className="btn-ghost btn-compact" onClick={() => chooseMode(id)}>
                <Icon size={ICON_SIZE.sm} />
                {label}
              </button>
            ))}
        </div>
      )}

      {/* The front door (the homepage, the SEO capture blocks) hands imports
          off to /print, which owns the upgrade dialog. Here this holds it, for
          the header's Upgrade buttons and for an import with none left. */}
      {workspace && <FrontDoorUpgradeHost />}
    </section>
  );
}
