/**
 * Bold and italic inside a recipe's own text.
 *
 * Stored as markers in the SAME plain strings the fields already hold —
 * `**bold**`, `*italic*` — rather than as HTML or a new node type. Three
 * reasons, all of them about what already exists:
 *
 *  - nothing in the saved document changes shape, so every cookbook saved
 *    before this opens unchanged and no migration is needed;
 *  - a marker that is never parsed degrades to visible punctuation, not to a
 *    broken page — which is the failure you want in a book someone prints.
 *
 * The fields were plain `<textarea>`/`<input>` when this was written, and
 * wrapping a selection was something those could do natively — so this module
 * also carried `toggleRichText`, which rewrote a string around a selection the
 * way Cmd+B does. The fields are `contentEditable` now (see
 * components/InlineRichField.tsx); the browser applies the styling itself
 * through `document.execCommand`, and the DOM is converted back to markers on
 * blur by `nodesToRichText` below. That made the selection-editing half dead
 * code, and it has been removed. The storage format survived the change on the
 * two reasons above, which is the point of having chosen it for those.
 *
 * The cost is that `*` becomes meaningful, so parsing is deliberately strict:
 * a marker only opens when it is followed by non-space and only closes when
 * preceded by non-space, and an unmatched marker stays literal. "2 * 3" and a
 * lone asterisk survive as themselves.
 */

export interface RichTextSegment {
  text: string;
  bold: boolean;
  italic: boolean;
}

const BOLD = "**";
const ITALIC = "*";

/**
 * Splits text into styled runs. Never throws, never drops characters: the
 * concatenated `text` of the result always equals the input with its matched
 * markers removed, which is what `stripRichText` returns.
 */
export function parseRichText(input: string): RichTextSegment[] {
  const segments: RichTextSegment[] = [];
  let plain = "";
  let bold = false;
  let italic = false;
  let i = 0;

  const flush = () => {
    if (plain) segments.push({ text: plain, bold, italic });
    plain = "";
  };

  // A marker only counts when the run it opens is actually closed later, so an
  // unmatched `*` is punctuation rather than a switch that never flips back.
  const closes = (marker: string, from: number): boolean => {
    for (let j = from; j <= input.length - marker.length; j += 1) {
      if (!input.startsWith(marker, j)) continue;
      if (marker === ITALIC && input.startsWith(BOLD, j)) continue;
      if (/\s/.test(input[j - 1] ?? " ")) continue;
      return true;
    }
    return false;
  };

  while (i < input.length) {
    const isBold = input.startsWith(BOLD, i);
    const isItalic = !isBold && input.startsWith(ITALIC, i);
    const marker = isBold ? BOLD : isItalic ? ITALIC : null;

    if (marker) {
      const active = isBold ? bold : italic;
      const next = input[i + marker.length];
      const prev = input[i - 1];
      // Opening: must be followed by something other than space.
      const opening = !active && next !== undefined && !/\s/.test(next) && closes(marker, i + marker.length);
      // Closing: must be preceded by something other than space.
      const closing = active && prev !== undefined && !/\s/.test(prev);
      if (opening || closing) {
        flush();
        if (isBold) bold = !bold;
        else italic = !italic;
        i += marker.length;
        continue;
      }
    }
    plain += input[i];
    i += 1;
  }

  flush();
  return segments;
}

/** The text without its formatting markers — what layout measures, and what
    goes anywhere styling cannot follow (contents entries, rail labels, the
    document title, a filename). */
export function stripRichText(input: string): string {
  return parseRichText(input)
    .map((segment) => segment.text)
    .join("");
}

/* ── contentEditable ⇄ markers ─────────────────────────────────────────────
   The field edits real formatting, so the DOM is the source of truth while it
   is focused and the marker string is what gets stored on blur. Both
   directions live here, beside the parser, so a round trip cannot drift. */

/** The bit of a DOM node these need. Kept structural rather than importing DOM
    types so the conversion can be exercised in the node test environment. */
export interface NodeLike {
  nodeType: number;
  nodeName: string;
  textContent?: string | null;
  childNodes?: ArrayLike<NodeLike>;
}

const TEXT_NODE = 3;
const BOLD_TAGS = new Set(["B", "STRONG"]);
const ITALIC_TAGS = new Set(["I", "EM"]);
/** Elements that sit on lines of their own: what a browser wraps each line
    of a contentEditable in, and what a pasted page's lines arrive as. */
const BLOCK_TAGS = new Set(["DIV", "P", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "TR"]);

