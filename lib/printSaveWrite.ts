import type { AccountSaveStatus } from "@/components/AccountControl";
import { holdWork } from "@/lib/workInProgress";
import type { adoptAnonymousProject } from "@/lib/anonymousProjectAdoption";
import type { savePrintProject } from "@/lib/printProjects";
import type { materializeProjectPhotos, MaterializedPhotos } from "@/lib/photoStorage";
import { workingProjectId, type ProjectMeta } from "@/lib/project";
import { printProjectFingerprint, SAVE_TIMEOUT_MS, type PendingSave } from "@/lib/printSave";
import type { PrintProject } from "@/types/recipe";
import { markWorkingCopyRefused, rememberWorkingBase } from "@/lib/workingBase";
import { projectContentBytes, projectTooLargeToSave } from "@/lib/projectSize";
import { contentLimitBytes } from "@/lib/projectContentParts";

/** Why a save didn't land, for `project_save_failed`. */
export type SaveFailureReason = "too_large" | "timeout" | "conflict" | "offline" | "permission" | "adoption" | "other";

export interface SaveFailure {
  reason: SaveFailureReason;
  recipeCount: number;
  /** The recipes document's size (lib/projectSize.ts), in KB. */
  kb: number;
  /** Firestore's error code, when there is one. */
  code?: string;
}

/** A Firestore or network error's reason, as far as the error says. */
export function saveFailureReason(error: unknown): SaveFailureReason {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  const message = error instanceof Error ? error.message : "";
  if (code === "permission-denied" || code === "unauthenticated") return "permission";
  if (code === "unavailable" || code === "deadline-exceeded" || /offline|network/i.test(message)) return "offline";
  if (code === "invalid-argument" && /exceeds|too large|maximum size|bytes/i.test(message)) return "too_large";
  return "other";
}

function recipeCountOf(project: PrintProject): number {
  return project.sections.reduce((count, section) => count + section.items.filter((item) => !item.pageKind).length, 0);
}

/*
 * The write half of the save path, lifted out of app/print/page.tsx with no
 * change in behavior. It is the part that decides what "a save is happening"
 * means: the in-flight latch, the generation that tells a live write from one
 * that was given up on, the one-deep queue, the deadline, and what each outcome
 * reports. It has no React in it, which is what lets it be tested with fake
 * timers and fake I/O.
 *
 * The refs are the page's own `useRef` objects, passed in rather than owned
 * here, on purpose: the page also reads and writes them from the account-reset
 * effect, the loader, conflict recovery and the autosave loop, and moving them
 * would have meant touching every one of those. Anything with a `.current` works.
 *
 * The context is captured at the moment a write STARTS, and a queued write is
 * replayed with the same one. That matches what the page did before this moved:
 * `writeProject` closed over the render it began in, and its replay called that
 * same closure. If the context ever needs to be fresher than that, it is a
 * behavior change and belongs in its own commit.
 */

/** Anything with a `.current`: a React ref, or a plain object in a test. */
export interface SaveRef<T> {
  current: T;
}

export interface SaveWriteRefs {
  saveInFlight: SaveRef<boolean>;
  saveGeneration: SaveRef<number>;
  queuedSave: SaveRef<PendingSave | null>;
  lastSavedCookbookMode: SaveRef<boolean>;
  lastSavedFingerprint: SaveRef<string | null>;
}

