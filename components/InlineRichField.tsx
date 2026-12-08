"use client";

import type { ElementProps } from "@/lib/pageLooks";
import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { nodesToRichText, richTextToHtml, type RichTextReadOptions } from "@/lib/richText";
import { NOTE_SOFT_BREAK, softBreaksAsNewlines } from "@/lib/noteLines";

/**
 * An inline field that shows bold and italic as bold and italic.
 *
 * UNCONTROLLED on purpose, and this is the performance story rather than a
 * shortcut. The textarea it replaces was controlled: every keystroke set React
 * state, which re-rendered the active card — and the active card is the one
 * carrying the hidden measurement probes. Here the DOM is the source of truth
 * for as long as the field has focus, and React is told nothing until the edit
 * is committed. Typing costs one browser input event and no render at all, so
 * this is strictly less work per keystroke than what it replaces.
 *
 * That is also why the seeded HTML is frozen in a ref, as one object.
 * `dangerouslySetInnerHTML` rewrites the field when it's handed a different
 * object, so a parent re-render leaves the user's DOM and caret alone only as
 * long as the very same object comes back every time.
 *
 * Selection, caret and undo are the browser's own (`execCommand`). It is a
 * deprecated API that every engine still implements and nothing has replaced;
 * re-implementing bold-a-selection on top of Range would be a large amount of
 * fragile code to do worse.
 */
/** Plain-text offsets into a field. Equal ends are a caret; unequal ones are
    a selection carried over from the text the field replaced. */
export type CaretRange = { start: number; end: number };

