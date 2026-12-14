import { isChunkLoadError, isStaleModuleError } from "@/lib/printErrorRecovery";

/** Waits between tries. Short, then longer: a dropped connection that's coming
 *  back (a laptop waking, a train out of a tunnel) usually takes a few seconds. */
const RETRY_DELAYS_MS = [1_000, 3_000] as const;
/** How long an offline browser is waited on before one more try anyway. */
const ONLINE_WAIT_MS = 30_000;

function waitForOnline(): Promise<void> {
  if (typeof navigator === "undefined" || navigator.onLine !== false) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener("online", done);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(done, ONLINE_WAIT_MS);
    window.addEventListener("online", done);
  });
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * For a `dynamic()` / `import()` loader: asks again for a chunk that failed to
 * download, after the connection is back. One failed download used to take the
 * whole page down to the error screen (2026-11-27, "Claim Pro" in the sale
 * banner on a connection that had just dropped). Webpack forgets a failed chunk,
 * so calling the loader again really does fetch it again.
 *
 * Only download failures are retried; any other error is a bug in the module
 * and is thrown at once. If every try fails, the last error is thrown, and the
 * error page reloads (`useReloadOnChunkError`), which also covers a chunk that
 * is gone because a deploy replaced it.
 */
export async function retryChunkLoad<T>(load: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await load();
    } catch (error) {
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined || !(error instanceof Error) || !isChunkLoadError(error)) throw error;
      // A module the old build can't find stays missing; the error page's reload fixes it.
      if (isStaleModuleError(error)) throw error;
      await waitForOnline();
      await wait(delay);
    }
  }
}
