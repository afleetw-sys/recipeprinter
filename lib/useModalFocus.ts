"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function focusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute("disabled") &&
      element.getAttribute("aria-hidden") !== "true" &&
      element.offsetParent !== null,
  );
}

// Open traps, innermost last. Only the innermost one holds focus: a dialog
// opened over another (Escape on the upgrade asks why, in a second dialog)
// lives in its own portal, outside the first, and the first must not pull
// focus back out of it.
const openTraps: HTMLElement[] = [];

export function useModalFocus(
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  options: { disabled?: boolean; closeDisabled?: boolean } = {},
) {
  const { disabled = false, closeDisabled = false } = options;

  // Hold the callback + flag in refs so the focus-trap effect below depends only
  // on open/disabled — NOT on `onClose`'s identity. Callers routinely pass a
  // fresh `onClose` arrow every render; if that were a dep, the effect would
  // re-run every render, re-running its focus() call. Inside an editable surface
  // (a recipe card's inputs fire onFocus/onBlur → setState) that re-focus churn
  // ping-pongs into an infinite render loop and freezes the page.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeDisabledRef = useRef(closeDisabled);
  closeDisabledRef.current = closeDisabled;

  useEffect(() => {
    if (disabled) return;
    const root = ref.current;
    if (!root) return;
    const dialogRoot = root;

    openTraps.push(dialogRoot);
    const isInnermost = () => openTraps[openTraps.length - 1] === dialogRoot;

    const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = focusableElements(dialogRoot);
    (focusable[0] ?? dialogRoot).focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        // Escape closes the dialog on top, not every one under it.
        if (!isInnermost()) return;
        event.preventDefault();
        if (!closeDisabledRef.current) onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") {
        tabbing = null;
        return;
      }
      if (!isInnermost()) return;
      tabbing = event.shiftKey ? "back" : "forward";
      const currentFocusable = focusableElements(dialogRoot);
      if (currentFocusable.length === 0) {
        event.preventDefault();
        dialogRoot.focus();
        return;
      }

      const first = currentFocusable[0]!;
      const last = currentFocusable[currentFocusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    // Wrapping from the last element is not enough on its own: Safari's Tab
    // skips buttons by default, so from a dialog's last field (with its
    // buttons after it) Tab goes to <body>, and the next Tab into the page
    // behind. So while a Tab is down, focus that lands outside the dialog, or
    // nowhere, is sent back in: to the first element going forward, the last
    // going back. Only during a Tab, so a menu or toast in its own portal that
    // a click focuses is left alone.
    let tabbing: "forward" | "back" | null = null;

    function sendFocusBack(direction: "forward" | "back") {
      const currentFocusable = focusableElements(dialogRoot);
      const target = direction === "back" ? currentFocusable[currentFocusable.length - 1] : currentFocusable[0];
      (target ?? dialogRoot).focus();
    }

    function onFocusIn(event: FocusEvent) {
      if (!tabbing || !isInnermost()) return;
      if (event.target instanceof Node && dialogRoot.contains(event.target)) return;
      sendFocusBack(tabbing);
    }

    function onKeyUp(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      const direction = tabbing;
      tabbing = null;
      if (!direction || !isInnermost()) return;
      if (!dialogRoot.contains(document.activeElement)) sendFocusBack(direction);
    }

    function onPointerDown() {
      tabbing = null;
    }

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("pointerdown", onPointerDown, true);
      const index = openTraps.lastIndexOf(dialogRoot);
      if (index !== -1) openTraps.splice(index, 1);
      // `preventScroll`, because a plain `focus()` scrolls its element into
      // view and the element here is whatever opened the dialog. Returning
      // focus to it is right; dragging the page to it is not — the cook was
      // looking at the overlay, and where the page sat underneath is not ours
      // to change on the way out. It bites hardest on the photo viewer, whose
      // trigger is a thumbnail inside a horizontally scrolling strip near the
      // bottom of the home page, so "reveal it" can move the page in both axes.
      previousActive?.focus({ preventScroll: true });
    };
  }, [ref, disabled]);
}