export function InlineRichField({
  value,
  className,
  ariaLabel,
  caret,
  onCommit,
  onCancel,
  onSplit,
  softBreaks = false,
  elementProps,
}: {
  /** Marker text. Read ONCE — see the ref below. */
  value: string;
  className?: string;
  ariaLabel: string;
  /** Where to put the caret, or what to select, as offsets into the plain
      text. */
  caret?: CaretRange | null;
  onCommit: (value: string) => void;
  onCancel: () => void;
  /** Enter splits the line here, for ingredients and steps. Absent = Enter
      finishes the edit, which is what the single-value fields want. */
  onSplit?: (before: string, after: string) => void;
  /** Shift+Return breaks the line here and stays in it, kept as
      `NOTE_SOFT_BREAK` (lib/noteLines.ts): a note's next line under the same
      bullet or number, while Return alone still splits (`onSplit`). */
  softBreaks?: boolean;
  /** A page part's marker and size (lib/pageLooks.tsx), when the field IS
      the part rather than a line inside one. */
  elementProps?: ElementProps;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // The object itself, not just its string, is kept: the app's React
  // re-applies `dangerouslySetInnerHTML` whenever it gets a new object, so a
  // fresh `{ __html }` on each render put the field back to where the edit
  // began whenever the card redrew around it, losing what was typed
  // (e2e/open-field-keeps-typing.spec.ts).
  const initialHtml = useRef({ __html: richTextToHtml(softBreaks ? softBreaksAsNewlines(value) : value) });
  // A `<br>` is a break inside the line where those are kept, and a block
  // (a pasted line) is still a line of its own.
  const readOptions = softBreaks ? { lineBreak: NOTE_SOFT_BREAK } : undefined;
  // Escape must not let the blur that follows it commit the abandoned text.
  const cancelled = useRef(false);
  // The mount-only listener below has to call the CURRENT `onSplit`, and a
  // closure over the first render's would split against a stale row.
  const onSplitRef = useRef(onSplit);
  onSplitRef.current = onSplit;
  // Whether Shift is down. A soft keyboard's Return arrives as a `beforeinput`,
  // not a keydown, and Shift+Enter arrives as the same input type a bare Return
  // does on some of them — this is what tells the two apart.
  const shiftDown = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    try {
      // `<b>`/`<i>` rather than `<span style>`: the serializer reads tags, and
      // this is the browser-level switch that decides which one you get.
      document.execCommand("styleWithCSS", false, "false");
    } catch {
      // Not fatal — a browser that refuses this still produces tags.
    }
    const end = plainTextLength(el);
    placeSelection(el, caret?.start ?? end, caret?.end ?? end);

    // Return on a phone. Soft keyboards do not send a usable `keydown` for it:
    // Android's arrives as key "Unidentified" (keyCode 229), so `handleKeyDown`
    // never saw an Enter and the field took a hard line break inside the line
    // instead of starting the next one. `beforeinput` is the event every
    // keyboard agrees on. Native rather than React's `onBeforeInput`, which is
    // a synthetic of `keypress` and not this event.
    const onBeforeInput = (event: InputEvent) => {
      const paragraph = event.inputType === "insertParagraph";
      // A row that splits can't show a break inside it (see handleKeyDown), so
      // Shift only keeps a line break in the fields that print one: a note
      // line, and the fields Return finishes.
      const lineBreak =
        event.inputType === "insertLineBreak" &&
        !(shiftDown.current && softBreaks) &&
        (Boolean(onSplitRef.current) || !shiftDown.current);
      if (!paragraph && !lineBreak) return;
      event.preventDefault();
      const split = onSplitRef.current;
      if (split) split(...splitAtCaret(el, readOptions));
      else el.blur();
    };
    el.addEventListener("beforeinput", onBeforeInput);
    return () => el.removeEventListener("beforeinput", onBeforeInput);
    // Mount only: re-running this would fight the caret on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const read = () => (ref.current ? nodesToRichText(ref.current, readOptions) : value);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    shiftDown.current = event.shiftKey;
    if ((event.metaKey || event.ctrlKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "b" || key === "i") {
        event.preventDefault();
        document.execCommand(key === "b" ? "bold" : "italic");
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      cancelled.current = true;
      onCancel();
      ref.current?.blur();
      return;
    }
    // On a Mac, Home, End, Page Up and Page Down don't move the caret: the
    // browser scrolls the page with them, and the page here is the deck. End
    // pressed to reach the end of a line scrolled the deck onto another
    // spread, which closed the line, and the rest of the typing went to the
    // deck: every Space paged on towards the back cover
    // (e2e/neighbour-line-keeps-typing.spec.ts). In a field they are caret
    // keys everywhere, as they already are on Windows.
    const caretMove = CARET_KEYS[event.key];
    if (caretMove && !event.altKey) {
      event.preventDefault();
      window.getSelection()?.modify(event.shiftKey ? "extend" : "move", ...caretMove);
      return;
    }
    // Shift+Return in an ingredient or step used to put a line break inside the
    // row. The card prints a row on one line, so the break vanished on save and
    // the halves ran together; there, any Return starts the next row.
    // Shift+Return in a note line is the browser's own line break, kept.
    if (event.key === "Enter" && event.shiftKey && softBreaks) return;
    if (event.key === "Enter" && (!event.shiftKey || onSplit)) {
      event.preventDefault();
      const el = ref.current;
      if (onSplit && el) {
        onSplit(...splitAtCaret(el, readOptions));
        return;
      }
      el?.blur();
    }
  };

  return (
    <div
      {...elementProps}
      ref={ref}
      role="textbox"
      aria-label={ariaLabel}
      aria-multiline="true"
      contentEditable
      suppressContentEditableWarning
      className={className}
      dangerouslySetInnerHTML={initialHtml.current}
      onKeyDown={handleKeyDown}
      onKeyUp={(event) => {
        shiftDown.current = event.shiftKey;
      }}
      onBlur={() => {
        if (cancelled.current) return;
        onCommit(read());
      }}
      onPaste={(event) => {
        // Plain text only. A paste from a recipe site otherwise arrives as its
        // markup, and everything the serializer cannot read would be dropped
        // silently on the next commit.
        event.preventDefault();
        const text = event.clipboardData.getData("text/plain");
        document.execCommand("insertText", false, text.replace(/\r\n?/g, "\n"));
      }}
    />
  );
}

/** The keys a browser on a Mac scrolls the page with, as the caret moves they
    make in a text field elsewhere: Home and End to the ends of the line, Page
    Up and Page Down to the ends of the field. */
const CARET_KEYS: Record<string, [direction: "backward" | "forward", granularity: string]> = {
  Home: ["backward", "lineboundary"],
  End: ["forward", "lineboundary"],
  PageUp: ["backward", "documentboundary"],
  PageDown: ["forward", "documentboundary"],
};

/** Text length as the reader counts it, ignoring how it is marked up. */
function plainTextLength(el: HTMLElement): number {
  return el.textContent?.length ?? 0;
}

/** Where a plain-text offset lands in the tree, as a DOM position. */
function positionAt(el: HTMLElement, offset: number): { node: Node; offset: number } {
  let remaining = Math.max(0, offset);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  if (!node) return { node: el, offset: el.childNodes.length };
  while (node) {
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) return { node, offset: remaining };
    remaining -= length;
    const next = walker.nextNode();
    if (!next) return { node, offset: length };
    node = next;
  }
  return { node: el, offset: el.childNodes.length };
}

/** Selects from one plain-text offset to another (a caret when they match),
    wherever those land in the tree. */
function placeSelection(el: HTMLElement, start: number, end: number): void {
  const selection = window.getSelection();
  if (!selection) return;
  const from = positionAt(el, Math.min(start, end));
  const to = positionAt(el, Math.max(start, end));
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** The line either side of the caret, each as marker text — so a split keeps
    the formatting that was on each half. */
function splitAtCaret(el: HTMLElement, options?: RichTextReadOptions): [string, string] {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return [nodesToRichText(el, options), ""];
  const caret = selection.getRangeAt(0);

  const before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(caret.startContainer, caret.startOffset);

  const after = document.createRange();
  after.selectNodeContents(el);
  after.setStart(caret.endContainer, caret.endOffset);

  // `cloneContents` hands back a fragment, whose `childNodes` is exactly what
  // the serializer walks.
  const asText = (range: Range) =>
    nodesToRichText({ nodeType: 1, nodeName: "DIV", childNodes: range.cloneContents().childNodes }, options);

  return [asText(before), asText(after)];
}
