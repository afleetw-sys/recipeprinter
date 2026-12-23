import type { Recipe } from "@/types/recipe";
import { isNoteHeading, noteLineText, noteLines } from "@/lib/noteLines";

/**
 * A recipe is made of fields. Every field shows when it holds something, and
 * the theme decides where.
 *
 * The data is the recipe's (`Recipe.description`, `.contributor`, ...). Books
 * had switches to hide a field from every recipe ("Show on recipes", Amelia
 * 2026-11-21); those are gone (2026-12-06), and a cook removes a line by
 * deleting it on the recipe. An empty field never prints.
 *
 * Where a field goes is the theme's placement: the 17 built themes share the
 * default one here, and themes made from data later can carry their own.
 *
 * Every field starts on (Amelia, 2026-11-23). A card shows the description
 * under the title and the note after the steps. So does every cookbook made
 * since 2026-12-06, which starts with Description and Notes switched on. An
 * older book that never switched either stacks them in one paragraph under
 * the title (`headnote`, lib/recipeNote.ts), as it always printed.
 */

/**
 * The recipe's own optional fields: what each is called, the
 * label it prints with (none for the two paragraphs), and its value on a
 * recipe. Where each goes is the theme's (`headerParts`, `tailFields`).
 */
export const RECIPE_FIELDS = {
  description: { name: "Description", label: null, read: (recipe: Recipe) => recipe.description },
  // Who shared a family recipe, apart from where it came from (Amelia,
  // 2026-12-06). Nothing prints until the cook adds one from "+".
  contributedBy: { name: "Contributor", label: "Contributor", read: (recipe: Recipe) => recipe.contributedBy },
  // Stored as `contributor`; shown as "Source" (Amelia, 2026-11-21): who or
  // where a family recipe came from.
  contributor: { name: "Source", label: "Source", read: (recipe: Recipe) => recipe.contributor },
  category: { name: "Category", label: "Category", read: (recipe: Recipe) => recipe.category },
  note: { name: "Notes", label: "Notes", read: (recipe: Recipe) => recipe.note },
} as const;

export type RecipeFieldId = keyof typeof RECIPE_FIELDS;

/**
 * A labelled fact's value that is only a space: the cook typed a space to
 * keep the label with nothing after it, a blank to write in by hand (Amelia,
 * 2026-12-15). Stored as one space; an emptied value still removes the fact.
 * Contributor, Source and Category, and the time, servings and oven.
 */
export const WRITE_IN = " ";

export function isWriteIn(value: unknown): boolean {
  return typeof value === "string" && value !== "" && value.trim() === "";
}

/** What an edit to a one-line labelled fact stores: its words, a write-in
    blank for a value that is only spaces, or nothing when emptied. */
export function storedFact(value: string): string | undefined {
  return value.trim() || (value ? WRITE_IN : undefined);
}

/** A field's printable value, or "" when it has none (an empty field never
    prints). A labelled one left as a space prints as its label alone
    (`WRITE_IN`). */
export function fieldValue(recipe: Recipe, id: RecipeFieldId): string {
  const value = RECIPE_FIELDS[id].read(recipe);
  if (RECIPE_FIELDS[id].label && id !== "note" && isWriteIn(value)) return WRITE_IN;
  return value?.trim() ? value : "";
}

export const RECIPE_FIELD_IDS = Object.keys(RECIPE_FIELDS) as RecipeFieldId[];

/**
 * Everything a book's saved `fieldSwitches` can name: the optional fields, and
 * a recipe's cook time, servings and oven temperature. Only Description and
 * Notes still matter, through `usesHeadnote`.
 */
export type FieldSwitchId = RecipeFieldId | "time" | "servings" | "oven" | SameLineSwitchId | PrintedExtraId;

/**
 * Words the app prints on its own, each switched off for the whole book
 * (Amelia, 2026-12-21: "we can't force them to keep anything"):
 * - `continued`: "(continued)", "(on back)", "(next page)" where a recipe or
 *   the contents carries on, cards and cookbooks;
 * - `pageNumbers`: a cookbook page's number in its footer;
 * - `runningHeader`: the chapter name beside it.
 * On unless the book stored `false`. A release that doesn't know them drops
 * them when reading (`normalizeFieldSwitches`), so they simply print again.
 */
export type PrintedExtraId = "continued" | "pageNumbers" | "runningHeader";

