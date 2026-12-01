// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { retryChunkLoad } from "./retryChunkLoad";

/**
 * 2026-11-27: "Claim Pro" in the sale banner loads the upgrade dialog's code on
 * the press. On a Windows Chrome whose connection had just dropped, both of its
 * chunks failed to download once, and that single failure took the whole home
 * page down to "This page ran into a problem". The files were fine (they served
 * 200 a minute later); nothing asked for them a second time.
 */
const chunkError = () => Object.assign(new Error("Loading chunk 6140 failed."), { name: "ChunkLoadError" });

function setOnline(online: boolean) {
  Object.defineProperty(navigator, "onLine", { value: online, configurable: true });
}

afterEach(() => {
  vi.useRealTimers();
  setOnline(true);
});

describe("retryChunkLoad", () => {
  test("a chunk that fails to download is asked for again, after the connection is back, and only chunk failures are", async () => {
    vi.useFakeTimers();

    // A blip: fails, then arrives.
    let calls = 0;
    const blip = retryChunkLoad(() => (++calls === 1 ? Promise.reject(chunkError()) : Promise.resolve("dialog")));
    await vi.runAllTimersAsync();
    await expect(blip).resolves.toBe("dialog");
    expect(calls).toBe(2);

    // Offline: waits for the connection rather than spending its tries on a dead one.
    setOnline(false);
    calls = 0;
    const offline = retryChunkLoad(() => (++calls === 1 ? Promise.reject(chunkError()) : Promise.resolve("menu")));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toBe(1);
    setOnline(true);
    window.dispatchEvent(new Event("online"));
    await vi.runAllTimersAsync();
    await expect(offline).resolves.toBe("menu");
    expect(calls).toBe(2);

    // Never fixes itself: gives up, so the error page can reload.
    calls = 0;
    const dead = retryChunkLoad(() => {
      calls++;
      return Promise.reject(chunkError());
    });
    const deadSettled = expect(dead).rejects.toThrow("Loading chunk");
    await vi.runAllTimersAsync();
    await deadSettled;
    expect(calls).toBeGreaterThan(1);
    expect(calls).toBeLessThan(6);

    // A real bug in the module isn't a download problem: thrown at once.
    calls = 0;
    const broken = retryChunkLoad(() => {
      calls++;
      return Promise.reject(new TypeError("x is not a function"));
    });
    await expect(broken).rejects.toThrow("x is not a function");
    expect(calls).toBe(1);
  });
});
