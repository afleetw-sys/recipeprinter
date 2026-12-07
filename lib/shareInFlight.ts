const inFlight = new Map<string, Promise<unknown>>();

/**
 * One call per key at a time: a caller asking while a call for the same key is
 * still running gets that call's answer (or failure) instead of starting its
 * own. Nothing is kept once it settles, so the next caller always gets a fresh
 * answer: this saves duplicate reads, it is not a cache.
 */
export function shareInFlight<T>(key: string, call: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const started = call().finally(() => inFlight.delete(key));
  inFlight.set(key, started);
  return started;
}
