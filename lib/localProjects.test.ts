import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_LOCAL_PROJECTS,
  deleteLocalProject,
  fileProjectLocally,
  listableLocalProjects,
  loadLocalProject,
  loadLocalProjects,
  pruneLocalProjects,
  saveLocalProject,
} from "@/lib/localProjects";
import { markCookbookProjectUnlockedLocal } from "@/lib/cookbookUnlocks";
import type { ProjectMeta } from "@/lib/project";
import type { PrintProject, QueueItem } from "@/types/recipe";

// Same in-memory stand-in the unlock tests use — lib/storage resolves the
// storage area per call, so defining `window` is enough to make it usable.
class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
  key(index: number) { return Array.from(this.values.keys())[index] ?? null; }
  get length() { return this.values.size; }
}

const memory = new MemoryStorage();

beforeEach(() => {
  memory.clear();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: memory },
  });
});

function recipeItem(id: string, title: string): QueueItem {
  return {
    id,
    method: "text",
    source: "Pasted text",
    status: "ready",
    title,
    addedAt: 1,
    recipe: {
      title,
      ingredients: [{ raw: "1 cup flour", name: "flour" }],
      instructions: [{ step: 1, text: "Mix and bake." }],
    },
  };
}

function cookbookMeta(overrides: Partial<ProjectMeta> = {}): ProjectMeta {
  return {
    projectId: "book-a",
    cookbookMode: true,
    cover: { title: "Nana’s Kitchen", template: "heirloom" },
    sections: [{ id: "sec-1", title: "Breads", itemIds: ["r1", "r2"] }],
    ...overrides,
  };
}

