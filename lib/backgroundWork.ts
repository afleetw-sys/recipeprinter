/**
 * Work started and not awaited (a save filing its recipes in Your recipes), kept
 * track of so it can be waited for.
 *
 * The app never waits: `inBackground` hands back the same promise, so a
 * rejection surfaces exactly as it did before. Tests do: vitest.setup.ts
 * settles it after every file, so a dynamic import still loading when a file
 * finishes can't land after vitest has torn the file down
 * (EnvironmentTeardownError, which failed `verify` with every test passed).
 *
 * Held on `globalThis` so a test that resets its modules still shares one list
 * with the setup file.
 */
const KEY = "__recipePrinterBackgroundWork";
const pending: Set<Promise<void>> = ((globalThis as Record<string, unknown>)[KEY] ??= new Set<Promise<void>>()) as Set<Promise<void>>;

export function inBackground<T>(work: Promise<T>): Promise<T> {
  const settled = work.then(
    () => undefined,
    () => undefined,
  );
  pending.add(settled);
  void settled.then(() => pending.delete(settled));
  return work;
}

/** Resolves once every piece of background work, including any it started, is done. */
export async function settleBackgroundWork(): Promise<void> {
  while (pending.size > 0) await Promise.all([...pending]);
}
