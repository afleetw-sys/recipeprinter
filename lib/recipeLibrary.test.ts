import { describe, expect, it } from "vitest";
import type { PrintProject, QueueItem, Recipe } from "@/types/recipe";
import { buildLibraryRows, type LibraryRecipeDoc } from "@/lib/recipeLibrary";

type Doc = LibraryRecipeDoc & { id: string };

function recipe(title: string, extra: Partial<Recipe> = {}): Recipe {
  return {
    title,
    ingredients: [{ raw: "1 lemon" }, { raw: "2 chicken thighs" }],
    instructions: [{ step: 1, text: "Roast until golden." }],
    ...extra,
  } as Recipe;
}

function item(id: string, r: Recipe, extra: Partial<QueueItem> = {}): QueueItem {
  return { id, method: "url", source: "", status: "ready", title: r.title, recipe: r, addedAt: 1, ...extra } as QueueItem;
}

function project(id: string, updatedAt: number, items: QueueItem[]): PrintProject {
  return {
    id,
    title: id,
    kind: "printProject",
    updatedAt,
    createdAt: 0,
    sections: [{ id: "s", title: "", items }],
  } as unknown as PrintProject;
}

function doc(id: string, r: Recipe, sourceUrl?: string): Doc {
  return { id, recipe: r, title: r.title, method: "url", source: "", sourceUrl, importedAt: 1 };
}

describe("buildLibraryRows", () => {
  it("lists every recipe once, however many copies of it there are", () => {
    // Amelia, 2026-12-02: recipes repeated in Your recipes and in the Add
    // recipes picker. Picks make separate copies, and a recipe's copies are
    // keyed differently: no page for photo and text imports, a link id on a
    // book's cards, the page written a little differently, the title retyped.
    const photo = recipe("Grandma's Lemon Chicken", { sourceUrl: undefined });
    const page = "https://www.example.com/lemon-chicken/";
    const shapes: Array<{ name: string; docs: Doc[]; projects: PrintProject[] }> = [
      {
        name: "a photo import kept, and in a project",
        docs: [doc("i_a", photo)],
        projects: [project("cards", 2, [item("a", photo, { method: "image" })])],
      },
      {
        name: "a photo import picked into a second project",
        docs: [],
        projects: [
          project("cards", 2, [item("a", photo, { method: "image" })]),
          project("book", 3, [item("b", { ...photo }, { method: "image" })]),
        ],
      },
      {
        name: "a book's linked copy and a picked copy of the same page",
        docs: [],
        projects: [
          project("book", 3, [item("a", recipe("Lemon Chicken", { sourceUrl: page }), { link: { id: "rec1" } as QueueItem["link"] })]),
          project("cards", 2, [item("b", recipe("Lemon Chicken", { sourceUrl: page }))]),
        ],
      },
      {
        name: "the page written differently",
        docs: [doc("u_x", recipe("Lemon Chicken"), "http://example.com/lemon-chicken?utm_source=pin")],
        projects: [
          project("cards", 2, [item("a", recipe("Lemon Chicken", { sourceUrl: page }))]),
          project("book", 3, [item("b", recipe("Lemon Chicken"), { originalUrl: "https://example.com/lemon-chicken#recipe" })]),
        ],
      },
      {
        name: "the title in another case, spacing or punctuation",
        docs: [doc("u_y", recipe("lemon  chicken!"), page)],
        projects: [project("cards", 2, [item("a", recipe(" Lemon Chicken ", { sourceUrl: page }))])],
      },
      {
        name: "a picked copy that lost its page",
        docs: [],
        projects: [
          project("cards", 2, [item("a", recipe("Lemon Chicken", { sourceUrl: page }))]),
          project("book", 3, [item("b", recipe("Lemon Chicken"))]),
        ],
      },
    ];

    for (const shape of shapes) {
      // With kept imports (Your recipes on /projects) and without (the picker).
      expect(buildLibraryRows(shape.docs, shape.projects), shape.name).toHaveLength(1);
      expect(buildLibraryRows([], shape.projects), `${shape.name} (picker)`).toHaveLength(1);
    }

    // Different recipes stay apart: two from one roundup page, two photos.
    const apart = buildLibraryRows(
      [doc("i_c", recipe("Untitled recipe", { ingredients: [{ raw: "3 eggs" }] } as Partial<Recipe>))],
      [
        project("cards", 2, [
          item("a", recipe("Lemon Chicken", { sourceUrl: "https://example.com/roundup" })),
          item("b", recipe("Garlic Chicken", { sourceUrl: "https://example.com/roundup" })),
          item("c", recipe("Untitled recipe", { ingredients: [{ raw: "1 cup rice" }] } as Partial<Recipe>), { method: "image" }),
        ]),
      ],
    );
    expect(apart).toHaveLength(4);
  });
});
