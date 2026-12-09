import { FIRESTORE_DOCUMENT_LIMIT_BYTES, firestoreValueSize } from "@/lib/projectSize";
import type { PrintProjectContent, Section } from "@/types/recipe";

/**
 * A saved book's recipes across several documents (roadmap A-5, "Large
 * cookbooks").
 *
 * Every saved book keeps its recipes in one document, `content/main`, and
 * Firestore refuses a document over 1 MiB (about 450 website recipes). A book
 * past `SPLIT_ABOVE_BYTES` keeps them in `content/part-0` … `part-N` instead,
 * written in the same transaction as the parent, which records the form:
 * `contentVersion: 3`, `contentParts` (how many) and `contentWriteId` (which
 * write they came from). Every book under the threshold keeps exactly the form
 * it has today.
 *
 * A split book has NO `content/main`, on purpose. A tab on an older release
 * reads the parent, sees recipes aren't inline, reads `content/main`, finds
 * nothing and refuses to open the book ("This project's recipes could not be
 * loaded.") rather than showing part of it and autosaving that over the rest.
 *
 * Before turning `SPLIT_CONTENT_WRITES` on (docs/engineering-roadmap.md, A-5):
 * the reader in this release has been live long enough that no open tab
 * predates it, CookPilot's storage sweep reads every content document
 * (branch `claude/a5-content-parts-sweep`, deployed), and the device copies
 * hold a book this size (see `SPLIT_CONTENT_LIMIT_BYTES`).
 */

/** On since 2026-12-09, when a customer's 681-recipe Paprika book (1,120 KB)
    couldn't save (lib/bigBookSave.test.ts). CookPilot's sweep reading every
    content document was deployed first. The reader ships in the same release:
    an older tab finds no `content/main` in a split book and refuses to open it,
    as described above. */
export const SPLIT_CONTENT_WRITES = true;

/** Written as parts once the recipes would pass this (about 72% of a document). */
export const SPLIT_ABOVE_BYTES = 750_000;

/** A split book goes back to one document once it is under this, so a book
    near the line doesn't switch form on every save. */
export const JOIN_BELOW_BYTES = 500_000;

/** What each part aims for, well under a document, leaving room for the part's
    own section headings. */
export const PART_TARGET_BYTES = 700_000;

/**
 * The most recipes a split book holds, in bytes. Not Firestore's (a
 * transaction may write 10 MiB): the other copies of a book come first. The
 * tab's sessionStorage queue (~5 MB, recipes unslimmed: about 2.5 KB for a
 * website recipe, 1.5 KB for Paprika, against 2.3 and 1.2 saved) and the
 * cookbook PDF request (4.5 MB on Vercel). 3 MiB saved is about 1,350 website
 * or 2,600 Paprika recipes, which fits both (3.4 and 3.9 MB in the tab, 3.2 MB
 * of PDF request at most). Raised only when those copies move
 * (docs/engineering-roadmap.md, A-5).
 */
export const SPLIT_CONTENT_LIMIT_BYTES = 3 * 1_048_576;

/** The most parts a book may have. A delete removes every one of these ids
    without reading which exist (lib/printProjects `deletePrintProject`), so a
    save that would need more is refused. Under the size limit a book needs
    about five. */
export const MAX_CONTENT_PARTS = 16;

/** The id of part `index` in the project's `content` collection. */
export function contentPartId(index: number): string {
  return `part-${index}`;
}

/** One stored part. Part 0 also carries the book-wide placements and stash. */
export interface ContentPart extends Partial<Omit<PrintProjectContent, "sections">> {
  index: number;
  count: number;
  contentWriteId: string;
  sections: Section[];
}

export type ContentForm = "main" | "parts";

/** Which form a save writes, from the recipes' size and the form already stored. */
export function chooseContentForm({
  bytes,
  storedVersion,
  enabled = SPLIT_CONTENT_WRITES,
}: {
  bytes: number;
  storedVersion: number | undefined;
  enabled?: boolean;
}): ContentForm {
  if (bytes > SPLIT_ABOVE_BYTES && enabled) return "parts";
  // Already split: stays split until well under the line. Even with writes off
  // (a rollback), so a book that can't fit one document is never forced into one.
  if (storedVersion === 3 && bytes >= JOIN_BELOW_BYTES) return "parts";
  return "main";
}

