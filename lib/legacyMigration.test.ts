import { describe, expect, it } from "vitest";
import { stripUndefined } from "@/lib/firebase/stripUndefined";
import { __splitForTest } from "@/lib/printProjects";
import type { PrintProject } from "@/types/recipe";
import { splitInlineDocument } from "../scripts/legacyMigration.mjs";

/** Pre-split documents as they were stored: recipes inline in `sections`. */
function inline(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const recipe = (id: string, image?: string) => ({
    id,
    method: "url",
    status: "ready",
    title: id,
    recipe: { title: id, image, ingredients: [{ raw: "1 egg", parsed: { qty: 1 } }], instructions: [{ text: "Whisk." }] },
  });
  return {
    id: "p1",
    kind: "cookbook",
    revision: 7,
    ownerUid: "u1",
    title: "Grandma's",
    createdAt: 1,
    updatedAt: 2,
    settings: { doubleSided: true },
    sections: [
      { id: "a", title: "Soups", artPhotoMode: "full", artPhotoUrl: "https://x.test/a.jpg", items: [recipe("r1", "https://x.test/1.jpg"), recipe("r2")] },
      { id: "b", title: "Empty", items: [] },
      { id: "c", title: "Cakes", intro: "Sweet things", items: [recipe("r3", "https://x.test/3.jpg"), { id: "blank", pageKind: "blank", method: "text", status: "ready" }] },
    ],
    itemPlacements: { r1: { pageLayout: "full" } },
    ...overrides,
  };
}

describe("splitInlineDocument (scripts/legacyMigration.mjs)", () => {
  it("writes what the app's own split writes for the same book", () => {
    const books = [
      inline(),
      inline({ stashedCookbook: { sections: [{ id: "s", title: "Old book", itemIds: [] }], cover: { title: "Old" } } }),
      inline({ contentVersion: 1, itemPlacements: undefined }),
      inline({ sections: [] }),
    ];
    for (const data of books) {
      const ours = splitInlineDocument(data)!;
      const app = __splitForTest(data as unknown as PrintProject);
      expect(ours).toEqual({ parent: stripUndefined(app.parent), content: stripUndefined(app.content) });
      // Revision and dates kept: an open tab saves on without a conflict.
      expect(ours.parent.revision).toBe(data.revision);
      expect(ours.parent.updatedAt).toBe(data.updatedAt);
    }
  });

  it("leaves a split document alone", () => {
    expect(splitInlineDocument({ ...inline(), contentVersion: 2 })).toBeNull();
    expect(splitInlineDocument({ ...inline(), contentVersion: 3 })).toBeNull();
    expect(splitInlineDocument({ id: "p", contentVersion: 2, sections: [{ id: "a", itemIds: [] }] })).toBeNull();
  });
});