export const PRINTED_EXTRA_IDS: readonly PrintedExtraId[] = ["continued", "pageNumbers", "runningHeader"];

/** Whether the book prints one of the app's own words (`PrintedExtraId`). */
export function extraPrinted(switches: FieldSwitches | undefined, id: PrintedExtraId): boolean {
  return switches?.[id] !== false;
}

/**
 * A cookbook page's foot is one choice: its number and the chapter name beside
 * it show or hide together (Amelia, 2026-12-23). They were two switches for two
 * days, so a book may have stored just one of them off: it prints as it did,
 * and counts as shown while either still prints, so one press hides both.
 */
export function pageFootShown(switches: FieldSwitches | undefined): boolean {
  return extraPrinted(switches, "pageNumbers") || extraPrinted(switches, "runningHeader");
}

export function withPageFootShown(switches: FieldSwitches | undefined, shown: boolean): FieldSwitches {
  return { ...switches, pageNumbers: shown, runningHeader: shown };
}

/** Contributor, Source and Category: the byline's facts, each on the byline's
    own line or on the same line as the time and servings. */
export type BylineField = "contributedBy" | "contributor" | "category";

export const BYLINE_FIELDS: readonly BylineField[] = ["contributedBy", "contributor", "category"];

/** A byline fact printed on the same line as the time and servings, for every
    recipe in the book (Amelia, 2026-12-15). Off, or never set, is the
    byline's own line, as every book printed before. */
export type SameLineSwitchId = `sameLine:${BylineField}`;

export function sameLineSwitch(field: BylineField): SameLineSwitchId {
  return `sameLine:${field}`;
}

const SAME_LINE_SWITCH_IDS = BYLINE_FIELDS.map(sameLineSwitch);

/** Whether the book prints a byline fact on the time and servings' line. */
export function onSameLine(switches: FieldSwitches | undefined, field: BylineField): boolean {
  return switches?.[sameLineSwitch(field)] === true;
}

export const FIELD_SWITCH_IDS: FieldSwitchId[] = [...RECIPE_FIELD_IDS, "time", "servings", "oven", ...SAME_LINE_SWITCH_IDS, ...PRINTED_EXTRA_IDS];

/**
 * One book's switches (`ProjectMeta.fieldSwitches`): every recipe in it,
 * whichever theme it's in (Amelia, 2026-11-21). A field never switched is
 * absent.
 */
export type FieldSwitches = Partial<Record<FieldSwitchId, boolean>>;

/** Stored switches, read defensively: only known fields, only booleans. */
export function normalizeFieldSwitches(stored: unknown): FieldSwitches | undefined {
  if (!stored || typeof stored !== "object") return undefined;
  const switches: FieldSwitches = {};
  for (const id of FIELD_SWITCH_IDS) {
    const value = (stored as Record<string, unknown>)[id];
    if (typeof value === "boolean") switches[id] = value;
  }
  return Object.keys(switches).length > 0 ? switches : undefined;
}

/** Description and Notes as one paragraph under the title: a cookbook made
    before 2026-12-06 whose cook never switched either. New books start with
    both switched (`scaffoldCookbook` in app/print/page.tsx). */
export function usesHeadnote(switches: FieldSwitches | undefined, cookbook: boolean): boolean {
  return cookbook && switches?.description === undefined && switches?.note === undefined;
}

/**
 * Whether the book shows a field: always. Every field is on, on cards and in
 * cookbooks, and a cook who doesn't want one on a recipe deletes it there
 * (Amelia, 2026-12-06). The book-wide "Show on recipes" switches are gone, so
 * a switch saved off before then no longer hides anything. An empty field
 * still never prints. What a saved switch still decides is `usesHeadnote`.
 */
export function fieldShown(_switches: FieldSwitches | undefined, _id: FieldSwitchId, _cookbook: boolean): boolean {
  return true;
}

/**
 * Whether a field is already on its own on the page. On a cookbook page still
 * printing description and note as one paragraph, Notes isn't: picking Notes
 * in the "+" list is how they get there.
 */
export function fieldTicked(switches: FieldSwitches | undefined, id: FieldSwitchId, cookbook: boolean): boolean {
  if (id === "note" && usesHeadnote(switches, cookbook)) return false;
  return fieldShown(switches, id, cookbook);
}

/**
 * The switches with one field shown or hidden. A cookbook page printing
 * description and note together becomes two fields the moment either is
 * switched, and the other keeps printing: ticking Notes puts them at the
 * foot under a description that stays put; unticking Description leaves the
 * notes, now at the foot.
 */
