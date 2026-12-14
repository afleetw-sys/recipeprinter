import { claimChunkErrorReload, isChunkLoadError } from "@/lib/printErrorRecovery";

/** How long after leaving a field before reloading: the field's edit commits on
    blur and the tab writes its copy (sessionStorage) on the next render. */
const AFTER_EDIT_MS = 500;

function editing(): boolean {
  const active = document.activeElement as HTMLElement | null;
  if (!active || active === document.body) return false;
  return active.isContentEditable || active.matches("input, textarea, select");
}

/**
 * A stale build that broke outside any error page: a script from the old
 * build missing after a deploy, surfacing as an unhandled rejection or a throw
 * in a handler (the error pages reload on their own, `useReloadOnChunkError`).
 * Whatever was loading didn't arrive, and won't until the page reloads.
 *
 * Reloads once, at the first safe moment: at once if the cook isn't typing in
 * a field (or the tab is hidden), otherwise half a second after they leave the
 * field, so the edit in hand is committed and kept in the tab's copy, which the
 * reloaded page opens from. Never twice within 30 seconds
 * (`claimChunkErrorReload`), so a reload that didn't help can't loop.
 *
 * Installed on every route by AnalyticsProvider's tracker, whether or not
 * analytics runs. Returns its uninstall.
 */
export function installStaleBuildRecovery(): () => void {
  let pending = false;
  let timer: number | undefined;

  const tryReload = () => {
    if (!pending) return;
    if (document.visibilityState !== "hidden" && editing()) return;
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
  const onFocusOut = () => {
    if (!pending) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(tryReload, AFTER_EDIT_MS);
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") tryReload();
  };

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  document.addEventListener("focusout", onFocusOut);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    document.removeEventListener("focusout", onFocusOut);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
