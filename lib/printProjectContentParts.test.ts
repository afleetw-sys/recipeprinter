import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrintProject, QueueItem, Section } from "@/types/recipe";

/* Saving, opening and deleting a book whose recipes are split across
   documents (lib/projectContentParts, roadmap A-5). Firestore is an in-memory
   map and a transaction a function call, as in printProjectContentWrite.test.
   Split writes are OFF in the shipped code; here they are on, with a tiny
   threshold and part size so a few short recipes make a split book. */

const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const writes = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/projectContentParts", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/projectContentParts")>();
  return {
    ...real,
    chooseContentForm: ({ bytes, storedVersion }: { bytes: number; storedVersion?: number }) =>
      bytes > 3000 || (storedVersion === 3 && bytes >= 1500) ? "parts" : "main",
    splitContent: (content: Parameters<typeof real.splitContent>[0], id: string) => real.splitContent(content, id, 1200),
  };
});

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
  runTransaction: async (_db: unknown, body: (transaction: unknown) => Promise<unknown>) =>
    body({
      get: async (ref: string) => ({ exists: () => store.has(ref), data: () => store.get(ref) }),
      set: (ref: string, data: Record<string, unknown>) => {
        writes.push(`set ${ref}`);
        store.set(ref, structuredClone(data));
      },
      delete: (ref: string) => {
        writes.push(`delete ${ref}`);
        store.delete(ref);
      },
    }),
  deleteDoc: async (ref: string) => {
    store.delete(ref);
  },
  getDoc: (ref: string) =>
    Promise.resolve({ id: ref.split("/").pop(), exists: () => store.has(ref), data: () => structuredClone(store.get(ref)) }),
  collection: (_db: unknown, ...segments: string[]) => segments.join("/"),
  query: (ref: string) => ref,
  orderBy: () => null,
  getDocsFromServer: () => Promise.resolve({ docs: [] }),
}));
vi.mock("@/lib/firebase/db", () => ({ getDb: () => ({}), restartFirestoreNetwork: () => undefined }));
vi.mock("firebase/storage", () => ({
  ref: (_storage: unknown, path: string) => path,
  listAll: () => Promise.resolve({ items: [], prefixes: [] }),
  deleteObject: () => Promise.resolve(),
}));
vi.mock("@/lib/firebase/storage", () => ({ getFirebaseStorage: () => ({}) }));

import { deletePrintProject, loadPrintProject, savePrintProject } from "@/lib/printProjects";

const PARENT = "products/recipePrinter/users/user-1/printProjects/book-1";
const MAIN = `${PARENT}/content/main`;
const part = (index: number) => `${PARENT}/content/part-${index}`;
const partsStored = () => Array.from(store.keys()).filter((key) => key.startsWith(`${PARENT}/content/part-`)).length;

function item(id: string): QueueItem {
  return {
    id,
    method: "url",
    status: "ready",
    title: `Recipe ${id}`,
    recipe: { title: `Recipe ${id}`, ingredients: [{ raw: "flour ".repeat(30) }], instructions: [{ text: `Step for ${id}.` }] },
  } as unknown as QueueItem;
}

function book(recipes: number, revision = 0): PrintProject {
  const ids = Array.from({ length: recipes }, (_, i) => `r${i}`);
  const sections: Section[] = [
    { id: "s1", title: "Soups", items: ids.slice(0, Math.ceil(recipes / 2)).map(item) },
    { id: "s2", title: "Empty for now", items: [] },
    { id: "s3", title: "Mains", items: ids.slice(Math.ceil(recipes / 2)).map(item) },
  ];
  return {
    id: "book-1",
    kind: "cookbook",
    revision,
    ownerUid: "user-1",
    title: "Family Favorites",
    sections,
    itemPlacements: { r0: { showPhoto: true } },
    settings: { doubleSided: false } as unknown as PrintProject["settings"],
    createdAt: 1,
    updatedAt: 2,
  } as PrintProject;
}

async function save(project: PrintProject) {
  writes.length = 0;
  return savePrintProject(project);
}

describe("split books", () => {
  beforeEach(() => {
    store.clear();
    writes.length = 0;
  });

  it("saves a big book as parts with no content/main, and opens it whole", async () => {
    const saved = await save(book(30));
    const parent = store.get(PARENT)!;
    expect(parent.contentVersion).toBe(3);
    expect(parent.contentParts).toBe(partsStored());
    expect(partsStored()).toBeGreaterThan(1);
    // An older release reads content/main for any non-inline book and refuses
    // to open one without it: that refusal is the guard.
    expect(store.has(MAIN)).toBe(false);
    expect(saved.contentVersion).toBe(3);
    const opened = await loadPrintProject("user-1", "book-1");
    expect(opened?.sections).toEqual(book(30).sections);
    expect(opened?.itemPlacements).toEqual({ r0: { showPhoto: true } });
    // The form's own fields never ride along into the next save.
    expect(opened).not.toHaveProperty("contentParts");
    expect(opened).not.toHaveProperty("contentWriteId");
  });

  it("moves a small book into parts and back, leaving no stale documents", async () => {
    let saved = await save(book(4));
    expect(store.get(PARENT)!.contentVersion).toBe(2);
    expect(store.has(MAIN)).toBe(true);

    saved = await save(book(30, saved.revision));
    expect(store.has(MAIN)).toBe(false);
    const grown = partsStored();

    saved = await save(book(14, saved.revision)); // still split (over the join line), fewer parts
    expect(store.get(PARENT)!.contentVersion).toBe(3);
    expect(partsStored()).toBe(store.get(PARENT)!.contentParts);
    expect(partsStored()).toBeLessThan(grown);

    await save(book(3, saved.revision)); // well under: one document again
    expect(store.get(PARENT)!.contentVersion).toBe(2);
    expect(store.has(MAIN)).toBe(true);
    expect(partsStored()).toBe(0);
    expect((await loadPrintProject("user-1", "book-1"))?.sections).toEqual(book(3).sections);
  });

  it("writes only the parent for a settings change, keeping the parts it names", async () => {
    const saved = await save(book(30));
    const before = { ...store.get(PARENT)! };
    await save({ ...book(30, saved.revision), settings: { doubleSided: true } as unknown as PrintProject["settings"] });
    expect(writes).toEqual([`set ${PARENT}`]);
    expect(store.get(PARENT)!.contentWriteId).toBe(before.contentWriteId);
    expect(store.get(PARENT)!.contentParts).toBe(before.contentParts);
    expect((await loadPrintProject("user-1", "book-1"))?.sections).toEqual(book(30).sections);
  });

  it("refuses to open a split book with a part missing or from another save", async () => {
    await save(book(30));
    const second = structuredClone(store.get(part(1))!);
    store.delete(part(1));
    await expect(loadPrintProject("user-1", "book-1")).rejects.toThrow();
    store.set(part(1), { ...second, contentWriteId: "someone-else" });
    await expect(loadPrintProject("user-1", "book-1")).rejects.toThrow();
  });

  it("deletes every part with the book", async () => {
    await save(book(30));
    await deletePrintProject("user-1", "book-1");
    expect(Array.from(store.keys()).filter((key) => key.startsWith(PARENT))).toEqual([]);
  });
});