export function withFieldShown(
  switches: FieldSwitches | undefined,
  id: FieldSwitchId,
  shown: boolean,
  cookbook: boolean,
): FieldSwitches {
  const split =
    usesHeadnote(switches, cookbook) && (id === "description" || id === "note")
      ? { description: true, note: true }
      : {};
  return { ...switches, ...split, [id]: shown };
}

/**
 * The header's parts, top to bottom. `byline` is Contributor, Source and Category, one
 * labelled fact each, under the time and servings. A part only holds what the
 * theme shows, and the card skips one with nothing in it.
 */
export type HeaderPart = "title" | "headnote" | "description" | "details" | "byline" | "source";

export function headerParts(switches: FieldSwitches | undefined, cookbook: boolean): HeaderPart[] {
  const shown = (id: RecipeFieldId) => fieldShown(switches, id, cookbook);
  // The byline shows wherever it is switched on, including a cookbook page
  // still printing description and note as one paragraph: it used to be left
  // out there, so adding a source from "+" drew nothing.
  const byline: HeaderPart[] = shown("contributedBy") || shown("contributor") || shown("category") ? ["byline"] : [];
  if (usesHeadnote(switches, cookbook)) return ["title", "headnote", "details", ...byline, "source"];
  const parts: HeaderPart[] = ["title"];
  if (shown("description")) parts.push("description");
  parts.push("details", ...byline);
  if (cookbook) parts.push("source");
  return parts;
}

/** The byline's fields the book shows, in order. */
export function bylineFields(
  switches: FieldSwitches | undefined,
  cookbook: boolean,
): BylineField[] {
  return BYLINE_FIELDS.filter((id) => fieldShown(switches, id, cookbook));
}

/**
 * One piece of what prints after the steps: a sentence or so of the cook's
 * note. `key` is what a page carries (`RecipeFace.tail`): "note:<paragraph>.<piece>".
 */
export interface TailPiece {
  key: string;
  /** The line of the note it is part of, counted in the stored note
      (lib/noteLines.ts), blank lines included. */
  paragraph: number;
  /** Its place in the paragraph: 0 starts it (and a listed note's item). */
  index: number;
  text: string;
  /** The line is a section title: one piece, never split, its mark gone. */
  heading?: boolean;
  /** A numbered note's number for this line: its place among the note's
      lines, section titles and blank lines not counted, as a step's is. */
  number: number;
}

/**
 * The note in pieces the page split can move one at a time, so a note longer
 * than a page runs on to the next one instead of being shrunk to fit. Split
 * at sentence ends, never inside bold or italic (an odd count of `*` so far
 * means a marker is still open, lib/richText.ts), and joined back together the
 * pieces are the paragraph exactly. No lookbehind: it crashes Safari < 16.4.
 */
