import { claimChunkErrorReload, isChunkLoadError } from "@/lib/printErrorRecovery";
import { nothingInHand, onSettling } from "@/lib/quietMoment";
import { workingCopyStored } from "@/lib/workingCopyStored";

/** Whether reloading now would lose nothing the cook has in hand. */
function safeToReload(): boolean {
  return nothingInHand() && workingCopyStored();
}

/**
 * A stale build that broke outside any error page: a script from the old
 * build missing after a deploy, surfacing as an unhandled rejection or a throw
 * in a handler (the error pages reload on their own, `useReloadOnChunkError`).
 * Whatever was loading didn't arrive, and won't until the page reloads.
 *
 * Reloads once, at the first moment it would lose nothing:
 * - no field being typed in, and no dialog open (their drafts aren't in the
 *   book yet);
 * - no import, save or photo upload under way (lib/workInProgress), since a
 *   reload cuts them off and an import would be left "parsing";
 * - the tab's copy stored (lib/workingCopyStored).
 *
 * Then the reload's own pagehide writes the book to the tab's copy (lib/queue,
 * lib/project: recipes, cookbook order, theme, cover) and pushes an unsaved
 * change to the account (autosave's flush on hide), and the reloaded page
 * opens from that copy (openProject's `unsaved_edits_recovered`). It retries
 * half a second after each of those settles. Hidden or not makes no
 * difference: a hidden tab's import still runs and its field still holds
 * text. Never twice within 30 seconds (`claimChunkErrorReload`), so a reload
 * that didn't help can't loop.
 *
 * Installed on every route by AnalyticsProvider's tracker, whether or not
 * analytics runs. Returns its uninstall.
 */
export function installStaleBuildRecovery(): () => void {
  let pending = false;

  const tryReload = () => {
    if (!pending || !safeToReload()) return;
    pending = false;
    if (claimChunkErrorReload()) window.location.reload();
  };
  const onFailure = (failure: unknown) => {
    if (!(failure instanceof Error) || !isChunkLoadError(failure)) return;
    pending = true;
    tryReload();
  };
  const onError = (event: ErrorEvent) => onFailure(event.error);
  const onRejection = (event: PromiseRejectionEvent) => onFailure(event.reason);

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  // Leaving a field or closing a dialog (focus leaves it), or the tab's copy
  // storing again on a later edit.
  document.addEventListener("visibilitychange", tryReload);
  const stopSettling = onSettling(tryReload);
  return () => {
    stopSettling();
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    document.removeEventListener("visibilitychange", tryReload);
  };
}
