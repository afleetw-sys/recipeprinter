import { slimRecipe } from "@/lib/slimIngredients";
import type { PrintProject } from "@/types/recipe";

/**
 * How big a saved book's recipes document will be, by Firestore's own rules.
 *
 * Every recipe in a saved project lives in one document (`content/main`, see
 * `splitProject` in lib/printProjects.ts), and Firestore refuses a document
 * over 1 MiB. A book of website recipes reaches that at about 450 recipes, a
 * Paprika library at about 860 (docs/engineering-roadmap.md, "Large
 * cookbooks"). Until the recipes are split across documents, a save checks
 * first, so a book past the limit doesn't upload its photos for a write that
 * can't land.
 *
 * Counted the way Firestore counts (cloud.google.com/firestore/docs/storage-size):
 * a string is its UTF-8 bytes plus one, a number eight, a boolean or null one,
 * a map its keys (bytes plus one) and values, an array its values. A photo
 * still in the browser (`data:` or `blob:`) is counted as a short address,
 * shorter than the Storage address it will get, so this can come in under the
 * real size but never over it: the check never refuses a save that would land.
 */

/** Firestore's ceiling for one document. */
export const FIRESTORE_DOCUMENT_LIMIT_BYTES = 1_048_576;

/** The document's own name and fixed overhead, generously. */
const DOCUMENT_OVERHEAD_BYTES = 512;

/** What a photo not yet uploaded is counted as: under any Storage address. */
const PENDING_PHOTO_BYTES = 100;

const encoder = new TextEncoder();

function stringSize(value: string): number {
  if (value.startsWith("data:") || value.startsWith("blob:")) return PENDING_PHOTO_BYTES;
  return encoder.encode(value).length + 1;
}

/** One value's stored size. `undefined` is not stored (saves strip it). */
export function firestoreValueSize(value: unknown): number {
  if (value === undefined) return 0;
  if (value === null || typeof value === "boolean") return 1;
  if (typeof value === "number") return 8;
  if (typeof value === "string") return stringSize(value);
  if (Array.isArray(value)) return value.reduce<number>((sum, entry) => sum + firestoreValueSize(entry), 0);
  if (typeof value === "object") {
    let size = 0;
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry === undefined) continue;
      size += encoder.encode(key).length + 1 + firestoreValueSize(entry);
    }
    return size;
  }
  return 0;
}

/** The recipes document a save of this project would write, in bytes. */
export function projectContentBytes(project: PrintProject): number {
  const sections = project.sections.map((section) => ({
    ...section,
    items: section.items.map((item) => (item.recipe ? { ...item, recipe: slimRecipe(item.recipe) } : item)),
  }));
  return (
    DOCUMENT_OVERHEAD_BYTES +
    firestoreValueSize({
      sections,
      itemPlacements: project.itemPlacements,
      stashedCookbook: project.stashedCookbook,
    })
  );
}

/** Whether a save of this project can't fit its recipes: in one document, or
    with split books on, in `limit` (lib/projectContentParts `contentLimitBytes`). */
export function projectTooLargeToSave(bytes: number, limit = FIRESTORE_DOCUMENT_LIMIT_BYTES): boolean {
  return bytes > limit;
}
