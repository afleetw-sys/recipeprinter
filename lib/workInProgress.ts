/**
 * Work under way that a page reload would cut off: an import being read, a
 * save to the account, a photo uploading. Each holds while it runs.
 *
 * Read by the stale-build reload (lib/staleBuildRecovery), which waits until
 * nothing is held. Its own module, with no imports, so the import queue, the
 * save path and the photo uploader can all hold without pulling each other (or
 * the recovery) into every page's bundle. Same shape as lib/workingCopyStored.
 */
const held = new Map<string, number>();
const listeners = new Set<() => void>();

/** Holds `kind` until the returned release runs (once; later calls do nothing). */
export function holdWork(kind: string): () => void {
  held.set(kind, (held.get(kind) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (held.get(kind) ?? 1) - 1;
    if (left > 0) held.set(kind, left);
    else held.delete(kind);
    if (held.size === 0) for (const listener of [...listeners]) listener();
  };
}

/** The kinds of work under way now, empty when nothing is. */
export function workInProgress(): string[] {
  return [...held.keys()];
}

/** Calls `listener` each time the last held work is released. Returns its removal. */
export function onWorkSettled(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
