"use client";

/**
 * Would `window.print()` called right now, outside a click, be blocked?
 *
 * WebKit (Safari on the Mac, and every browser on iOS) only opens the print
 * sheet straight away when `print()` runs inside the user's own click. Called
 * from anywhere else — after an `await`, a `requestAnimationFrame`, a timer, a
 * React effect — it is "automatic printing", and Safari answers with its own
 * "This webpage is trying to print" / "blocked from automatically printing"
 * alert, or, after a few of those, with nothing at all. That is exactly what a
 * dead Print button that needs three clicks and a reload looks like.
 *
 * Chromium and Firefox print without a gesture, so this is false there and
 * their behavior is unchanged. Where `navigator.userActivation` exists and is
 * still active (a click moments ago), WebKit will take it too.
 */
export function printNeedsLiveGesture(): boolean {
  if (typeof navigator === "undefined") return false;
  if (!isWebKitPrinter()) return false;
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } })
    .userActivation;
  return !activation?.isActive;
}

/** Safari on the Mac, or any browser on iOS — WebKit's print engine. */
export function isWebKitPrinter(): boolean {
  if (typeof navigator === "undefined") return false;
  if (isIOSPrinter()) return true;
  const ua = navigator.userAgent;
  return /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Android|Firefox|FxiOS/.test(ua);
}

/**
 * Classes /print puts on <html> for this browser's print rules. iOS also keeps
 * a smaller box than the paper for the page, under its own URL/date footer, so
 * Letter pages get a box shaped for that too (lib/printAreaRecordings.ts).
 */
export function printerRootClasses(): string[] {
  if (!isWebKitPrinter()) return [];
  return isIOSPrinter() ? ["rp-webkit-print", "rp-ios-print"] : ["rp-webkit-print"];
}

/** Any browser on an iPhone or iPad, which all print through iOS's sheet. */
export function isIOSPrinter(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}