export interface SaveWriteContext {
  refs: SaveWriteRefs;
  materializePhotos: typeof materializeProjectPhotos;
  saveProject: typeof savePrintProject;
  adoptProject: typeof adoptAnonymousProject;
  /** Whether an error is the "someone else saved first" conflict. */
  isConflictError: (error: unknown) => boolean;
  /** Whether the last adoption attempt recorded itself as failed. */
  adoptionFailed: () => boolean;
  setSaveStatus: (status: AccountSaveStatus) => void;
  /** The account document this working copy is, read when the write starts
      (`lib/book/identity.ts`). Null for a draft: the write adopts instead. */
  attachedId: () => string | null;
  /** A save landed as document `id` at `revision` in `ownerUid`'s account. */
  noteSaved: (id: string, revision: number, ownerUid: string) => void;
  adoptUploadedPhotos: (uploaded: MaterializedPhotos["uploadedRecipeImages"]) => void;
  /** Swaps uploaded local URLs for their Storage URLs in project meta (cover,
      chapters, placements), so the next save has nothing left to upload. */
  adoptUploadedMetaPhotos?: (uploaded: MaterializedPhotos["uploadedUrls"]) => void;
  /** The working copy's own project id, read when the write lands. A getter so
      it is evaluated at the same moment it always was, after the await. */
  metaProjectId: () => ProjectMeta["projectId"];
  setMetaProjectId: (id: string) => void;
  /** A save that didn't land, and why (`project_save_failed`). Telemetry only:
      it never changes what the save does. */
  reportSaveFailure?: (failure: SaveFailure) => void;
  /** Calls back each time one of the page's photo uploads finishes, and returns
      a way to stop. A save that is still uploading photos is not stuck, so each
      one restarts the deadline (`watchPhotoUploads` in lib/photoStorage). */
  watchPhotoUploads?: (onUpload: () => void) => () => void;
  /** Gets fresh sign-in and App Check tokens. A tab that wakes after hours in
      the background sends its first requests with expired ones, and the
      account refuses them (lib/firebase/refreshCredentials). */
  refreshCredentials?: () => Promise<void>;
  /** Every save's recipes-document size, for the page to report once when a
      book nears the limit (`project_size_warning`). Telemetry only. */
  reportProjectSize?: (size: { bytes: number; recipeCount: number }) => void;
}

/**
 * How a landed save writes back into the working copy: the uploaded photos'
 * Storage links, and the document's id. Wired to the print page's queue and
 * project meta.
 *
 * Which book the working copy holds is read from the working copy itself
 * (`workingProjectId`), not from the page's own meta. The page that started a
 * save is not always there when it lands: clicking the logo starts one last save and
 * leaves, and the homepage files the project and starts a new one before it
 * answers. The print page's meta never hears about that, so comparing with it
 * said "same book" and the write-back put the old recipes and the old project
 * id back over the new project (2026-12-22): going home, then importing, added
 * to the last project. On a page that is still there the two always agree,
 * because every change to the meta records its project id at once.
 */
export function workingCopyWriteBack(
  queue: { adoptUploadedPhotos: SaveWriteContext["adoptUploadedPhotos"] },
  projectMeta: {
    setProjectId: (id: string) => void;
    adoptUploadedPhotoUrls: NonNullable<SaveWriteContext["adoptUploadedMetaPhotos"]>;
  },
): Pick<SaveWriteContext, "adoptUploadedPhotos" | "adoptUploadedMetaPhotos" | "metaProjectId" | "setMetaProjectId"> {
  return {
    adoptUploadedPhotos: (uploaded) => queue.adoptUploadedPhotos(uploaded),
    adoptUploadedMetaPhotos: (uploaded) => projectMeta.adoptUploadedPhotoUrls(uploaded),
    metaProjectId: workingProjectId,
    setMetaProjectId: (id) => projectMeta.setProjectId(id),
  };
}

/**
 * Writes one assembled document, and is the only place that says a save is
 * happening — so the two can never disagree.
 */
