import { onWorkSettled, workInProgress } from "@/lib/workInProgress";

/** How long after the last thing in hand settles before acting: a field's edit
    commits on blur, and the tab writes its copy (sessionStorage) on the next
    render or the copy's short throttle. */
export const AFTER_EDIT_MS = 500;

function editing(): boolean {
  const active = document.activeElement as HTMLElement | null;
  if (!active || active === document.body) return false;
  return active.isContentEditable || active.matches("input, textarea, select");
}

/** A dialog or sheet holds its draft (a cover being written, a theme being
    tried) in its own state until it is applied. */
function dialogOpen(): boolean {
  return Boolean(document.querySelector('[aria-modal="true"], dialog[open]'));
}

/** Whether the book could be replaced on the page now without taking anything
    from the cook's hands: no field being typed in, no dialog open, and no
    import, save or photo upload under way (lib/workInProgress). `own` is work
    the caller itself is holding. */
export function nothingInHand(own?: string): boolean {
  return !editing() && !dialogOpen() && workInProgress().every((kind) => kind === own);
}

/**
 * Calls `onSettled` half a second after something in hand settles: leaving a
 * field, closing a dialog (focus leaves it), or the last work finishing. It
 * may still not be a quiet moment; the caller checks. Returns its removal.
 */
export function onSettling(onSettled: () => void): () => void {
  let timer: number | undefined;
  const later = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(onSettled, AFTER_EDIT_MS);
  };
  document.addEventListener("focusout", later);
  const stopWatchingWork = onWorkSettled(later);
  return () => {
    window.clearTimeout(timer);
    stopWatchingWork();
    document.removeEventListener("focusout", later);
  };
}
