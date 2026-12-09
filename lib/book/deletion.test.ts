import { describe, expect, it } from "vitest";
import { applyDeleteEdits, deleteEdits, type DeleteTarget, type PendingDelete } from "@/lib/book/deletion";

/* Confirming a delete used to be written inline in the print page
 * (confirmPendingDelete and confirmDeleteSectionRecipes, before the
 * BookStore). This pins that every kind of delete removes exactly what that
 * code removed, in the same order: a delete that took a chapter's recipes
 * when the cook kept them, or left a cover behind, loses or keeps the wrong
 * pages of someone's book. */

function recorder() {
  const calls: unknown[][] = [];
  const target: DeleteTarget = {
    removeFromJob: (ids) => calls.push(["job", [...ids]]),
    removeItem: (id) => calls.push(["queue", id]),
    deleteSection: (id) => calls.push(["section", id]),
    setCover: () => calls.push(["cover"]),
    setBackCover: () => calls.push(["back"]),
    setDedication: () => calls.push(["dedication"]),
    setFrontMatter: () => calls.push(["frontMatter"]),
  };
  return { calls, target };
}

/** The page's inline code on 2026-12-07, written out as it was. */
function before(pendingDelete: PendingDelete, withSectionRecipes: boolean, t: DeleteTarget) {
  if (withSectionRecipes) {
    if (pendingDelete.kind !== "section") return;
    t.removeFromJob(pendingDelete.recipeIds);
    pendingDelete.recipeIds.forEach((id) => t.removeItem(id));
    t.deleteSection(pendingDelete.id);
    return;
  }
  if (pendingDelete.kind === "recipe") {
    t.removeFromJob([pendingDelete.id]);
    t.removeItem(pendingDelete.id);
  } else if (pendingDelete.kind === "recipes") {
    t.removeFromJob(pendingDelete.ids);
    pendingDelete.ids.forEach((id) => t.removeItem(id));
  } else if (pendingDelete.kind === "section") {
    t.deleteSection(pendingDelete.id);
  } else if (pendingDelete.side === "back") {
    t.setBackCover(undefined);
  } else if (pendingDelete.side === "dedication") {
    t.setDedication(undefined);
    t.setFrontMatter(undefined);
  } else {
    t.setCover(undefined);
  }
}

const PENDING: PendingDelete[] = [
  { kind: "recipe", id: "r1", title: "Soup" },
  { kind: "recipes", ids: ["r1", "r2", "r3"], title: "3 recipes" },
  { kind: "section", id: "s1", title: "Soups", recipeIds: ["r1", "r2"] },
  { kind: "section", id: "s2", title: "Empty", recipeIds: [] },
  { kind: "cover", side: "front", title: "cover" },
  { kind: "cover", side: "back", title: "back cover" },
  { kind: "cover", side: "dedication", title: "dedication" },
];

describe("confirming a delete", () => {
  it("removes exactly what the page removed, for every kind, with and without a chapter's recipes", () => {
    for (const pending of PENDING) {
      // Deleting a chapter's recipes too is only offered for a chapter.
      for (const withSectionRecipes of pending.kind === "section" ? [false, true] : [false]) {
        const was = recorder();
        before(pending, withSectionRecipes, was.target);
        const now = recorder();
        applyDeleteEdits(deleteEdits(pending, withSectionRecipes), now.target);
        expect(now.calls, `${pending.kind} ${pending.title} ${withSectionRecipes}`).toEqual(was.calls);
      }
    }
  });
});