export async function writeProject(pending: PendingSave, ctx: SaveWriteContext): Promise<void> {
  const { refs } = ctx;
  // The account this document was assembled FOR, not whoever is signed in by
  // the time it gets written. A save that waited its turn while somebody
  // signed out and back in as someone else must still go to the account it
  // was built for — `savePrintProject` already writes under the document's
  // own `ownerUid`, and adoption takes the uid it is handed, so handing it
  // the live one is how one person's book reaches another person's library.
  const ownerUid = pending.project.ownerUid;
  if (!ownerUid) return;
  const generation = refs.saveGeneration.current + 1;
  refs.saveGeneration.current = generation;
  /** Whether this write is still the one the page is waiting on. A write that
      was given up on, or overtaken, reports nothing: its news is old. */
  const current = () => refs.saveGeneration.current === generation;
  /** Whether the page still holds the book this write was built from.
      Opening another book from the account menu is a client-side navigation,
      so a slow write of the last book can land after the next one is on
      screen. That write still went to its own book; what it must not do is
      point the page back at that book while it holds another one's recipes,
      or the next autosave writes the second book over the first. Compared
      with the working copy's id when the write began, not with the
      document's own id: the two can differ on purpose (a converted book, a
      copy filed back over an earlier one), and the re-point below handles
      those. */
  const bookAtStart = ctx.metaProjectId();
  const sameBook = () => ctx.metaProjectId() === bookAtStart;
  // Measured once, before anything is uploaded: a book whose recipes can't fit
  // in one document fails every write (lib/projectSize.ts).
  const contentBytes = projectContentBytes(pending.project);
  const recipeCount = recipeCountOf(pending.project);
  const reportFailure = (reason: SaveFailureReason, code?: string) =>
    ctx.reportSaveFailure?.({ reason, recipeCount, kb: Math.round(contentBytes / 1024), ...(code ? { code } : {}) });
  refs.saveInFlight.current = true;
  // A stale-build reload waits for this write (lib/staleBuildRecovery).
  const releaseHold = holdWork("save");
  ctx.setSaveStatus("saving");
  // Releases the latch exactly once, whichever of the write and the deadline
  // gets there first, and starts whatever was queued behind it.
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    refs.saveInFlight.current = false;
    const queued = refs.queuedSave.current;
    if (queued) {
      refs.queuedSave.current = null;
      // Held until the queued write takes over the hold, so a reload can't
      // fall into the gap between them.
      setTimeout(() => {
        void writeProject(queued, ctx);
        releaseHold();
      }, 0);
    } else {
      releaseHold();
    }
  };
  // Measured from the last sign of progress, not from the start: a big Paprika
  // book uploads hundreds of photos before its write, which can take minutes
  // on a phone while every photo is arriving (2026-12-10). A save with nothing
  // arriving for SAVE_TIMEOUT_MS is still given up on as before.
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const armDeadline = () => {
    clearTimeout(deadline);
    deadline = setTimeout(onDeadline, SAVE_TIMEOUT_MS);
  };
  const stopWatchingUploads = ctx.watchPhotoUploads?.(() => {
    if (!released) armDeadline();
  });
  const onDeadline = () => {
    stopWatchingUploads?.();
    if (!current() || !sameBook()) return;
    // Try once more before saying anything. A write that misses the deadline
    // has usually landed with its reply lost (a backgrounded Safari tab is the
    // common way there), and calling that "Couldn't save" told the cook a saved
    // book had not saved. The second try either lands, or finds the first one
    // already there and knows it for this tab's own (`savePrintProject`). A
    // save that was waiting behind this one is newer and goes instead.
    if (!pending.retriedAfterTimeout) {
      console.warn("RecipePrinter: a save is taking too long; trying it again");
      if (!refs.queuedSave.current) refs.queuedSave.current = { ...pending, retriedAfterTimeout: true };
      release();
      return;
    }
    // Stop claiming, and stop blocking. The write is NOT cancelled and the
    // generation is NOT bumped — "we gave up waiting" is not "it did not
    // happen", so if this write does land it is still the current one and still gets
    // to report itself, revision and all. What ends here is the spinner and
    // the latch: the cook gets a failure they can retry, and the next save is
    // free to run instead of queueing behind a promise that never answers.
    //
    // `lastSavedFingerprint` is deliberately untouched, so nothing is
    // recorded as saved on the strength of a write we did not see finish.
    console.warn("RecipePrinter: a save is taking too long; no longer waiting on it");
    reportFailure("timeout");
    ctx.setSaveStatus("error");
    release();
  };
  armDeadline();
  try {
    ctx.reportProjectSize?.({ bytes: contentBytes, recipeCount });
    // Too big for Firestore's one-document limit: no upload and no write, both
    // of which it used to try on every edit. Still a failure the cook sees and
    // can retry, as before. Splitting the recipes across documents is the real
    // fix (docs/engineering-roadmap.md, A-5).
    if (projectTooLargeToSave(contentBytes, contentLimitBytes())) {
      console.warn("RecipePrinter: this book is too big to save in one document", { recipeCount, contentBytes });
      reportFailure("too_large");
      ctx.setSaveStatus("error");
      return;
    }
    // Every field that can hold a photo, not just the ones that were easy to
    // remember. A chapter collage defaults to its own recipes' images and a
    // recipe's photo history holds the ones it has worn before, so on a
    // Paprika book both were full of `blob:` URLs going straight into the
    // document. See `materializeProjectPhotos`.
    //
    // The whole book, not a list of its parts: the list left out the opening
    // page (`frontMatter`), and the sweep handed it back blank over the
    // book's own, so every account save dropped the dedication.
    const { photos, uploadedRecipeImages, uploadedUrls } = await ctx.materializePhotos(pending.project);
    // The photos are in; from here on only the write itself is timed.
    stopWatchingUploads?.();
    const project: PrintProject = { ...pending.project, ...photos };
    const saved = ctx.attachedId()
      ? await ctx.saveProject(project)
      : await ctx.adoptProject(ownerUid, project, {
          overwriteExisting: pending.overwriteApproved,
        });
    // Everything below describes THIS write, so a write that has been
    // overtaken says none of it: its revision is behind the one that
    // overtook it, and adopting it here would send the next save into a
    // conflict over a document nothing is actually fighting for.
    if (!current() || !sameBook()) return;
    ctx.noteSaved(saved.id, Number(saved.revision ?? 0), ownerUid);
    rememberWorkingBase(saved.id, Number(saved.revision ?? 0));
    // This write just made THIS mode the last-agreed one — see
    // `lastSavedCookbookModeRef`'s own comment.
    refs.lastSavedCookbookMode.current = Boolean(project.settings.cookbookMode);
    /**
     * The photos are in Storage now, so stop treating the browser's copy as
     * the source.
     *
     * Only after the save has actually landed — the queue must not start
     * claiming a URL for a document that was never written. Before this the
     * working copy kept its `blob:` URLs forever, so every subsequent save
     * fetched, re-encoded and re-uploaded the same photos and orphaned the
     * previous objects. On a four-hundred-photo Paprika library that was the
     * whole library, per edit.
     *
     * Costs one extra autosave: the queue changing is a content change, and
     * the next pass finds nothing left to upload and settles. The content
     * document itself is not rewritten for it — the signature is unchanged,
     * so `savePrintProject` skips that half.
     */
    ctx.adoptUploadedPhotos(uploadedRecipeImages);
    if (uploadedUrls?.size) ctx.adoptUploadedMetaPhotos?.(uploadedUrls);
    if (saved.id !== ctx.metaProjectId()) {
      ctx.setMetaProjectId(saved.id);
    }
    // The baseline describes the book that was WRITTEN, taken from the
    // workspace this document was assembled from. Reading live state here
    // instead meant a save that landed after an edit recorded the edit as
    // saved too, and nothing ever went back for it.
    refs.lastSavedFingerprint.current = printProjectFingerprint(
      pending.items,
      { ...pending.meta, projectId: saved.id },
      pending.layout,
    );
    ctx.setSaveStatus("saved");
    // No toast, even the first time (Amelia, 2026-12-12): people expect work
    // to keep itself, and the header's "Saved" cloud already says it did.
  } catch (error) {
    console.warn("RecipePrinter: could not save project", error);
    if (!current() || !sameBook()) return;
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : undefined;
    if (ctx.isConflictError(error)) {
      reportFailure("conflict", code);
      markWorkingCopyRefused();
      ctx.setSaveStatus("conflict");
    } else if (ctx.adoptionFailed()) {
      reportFailure("adoption", code);
      ctx.setSaveStatus("adoption");
    } else if (saveFailureReason(error) === "permission" && ctx.refreshCredentials && !pending.retriedAfterRefusal) {
      // Refused for credentials, most often stale ones in a tab that just
      // woke (2026-12-10). Refresh them and try once more before saying
      // anything; a second refusal is reported below as a real one. A save
      // already waiting behind this one is newer and goes instead.
      console.warn("RecipePrinter: a save was refused; trying again with fresh credentials");
      await ctx.refreshCredentials().catch(() => undefined);
      if (!current() || !sameBook()) return;
      if (!refs.queuedSave.current) refs.queuedSave.current = { ...pending, retriedAfterRefusal: true };
    } else {
      reportFailure(saveFailureReason(error), code);
      ctx.setSaveStatus("error");
    }
  } finally {
    stopWatchingUploads?.();
    clearTimeout(deadline);
    release();
  }
}
