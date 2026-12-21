import { describe, expect, it } from "vitest";
import { bookFromBaseline, combineConflictingBooks, type BookState } from "@/lib/book/conflictMerge";
import { printProjectFingerprint } from "@/lib/printSave";
import type { PrintLayoutSettings } from "@/lib/printProjects";
import type { ProjectMeta } from "@/lib/project";
import type { QueueItem } from "@/types/recipe";

/**
 * "Newer version found": two tabs (or devices) on one book, and the second
 * tab's save meets the first one's revision.
 *
 * Production, 2026-12-20: a cook who had just bought Pro opened their recipe
 * cards again from Projects in a second tab and kept importing there. The first
 * tab then refused every save. Its next three imports (TikTok recipes 19 to 21)
 * and a theme change were only in that tab, and the prompt's two answers each
 * threw one tab's recipes away: "load that version" dropped this tab's, and
 * "keep the edits in front of you" wrote over the other tab's.
 *
 * The tab knows what it last saved (the autosave baseline), so each side's
 * changes can be told apart and combined. Only a real clash, the same thing
 * changed both ways, still has to be asked about.
 */

const LAYOUT: PrintLayoutSettings = {
  cardSize: "card-6x4",
  template: "classic",
  doubleSided: false,
  showPhoto: true,
  showSourceUrl: true,
  showDescription: true,
  showCutLines: true,
} as PrintLayoutSettings;

function recipe(id: string, title = `Recipe ${id}`, servings = "4"): QueueItem {
  return {
    id,
    method: "url",
    source: "tiktok.com",
    status: "ready",
    title,
    recipe: { title, servings, ingredients: [{ raw: "1 cup flour", amount: 1, unit: "cup", name: "flour" }], instructions: ["Mix."] },
  } as unknown as QueueItem;
}

function book(items: QueueItem[], sections?: Array<{ id: string; title?: string; itemIds: string[] }>, extra: Partial<ProjectMeta> = {}, layout: Partial<PrintLayoutSettings> = {}): BookState {
  return {
    items,
    meta: { projectId: "book-1", sections: sections ?? [{ id: "s1", itemIds: items.map((item) => item.id) }], ...extra } as ProjectMeta,
    layout: { ...LAYOUT, ...layout } as unknown as Record<string, unknown>,
  };
}

function ids(state: BookState): string[] {
  return state.items.map((item) => item.id);
}

function combined(input: { base: BookState; here: BookState; there: BookState }): BookState {
  const outcome = combineConflictingBooks(input);
  if (outcome.kind !== "combined") throw new Error(`expected the books to combine, got a clash: ${outcome.clashes.join(", ")}`);
  return outcome.book;
}

