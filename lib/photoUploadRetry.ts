/**
 * Keeps trying to put a book's phone-only photos into Storage.
 *
 * A save uploads every photo still held by this browser (`blob:` / `data:`),
 * and one it cannot upload stays in the saved book as a link only this
 * browser can open (lib/photoStorage `materializeOrKeep`). Nothing tried
 * again: the save said "Saved", and the photo stayed phone-only until the cook
 * happened to edit the book again. On every other device it showed "Photo
 * unavailable", and an export from there could not include it (2026-12-16: a
 * cook working on an iPhone and a Windows PC).
 *
 * So after a save settles with such photos still in the book, it saves again
 * after 30 seconds, 2 minutes, 10 minutes and 30 minutes, and whenever the tab
 * comes back into view or back online. Each save runs the upload sweep; a photo
 * that uploads becomes a Storage link and the next autosave writes it. After the
 * last delay it stops and reports once, until the tab is shown again.
 */
export const PHOTO_RETRY_DELAYS_MS = [30_000, 120_000, 600_000, 1_800_000] as const;

/** The tab coming back retries at most this often: each try re-runs the
    upload sweep, which is real work on a big book. */
export const PHOTO_NUDGE_MIN_GAP_MS = 60_000;

export interface PhotoUploadRetryDeps {
  /** How many photos in the book this page can still read but are not in
      Storage. Dead links (a photo another device holds) are not counted: no
      save here can upload them. */
  pendingPhotos: () => Promise<number>;
  /** Whether a save may start now (signed in, autosaving, nothing in flight). */
  canSave: () => boolean;
  save: () => void;
  /** Told once when the last retry has passed and photos are still pending. */
  onGiveUp?: (pending: number) => void;
  now?: () => number;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

export interface PhotoUploadRetry {
  /** A save just finished, either way. */
  settled: () => Promise<void>;
  /** The tab came back into view or back online: try now, from the start. */
  nudge: () => Promise<void>;
  stop: () => void;
}

export function createPhotoUploadRetry(deps: PhotoUploadRetryDeps): PhotoUploadRetry {
  const setTimer = deps.setTimer ?? ((run, ms) => setTimeout(run, ms));
  const clearTimer = deps.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  const now = deps.now ?? (() => Date.now());
  let attempt = 0;
  let lastSaveAt = -Infinity;
  let timer: unknown;
  let gaveUp = false;
  let stopped = false;

  const cancel = () => {
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
  };

  const fire = async () => {
    timer = undefined;
    if (stopped) return;
    if ((await deps.pendingPhotos()) === 0) {
      attempt = 0;
      return;
    }
    // A save already running will call `settled` when it ends.
    if (!deps.canSave()) return;
    attempt += 1;
    lastSaveAt = now();
    deps.save();
  };

  return {
    async settled() {
      cancel();
      if (stopped) return;
      const pending = await deps.pendingPhotos();
      if (pending === 0) {
        attempt = 0;
        gaveUp = false;
        return;
      }
      if (attempt >= PHOTO_RETRY_DELAYS_MS.length) {
        if (!gaveUp) {
          gaveUp = true;
          deps.onGiveUp?.(pending);
        }
        return;
      }
      timer = setTimer(() => void fire(), PHOTO_RETRY_DELAYS_MS[attempt]);
    },
    async nudge() {
      if (stopped || now() - lastSaveAt < PHOTO_NUDGE_MIN_GAP_MS) return;
      cancel();
      attempt = 0;
      gaveUp = false;
      await fire();
    },
    stop() {
      stopped = true;
      cancel();
    },
  };
}
