"use client";

/**
 * Saving the book (the `BookSession` owner, docs/print-architecture.md; roadmap
 * Initiative 1, A-3): the project as it stands, Save, the write itself with
 * its queue and generation guard, and the two ways out of a save conflict
 * (overwrite, retry), or none when the two versions combine (autoCombine.ts).
 */
import { useRef } from "react";
import { resetHistory, withoutHistory } from "@/lib/editHistory";
import { materializeProjectPhotos, watchPhotoUploads } from "@/lib/photoStorage";
import { savePrintProject, assemblePrintProject, projectContentFromMeta, type PrintLayoutSettings, loadPrintProjectHead, PrintProjectConflictError, loadPrintProject, metaFromProject } from "@/lib/printProjects";
import { buildSections, datedCardsTitle, normalizeProjectMeta, recipeCardsTitle, workingProjectId, type ProjectMeta } from "@/lib/project";
import { adoptAnonymousProject, readAdoptionManifest } from "@/lib/anonymousProjectAdoption";
import { forgetCookbookPurchaseAfterSignIn } from "@/lib/purchaseAfterSignIn";
import { readAgreedVersion } from "@/lib/agreedVersion";
import { agreedVersionKey, forgetWorkingBase, rememberWorkingBase } from "@/lib/workingBase";
import { track } from "@/lib/analytics";
import { noteBookSave } from "@/lib/perfTelemetry";
import type { PrintProject, QueueItem, Section } from "@/types/recipe";
import { bookFromBaseline, combineConflictingBooks, type BookState } from "@/lib/book/conflictMerge";
import { printProjectFingerprint, SAVE_TIMEOUT_MS, type PendingSave } from "@/lib/printSave";
import { writeProject as runSaveWrite, workingCopyWriteBack } from "@/lib/printSaveWrite";
import { PROJECT_SIZE_WARNING_BYTES } from "@/lib/projectCapacity";
import { hasSomethingToSave, LOADED_BASELINE } from "@/lib/printAutosave";
import { saveTarget } from "@/lib/book/identity";
import { nothingInHand } from "@/lib/quietMoment";
import { holdWork } from "@/lib/workInProgress";
import { User } from "firebase/auth";
import { useBookIdentityStore, useBookSettingsStore, usePageDialogsStore, usePrintJobStore, useProjectMetaStore, useQueueStore, useSaveStateStore, useToastStore } from "./stores";
import { useAutoCombine, type CombineResult } from "./autoCombine";

export interface SaveActionsDeps {
  fontScale: 1 | 0.85 | 0.92 | 1.1 | 1.2;
  photoScale: 1 | 1.1 | 0.9;
  cookPilotUser: User | null;
  cookbookProjectId: string;
  cookbookMode: boolean;
  sections: Section[];
  saveFollowUp: { armThroughSignIn: (projectId: string) => void; armUntilAttached: () => void; cancel: () => void; };
}