function project(overrides: Partial<PrintProject> = {}): PrintProject {
  return {
    id: "book-a",
    kind: "cookbook",
    revision: 0,
    ownerUid: "",
    title: "Nana’s Kitchen",
    sections: [],
    settings: {
      cardSize: "letter",
      template: "heirloom",
      doubleSided: true,
      showPhoto: true,
      showSourceUrl: false,
      showCutLines: false,
      cookbookMode: true,
    },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe("the on-device project shelf", () => {
  it("files a cookbook and reads it back whole", () => {
    const items = [recipeItem("r1", "Sourdough"), recipeItem("r2", "Focaccia")];
    expect(fileProjectLocally(items, cookbookMeta())).toBe("book-a");

    const shelved = loadLocalProject("book-a");
    expect(shelved?.title).toBe("Nana’s Kitchen");
    expect(shelved?.kind).toBe("cookbook");
    expect(shelved?.sections.flatMap((section) => section.items)).toHaveLength(2);
    expect(shelved?.sections[0]?.title).toBe("Breads");
  });

  /* The shelf built its own copy of the meta→document mapping, and that copy
     had stopped carrying `railSortMode`: a book sorted A-Z, filed on the way
     out of the workspace and reopened later, came back in hand-arranged order
     with the sort control showing "Custom". It reads `projectContentFromMeta`
     alongside the account save now. */
  it("files the book's settings, including the ordering it was saved in", () => {
    const items = [recipeItem("r1", "Sourdough"), recipeItem("r2", "Focaccia")];
    fileProjectLocally(items, cookbookMeta({ railSortMode: "title", tocTitle: "Contents" }));

    const shelved = loadLocalProject("book-a");
    expect(shelved?.settings.railSortMode).toBe("title");
    expect(shelved?.settings.tocTitle).toBe("Contents");
  });

  // The whole reason the shelf exists: leaving the workspace must not be able
  // to destroy a book, so filing has to actually report whether it worked.
  it("reports failure rather than silently dropping a book it cannot file", () => {
    expect(fileProjectLocally([], cookbookMeta())).toBeNull();
    expect(loadLocalProjects()).toHaveLength(0);
  });

  it("keeps only ready recipes, so a mid-parse import is never shelved as a page", () => {
    const items: QueueItem[] = [
      recipeItem("r1", "Sourdough"),
      { id: "r2", method: "url", source: "example.com", status: "parsing", title: "example.com", addedAt: 2 },
    ];
    fileProjectLocally(items, cookbookMeta());
    expect(loadLocalProject("book-a")?.sections.flatMap((s) => s.items)).toHaveLength(1);
  });

  // "Print as recipe cards instead" empties the live cookbook fields into
  // `stashedCookbook`. Filing from the live fields alone would shelve a book
  // with its cover missing.
  it("files a book that has been set aside as recipe cards, using its stash", () => {
    const meta = cookbookMeta({
      cover: undefined,
      stashedCookbook: {
        sections: [],
        cover: { title: "The Stashed Book", template: "keepsake" },
      },
    });
    expect(fileProjectLocally([recipeItem("r1", "Sourdough")], meta)).toBe("book-a");
    expect(loadLocalProject("book-a")?.cover?.title).toBe("The Stashed Book");
  });

  // The shelf used to take documents only, on the reasoning that nobody named
  // a plain card run. That inverted once leaving the workspace started clearing
  // the desk: an unfiled card job is now a DESTROYED card job.
  it("shelves a plain card run, which leaving the workspace would otherwise destroy", () => {
    expect(saveLocalProject(project({ kind: "printProject", stashedCookbook: undefined }))).toBe(true);
    expect(loadLocalProjects()).toHaveLength(1);
  });

  it("names a card run after its recipes, so it can be found again", () => {
    const items = [recipeItem("r1", "Sourdough"), recipeItem("r2", "Focaccia")];
    const meta = { ...cookbookMeta(), cookbookMode: false, cover: undefined, stashedCookbook: undefined };
    expect(fileProjectLocally(items, meta)).toBe("book-a");

    const shelved = loadLocalProject("book-a");
    expect(shelved?.kind).toBe("printProject");
    expect(shelved?.title).toBe("Sourdough + 1 more");
  });

  it("names a single-recipe card run after that recipe alone", () => {
    const meta = { ...cookbookMeta(), cookbookMode: false, cover: undefined, stashedCookbook: undefined };
    fileProjectLocally([recipeItem("r1", "Sourdough")], meta);
    expect(loadLocalProject("book-a")?.title).toBe("Sourdough");
  });

  it("returns books newest first", () => {
    saveLocalProject(project({ id: "old", updatedAt: 100 }));
    saveLocalProject(project({ id: "new", updatedAt: 900 }));
    expect(loadLocalProjects().map((entry) => entry.id)).toEqual(["new", "old"]);
  });

  it("replaces a book in place rather than accumulating copies of it", () => {
    saveLocalProject(project({ updatedAt: 100, title: "First name" }));
    saveLocalProject(project({ updatedAt: 200, title: "Renamed" }));
    expect(loadLocalProjects()).toHaveLength(1);
    expect(loadLocalProject("book-a")?.title).toBe("Renamed");
  });

  it("caps the shelf, dropping the oldest project", () => {
    const overflow = 3;
    for (let i = 0; i < MAX_LOCAL_PROJECTS + overflow; i++) {
      saveLocalProject(project({ id: `book-${i}`, updatedAt: i }));
    }
    const shelved = loadLocalProjects();
    expect(shelved).toHaveLength(MAX_LOCAL_PROJECTS);
    // Newest first, so the last survivor is the oldest one that fit.
    expect(shelved.at(-1)?.id).toBe(`book-${overflow}`);
    expect(loadLocalProject("book-0")).toBeNull();
  });

  // A book so old the cap would evict it must not report "filed" — the caller
  // clears the working copy on a true, so that would be the deletion this
  // whole module exists to prevent.
  it("reports failure when the cap would evict the very book being filed", () => {
    for (let i = 1; i <= MAX_LOCAL_PROJECTS; i++) {
      saveLocalProject(project({ id: `book-${i}`, updatedAt: 1000 + i }));
    }
    expect(saveLocalProject(project({ id: "ancient", updatedAt: 1 }))).toBe(false);
    expect(loadLocalProject("ancient")).toBeNull();
  });

  it("sweeps books the account already holds, and leaves the rest alone", () => {
    saveLocalProject(project({ id: "adopted" }));
    saveLocalProject(project({ id: "device-only" }));
    pruneLocalProjects([{ id: "adopted", revision: 2 }]);
    expect(loadLocalProjects().map((entry) => entry.id)).toEqual(["device-only"]);
  });

  // A copy that recorded the revision it was edited from holds edits the
  // account never received (the tab closed before autosave landed). Clearing
  // it was what lost them; opening the book applies it instead.
  it("keeps a copy holding edits made from the account's current version", () => {
    saveLocalProject(project({ id: "edited", revision: 2 }));
    pruneLocalProjects([{ id: "edited", revision: 2 }]);
    expect(loadLocalProject("edited")).not.toBeNull();
  });

  it("still sweeps a copy edited from a version the account has moved past", () => {
    saveLocalProject(project({ id: "stale", revision: 2 }));
    pruneLocalProjects([{ id: "stale", revision: 3 }]);
    expect(loadLocalProject("stale")).toBeNull();
  });

  it("still sweeps a copy that recorded no version (filed with nothing unsaved)", () => {
    saveLocalProject(project({ id: "clean", revision: undefined }));
    pruneLocalProjects([{ id: "clean", revision: 2 }]);
    expect(loadLocalProject("clean")).toBeNull();
  });

  it("removes one book without disturbing its neighbours", () => {
    saveLocalProject(project({ id: "keep", updatedAt: 2 }));
    saveLocalProject(project({ id: "drop", updatedAt: 1 }));
    deleteLocalProject("drop");
    expect(loadLocalProjects().map((entry) => entry.id)).toEqual(["keep"]);
  });

  it("survives unusable storage without throwing", () => {
    Object.defineProperty(globalThis, "window", { configurable: true, value: undefined });
    expect(() => loadLocalProjects()).not.toThrow();
    expect(loadLocalProjects()).toEqual([]);
    expect(saveLocalProject(project())).toBe(false);
  });
});

describe("filing the same recipes twice", () => {
  /**
   * The behaviour this whole content key exists for. Printing the same dinner
   * again produces a fresh working copy with a fresh id, and filing it blindly
   * put a second identical project in the library every single time.
   */
  it("files back over the project those recipes already were", () => {
    const items = [recipeItem("r1", "Sourdough")];
    const cards = { ...cookbookMeta(), cookbookMode: false, cover: undefined, stashedCookbook: undefined };

    const first = fileProjectLocally(items, cards);
    // A second visit: same recipes, brand-new working copy id.
    const second = fileProjectLocally(items, { ...cards, projectId: "a-different-id" });

    expect(second).toBe(first);
    expect(loadLocalProjects()).toHaveLength(1);
  });

  it("still files a genuinely different set as its own project", () => {
    const cards = { ...cookbookMeta(), cookbookMode: false, cover: undefined, stashedCookbook: undefined };
    fileProjectLocally([recipeItem("r1", "Sourdough")], cards);
    fileProjectLocally([recipeItem("r2", "Focaccia")], { ...cards, projectId: "second-project" });
    expect(loadLocalProjects()).toHaveLength(2);
  });
});

describe("listableLocalProjects", () => {
  const paid = new Set(["book-paid"]);
  const isPaid = (id: string) => paid.has(id);
  const shelf = [
    project({ id: "cards-unsaved", kind: "printProject" }),
    project({ id: "book-unpaid", kind: "cookbook" }),
    project({ id: "book-paid", kind: "cookbook" }),
  ];

  it("lists a paid cookbook and nothing else", () => {
    expect(listableLocalProjects(shelf, new Set(), isPaid).map((p) => p.id)).toEqual(["book-paid"]);
  });

  it("hides recipe cards that were only filed by leaving the workspace", () => {
    // The whole point: reaching your projects means you pressed Save.
    expect(listableLocalProjects(shelf, new Set(), isPaid).some((p) => p.kind === "printProject")).toBe(false);
  });

  it("hides an unpaid cookbook even though it is on the shelf", () => {
    expect(listableLocalProjects(shelf, new Set(), isPaid).map((p) => p.id)).not.toContain("book-unpaid");
  });

  it("drops a paid cookbook the account already holds, so it is not listed twice", () => {
    expect(listableLocalProjects(shelf, new Set(["book-paid"]), isPaid)).toEqual([]);
  });

  it("never lets a paid RECIPE CARD project through — only cookbooks are bought", () => {
    const odd = [project({ id: "cards-paid", kind: "printProject" })];
    expect(listableLocalProjects(odd, new Set(), () => true)).toEqual([]);
  });
});

/* A purchase hangs off one project id and the client cannot move it — unlocks
   are server-written and the rules deny client writes — so the content index
   must never file a working copy across that line. Both directions cost money:
   one strands the unlock on a document the cook is no longer looking at, the
   other hands a paid book to content that never paid for it. */
describe("filing a book a purchase is riding on", () => {
  const items = () => [recipeItem("r1", "Sourdough"), recipeItem("r2", "Focaccia")];

  it("keeps a paid book on its own id instead of filing into an earlier one", () => {
    // The same recipes were filed as an earlier book once.
    expect(fileProjectLocally(items(), cookbookMeta({ projectId: "book-old" }))).toBe("book-old");

    // A second book, built from the same recipes and bought.
    markCookbookProjectUnlockedLocal("book-paid");
    expect(fileProjectLocally(items(), cookbookMeta({ projectId: "book-paid" }))).toBe("book-paid");
  });

  it("does not file unpaid content into a book somebody bought", () => {
    markCookbookProjectUnlockedLocal("book-paid");
    fileProjectLocally(items(), cookbookMeta({ projectId: "book-paid" }));

    // Same recipes, a different working copy, no purchase behind it.
    expect(fileProjectLocally(items(), cookbookMeta({ projectId: "book-free" }))).toBe("book-free");
    // And the paid book is still on the shelf, unwritten-over.
    expect(loadLocalProject("book-paid")).not.toBeNull();
  });

  it("still files repeat prints of unpaid content back into one document", () => {
    expect(fileProjectLocally(items(), cookbookMeta({ projectId: "book-a" }))).toBe("book-a");
    expect(fileProjectLocally(items(), cookbookMeta({ projectId: "book-b" }))).toBe("book-a");
  });
});

/* Refiling a book on this device stamped it with a new creation date every
   time, and the date is what decides whether a book was started before
   Studio (lib/access/plans isGrandfatheredBook). A book started before launch,
   filed again after it, and adopted into an account later would have lost
   what it was promised. Every way a book is filed keeps its first date. */
describe("a filed book keeps the date it was first filed", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("whether refiled from the workspace or saved whole", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    fileProjectLocally([recipeItem("r1", "Sourdough")], cookbookMeta());
    expect(loadLocalProject("book-a")?.createdAt).toBe(1_000);

    vi.setSystemTime(5_000);
    fileProjectLocally([recipeItem("r1", "Sourdough"), recipeItem("r2", "Focaccia")], cookbookMeta());
    expect(loadLocalProject("book-a")?.createdAt).toBe(1_000);

    saveLocalProject(project({ createdAt: 9_000, updatedAt: 9_000 }));
    expect(loadLocalProject("book-a")?.createdAt).toBe(1_000);
  });
});