export function notePieces(note: string): TailPiece[] {
  const pieces: TailPiece[] = [];
  let number = 0;
  noteLines(note).forEach((paragraph, p) => {
    if (!paragraph.trim()) return;
    if (isNoteHeading(paragraph)) {
      pieces.push({ key: `note:${p}.0`, paragraph: p, index: 0, text: noteLineText(paragraph), heading: true, number });
      return;
    }
    number += 1;
    const sentences = paragraph.match(/[^.!?]+(?:[.!?]+["')\]]*)?\s*|[.!?]+\s*/g) ?? [paragraph];
    const merged: string[] = [];
    // Bold (`**`) and italic (`*`) counted apart: "**" is one marker, so
    // counting asterisks made a bold run look closed. A stray literal `*`
    // only means fewer places to split, never a broken run.
    let bold = 0;
    let italic = 0;
    for (const sentence of sentences) {
      if ((bold % 2 === 1 || italic % 2 === 1) && merged.length > 0) merged[merged.length - 1] += sentence;
      else merged.push(sentence);
      bold += sentence.match(/\*\*/g)?.length ?? 0;
      italic += sentence.replace(/\*\*/g, "").match(/\*/g)?.length ?? 0;
    }
    merged.forEach((text, i) => pieces.push({ key: `note:${p}.${i}`, paragraph: p, index: i, text, number }));
  });
  return pieces;
}

/**
 * What prints after the steps, in order: the cook's note, in pieces, when the
 * theme shows Notes on its own and this recipe has one. The page split moves
 * each piece like a step (lib/recipeCardLayout.ts,
 * components/RecipeFaceMeasurer.tsx), so an empty list is the split as it
 * always was.
 */
export function tailFields(recipe: Recipe, switches: FieldSwitches | undefined, cookbook: boolean): string[] {
  if (usesHeadnote(switches, cookbook) || !fieldShown(switches, "note", cookbook)) return [];
  const pieces = notePieces(fieldValue(recipe, "note")).map((piece) => piece.key);
  // A note just opened by "+ Notes" is stored blank ("") until it is written
  // (lib/useRecipeInlineEditor.ts `addField`), and has no pieces. It still
  // needs its heading and a line of room, so it goes through the page split
  // as one blank line: on a full front that line, and the note typed into it,
  // open on the back instead of under the front's footer.
  if (pieces.length === 0 && typeof recipe.note === "string") return [OPEN_NOTE_KEY];
  return pieces;
}

/** The blank line a just-opened note is measured as (`tailFields`). */
export const OPEN_NOTE_KEY = "note:open";

/**
 * The piece of the note whose page a line opens on, for typing: the line's own
 * first piece; for a blank line, which has none, the line before it, else the
 * one after. A note with nothing written opens on its held blank line. The
 * card draws the open line by this and the deck goes to it by this
 * (lib/useFollowOpenNote.ts), so they can't disagree.
 */
export function openNoteLineKey(note: string | undefined, line: number): string {
  const pieces = notePieces(note ?? "");
  const host =
    pieces.find((piece) => piece.paragraph === line) ??
    pieces.filter((piece) => piece.paragraph < line).pop() ??
    pieces.find((piece) => piece.paragraph > line);
  return host?.key ?? OPEN_NOTE_KEY;
}

/** The switches as a key for measured pages: a page measured with Notes at the
    foot is a different page from one measured without. */
export function fieldsKey(switches: FieldSwitches | undefined): string {
  return FIELD_SWITCH_IDS.map((id) => (switches?.[id] === undefined ? "-" : switches[id] ? "1" : "0")).join("");
}

/**
 * The lines recipe cards show when they are kept in step with a cookbook:
 * exactly the ones the book shows: a line switched off in the book, missing
 * from the card but there on the cook's other cards, reads as lost.
 */
export function cardSwitchesFromCookbook(bookSwitches: FieldSwitches | undefined): FieldSwitches {
  // The same-line choices come along as the book has them, so a card puts
  // Contributor where its book does.
  const asTheBookHasIt: FieldSwitchId[] = [...SAME_LINE_SWITCH_IDS, "continued"];
  const shown = FIELD_SWITCH_IDS.filter((id) => !id.startsWith("sameLine:") && !(PRINTED_EXTRA_IDS as readonly string[]).includes(id)).map((id) => [
    id,
    fieldShown(bookSwitches, id, true),
  ]);
  // "Continued" too: a book that dropped it has cards without it. Page
  // numbers and the footer are a cookbook's only.
  const sameLine = asTheBookHasIt.filter((id) => bookSwitches?.[id] !== undefined).map((id) => [id, bookSwitches?.[id]]);
  return Object.fromEntries([...shown, ...sameLine]) as FieldSwitches;
}

/** The recipe's lines, in the order the card reads, as the "+" list offers them. */
export type RecipeLineId =
  | "photo"
  | "description"
  | "contributedBy"
  | "contributor"
  | "category"
  | "time"
  | "servings"
  | "oven"
  | "ingredients"
  | "steps"
  | "note"
  | "link";

export const RECIPE_LINE_ORDER: RecipeLineId[] = [
  "photo",
  "description",
  "contributedBy",
  "contributor",
  "category",
  "time",
  "servings",
  "oven",
  "ingredients",
  "steps",
  "note",
  "link",
];

/**
 * The rows the "+" list offers a recipe: every line. Photo follows the book's
 * Photos setting. Link is always offered: with no book-wide switch left to
 * turn links on, picking it is how one goes on a recipe (PrintDeck).
 */
export function addableRecipeLines(
  switches: FieldSwitches | undefined,
  cookbook: boolean,
  book: { photos: boolean },
): RecipeLineId[] {
  return RECIPE_LINE_ORDER.filter((line) => {
    if (line === "photo") return book.photos;
    if (line === "link") return true;
    if (line === "ingredients" || line === "steps") return true;
    return fieldShown(switches, line, cookbook);
  });
}