export function useSaveActions({ fontScale, photoScale, cookPilotUser, cookbookProjectId, cookbookMode, sections, saveFollowUp }: SaveActionsDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setCookPilotLoginReason, setShowCookPilotLogin } = usePageDialogsStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const identity = useBookIdentityStore();
  const { projectAttachChecked, setLastSavedAt, savedProjectId } = identity;
  const { setSaveStatus, lastAttemptedFingerprintRef, saveInFlightRef, queuedSaveRef, adoptionOverwriteApprovedRef, saveGenerationRef, lastSavedCookbookModeRef, lastSavedFingerprintRef, saveStatus } = useSaveStateStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { cardSize, template, doubleSided, showPhoto, showSourceUrl, showDescription, showCutLines, themeLooks, applySaved } = useBookSettingsStore();
  const { items, jobIdsRef, replaceJob } = usePrintJobStore();
  const { showToast, toastAction } = useToastStore();
  const projectMeta = useProjectMetaStore();
  const queue = useQueueStore();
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
    const projectId = idOverride ?? identity.saveTargetFor(cookbookProjectId);
    // A cookbook is kept even before its first recipe (lib/printAutosave).
    if (!hasSomethingToSave({ itemCount: items.length, cookbook: cookbookMode })) return null;
    return projectFromBook({ items, meta: projectMeta.meta, layout: currentLayoutSettings(), sections }, projectId, identity.revision());
  }
  /** A book as a document to write: what the page holds (`currentProject`),
      or a book combined after "Newer version found" (`combineWithNewerVersion`). */
  function projectFromBook(
    book: { items: QueueItem[]; meta: ProjectMeta; layout: PrintLayoutSettings; sections: Section[] },
    projectId: string,
    revision: number,
  ): PrintProject {
    const { items, meta, sections } = book;
    // Cover, front matter, kind and the book's own settings all come from the
    // working copy's metadata, and a book set aside still counts as a book on
    // the way through — see `projectContentFromMeta`, which the device shelf
    // and the PDF export read too.
    const fromMeta = projectContentFromMeta(meta, book.layout);
    // A name the cook typed outranks any we would derive — the same first rule
    // `projectDisplayTitle` applies to the device shelf. Without this the
    // rename lived only in session metadata: the library went on showing the
    // cover's title, and reopening the project dropped the new name entirely.
    // Several cards go by their date in both. Past that the two differ: the
    // shelf appends "+ N more" and ends in a plain label, an account save takes
    // the first recipe's title as it is and ends in a dated one.
    const defaultTitle =
      meta.projectTitle?.trim() ||
      fromMeta.cover?.title ||
      datedCardsTitle(items, meta.cookbookMode) ||
      items.find((item) => item.recipe)?.recipe?.title ||
      recipeCardsTitle(Date.now());
    return assemblePrintProject({
      ...fromMeta,
      // projectMeta owns the working copy's identity. It can intentionally
      // differ from the URL after a saved cookbook is converted to cards.
      // The override wins: when leaving files this content back over an
      // earlier project, the account copy has to go to that same document or
      // the library gains the duplicate the shelf just avoided.
      id: projectId,
      ownerUid: cookPilotUser!.uid,
      title: defaultTitle,
      sections,
      revision,
    });
  }
  /**
   * Walking away from the sign-in dialog cancels the save that opened it.
   *
   * `handleSaveProject` arms the save before showing the dialog, and
   * nothing disarmed it: someone who closed the dialog without making an
   * account left the intent live, so the next sign-in — for anything, any time
   * later — silently wrote that project to the account they had just declined
   * to create it for.
   */
  function cancelSaveAfterLogin() {
    saveFollowUp.cancel();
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
      saveFollowUp.armThroughSignIn(cookbookProjectId);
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
       * The press is not dropped: the save follow-up is the existing "a save
       * is waiting for the account to be ready" flag, and the effect that
       * consumes it already waits on exactly this. The status says so, so the
       * button is never a press that appears to do nothing.
       */
      saveFollowUp.armUntilAttached();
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
        lastSavedCookbookMode: lastSavedCookbookModeRef,
        lastSavedFingerprint: lastSavedFingerprintRef,
      },
      materializePhotos: materializeProjectPhotos,
      watchPhotoUploads,
      refreshCredentials: () => import("@/lib/firebase/refreshCredentials").then((m) => m.refreshCredentials()),
      saveProject: savePrintProject,
      adoptProject: adoptAnonymousProject,
      isConflictError: (error) => error instanceof PrintProjectConflictError,
      adoptionFailed: () => readAdoptionManifest()?.status === "failed",
      setSaveStatus: (status) => {
        setSaveStatus(status);
        if (status === "saved") {
          setLastSavedAt(Date.now());
          noteBookSave(true);
        }
      },
      attachedId: identity.attachedId,
      noteSaved: identity.noteSaved,
      ...workingCopyWriteBack(queue, projectMeta),
      reportSaveFailure: (failure) => {
        noteBookSave(false);
        track("project_save_failed", failure);
      },
      reportProjectSize: ({ bytes, recipeCount }) => {
        if (projectSizeWarnedRef.current || bytes < PROJECT_SIZE_WARNING_BYTES) return;
        projectSizeWarnedRef.current = true;
        track("project_size_warning", { recipeCount, kb: Math.round(bytes / 1024), cookbook: Boolean(cookbookMode) });
      },
    });
  }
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
   * makes it the document under discussion: the save target
   * (`lib/book/identity.ts`), as last rendered.
   */
  const conflictProjectId = saveTarget({ attachedId: savedProjectId }, cookbookProjectId);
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
      identity.rereadRevision(cookPilotUser.uid, Number(remote?.revision ?? 0));
      rememberWorkingBase(conflictProjectId, identity.revision());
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
  /** The book as last rendered, for the combine to read across its awaits. */
  const onScreen = useRef<{ items: QueueItem[] | null; meta: ProjectMeta; layout: PrintLayoutSettings }>(null!);
  onScreen.current = { items, meta: projectMeta.meta, layout: currentLayoutSettings() };
  /** What the last combine couldn't settle, for the prompt's telemetry. */
  const lastClash = useRef<{ onlyHere: number; onlyThere: number; clashes: number } | null>(null);
  /**
   * "Newer version found", settled by combining: this tab's changes and the
   * other tab's or device's, when they don't touch the same thing
   * (lib/book/conflictMerge). The combined book is written against the
   * revision just read, then shown here in place, so nothing reloads. Runs on
   * its own (autoCombine.ts) and when the cook presses the status.
   *
   * Production, 2026-12-20: a cook kept importing into the refused tab while
   * their other tab saved. Both of the prompt's answers threw one tab's
   * recipes away. Now only a real clash asks.
   *
   * Only for a book this tab has saved or opened (it needs what the two sides
   * last agreed on to tell their changes apart: the autosave baseline, or after
   * a reload the copy lib/agreedVersion kept) and is attached to. A conflict raised
   * while adopting a signed-out book still asks, as before.
   *
   * It holds the save latch throughout, so no save of this tab's half can
   * start against the revision that was already refused.
   */
  async function combineWithNewerVersion(auto: boolean): Promise<CombineResult> {
    lastClash.current = null;
    const uid = cookPilotUser?.uid;
    const id = identity.attachedId();
    const here = onScreen.current;
    const inMemory = bookFromBaseline(lastSavedFingerprintRef.current);
    if (!uid || !id || id !== conflictProjectId || !here.items) return "ask";
    // Reloaded since: the device may have kept it (lib/agreedVersion).
    if (!inMemory && !agreedVersionKey(id)) return "ask";
    if (saveInFlightRef.current) return "failed";
    // The page's book, and the tab's: this page can be left while the write is
    // out, and the next page's project must not get this one's recipes.
    const workingId = workingProjectId();
    const stillThisBook = () => identity.attachedId() === id && workingProjectId() === workingId;
    const hereFingerprint = printProjectFingerprint(here.items, here.meta, here.layout);
    saveInFlightRef.current = true;
    saveGenerationRef.current += 1; // an earlier write answering late reports nothing
    const generation = saveGenerationRef.current;
    const release = holdWork("save");
    setSaveStatus("saving");
    let result: CombineResult = "failed";
    try {
      const base = inMemory ?? bookFromBaseline(await withinDeadline(readAgreedVersion(uid, id)));
      if (!stillThisBook()) return (result = "left");
      if (!base) return (result = "ask");
      const remote = await withinDeadline(loadPrintProject(uid, id));
      if (!stillThisBook()) return (result = "left");
      if (!remote) return (result = "ask");
      const outcome = combineConflictingBooks({
        base,
        here: { items: here.items, meta: here.meta, layout: here.layout as unknown as Record<string, unknown> },
        there: bookStateFromProject(remote, here.layout),
      });
      if (outcome.kind === "clash") {
        console.warn("RecipePrinter: both versions changed", outcome.clashes);
        lastClash.current = { onlyHere: outcome.onlyHere, onlyThere: outcome.onlyThere, clashes: outcome.clashes.length };
        return (result = "ask");
      }
      const { book } = outcome;
      const assembled = projectFromBook(
        { items: book.items, meta: book.meta, layout: book.layout as unknown as PrintLayoutSettings, sections: buildSections(book.items, book.meta) },
        id,
        Number(remote.revision ?? 0),
      );
      // Photos added here may still be on this device only.
      const { photos } = await withinDeadline(materializeProjectPhotos(assembled), watchPhotoUploads);
      if (!stillThisBook()) return (result = "left");
      const project: PrintProject = { ...assembled, ...photos };
      const saved = await withinDeadline(savePrintProject(project));
      if (!stillThisBook()) return (result = "left");
      const now = onScreen.current;
      if (printProjectFingerprint(now.items, now.meta, now.layout) !== hereFingerprint || !nothingInHand("save")) {
        // Changed, or being changed, while that was written. The account holds
        // what this tab had then, so that is what the next combine compares
        // against: only the newer edit is still this tab's own.
        lastSavedFingerprintRef.current = hereFingerprint;
        return (result = "again");
      }
      showCombined(project, new Set(here.items.map((item) => item.id)));
      identity.noteSaved(saved.id, Number(saved.revision ?? 0), uid);
      rememberWorkingBase(saved.id, Number(saved.revision ?? 0));
      lastSavedCookbookModeRef.current = Boolean(project.settings.cookbookMode);
      // Taken from the page once it shows the combined book (autosave.ts).
      lastSavedFingerprintRef.current = LOADED_BASELINE;
      setLastSavedAt(Date.now());
      track("project_conflict_resolved", { answer: "combined", auto, afterReload: !inMemory, fromHere: outcome.fromHere, fromThere: outcome.fromThere, recipeCount: book.items.length });
      if (outcome.fromThere > 0) showToast("We added the changes you made in another tab or device.");
      return (result = "combined");
    } catch (error) {
      // A third save landing meanwhile, or no connection.
      console.warn("RecipePrinter: could not combine the two versions", error);
      if (!stillThisBook()) result = "left";
      return result;
    } finally {
      // Another save may have started if this book was left; its latch isn't ours.
      if (saveGenerationRef.current === generation) {
        saveInFlightRef.current = false;
        // A save asked for meanwhile was built on the refused revision. What it
        // carried is on screen, so the next combine or autosave has it.
        if (result !== "left") queuedSaveRef.current = null;
        lastAttemptedFingerprintRef.current = null;
        if (result === "combined") setSaveStatus("saved");
        else if (result !== "left") setSaveStatus("conflict");
      }
      release();
    }
  }
  /** Puts the combined book on the page: what opening it would show
      (openProject.ts), without reloading. `had` is what this tab's book held,
      so a queued import that failed keeps its place in the list. */
  function showCombined(project: PrintProject, had: ReadonlySet<string>) {
    const combinedItems = project.sections.flatMap((section) => section.items);
    const combinedIds = new Set(combinedItems.map((item) => item.id));
    const others = queue.getItems().filter((item) => !had.has(item.id) && !combinedIds.has(item.id));
    const otherIds = new Set(others.map((item) => item.id));
    withoutHistory(() => {
      queue.restoreItems([...combinedItems, ...others]);
      projectMeta.restoreMeta(normalizeProjectMeta(metaFromProject(project)));
    });
    replaceJob([...combinedItems.map((item) => item.id), ...(jobIdsRef.current ?? []).filter((id) => otherIds.has(id))]);
    applySaved(project.settings);
    // An undo step holds the book from before, without the other side's changes.
    resetHistory();
  }
  useAutoCombine({
    saveStatus,
    waiting: toastAction !== null,
    combine: () => combineWithNewerVersion(true),
  });
  function handleRetrySave() {
    if (saveStatus !== "conflict") {
      void handleSaveProject();
      return;
    }
    void answerConflict();
  }
  async function answerConflict() {
    const result = await combineWithNewerVersion(false);
    if (result === "combined" || result === "again" || result === "left") return;
    const recipeCount = onScreen.current.items?.length ?? 0;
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
    // What the answer throws away, so a lost-work answer shows up in the
    // reliability report (`null`: the two versions couldn't be compared).
    const clash = lastClash.current;
    track("project_conflict_resolved", {
      answer: loadNewer ? "load_newer" : "overwrite",
      discarded: clash ? (loadNewer ? clash.onlyHere : clash.onlyThere) : null,
      clashes: clash?.clashes ?? null,
      recipeCount,
    });
    if (loadNewer && conflictProjectId) {
      forgetWorkingBase(); // the edits are declined: don't reopen them (refusedLocalCopy)
      window.location.assign(`/print?project=${encodeURIComponent(conflictProjectId)}`);
      return;
    }
    void resolveConflictByOverwriting();
  }

  return { currentLayoutSettings, handleSaveProject, handleRetrySave, cancelSaveAfterLogin };
}

