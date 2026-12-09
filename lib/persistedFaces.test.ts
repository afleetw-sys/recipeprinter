import { describe, expect, it } from "vitest";
import { decodeFaces, encodeFaces, recipeContentHash } from "@/lib/persistedFaces";
import type { RecipeFace } from "@/lib/recipeCardLayout";
import type { Recipe } from "@/types/recipe";

/* A layout kept between visits (lib/persistedFaces) must only ever come back
 * as exactly the pages it was measured as, and only for the same content. A
 * stale page split is a clipped or half-empty printed page, so these pin the
 * two ways that could happen: a round trip that changes the split, and a
 * content change that still matches. */

const recipe = (steps = 6): Recipe =>
  ({
    title: "Lemon Chicken",
    ingredients: Array.from({ length: 9 }, (_, k) => ({ raw: `${k + 1} cup thing ${k}` })),
    instructions: Array.from({ length: steps }, (_, k) => ({ step: k + 1, text: `Step ${k + 1}` })),
  }) as unknown as Recipe;

const split = (r: Recipe): RecipeFace[] =>
  [
    { ingredients: r.ingredients.slice(0, 9), instructions: r.instructions.slice(0, 2), layout: "stacked", titleFit: 0.9 },
    { ingredients: [], instructions: r.instructions.slice(2), layout: "stacked", tail: ["notes"], contentScale: 0.95 },
  ] as unknown as RecipeFace[];

describe("persisted page splits", () => {
  it("come back as the same pages, made of the recipe's own rows", () => {
    const r = recipe();
    const pages = split(r);
    const encoded = encodeFaces(r, pages);
    expect(encoded).not.toBeNull();
    // Through storage, as it really travels.
    const back = decodeFaces(r, JSON.parse(JSON.stringify(encoded)))!;
    expect(back).toEqual(pages);
    back.forEach((face, f) => {
      face.ingredients.forEach((row, k) => expect(row).toBe(pages[f].ingredients[k]));
      face.instructions.forEach((row, k) => expect(row).toBe(pages[f].instructions[k]));
    });
  });

  it("are not kept when a page holds rows that aren't one unbroken run of the recipe's", () => {
    const r = recipe();
    const pages = split(r);
    pages[1] = { ...pages[1], instructions: [r.instructions[2], r.instructions[4]] };
    expect(encodeFaces(r, pages)).toBeNull();
  });

  it("don't match a recipe whose content changed in any way", () => {
    const base = recipe();
    const same = recipe();
    expect(recipeContentHash(same)).toBe(recipeContentHash(base));
    const edits: Array<(r: Recipe) => void> = [
      (r) => ((r.instructions[3] as { text: string }).text += "!"),
      (r) => (r.title = "Lemon Chicken "),
      (r) => r.ingredients.pop(),
      (r) => ((r as { note?: string }).note = "x"),
    ];
    for (const edit of edits) {
      const changed = recipe();
      edit(changed);
      expect(recipeContentHash(changed)).not.toBe(recipeContentHash(base));
    }
  });

  it("refuse a stored split that no longer fits the recipe", () => {
    const eight = recipe(8);
    const encoded = encodeFaces(eight, split(eight))!;
    expect(decodeFaces(recipe(4), encoded)).toBeNull();
  });
});