/* Going home files the open project here and starts a new one, but only once
   it is filed: a project that can't be written is kept rather than lost
   (components/PrinterWorkspace.tsx). The shelf lives in the same localStorage
   as everything else, and it is what fills it: up to forty whole projects,
   and one Paprika library is megabytes on its own. Once it was full, every
   filing failed, every visit home kept the old project, and the next import
   landed in it (Amelia, 2026-12-18: a paid account's new recipe joined the
   last project's). Free accounts hid it, because /print starts a free
   import's deck fresh; the project id still carried over. */
describe("filing on a device the shelf has filled", () => {
  /** localStorage with a browser's quota: a write that doesn't fit throws. */
  class QuotaStorage extends MemoryStorage {
    constructor(private readonly limit: number) {
      super();
    }
    used(except?: string) {
      let total = 0;
      for (let i = 0; i < this.length; i++) {
        const key = this.key(i)!;
        if (key !== except) total += key.length + (this.getItem(key)?.length ?? 0);
      }
      return total;
    }
    setItem(key: string, value: string) {
      if (this.used(key) + key.length + value.length > this.limit) throw new DOMException("full", "QuotaExceededError");
      super.setItem(key, value);
    }
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  const recipes = (prefix: string, count: number) =>
    Array.from({ length: count }, (_, i) => recipeItem(`${prefix}-r${i}`, `${prefix} recipe ${i} ${"x".repeat(400)}`));

  it("still files the project, making room by dropping the oldest filed copies", () => {
    for (const kind of ["cards", "cookbook"] as const) {
      for (const paid of [false, true]) {
        const label = `${kind}, ${paid ? "paid" : "free"}`;
        const storage = new QuotaStorage(60_000);
        Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: storage } });
        vi.useFakeTimers();
        // Older projects filed on earlier visits, until there's no room for
        // another. A paid account's include a book it bought.
        let filed = 0;
        let step = 0;
        while (storage.used() + step < 60_000) {
          const at = filed + 1;
          vi.setSystemTime(at * 1_000);
          const id = `older-${at}`;
          if (paid && at === 2) markCookbookProjectUnlockedLocal(id);
          const before = storage.used();
          expect(fileProjectLocally(recipes(id, 4), cookbookMeta({ projectId: id, cover: undefined, sections: [] }))).toBe(id);
          step = storage.used() - before;
          filed = at;
        }
        expect(filed, label).toBeGreaterThan(3);
        // And whatever else the site keeps, up to the brim.
        storage.setItem("other", "x".repeat(60_000 - storage.used() - 2_000));

        // The project open when the cook goes home.
        vi.setSystemTime(100_000);
        const id = `open-${kind}`;
        if (paid && kind === "cookbook") markCookbookProjectUnlockedLocal(id);
        const meta = kind === "cookbook"
          ? cookbookMeta({ projectId: id, sections: [] })
          : { projectId: id, sections: [] };
        const open = recipes(id, 5);

        expect(fileProjectLocally(open, meta), label).toBe(id);
        const shelved = loadLocalProject(id);
        expect(shelved?.sections.flatMap((section) => section.items).map((item) => item.id), label).toEqual(
          open.map((item) => item.id),
        );
        // Room came from the oldest copies, never a book somebody paid for
        // while an unpaid one could go instead.
        const ids = loadLocalProjects().map((entry) => entry.id);
        expect(ids, label).toContain(`older-${filed}`);
        expect(ids, label).not.toContain("older-1");
        if (paid) expect(ids, label).toContain("older-2");
      }
    }
  });
});
