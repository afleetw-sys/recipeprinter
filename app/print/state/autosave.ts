"use client";

/**
 * Keeping the book saved (the `BookSession` owner, docs/print-architecture.md;
 * roadmap Initiative 1, A-3): the autosave that follows edits, the save that
 * follows signing in, a retry when the connection comes back, and the flush
 * when the tab is hidden. Moved out of the page unchanged, as one block: its
 * effects run in the same order, at the same point in the page, as before.
 */
import { MutableRefObject, useEffect, useRef } from "react";
import type { PhotoUploadRetry } from "@/lib/photoUploadRetry";
import { track } from "@/lib/analytics";
import { deletePrintProject, PrintLayoutSettings } from "@/lib/printProjects";
import { keepAgreedVersion } from "@/lib/agreedVersion";
import { forgetWorkingBase, markWorkingCopyEdited } from "@/lib/workingBase";
import { isCookbookProjectUnlocked } from "@/lib/cookbookUnlocks";
import { printProjectFingerprint } from "@/lib/printSave";
import { autosaveVerdict, hasSomethingToSave, LOADED_BASELINE, shouldFlushOnHide } from "@/lib/printAutosave";
import { User } from "firebase/auth";
import { useBookIdentityStore, useBookSettingsStore, usePrintJobStore, useProjectMetaStore, useQueueStore, useSaveStateStore } from "./stores";

export interface AutosaveDeps {
  cookbookMode: boolean;
  autosaveEnabledForCurrentMode: boolean;
  currentLayoutSettings: () => PrintLayoutSettings;
  handleSaveProject: (projectIdOverride?: string) => Promise<void>;
  cookPilotUser: User | null;
  savedToProfile: boolean;
  cookbookBuilding: boolean;
  keptOnItsOwnRef: MutableRefObject<string | null>;
}

