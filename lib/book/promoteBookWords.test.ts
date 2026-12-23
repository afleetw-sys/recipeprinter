import { describe, expect, it } from "vitest";
import { DEFAULT_RECIPE_LABELS, RECIPE_HEADING_KINDS, type RecipeLabelKind } from "@/lib/bookWords";
import { promoteSharedBookWords } from "@/lib/book/promoteBookWords";
import { recipeHeading, recipeLabel } from "@/lib/recipeHeadings";
import type { PrintProject, PrintProjectSettings, QueueItem, Recipe } from "@/types/recipe";

const LABELS = Object.keys(DEFAULT_RECIPE_LABELS) as RecipeLabelKind[];

function recipe(extra: Partial<Recipe> = {}): Recipe {
  return {
    title: "Soup",
    ingredients: ["1 onion"],
    instructions: ["Cook it."],
    category: "Soups",
    ...extra,
  } as Recipe;
}

function project(recipes: Recipe[], settings: Partial<PrintProjectSettings> = {}, linked: number[] = []): PrintProject {
  const items = recipes.map(
    (r, index) => ({ id: `r${index}`, recipe: r, ...(linked.includes(index) ? { link: { id: "shared" } } : {}) }) as unknown as QueueItem,
  );
  return { id: "p", sections: [{ id: "s", items }], settings } as unknown as PrintProject;
}

/** Every word each recipe prints, read the way the cards read them. */
function printed(p: PrintProject): string[][] {
  const headings = p.settings.recipeHeadings;
  const words = p.settings.printedWords;
  return p.sections
    .flatMap((section) => section.items)
    .map((item) => [
      ...RECIPE_HEADING_KINDS.map((kind) => recipeHeading(item.recipe!, kind, headings)),
      ...LABELS.map((kind) => recipeLabel(item.recipe!, kind, words)),
    ]);
}

describe("a word most recipes share becomes the book's", () => {
  it("moves a typed heading and a removed label to the book, and nothing printed changes", () => {
    const before = project([
      recipe({ stepsHeading: "Étapes", labels: { category: "" } }),
      recipe({ stepsHeading: "Étapes", labels: { category: "" } }),
      recipe({ stepsHeading: "Étapes", labels: { category: "" } }),
      recipe({ stepsHeading: "Étapes", labels: { category: "" } }),
      // Missed ones and a different choice.
      recipe(),
      recipe({ stepsHeading: "Method", labels: { category: "Kind" } }),
    ]);
    const after = promoteSharedBookWords(before);

    expect(after.settings.recipeHeadings).toEqual({ stepsHeading: "Étapes" });
    expect(after.settings.printedWords).toEqual({ category: "" });
    expect(printed(after)).toEqual(printed(before));
    // The ones that said it follow the book now.
    const steps = after.sections[0].items.map((item) => item.recipe!.stepsHeading);
    expect(steps.slice(0, 4)).toEqual([undefined, undefined, undefined, undefined]);
    expect(steps[5]).toBe("Method");
  });

  it("keeps a missed recipe's heading in its own language", () => {
    const before = project([
      recipe({ stepsHeading: "Étapes" }),
      recipe({ stepsHeading: "Étapes" }),
      recipe({ stepsHeading: "Étapes" }),
      recipe({ language: "de" }),
    ]);
    const after = promoteSharedBookWords(before);
    expect(printed(after)).toEqual(printed(before));
    expect(after.sections[0].items[3].recipe!.stepsHeading).not.toBe("Steps");
  });

  it("counts only recipes the word prints on", () => {
    // Category is removed on the three recipes that have one; the other
    // three have none, so there was nothing to remove.
    const before = project([
      recipe({ labels: { category: "" } }),
      recipe({ labels: { category: "" } }),
      recipe({ labels: { category: "" } }),
      recipe({ category: undefined }),
      recipe({ category: undefined }),
      recipe({ category: undefined }),
    ]);
    const after = promoteSharedBookWords(before);
    expect(after.settings.printedWords).toEqual({ category: "" });
    expect(after.sections[0].items[3].recipe!.labels).toBeUndefined();
  });

  it("leaves the book alone without a clear majority, or with a word of its own", () => {
    const cases: PrintProject[] = [
      // Two isn't enough.
      project([recipe({ stepsHeading: "Étapes" }), recipe({ stepsHeading: "Étapes" })]),
      // Three of seven isn't most.
      project([
        ...Array.from({ length: 3 }, () => recipe({ stepsHeading: "Étapes" })),
        ...Array.from({ length: 4 }, () => recipe()),
      ]),
      // Typed the default: nothing to move.
      project(Array.from({ length: 4 }, () => recipe({ stepsHeading: "steps" }))),
      // The book already says something.
      project(Array.from({ length: 4 }, () => recipe({ stepsHeading: "Étapes" })), { recipeHeadings: { stepsHeading: "Method" } }),
      // An old book with nothing set.
      project([recipe(), recipe(), recipe()]),
    ];
    for (const p of cases) expect(promoteSharedBookWords(p)).toBe(p);
  });

  it("applies once: the next open finds the book's word", () => {
    const once = promoteSharedBookWords(project(Array.from({ length: 4 }, () => recipe({ stepsHeading: "Étapes" }))));
    expect(promoteSharedBookWords(once)).toBe(once);
  });

  it("leaves a linked recipe's own word, which another project still reads", () => {
    const before = project(
      [
        recipe({ stepsHeading: "Étapes" }),
        recipe({ stepsHeading: "Étapes" }),
        recipe({ stepsHeading: "Étapes" }),
        recipe(),
      ],
      {},
      [0, 3],
    );
    const after = promoteSharedBookWords(before);
    expect(after.settings.recipeHeadings).toEqual({ stepsHeading: "Étapes" });
    expect(after.sections[0].items[0].recipe!.stepsHeading).toBe("Étapes");
    expect(printed(after)).toEqual(printed(before));
  });
});
