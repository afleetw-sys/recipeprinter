/**
 * Contextual tips: a small pointer to a control, shown once, when someone is
 * doing by hand what that control does for them (the photo-style tip, the
 * Change recipe tip). Each decides for itself when it is earned; what they
 * share is that once shown, it is never shown again on this device. A tip that
 * keeps coming back after it was answered is a nag.
 *
 * Marked when SHOWN, not when answered, so a reload before answering does not
 * bring it back.
 */

export type ContextualTipKey = "rp-photo-style-tip-seen" | "rp-change-recipe-tip-seen" | "rp-change-recipe-used";

export function tipSeen(key: ContextualTipKey): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markTipSeen(key: ContextualTipKey): void {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Private mode or a full origin: the tip may come back next visit, which
    // is the lesser harm than not offering it at all.
  }
}
