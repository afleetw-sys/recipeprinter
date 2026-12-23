import { describe, expect, it } from "vitest";
import { bookFromBaseline, combineConflictingBooks, type BookState } from "@/lib/book/conflictMerge";
import { printableQueueItem } from "@/lib/printableRecipe";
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

  /**
   * Order and place are changes too. The combine runs without asking
   * (app/print/state/autoCombine.ts), so an order it can't keep has to be a
   * clash, never one side's quietly dropped.
   */
  describe("order and chapters", () => {
    const d = recipe("d");
    const all = [a, b, c, d];
    const inOrder = (order: string) => [...order].map((id) => all.find((item) => item.id === id)!);
    const cards = (order: string) => book(inOrder(order), []);
    const chapters = (layout: Record<string, string>) =>
      book(inOrder(Object.values(layout).join("")), Object.entries(layout).map(([id, held]) => ({ id, title: id, itemIds: [...held] })));
    const shape = (state: BookState) => Object.fromEntries(state.meta.sections.map((section) => [section.id, section.itemIds.join("")]));

    it("keeps an order changed on one side only, whichever side", () => {
      for (const [start, moved] of [
        [cards("abc"), cards("cab")],
        [chapters({ s1: "abc" }), chapters({ s1: "cab" })],
      ] as const) {
        expect(ids(combined({ base: start, here: moved, there: start })).join("")).toBe("cab");
        expect(ids(combined({ base: start, here: start, there: moved })).join("")).toBe("cab");
      }
      const start = chapters({ s1: "ab", s2: "c" });
      const swapped = chapters({ s2: "c", s1: "ab" });
      expect(Object.keys(shape(combined({ base: start, here: swapped, there: start })))).toEqual(["s2", "s1"]);
      expect(Object.keys(shape(combined({ base: start, here: start, there: swapped })))).toEqual(["s2", "s1"]);
    });

    it("keeps cards reordered here when only the saved copy has them in a chapter", () => {
      // The page builds a card job's one untitled chapter; a save writes it out.
      const there = chapters({ s1: "abc" });
      expect(ids(combined({ base: cards("abc"), here: cards("cab"), there })).join("")).toBe("cab");
      expect(ids(combined({ base: cards("abc"), here: cards("abc"), there: chapters({ s1: "cab" }) })).join("")).toBe("cab");
      expect(combineConflictingBooks({ base: cards("abc"), here: cards("cab"), there: chapters({ s1: "bac" }) }).kind).toBe("clash");
    });

    it("keeps an order changed here with a recipe added there", () => {
      const t1 = recipe("t1");
      const there = book([a, b, c, t1], [{ id: "s1", title: "s1", itemIds: ["a", "b", "c", "t1"] }]);
      const result = combined({ base: chapters({ s1: "abc" }), here: chapters({ s1: "cab" }), there });
      expect(result.meta.sections[0]!.itemIds.filter((id) => id !== "t1")).toEqual(["c", "a", "b"]);
      expect(ids(result)).toContain("t1");
    });

    it("keeps a recipe moved here out of a chapter the other side also changed", () => {
      const start = chapters({ s1: "abc", s2: "d" });
      const here = chapters({ s1: "ac", s2: "db" });
      const there = chapters({ s1: "cab", s2: "d" });
      expect(shape(combined({ base: start, here, there }))).toEqual({ s1: "ca", s2: "db" });
      expect(shape(combined({ base: start, here: there, there: here }))).toEqual({ s1: "ca", s2: "db" });
    });

    it.each([
      ["the same cards reordered both ways", cards("abc"), cards("cab"), cards("bac")],
      ["the same chapter reordered both ways", chapters({ s1: "abc" }), chapters({ s1: "cab" }), chapters({ s1: "bac" })],
      ["a recipe moved to different chapters", chapters({ s1: "ab", s2: "c", s3: "d" }), chapters({ s1: "a", s2: "cb", s3: "d" }), chapters({ s1: "a", s2: "c", s3: "db" })],
      ["the chapters reordered both ways", chapters({ s1: "a", s2: "b", s3: "c" }), chapters({ s3: "c", s1: "a", s2: "b" }), chapters({ s2: "b", s1: "a", s3: "c" })],
    ])("asks when there is a real clash: %s", (_label, start, here, there) => {
      expect(combineConflictingBooks({ base: start, here, there }).kind).toBe("clash");
    });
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

describe("a tab read back from the device", () => {
  // Storing a tab's recipes keeps only what prints. The agreed version still has
  // everything the import brought, so an untouched recipe read as edited here,
  // and any edit to it from the other tab as a clash.
  it("counts a recipe that only lost what the device doesn't store as unchanged", () => {
    const imported = recipe("a");
    imported.recipe = { ...imported.recipe!, tags: ["dinner"], cuisine: "Thai", author: "Sam", datePublished: "2020-01-01", nutrition: { calories: "200" }, completeness: {} } as typeof imported.recipe;
    const stored = JSON.parse(JSON.stringify(printableQueueItem(imported))) as QueueItem;
    expect(stored.recipe).not.toHaveProperty("nutrition");
    const edited = { ...imported, recipe: { ...imported.recipe!, servings: "6" } };
    const outcome = combineConflictingBooks({ base: book([imported]), here: book([stored]), there: book([edited]) });
    expect(outcome).toMatchObject({ kind: "combined", fromHere: 0, fromThere: 1 });
    if (outcome.kind === "combined") expect(outcome.book.items[0].recipe).toMatchObject({ servings: "6", cuisine: "Thai" });
    // An edit made here is still one.
    const mine = { ...stored, recipe: { ...stored.recipe!, servings: "8" } };
    expect(combineConflictingBooks({ base: book([imported]), here: book([mine]), there: book([imported]) })).toMatchObject({ kind: "combined", fromHere: 1, fromThere: 0 });
    expect(combineConflictingBooks({ base: book([imported]), here: book([mine]), there: book([edited]) }).kind).toBe("clash");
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
