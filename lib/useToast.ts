import { useCallback, useEffect, useState } from "react";

/** How long a toast stays up before it dismisses itself. */
export const TOAST_DURATION_MS = 5200;

/** `done`: something finished, with the next step on it ("Ready for your
    next recipe?" after a print). Shown with a check. */
export type ToastTone = "info" | "error" | "done";

/**
 * The print page's one toast: a message, how long it lives, and how to clear it.
 *
 * When to toast. Only when at least one of these is true:
 *   1. It failed, and there is no inline place to say so.
 *   2. It carries the only way to act on what just happened (Undo, Upgrade).
 *   3. The next step depends on it ("tap Print").
 *   4. The change landed somewhere the cook can't see from where they acted
 *      (a move made from the page while the rail is off screen), or the app
 *      did it on its own with nobody pressing anything (the first autosave).
 * Never toast to confirm what the cook did and can already see (a sort, a
 * move or a new chapter in the rail), to confirm a cancel they chose, or to
 * report that nothing happened ("no purchases found" on an ordinary sign-in).
 *
 * Pulled out of app/print/page.tsx unchanged. `showToast` and `clearToast` are
 * plain functions, not `useCallback`s, on purpose: on the page they were a fresh
 * function every render, and the purchase hooks they are handed to were written
 * against that. Making them stable would be a change to those hooks' effects,
 * not a tidy-up, so it does not belong in a move.
 */
/** A toast's one button (Undo, Upgrade). It belongs to the message it was
    shown with: any other message, a dismissal or the timeout takes it away. */
export interface ToastAction {
  label: string;
  run: () => void;
}

interface ToastState {
  message: string | null;
  tone: ToastTone;
  action: ToastAction | null;
}

export function useToast() {
  // One value, so a message and its action are set, replaced and cleared
  // together. The action used to live in the page and be matched to the
  // toast by its words, so a copy edit could silently drop Undo (A-12).
  const [toast, setToast] = useState<ToastState>({ message: null, tone: "info", action: null });

  // Keyed on the message: a new message restarts the clock, but showing the
  // same text again while it is still up does not.
  useEffect(() => {
    if (!toast.message) return;
    const timeout = window.setTimeout(() => setToast((current) => ({ ...current, message: null, action: null })), TOAST_DURATION_MS);
    return () => window.clearTimeout(timeout);
  }, [toast.message]);

  /** A new message with no action: whatever action the last one had goes. */
  const setToastMessage = useCallback((message: string | null) => {
    setToast((current) => ({ ...current, message, action: null }));
  }, []);

  /** Only the colour and announcement; the message and its action stay. */
  const setToastTone = useCallback((tone: ToastTone) => {
    setToast((current) => ({ ...current, tone }));
  }, []);

  const showToast = useCallback((message: string, action: ToastAction | null = null) => {
    setToast({ message, tone: "info", action });
  }, []);

  /** A failure the cook needs to notice: red, and announced assertively to
      screen readers. Import failures do not come through here (they hold their
      own page); sign-in and purchase failures do. */
  const showErrorToast = useCallback((message: string, action: ToastAction | null = null) => {
    setToast({ message, tone: "error", action });
  }, []);

  /** Something finished, with what to do next as its action. */
  const showDoneToast = useCallback((message: string, action: ToastAction | null = null) => {
    setToast({ message, tone: "done", action });
  }, []);

  const clearToast = useCallback(() => {
    setToast((current) => ({ ...current, message: null, action: null }));
  }, []);

  return {
    toastMessage: toast.message,
    setToastMessage,
    toastTone: toast.tone,
    setToastTone,
    toastAction: toast.action,
    showToast,
    showErrorToast,
    showDoneToast,
    clearToast,
  };
}
