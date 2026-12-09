import type { KeyboardEvent } from "react";

/**
 * Home, End, Page Up and Page Down as caret keys in every field on the deck.
 *
 * On a Mac a browser doesn't move the caret with them: it scrolls the page,
 * and on /print the page is the deck. Pressed in an ingredient line, the
 * title, servings or any other field, the deck scrolled onto another spread,
 * which closed the field, and the rest of the typing went to the deck, where
 * every Space paged on towards the back cover. Recorded on this Mac in
 * Chromium and WebKit for lines (contenteditable), the title (a textarea) and
 * details (inputs); e2e/neighbour-line-keeps-typing.spec.ts.
 *
 * In a field they now do what they do on Windows and Linux: Home and End go to
 * the ends of the line, Page Up and Page Down to the ends of the field, Shift
 * extends the selection. `Selection.modify` moves the caret in inputs and
 * textareas as well as contenteditable (recorded in both engines).
 */
const CARET_KEYS: Record<string, [direction: "backward" | "forward", granularity: string]> = {
  Home: ["backward", "lineboundary"],
  End: ["forward", "lineboundary"],
  PageUp: ["backward", "documentboundary"],
  PageDown: ["forward", "documentboundary"],
};

function isField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && !["checkbox", "radio", "range", "button", "submit", "file", "color"].includes(target.type)) ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/** For the deck's capture-phase keydown: turns a scrolling key in a field
    into the caret move it makes elsewhere. */
export function keepCaretKeysInField(event: KeyboardEvent<HTMLElement>): void {
  const move = CARET_KEYS[event.key];
  if (!move || event.altKey || event.metaKey || event.ctrlKey || !isField(event.target)) return;
  event.preventDefault();
  window.getSelection()?.modify(event.shiftKey ? "extend" : "move", ...move);
}