/** The most recipe bytes a save may hold, for the save guard and the capacity check. */
export function contentLimitBytes(enabled = SPLIT_CONTENT_WRITES): number {
  return enabled ? SPLIT_CONTENT_LIMIT_BYTES : FIRESTORE_DOCUMENT_LIMIT_BYTES;
}

function sectionShell(section: Section): Section {
  return { ...section, items: [] };
}

/**
 * Splits the recipes into parts of about `targetBytes`, in book order. A
 * chapter that crosses a part boundary appears in both, with its heading
 * fields repeated and its recipes divided; `joinContent` puts it back. A
 * chapter with no recipes stays where it falls. A single recipe bigger than the
 * target gets a part to itself.
 */
export function splitContent(
  content: PrintProjectContent,
  contentWriteId: string,
  targetBytes = PART_TARGET_BYTES,
): ContentPart[] {
  const drafts: Array<{ sections: Section[]; bytes: number; items: number }> = [];
  const head = {
    itemPlacements: content.itemPlacements,
    stashedCookbook: content.stashedCookbook,
  };
  let current = { sections: [] as Section[], bytes: firestoreValueSize(head), items: 0 };
  drafts.push(current);
  const startPart = () => {
    current = { sections: [], bytes: 0, items: 0 };
    drafts.push(current);
  };
  for (const section of content.sections) {
    let shell = sectionShell(section);
    const shellBytes = firestoreValueSize(shell);
    current.sections.push(shell);
    current.bytes += shellBytes;
    for (const item of section.items) {
      const bytes = firestoreValueSize(item);
      if (current.items > 0 && current.bytes + bytes > targetBytes) {
        startPart();
        shell = sectionShell(section);
        current.sections.push(shell);
        current.bytes += shellBytes;
      }
      shell.items.push(item);
      current.bytes += bytes;
      current.items += 1;
    }
  }
  const count = drafts.length;
  return drafts.map((draft, index) => ({
    index,
    count,
    contentWriteId,
    sections: draft.sections,
    ...(index === 0 ? head : {}),
  }));
}

export class ContentPartsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContentPartsError";
  }
}

/**
 * Puts a split book back together. Refuses (throws) unless there are exactly
 * `count` parts, numbered 0 to count - 1, all from the write the parent names:
 * a book missing a part, or mixing parts of two saves, is not a book, and
 * handing it to the page would autosave the gap over the real recipes.
 */
export function joinContent(
  parts: readonly (ContentPart | undefined)[],
  expected: { count: number; contentWriteId: string },
): PrintProjectContent {
  if (!Number.isInteger(expected.count) || expected.count < 1) {
    throw new ContentPartsError("A split project names no parts.");
  }
  const sections: Section[] = [];
  let head: ContentPart | undefined;
  for (let index = 0; index < expected.count; index += 1) {
    const part = parts[index];
    if (!part || part.index !== index || part.count !== expected.count) {
      throw new ContentPartsError(`Part ${index} of this project's recipes is missing.`);
    }
    if (part.contentWriteId !== expected.contentWriteId) {
      throw new ContentPartsError(`Part ${index} of this project's recipes is from a different save.`);
    }
    if (index === 0) head = part;
    for (const section of part.sections ?? []) {
      const last = sections[sections.length - 1];
      // A chapter carried over from the previous part continues it.
      if (last && last.id === section.id && section.items.length > 0 && isContinuation(parts, index, section)) {
        last.items.push(...section.items);
      } else {
        sections.push({ ...section, items: [...section.items] });
      }
    }
  }
  return {
    sections,
    itemPlacements: head?.itemPlacements,
    stashedCookbook: head?.stashedCookbook,
  };
}

/** A part's first chapter continues the previous part's last chapter when they
    share an id. Only the first: two chapters can't share an id inside a part. */
function isContinuation(parts: readonly (ContentPart | undefined)[], index: number, section: Section): boolean {
  return index > 0 && parts[index]?.sections[0] === section;
}