/** Segments → the stored marker string. Adjacent runs of the same style are
    merged, so a browser that split a word across two `<b>` elements (they do)
    does not store `**a****b**`. */
export function segmentsToRichText(segments: readonly RichTextSegment[]): string {
  let out = "";
  let bold = false;
  let italic = false;
  for (const segment of segments) {
    if (!segment.text) continue;
    if (segment.italic !== italic && !segment.italic) out += ITALIC;
    if (segment.bold !== bold && !segment.bold) out += BOLD;
    if (segment.bold !== bold && segment.bold) out += BOLD;
    if (segment.italic !== italic && segment.italic) out += ITALIC;
    out += segment.text;
    bold = segment.bold;
    italic = segment.italic;
  }
  if (italic) out += ITALIC;
  if (bold) out += BOLD;
  return out;
}

/** A contentEditable subtree → styled segments. Unknown elements contribute
    their text and nothing else, which is what makes pasted markup harmless. */
export function nodesToSegments(root: NodeLike, options: RichTextReadOptions = {}): RichTextSegment[] {
  const br = options.lineBreak ?? "\n";
  const segments: RichTextSegment[] = [];
  // A block starts its own line, as it does on screen, and whatever follows a
  // block starts the next one. Chrome turns pasted lines into one <div> each
  // (a blank line is <div><br></div>), so without this, lines with no blank
  // between them were stored glued together. The break after a block waits
  // for something to follow it, so the field never ends on an empty line, and
  // the <br> a browser leaves at the end of a block lands on a line that has
  // already ended, so it adds nothing.
  let breakPending = false;
  const endsLine = () => segments.length === 0 || segments[segments.length - 1].text.endsWith("\n");
  const lineBreak = (bold: boolean, italic: boolean) => {
    if (!endsLine()) segments.push({ text: "\n", bold, italic });
  };
  const settle = (bold: boolean, italic: boolean) => {
    if (breakPending) lineBreak(bold, italic);
    breakPending = false;
  };

  const walk = (node: NodeLike, bold: boolean, italic: boolean) => {
    if (node.nodeType === TEXT_NODE) {
      // A field that keeps white space (`pre-wrap`) takes Shift+Return as a
      // "\n" in its text rather than a <br> (Chrome does), and it is the
      // same break.
      const raw = node.textContent ?? "";
      const text = options.lineBreak ? raw.split("\n").join(br) : raw;
      if (!text) return;
      settle(bold, italic);
      segments.push({ text, bold, italic });
      return;
    }
    if (node.nodeName === "BR") {
      settle(bold, italic);
      segments.push({ text: br, bold, italic });
      return;
    }
    const block = BLOCK_TAGS.has(node.nodeName);
    if (block) {
      breakPending = false;
      lineBreak(bold, italic);
    }
    const nextBold = bold || BOLD_TAGS.has(node.nodeName);
    const nextItalic = italic || ITALIC_TAGS.has(node.nodeName);
    const children = node.childNodes ?? [];
    for (let i = 0; i < children.length; i += 1) walk(children[i], nextBold, nextItalic);
    if (block) breakPending = true;
  };

  const children = root.childNodes ?? [];
  for (let i = 0; i < children.length; i += 1) walk(children[i], false, false);
  return segments;
}

export interface RichTextReadOptions {
  /** What a `<br>` is stored as. "\n" by default; a note line keeps it as a
      break inside the line (`NOTE_SOFT_BREAK`, lib/noteLines.ts), apart from
      the block breaks that start a new line. */
  lineBreak?: string;
}

/** A contentEditable subtree → the stored marker string. */
export function nodesToRichText(root: NodeLike, options?: RichTextReadOptions): string {
  return segmentsToRichText(nodesToSegments(root, options));
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
};

/** Markers → the HTML a contentEditable is seeded with. Text is escaped, and
    the only elements produced are `<strong>`, `<em>` and `<br>` — nothing here
    can inject markup, whatever the recipe text contains. */
export function richTextToHtml(input: string): string {
  return parseRichText(input)
    .map((segment) => {
      const escaped = segment.text
        .replace(/[&<>]/g, (char) => HTML_ESCAPES[char])
        .replace(/\n/g, "<br>");
      if (segment.bold && segment.italic) return `<strong><em>${escaped}</em></strong>`;
      if (segment.bold) return `<strong>${escaped}</strong>`;
      if (segment.italic) return `<em>${escaped}</em>`;
      return escaped;
    })
    .join("");
}