describe("combineConflictingBooks", () => {
  const a = recipe("a");
  const b = recipe("b");
  const c = recipe("c");
  const base = book([a, b]);

  it("keeps the recipes both tabs added (2026-12-20)", () => {
    const there = book([a, b, recipe("t1"), recipe("t2")]);
    const here = book([a, b, recipe("h1")], undefined, {}, { template: "bistro" } as Partial<PrintLayoutSettings>);
    const outcome = combineConflictingBooks({ base, here, there });
    expect(outcome.kind).toBe("combined");
    if (outcome.kind !== "combined") return;
    expect(ids(outcome.book)).toEqual(["a", "b", "t1", "t2", "h1"]);
    expect(outcome.book.meta.sections).toEqual([{ id: "s1", itemIds: ["a", "b", "t1", "t2", "h1"] }]);
    // This tab's theme change rides along with the other tab's recipes.
    expect(outcome.book.layout.template).toBe("bistro");
    expect(outcome.fromHere).toBe(2);
    expect(outcome.fromThere).toBe(2);
  });

  it("puts a recipe added here after the one it followed here", () => {
    const there = book([a, b, recipe("t1")]);
    const here = book([a, recipe("h1"), b]);
    expect(ids(combined({ base, here, there }))).toEqual(["a", "h1", "b", "t1"]);
  });

  it("keeps an edit from whichever side made it", () => {
    const editedHere = recipe("a", "Recipe a", "6");
    const editedThere = recipe("b", "Better b");
    const result = combined({ base, here: book([editedHere, b]), there: book([a, editedThere]) });
    expect(result.items.find((item) => item.id === "a")?.recipe?.servings).toBe("6");
    expect(result.items.find((item) => item.id === "b")?.title).toBe("Better b");
  });

  it("removes what either side deleted, and never brings it back", () => {
    const start = book([a, b, c]);
    expect(ids(combined({ base: start, here: book([a, c]), there: book([a, b]) }))).toEqual(["a"]);
  });

  it("treats a recipe read back from the account (ingredients slimmed) as unchanged", () => {
    const slimmed = { ...a, recipe: { ...a.recipe!, ingredients: [{ raw: "1 cup flour" }] } } as QueueItem;
    const here = book([recipe("a", "Recipe a", "6"), b]);
    const result = combined({ base, here, there: book([slimmed, b]) });
    expect(result.items[0]!.recipe?.servings).toBe("6");
  });

  it("follows the other tab's chapters and still places a recipe this tab moved", () => {
    const chaptered = book([a, b, c], [
      { id: "s1", title: "Mains", itemIds: ["a", "b"] },
      { id: "s2", title: "Sweets", itemIds: ["c"] },
    ]);
    // Here: b moved into Sweets. There: a recipe added to Sweets.
    const here = book([a, b, c], [
      { id: "s1", title: "Mains", itemIds: ["a"] },
      { id: "s2", title: "Sweets", itemIds: ["c", "b"] },
    ]);
    const t1 = recipe("t1");
    const there = book([a, b, c, t1], [
      { id: "s1", title: "Mains", itemIds: ["a", "b"] },
      { id: "s2", title: "Sweets", itemIds: ["c", "t1"] },
    ]);
    const result = combined({ base: chaptered, here, there });
    const placed = result.meta.sections.flatMap((section) => section.itemIds);
    expect([...placed].sort()).toEqual(["a", "b", "c", "t1"]);
    expect(new Set(placed).size).toBe(placed.length);
    expect(result.meta.sections.map((section) => section.title)).toEqual(["Mains", "Sweets"]);
  });

  it("keeps a chapter renamed on one side", () => {
    const chaptered = book([a], [{ id: "s1", title: "Mains", itemIds: ["a"] }]);
    const here = book([a], [{ id: "s1", title: "Dinners", itemIds: ["a"] }]);
    const there = book([a, b], [{ id: "s1", title: "Mains", itemIds: ["a", "b"] }]);
    const result = combined({ base: chaptered, here, there });
    expect(result.meta.sections).toEqual([{ id: "s1", title: "Dinners", itemIds: ["a", "b"] }]);
  });

  it.each([
    ["the same recipe edited both ways", book([recipe("a", "Recipe a", "6"), b]), book([recipe("a", "Recipe a", "8"), b])],
    ["a recipe edited here and deleted there", book([recipe("a", "Recipe a", "6"), b]), book([b])],
    ["a recipe deleted here and edited there", book([b]), book([recipe("a", "Recipe a", "8"), b])],
    ["the same setting changed both ways", book([a, b], undefined, {}, { template: "bistro" } as Partial<PrintLayoutSettings>), book([a, b], undefined, {}, { template: "quilt" } as Partial<PrintLayoutSettings>)],
    ["the cover changed both ways", book([a, b], undefined, { cover: { title: "Mine" } } as Partial<ProjectMeta>), book([a, b], undefined, { cover: { title: "Theirs" } } as Partial<ProjectMeta>)],
    ["the same chapter renamed both ways", book([a, b], [{ id: "s1", title: "One", itemIds: ["a", "b"] }]), book([a, b], [{ id: "s1", title: "Two", itemIds: ["a", "b"] }])],
  ])("asks when there is a real clash: %s", (_label, here, there) => {
    const outcome = combineConflictingBooks({ base, here, there });
    expect(outcome.kind).toBe("clash");
  });

  it("counts what each answer to the prompt would throw away", () => {
    const outcome = combineConflictingBooks({
      base,
      here: book([recipe("a", "Recipe a", "6"), b, recipe("h1"), recipe("h2")]),
      there: book([recipe("a", "Recipe a", "8"), b, recipe("t1")]),
    });
    // Loading theirs drops a's 6 servings, h1 and h2; keeping mine drops a's 8 and t1.
    expect(outcome).toMatchObject({ kind: "clash", onlyHere: 3, onlyThere: 2 });
  });
});

describe("bookFromBaseline", () => {
  it("reads back the book the autosave last saved", () => {
    const saved = book([recipe("a")]);
    const fingerprint = printProjectFingerprint(saved.items, saved.meta, saved.layout as unknown as PrintLayoutSettings);
    const read = bookFromBaseline(fingerprint);
    expect(read?.items.map((item) => item.id)).toEqual(["a"]);
    expect(read?.meta.sections).toEqual(saved.meta.sections);
    expect(read?.layout.template).toBe("classic");
  });

  it.each([null, "__loaded__", "not json"])("has no baseline to combine from for %s", (fingerprint) => {
    expect(bookFromBaseline(fingerprint)).toBeNull();
  });
});
