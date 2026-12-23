import { describe, expect, it } from "vitest";
import type { Recipe } from "@/types/recipe";
import {
  applyRemoteFields,
  changedFields,
  fieldPrints,
  madeFromLinks,
  mergeLinked,
  recipeToShare,
} from "@/lib/linkedRecipes";

/* The rule that decides, field by field, whose edit a linked recipe keeps.
   Everything about sync rests on it: get it wrong and one project's edit
   silently replaces another's. */

const base: Recipe = {
  title: "Grandma's pie",
  description: "From the farm.",
  ingredients: [{ name: "flour" } as Recipe["ingredients"][number]],
  instructions: [{ text: "Bake." } as Recipe["instructions"][number]],
  servings: 8,
};

function edit(recipe: Recipe, changes: Partial<Recipe>): Recipe {
  return { ...recipe, ...changes };
}

describe("mergeLinked", () => {
  const prints = fieldPrints(base);

  it.each([
    {
      name: "changed only here: written out",
      local: edit(base, { title: "Pie" }),
      remote: base,
      expected: edit(base, { title: "Pie" }),
      pushes: true,
      fromRemote: {},
    },
    {
      name: "changed only elsewhere: offered",
      local: base,
      remote: edit(base, { servings: 6 }),
      expected: edit(base, { servings: 6 }),
      pushes: false,
      fromRemote: { servings: 6 },
    },
    {
      name: "different fields on each side: both kept",
      local: edit(base, { title: "Pie" }),
      remote: edit(base, { servings: 6 }),
      expected: edit(base, { title: "Pie", servings: 6 }),
      pushes: true,
      fromRemote: { servings: 6 },
    },
    {
      name: "same field, same change: nothing to do",
      local: edit(base, { title: "Pie" }),
      remote: edit(base, { title: "Pie" }),
      expected: edit(base, { title: "Pie" }),
      pushes: false,
      fromRemote: {},
    },
    {
      name: "same field, different changes: this copy's is written out, and nothing is offered over it",
      local: edit(base, { title: "Mine" }),
      remote: edit(base, { title: "Theirs" }),
      expected: edit(base, { title: "Mine" }),
      pushes: true,
      fromRemote: {},
    },
    {
      name: "a field removed elsewhere is offered as removed",
      local: base,
      remote: (({ description: _drop, ...rest }) => rest)(base) as Recipe,
      expected: (({ description: _drop, ...rest }) => rest)(base) as Recipe,
      pushes: false,
      fromRemote: { description: undefined },
    },
    {
      name: "a field added here is written out",
      local: edit(base, { note: "Use cold butter." }),
      remote: base,
      expected: edit(base, { note: "Use cold butter." }),
      pushes: true,
      fromRemote: {},
    },
    {
      name: "a list edited on both sides is one field",
      local: edit(base, { ingredients: [{ name: "rye flour" } as Recipe["ingredients"][number]] }),
      remote: edit(base, { ingredients: [{ name: "spelt flour" } as Recipe["ingredients"][number]] }),
      expected: edit(base, { ingredients: [{ name: "rye flour" } as Recipe["ingredients"][number]] }),
      pushes: true,
      fromRemote: {},
    },
  ])("$name", ({ local, remote, expected, pushes, fromRemote }) => {
    const merge = mergeLinked(local, prints, remote);
    expect(merge.recipe).toEqual(expected);
    expect(merge.pushes).toBe(pushes);
    expect(merge.fromRemote).toEqual(fromRemote);
    // Taking everything offered gives the merged recipe: accepting can never
    // leave the copy different from the record.
    expect(applyRemoteFields(local, merge.fromRemote)).toEqual(expected);
  });

  it("an undefined field and an absent one are the same version", () => {
    expect(changedFields({ ...base, note: undefined }, prints)).toEqual([]);
  });

  it("key order is not an edit", () => {
    const reordered = { servings: 8, instructions: base.instructions, ingredients: base.ingredients, description: base.description, title: base.title } as Recipe;
    expect(changedFields(reordered, prints)).toEqual([]);
  });
});

describe("recipeToShare", () => {
  const website = edit(base, { image: "https://site.example/pie.jpg" });

  it("moves a book's own photo choice into the recipe, so every format shows it", () => {
    expect(recipeToShare(website, { photoUrl: "https://storage.example/mine.jpg" }, true)).toEqual(
      edit(website, { image: "https://storage.example/mine.jpg", imageChosen: true }),
    );
  });

  it("a photo the cook removed in the book is a choice too", () => {
    expect(recipeToShare(website, { photoUrl: "" }, true)).toEqual(edit(website, { image: "", imageChosen: true }));
  });

  it.each([
    ["no choice made in the book", website, {}, true],
    ["an older book, which shows the recipe's own image", website, { photoUrl: "x" }, false],
    ["a recipe whose photo is already a choice", edit(website, { imageChosen: true }), { photoUrl: "x" }, true],
  ] as const)("leaves the recipe alone for %s", (_name, recipe, placement, ownPhotosOnly) => {
    expect(recipeToShare(recipe, placement, ownPhotosOnly)).toBe(recipe);
  });
});

describe("the queue keeps a photo choice", () => {
  it("printableRecipe carries imageChosen, so a picked photo survives an edit and a reload", async () => {
    const { printableRecipe } = await import("@/lib/queue");
    expect(printableRecipe({ ...base, image: "mine.jpg", imageChosen: true })).toMatchObject({
      image: "mine.jpg",
      imageChosen: true,
    });
  });
});

describe("a copy read back from the account", () => {
  it("is not an edit just because its ingredients were slimmed by the save", () => {
    const full = {
      ...base,
      ingredients: [{ raw: "2 cups flour", amount: "2", unit: "cups", name: "flour" } as Recipe["ingredients"][number]],
    };
    const slimmed = { ...full, ingredients: [{ raw: "2 cups flour" } as Recipe["ingredients"][number]] };
    expect(changedFields(slimmed, fieldPrints(full))).toEqual([]);
    expect(mergeLinked(slimmed, fieldPrints(full), full).pushes).toBe(false);
  });
});

describe("madeFromLinks: which project recipes made before 2026-12-23 came from", () => {
  const linked = (id: string) => ({ recipe: base, link: { id, rev: 1, base: {} } });
  const plain = { recipe: base };
  it.each([
    ["cards printed from a book", [linked("book_a"), linked("book_b")], "cards", "book"],
    ["with one of the cook's own added", [linked("book_a"), linked("book_b"), plain], "cards", "book"],
    ["one borrowed recipe doesn't claim a book", [linked("book_a"), plain, plain], "cards", null],
    ["the book itself came from nowhere", [linked("book_a"), linked("book_b")], "book", null],
    ["a project that no longer exists", [linked("gone_a")], "cards", null],
    ["nothing linked", [plain], "cards", null],
  ] as const)("%s", (_name, items, self, expected) => {
    expect(madeFromLinks(items, ["book", "cards"], self)).toBe(expected);
  });
});
