/**
 * A delete the cook has asked for and not yet confirmed, and what confirming
 * it removes from the book (the `BookStore`'s content, docs/print-architecture.md;
 * roadmap Initiative 1, step 8). Moved out of the print page unchanged.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */

export type PendingDelete =
  | { kind: "recipe"; id: string; title: string }
  | { kind: "recipes"; ids: string[]; title: string }
  | { kind: "section"; id: string; title: string; recipeIds: string[] }
  | { kind: "cover"; side: "front" | "back" | "dedication"; title: string };

/** What a confirmed delete takes out of the book. */
export interface DeleteEdits {
  /** Recipes and book pages leaving the job and the queue (`null`: none). */
  items: string[] | null;
  /** A chapter whose page and grouping go. */
  section: string | null;
  /** Cover pages cleared. The dedication takes its front matter with it. */
  covers: ("front" | "back" | "dedication")[];
}

/**
 * Confirming `pending`. A chapter keeps its recipes (they move out of the
 * chapter) unless the cook chose to delete them too.
 */
export function deleteEdits(pending: PendingDelete, withSectionRecipes = false): DeleteEdits {
  switch (pending.kind) {
    case "recipe":
      return { items: [pending.id], section: null, covers: [] };
    case "recipes":
      return { items: [...pending.ids], section: null, covers: [] };
    case "section":
      return { items: withSectionRecipes ? [...pending.recipeIds] : null, section: pending.id, covers: [] };
    case "cover":
      return { items: null, section: null, covers: [pending.side] };
  }
}

/** Where a confirmed delete lands: the job, the queue and the project's meta. */
export interface DeleteTarget {
  removeFromJob(ids: string[]): void;
  removeItem(id: string): void;
  deleteSection(id: string): void;
  setCover(cover: undefined): void;
  setBackCover(cover: undefined): void;
  setDedication(dedication: undefined): void;
  setFrontMatter(frontMatter: undefined): void;
}

export function applyDeleteEdits(edits: DeleteEdits, target: DeleteTarget): void {
  if (edits.items) {
    target.removeFromJob(edits.items);
    edits.items.forEach((id) => target.removeItem(id));
  }
  if (edits.section) target.deleteSection(edits.section);
  for (const side of edits.covers) {
    if (side === "back") target.setBackCover(undefined);
    else if (side === "dedication") {
      target.setDedication(undefined);
      target.setFrontMatter(undefined);
    } else target.setCover(undefined);
  }
}
