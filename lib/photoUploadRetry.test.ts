import { describe, expect, it, vi } from "vitest";
import { createPhotoUploadRetry, PHOTO_NUDGE_MIN_GAP_MS, PHOTO_RETRY_DELAYS_MS } from "@/lib/photoUploadRetry";

/* 2026-12-16: a photo whose upload failed during a save stayed phone-only
 * until the cook next edited the book, so on her other computer it showed
 * "Photo unavailable" and could not be exported. Each transition of the retry
 * is pinned here. */

function harness(pending: number[]) {
  const timers: { run: () => void; ms: number }[] = [];
  const saves: number[] = [];
  const gaveUp: number[] = [];
  let busy = false;
  const clock = { now: 0 };
  const retry = createPhotoUploadRetry({
    now: () => clock.now,
    pendingPhotos: async () => pending[0] ?? 0,
    canSave: () => !busy,
    save: () => saves.push(saves.length + 1),
    onGiveUp: (count) => gaveUp.push(count),
    setTimer: (run, ms) => {
      const timer = { run, ms };
      timers.push(timer);
      return timer;
    },
    clearTimer: (timer) => {
      const index = timers.indexOf(timer as (typeof timers)[number]);
      if (index >= 0) timers.splice(index, 1);
    },
  });
  /** Runs the next timer and lets its async work finish. */
  const tick = async () => {
    const next = timers.shift();
    next?.run();
    await vi.waitFor(() => undefined);
    await Promise.resolve();
    return next?.ms;
  };
  return { retry, timers, saves, gaveUp, tick, clock, setBusy: (value: boolean) => (busy = value), pending };
}

describe("retrying photos a save could not upload", () => {
  it("does nothing when every photo is in Storage", async () => {
    const h = harness([0]);
    await h.retry.settled();
    expect(h.timers).toHaveLength(0);
    expect(h.saves).toHaveLength(0);
  });

  it("saves again after each delay in turn, then gives up once and reports", async () => {
    const h = harness([3]);
    const waited: (number | undefined)[] = [];
    for (let i = 0; i < PHOTO_RETRY_DELAYS_MS.length; i += 1) {
      await h.retry.settled();
      waited.push(await h.tick());
    }
    expect(waited).toEqual([...PHOTO_RETRY_DELAYS_MS]);
    expect(h.saves).toHaveLength(PHOTO_RETRY_DELAYS_MS.length);
    await h.retry.settled();
    await h.retry.settled();
    expect(h.timers).toHaveLength(0);
    expect(h.gaveUp).toEqual([3]);
  });

  it("stops retrying once the photos are uploaded, and starts over the next time", async () => {
    const h = harness([2]);
    await h.retry.settled();
    await h.tick();
    h.pending[0] = 0;
    await h.retry.settled();
    expect(h.timers).toHaveLength(0);
    h.pending[0] = 1;
    await h.retry.settled();
    expect(h.timers[0]?.ms).toBe(PHOTO_RETRY_DELAYS_MS[0]);
  });

  it("leaves a save in flight alone; that save's end schedules the next try", async () => {
    const h = harness([1]);
    await h.retry.settled();
    h.setBusy(true);
    await h.tick();
    expect(h.saves).toHaveLength(0);
    h.setBusy(false);
    await h.retry.settled();
    expect(h.timers[0]?.ms).toBe(PHOTO_RETRY_DELAYS_MS[0]);
  });

  it("tries at once when the tab comes back, even after giving up", async () => {
    const h = harness([1]);
    for (let i = 0; i <= PHOTO_RETRY_DELAYS_MS.length; i += 1) {
      await h.retry.settled();
      await h.tick();
    }
    expect(h.gaveUp).toEqual([1]);
    const before = h.saves.length;
    // Not again within a minute of the last try: each one re-runs the sweep.
    await h.retry.nudge();
    expect(h.saves).toHaveLength(before);
    h.clock.now += PHOTO_NUDGE_MIN_GAP_MS;
    await h.retry.nudge();
    expect(h.saves).toHaveLength(before + 1);
    await h.retry.settled();
    expect(h.timers[0]?.ms).toBe(PHOTO_RETRY_DELAYS_MS[1]);
  });

  it("does nothing after it is stopped", async () => {
    const h = harness([1]);
    h.retry.stop();
    await h.retry.settled();
    await h.retry.nudge();
    expect(h.timers).toHaveLength(0);
    expect(h.saves).toHaveLength(0);
  });
});