export function useAutosave({ cookbookMode, autosaveEnabledForCurrentMode, currentLayoutSettings, handleSaveProject, cookPilotUser, savedToProfile, cookbookBuilding, keptOnItsOwnRef }: AutosaveDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const identity = useBookIdentityStore();
  const { projectAttachChecked } = identity;
  const { lastSavedFingerprintRef, projectLoading, saveStatus, lastAttemptedFingerprintRef, saveInFlightRef, queuedSaveRef, setSaveStatus, flushOnHideRef } = useSaveStateStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { items, jobIds } = usePrintJobStore();
  const projectMeta = useProjectMetaStore();
  const { cardSize, template, doubleSided, showPhoto, showSourceUrl, showCutLines, showDescription, themeLooks } = useBookSettingsStore();
  // Best-effort push to Firestore when the tab is being hidden/closed, so a
  // signed-in edit still inside the 1.5s autosave debounce isn't left only in
  // the local recovery mirror until the next visit. The durable localStorage
  // mirror (lib/queue, lib/project) is the real safety net; this just narrows
  // the window where the *cloud* copy is a beat behind. Republished each commit
  // via an effect (not during render, mirroring handlePrintRef below) so it
  // closes over the current book. It must never trigger the sign-in modal on the
  // way out, and must not save when nothing changed — otherwise every tab close
  // would write and could bump the revision other tabs are editing against.
  // (Moved here from the page in A-3, ahead of the autosave effects. It only
  // republishes a ref read on pagehide, so its place among effects is free.)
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
          refusedAsOutOfDate: saveStatus === "conflict",
        },
        () => printProjectFingerprint(items, projectMeta.meta, currentLayoutSettings()),
      );
      if (worthFlushing) void handleSaveProject();
    };
  });

  // What those edits were made from, so a conflict can still be combined after a
  // reload (lib/agreedVersion). Again when a save is refused, whose edit may
  // have been made while an earlier save was out.
  const keepAgreed = () => {
    const id = identity.attachedId();
    const baseline = lastSavedFingerprintRef.current;
    if (!cookPilotUser || !id || baseline === null || baseline === LOADED_BASELINE) return;
    void keepAgreedVersion(cookPilotUser.uid, id, identity.revision(), baseline);
  };
  useEffect(() => {
    if (saveStatus === "conflict") keepAgreed();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per refusal
  }, [saveStatus]);

  // The moment the book changes, record that the working copy is ahead of its
  // saved revision (lib/workingBase), so a tab closed before the autosave below
  // lands still knows, when reopened, that its device copy holds edits. Before
  // the autosave effect on purpose: that effect's first pass after a load turns
  // LOADED_BASELINE into a real fingerprint, and the load itself is no edit.
  useEffect(() => {
    if (!identity.attachedId()) return;
    if (lastSavedFingerprintRef.current === LOADED_BASELINE || lastSavedFingerprintRef.current === null) return;
    markWorkingCopyEdited();
    keepAgreed();
    // The attachment and lastSavedFingerprintRef are read as of this change.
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
    const projectId = identity.attachedId();
    if (!projectId) return;
    // A cookbook is saved empty, so emptying one never takes it away.
    if (cookbookMode) return;
    if (isCookbookProjectUnlocked(projectId)) return;
    const uid = cookPilotUser.uid;
    const timer = window.setTimeout(() => {
      if (saveInFlightRef.current || queuedSaveRef.current) return;
      if (identity.attachedId() !== projectId) return;
      identity.detach(uid, projectId);
      forgetWorkingBase();
      lastSavedFingerprintRef.current = null;
      lastAttemptedFingerprintRef.current = null;
      keptOnItsOwnRef.current = null;
      setSaveStatus(null);
      deletePrintProject(uid, projectId).catch((error) => {
        console.warn("RecipePrinter: could not remove an emptied project", error);
      });
    }, 1500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `identity` and its refs are stable (state/bookSession.ts)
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
  // Photos a save could not upload are tried again until they are in Storage
  // (lib/photoUploadRetry). Reads the book and the save state through a ref, so
  // the retry outlives renders and always sees the current book.
  const photoRetryState = useRef({ items, meta: projectMeta.meta, canSave: false, save: handleSaveProject });
  photoRetryState.current = {
    items,
    meta: projectMeta.meta,
    canSave:
      Boolean(cookPilotUser) &&
      autosaveEnabledForCurrentMode &&
      projectAttachChecked &&
      !projectLoading &&
      saveStatus !== "conflict" &&
      saveStatus !== "saving",
    save: handleSaveProject,
  };
  const photoRetry = useRef<PhotoUploadRetry | null>(null);
  useEffect(() => {
    let cancelled = false;
    let stopListening = () => {};
    // Loaded on first need, not with the page: /print's bundle is budgeted.
    void import("@/lib/photoUploadRetry").then(({ createPhotoUploadRetry }) => {
      if (cancelled) return;
      const retry = createPhotoUploadRetry({
        pendingPhotos: async () => {
          if (!photoRetryState.current.canSave && !saveInFlightRef.current) return 0;
          try {
            const { uploadableLocalPhotosIn } = await import("@/lib/photoStorage");
            return await uploadableLocalPhotosIn({ items: photoRetryState.current.items, meta: photoRetryState.current.meta });
          } catch {
            // Couldn't load or read: nothing to retry now; the next save asks again.
            return 0;
          }
        },
        canSave: () => photoRetryState.current.canSave && !saveInFlightRef.current && !queuedSaveRef.current,
        save: () => void photoRetryState.current.save(),
        onGiveUp: (count) => track("photo_upload_gave_up", { count }),
      });
      photoRetry.current = retry;
      const nudge = () => {
        if (document.visibilityState === "visible") void retry.nudge();
      };
      window.addEventListener("online", nudge);
      document.addEventListener("visibilitychange", nudge);
      stopListening = () => {
        window.removeEventListener("online", nudge);
        document.removeEventListener("visibilitychange", nudge);
        retry.stop();
        photoRetry.current = null;
      };
    }).catch(() => {
      // Left before it loaded, or offline: the next visit loads it. Caught so
      // the chunk-error recovery doesn't take this for a broken release and reload.
    });
    return () => {
      cancelled = true;
      stopListening();
    };
    // Built once; everything it reads goes through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (saveStatus === "saved" || saveStatus === "error") void photoRetry.current?.settled();
  }, [saveStatus]);

  // Website photos get a copy in the cook's own Storage, a pass at a time after
  // each save lands (lib/websitePhotoCopy). The book then points at the copy and
  // the next autosave writes it, which lands, which runs the next pass.
  const queue = useQueueStore();
  const websiteCopyRunning = useRef(false);
  useEffect(() => {
    if (saveStatus !== "saved" || websiteCopyRunning.current) return;
    if (!photoRetryState.current.canSave) return;
    const user = cookPilotUser;
    if (!user) return;
    websiteCopyRunning.current = true;
    void (async () => {
      try {
        const [{ copyWebsitePhotosPass, copiedRecipePhotos, websitePhotosToCopy }, { storePhotoBlob }] = await Promise.all([
          import("@/lib/websitePhotoCopy"),
          import("@/lib/photoStorage"),
        ]);
        const items = photoRetryState.current.items;
        if (websitePhotosToCopy(items).length === 0) return;
        const pass = await copyWebsitePhotosPass(items, { idToken: () => user.getIdToken(), store: storePhotoBlob });
        if (pass.copied.size > 0 || pass.refused.length > 0) {
          track("website_photos_copied", { copied: pass.copied.size, refused: pass.refused.length });
        }
        if (pass.copied.size === 0) return;
        // The live book, which may have changed while the pass ran.
        queue.adoptUploadedPhotos(copiedRecipePhotos(photoRetryState.current.items, pass.copied));
        projectMeta.adoptUploadedPhotoUrls(pass.copied);
      } catch (error) {
        console.warn("RecipePrinter: could not copy website photos", error);
      } finally {
        websiteCopyRunning.current = false;
      }
    })();
    // Runs when a save lands; everything else is read through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveStatus]);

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
    // `flushOnHideRef` is a ref: the same object every render, so this still
    // runs once.
  }, [flushOnHideRef]);
}