/** `work`, given up on after the time any save gets (`SAVE_TIMEOUT_MS`). A
    photo arriving restarts the clock, as it does for a save. */
async function withinDeadline<T>(work: Promise<T>, watch?: (onProgress: () => void) => () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopWatching: (() => void) | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => reject(new Error("combining took too long")), SAVE_TIMEOUT_MS);
    };
    arm();
    stopWatching = watch?.(arm);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
    stopWatching?.();
  }
}

const LAYOUT_KEYS = [
  "cardSize",
  "template",
  "doubleSided",
  "showPhoto",
  "showSourceUrl",
  "showDescription",
  "showCutLines",
  "fontScale",
  "photoScale",
  "themeLooks",
] as const satisfies ReadonlyArray<keyof PrintLayoutSettings>;

/**
 * A saved document as the page would hold it after opening it: the same
 * `metaFromProject` and normalising the open path uses (app/print/state/
 * openProject.ts), and the layout half of its settings, which a save writes
 * under the same names (`projectContentFromMeta`). Only the keys the page's
 * layout has are read, so a key added to one and not the other shows up as a
 * clash, never as a silent overwrite.
 */
function bookStateFromProject(project: PrintProject, pageLayout: PrintLayoutSettings): BookState {
  const settings = project.settings as unknown as Record<string, unknown>;
  const layout: Record<string, unknown> = {};
  for (const key of new Set<string>([...LAYOUT_KEYS, ...Object.keys(pageLayout)])) layout[key] = settings[key];
  return {
    items: project.sections.flatMap((section) => section.items),
    meta: normalizeProjectMeta(metaFromProject(project)),
    layout,
  };
}
