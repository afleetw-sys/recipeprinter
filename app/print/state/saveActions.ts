"use client";

/**
 * Saving the book (the `BookSession` owner, docs/print-architecture.md; roadmap
 * Initiative 1, A-3): the project as it stands, Save, the write itself with
 * its queue and generation guard, and the two ways out of a save conflict
 * (overwrite, retry). Moved out of the page unchanged; no effects.
 */
import { Dispatch, MutableRefObject, SetStateAction, useRef } from "react";
import type { useBookIdentity } from "./bookSession";
import type { useQueue } from "@/lib/queue";
import type { useProjectMeta } from "@/lib/project";
import { materializeProjectPhotos } from "@/lib/photoStorage";
import { savePrintProject, assemblePrintProject, projectContentFromMeta, type PrintLayoutSettings, loadPrintProjectHead, PrintProjectConflictError } from "@/lib/printProjects";
import { adoptAnonymousProject, readAdoptionManifest } from "@/lib/anonymousProjectAdoption";
import { forgetCookbookPurchaseAfterSignIn } from "@/lib/purchaseAfterSignIn";
import { rememberWorkingBase } from "@/lib/workingBase";
import { track } from "@/lib/analytics";
import type { PrintCardSize, PrintProject, QueueItem, RecipePrintTemplate, Section } from "@/types/recipe";
import { type PendingSave } from "@/lib/printSave";
import { writeProject as runSaveWrite } from "@/lib/printSaveWrite";
import { PROJECT_SIZE_WARNING_BYTES } from "@/lib/projectCapacity";
import { hasSomethingToSave } from "@/lib/printAutosave";
import { ThemeLook } from "@/lib/themeLooks";
import { User } from "firebase/auth";
import { AccountSaveStatus } from "@/components/AccountControl";
import { ToastAction } from "@/lib/useToast";

export interface SaveActionsDeps {
  cardSize: PrintCardSize;
  template: RecipePrintTemplate;
  doubleSided: boolean;
  showPhoto: boolean;
  showSourceUrl: boolean;
  showDescription: boolean;
  showCutLines: boolean;
  fontScale: 1 | 0.85 | 0.92 | 1.1 | 1.2;
  photoScale: 1 | 1.1 | 0.9;
  themeLooks: Partial<Record<RecipePrintTemplate, ThemeLook>>;
  cookPilotUser: User | null;
  items: QueueItem[] | null;
  savedProjectIdRef: MutableRefObject<string | null>;
  cookbookProjectId: string;
  accountProjectId: string | null;
  cookbookMode: boolean;
  projectMeta: ReturnType<typeof useProjectMeta>;
  sections: Section[];
  projectRevisionRef: MutableRefObject<number>;
  saveFollowUp: { armThroughSignIn: (projectId: string) => void; armUntilAttached: () => void; cancel: () => void; };
  setCookPilotLoginReason: Dispatch<SetStateAction<"default" | "purchase" | "save">>;
  setShowCookPilotLogin: Dispatch<SetStateAction<boolean>>;
  projectAttachChecked: boolean;
  setSaveStatus: Dispatch<SetStateAction<AccountSaveStatus | null>>;
  lastAttemptedFingerprintRef: MutableRefObject<string | null>;
  saveInFlightRef: MutableRefObject<boolean>;
  queuedSaveRef: MutableRefObject<PendingSave | null>;
  adoptionOverwriteApprovedRef: MutableRefObject<boolean>;
  saveGenerationRef: MutableRefObject<number>;
  lastSavedCookbookModeRef: MutableRefObject<boolean>;
  lastSavedFingerprintRef: MutableRefObject<string | null>;
  quietFirstSaveRef: MutableRefObject<boolean>;
  setLastSavedAt: Dispatch<SetStateAction<number | null>>;
  identity: ReturnType<typeof useBookIdentity>;
  showToast: (message: string, action?: ToastAction | null) => void;
  queue: ReturnType<typeof useQueue>;
  savedProjectId: string | null;
  saveStatus: AccountSaveStatus | null;
}

export function useSaveActions({ cardSize, template, doubleSided, showPhoto, showSourceUrl, showDescription, showCutLines, fontScale, photoScale, themeLooks, cookPilotUser, items, savedProjectIdRef, cookbookProjectId, accountProjectId, cookbookMode, projectMeta, sections, projectRevisionRef, saveFollowUp, setCookPilotLoginReason, setShowCookPilotLogin, projectAttachChecked, setSaveStatus, lastAttemptedFingerprintRef, saveInFlightRef, queuedSaveRef, adoptionOverwriteApprovedRef, saveGenerationRef, lastSavedCookbookModeRef, lastSavedFingerprintRef, quietFirstSaveRef, setLastSavedAt, identity, showToast, queue, savedProjectId, saveStatus }: SaveActionsDeps) {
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
      setSavedProjectId: identity.noteSaved,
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
      identity.rereadRevision(cookPilotUser.uid, Number(remote?.revision ?? 0));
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

  return { currentLayoutSettings, handleSaveProject, handleRetrySave, cancelSaveAfterLogin };
}
