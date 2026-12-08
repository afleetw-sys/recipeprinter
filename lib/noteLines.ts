/**
 * A recipe's notes are lines, the way its steps are (Amelia, 2026-12-08).
 *
 * Each line of `Recipe.note` is one note: clicked into on its own, Enter
 * starts the next one, and emptied it goes. A line can be a section title
 * over the lines after it, as a step can, and that is stored IN the line, as
 * `# Swaps`, rather than as a new shape of field. It is the same choice the
 * bold and italic markers made (lib/richText.ts): every note saved before
 * this opens unchanged, nothing that copies, imports, saves or searches a
 * note has to learn a new field, and a marker nothing reads degrades to a
 * visible "#" rather than a broken page.
 *
 * Editing one line at a time is the point. A note used to be one box where
 * Enter closed it, so a cook whose pasted note came out run together had no
 * way to split it (a customer's recording, 2026-12-06).
 */

/**
 * A line break inside one note: Shift+Return, which keeps the same bullet or
 * number and carries on underneath (Amelia, 2026-12-08). Stored as Unicode's
 * LINE SEPARATOR so it can never be read as "\n", which starts the next note.
 * It is whitespace to `trim()`, so a note that ends on one ends without it.
 */
export const NOTE_SOFT_BREAK = "\u2028";

/** A line's text with its soft breaks as "\n", for drawing it where white
    space is kept (`.recipe-card__tail-text` is `pre-wrap`) and for seeding an
    editor, which turns "\n" into `<br>`. */
export function softBreaksAsNewlines(text: string): string {
  return text.split(NOTE_SOFT_BREAK).join("\n");
}

/** What starts a section title's line. A "#" with no space after it ("#1
    tip") is an ordinary line. */
export const NOTE_HEADING_MARK = "# ";

/** The note's lines, blank ones included, so an index is a line's place in
    the stored string. */
export function noteLines(note: string | undefined): string[] {
  return note ? note.split("\n") : [];
}

export function isNoteHeading(line: string): boolean {
  return line.startsWith(NOTE_HEADING_MARK) && line.slice(NOTE_HEADING_MARK.length).trim() !== "";
}

/** A line's words: a section title without its mark. */
export function noteLineText(line: string): string {
  return isNoteHeading(line) ? line.slice(NOTE_HEADING_MARK.length) : line;
}

export function noteHeadingLine(title: string): string {
  return `${NOTE_HEADING_MARK}${title}`;
}

/** The lines back as the stored note. Nothing but blank lines is no note. */
export function joinNoteLines(lines: readonly string[]): string | undefined {
  return lines.some((line) => line.trim()) ? lines.join("\n") : undefined;
}

/**
 * The note with line `index` replaced by `replacement` (none deletes it). A
 * replacement typed or pasted with line breaks in it is several lines, each
 * its own note, the way Enter would have made them, and the blank lines
 * between them go: a blank line is not a note.
 */
export function replaceNoteLine(note: string | undefined, index: number, replacement: string): string | undefined {
  const lines = noteLines(note);
  const added = replacement
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  lines.splice(index, 1, ...added);
  return joinNoteLines(lines);
}

/** The note as one paragraph, where it still prints as one (an older
    cookbook's headnote, lib/recipeNote.ts): section titles as plain lines. */
export function noteAsParagraph(note: string): string {
  return note
    .split("\n")
    .map((line) => softBreaksAsNewlines(noteLineText(line)))
    .join("\n");
}
