import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrintProject, QueueItem, Section } from "@/types/recipe";

/* The content document is the expensive half of a save — every recipe in the
   book — and `savePrintProject` now skips writing it when this tab already put
   that exact content there at the revision the document still carries.

   These tests are about which documents a save TOUCHES, so Firestore is an
   in-memory map and a transaction is a function call. What matters is the
   recorded write list, not what a real Firestore would do with it. The skip is
   the one piece of this module with no UI in front of it and a whole book to
   lose if it is wrong: a wrongly-skipped write leaves a parent claiming edits
   whose recipes were never stored. */

const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());
/** A phone on a slow line: every read beyond the project itself, and every
    Storage call, waits for good. */
const slow = vi.hoisted(() => ({ on: false }));
const never = () => new Promise<never>(() => {});
const writes = vi.hoisted(() => [] as string[]);
/** Every Storage object deleted. */
const deletedObjects = vi.hoisted(() => [] as string[]);

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
  runTransaction: async (
    _db: unknown,
    body: (transaction: {
      get: (ref: string) => Promise<{ exists: () => boolean; data: () => unknown }>;
      set: (ref: string, data: Record<string, unknown>) => void;
    }) => Promise<unknown>,
  ) =>
    body({
      get: async (ref: string) => ({
        exists: () => store.has(ref),
        data: () => store.get(ref),
      }),
      set: (ref: string, data: Record<string, unknown>) => {
        writes.push(ref);
        store.set(ref, data);
      },
    }),
  deleteDoc: async (ref: string) => {
    store.delete(ref);
  },
  getDoc: (ref: string) =>
    slow.on
      ? never()
      : Promise.resolve({ id: ref.split("/").pop(), exists: () => store.has(ref), data: () => store.get(ref) }),
  collection: (_db: unknown, ...segments: string[]) => segments.join("/"),
  query: (ref: string) => ref,
  orderBy: () => null,
  limit: () => null,
  getDocsFromServer: () => (slow.on ? never() : Promise.resolve({ docs: [] })),
}));

vi.mock("@/lib/firebase/db", () => ({ getDb: () => ({}), restartFirestoreNetwork: () => undefined }));

vi.mock("firebase/storage", () => ({
  ref: (_storage: unknown, path: string) => path,
  listAll: () => (slow.on ? never() : Promise.resolve({ items: [], prefixes: [] })),
  deleteObject: (path: string) => {
    if (slow.on) return never();
    deletedObjects.push(path);
    return Promise.resolve();
  },
}));

vi.mock("@/lib/firebase/storage", () => ({ getFirebaseStorage: () => ({}) }));

import { deletePrintProject, savePrintProject } from "@/lib/printProjects";

const PARENT = "products/recipePrinter/users/user-1/printProjects/book-1";
const CONTENT = `${PARENT}/content/main`;

function item(id: string, instruction: string): QueueItem {
  return {
    id,
    method: "url",
    status: "ready",
    title: `Recipe ${id}`,
    recipe: {
      title: `Recipe ${id}`,
      ingredients: [{ raw: "2 cups flour" }],
      instructions: [{ text: instruction }],
    },
  } as unknown as QueueItem;
}

function book(overrides: Partial<PrintProject> = {}): PrintProject {
  const sections: Section[] = [{ id: "s1", title: "Mains", items: [item("r1", "Mix it.")] }];
  return {
    id: "book-1",
    kind: "cookbook",
    revision: 0,
    ownerUid: "user-1",
    title: "Family Favorites",
    sections,
    settings: { doubleSided: false } as unknown as PrintProject["settings"],
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  } as PrintProject;
}

/** The writes made by one save, with the bookkeeping reset around it. */
async function saveAndRecord(project: PrintProject): Promise<{ saved: PrintProject; touched: string[] }> {
  writes.length = 0;
  const saved = await savePrintProject(project);
  return { saved, touched: [...writes] };
}

describe("savePrintProject content writes", () => {
  beforeEach(() => {
    store.clear();
    writes.length = 0;
  });

  it("writes both documents the first time a project is saved", async () => {
    const { touched } = await saveAndRecord(book());
    expect(touched).toEqual([PARENT, CONTENT]);
  });

  it("skips the content document when only a setting changed", async () => {
    const first = await saveAndRecord(book());
    // A duplex toggle: a parent-only change, and the case this exists for.
    const { touched } = await saveAndRecord({
      ...book({ revision: first.saved.revision }),
      settings: { doubleSided: true } as unknown as PrintProject["settings"],
    });
    expect(touched).toEqual([PARENT]);
    // And the recipes are still there, from the first save.
    expect(JSON.stringify(store.get(CONTENT))).toContain("Mix it.");
  });

  it("writes the content document when a recipe changed", async () => {
    const first = await saveAndRecord(book());
    const edited = book({ revision: first.saved.revision });
    edited.sections = [{ id: "s1", title: "Mains", items: [item("r1", "Fold it gently.")] }];
    const { touched } = await saveAndRecord(edited);
    expect(touched).toEqual([PARENT, CONTENT]);
    expect(JSON.stringify(store.get(CONTENT))).toContain("Fold it gently.");
  });

  it("writes the content document when something else wrote the project in between", async () => {
    // The conflict-overwrite path: another tab saved, so the revision moved and
    // the stored content is now THEIRS. Our content may be byte-identical to
    // what we last wrote and still be the wrong thing to skip.
    await saveAndRecord(book());
    store.set(PARENT, { ...store.get(PARENT), revision: 9 });
    store.set(CONTENT, { sections: [{ id: "s1", title: "Mains", items: [] }] });

    // `resolveConflictByOverwriting` re-reads the remote revision and saves on
    // top of it, with the same content this tab had before.
    const { touched } = await saveAndRecord(book({ revision: 9 }));
    expect(touched).toEqual([PARENT, CONTENT]);
    expect(JSON.stringify(store.get(CONTENT))).toContain("Mix it.");
  });

  it("raises a conflict rather than skipping when the revision is unexpected", async () => {
    const first = await saveAndRecord(book());
    // Another writer: a later revision under its own save stamp.
    store.set(PARENT, { ...store.get(PARENT), revision: 9, saveId: "another-tab" });
    await expect(savePrintProject(book({ revision: first.saved.revision }))).rejects.toThrow(
      /updated somewhere else/i,
    );
  });

  it("writes the content document again after the project is deleted", async () => {
    const first = await saveAndRecord(book());
    await deletePrintProject("user-1", "book-1");
    // Re-saving at the same id — nothing is stored any more, so the skip must
    // not fire on what this tab remembers writing.
    const { touched } = await saveAndRecord(book({ revision: 0 }));
    expect(touched).toEqual([PARENT, CONTENT]);
    expect(first.saved.revision).toBe(1);
  });

  it("keeps bumping the revision across skipped content writes", async () => {
    const first = await saveAndRecord(book());
    const second = await saveAndRecord(book({ revision: first.saved.revision }));
    const third = await saveAndRecord(book({ revision: second.saved.revision }));
    expect([first.saved.revision, second.saved.revision, third.saved.revision]).toEqual([1, 2, 3]);
    // Only the first save stored recipes; the other two had nothing new to say.
    expect(second.touched).toEqual([PARENT]);
    expect(third.touched).toEqual([PARENT]);
  });
});

describe("deletePrintProject", () => {
  beforeEach(() => {
    store.clear();
    writes.length = 0;
    slow.on = false;
  });

  // Deleting a project on a phone sat on its spinner for minutes, or for good
  // (2026-11-29): before removing anything it downloaded every other project
  // in the account, whole, to see whether they shared a photo, and listed the
  // project's Storage folder. Once that went, it still downloaded the project
  // itself, the whole cookbook, with 15 seconds before it gave up. None of it
  // decides whether the project is deleted, so the delete waits on none of it
  // for longer than a moment.
  it("is done once the project's documents are gone, whatever the photo tidy-up is waiting on", async () => {
    const photo = `https://firebasestorage.googleapis.com/v0/b/x/o/${encodeURIComponent(
      "recipeprinter/photos/users/user-1/a.jpg",
    )}`;
    const withPhoto = item("r1", "Mix it.");
    (withPhoto.recipe as { image?: string }).image = photo;
    await savePrintProject(book({ sections: [{ id: "s1", title: "Mains", items: [withPhoto] }] }));
    slow.on = true;

    const done = await Promise.race([
      deletePrintProject("user-1", "book-1").then(() => "deleted"),
      new Promise((resolve) => setTimeout(() => resolve("still waiting"), 3_000)),
    ]);
    expect(done).toBe("deleted");
    expect(store.has(PARENT)).toBe(false);
    expect(store.has(CONTENT)).toBe(false);
  });

  // 2026-12-12: deleting a book deleted the account photos no other SAVED book
  // used. A copy of the book still open on another device was invisible to
  // that check, and two days later it saved as a new book whose chapter photos
  // were gone: "Photo unavailable" on every device without them cached. What
  // another device holds can't be known from here, so a deleted book's photos
  // stay, wherever in the book they were.
  it("deletes none of the book's photos", async () => {
    const own = (name: string) =>
      `https://firebasestorage.googleapis.com/v0/b/x/o/${encodeURIComponent(
        `recipeprinter/photos/users/user-1/${name}.jpg`,
      )}?alt=media&token=t`;
    const withPhoto = item("r1", "Mix it.");
    (withPhoto.recipe as { image?: string }).image = own("recipe");
    await savePrintProject(
      book({
        cover: { imageUrl: own("cover") } as PrintProject["cover"],
        sections: [
          {
            id: "s1",
            title: "Drinks",
            items: [withPhoto],
            cardPhotoUrl: own("chapter"),
            cardGridImages: [own("chapter-grid")],
            artPhotoUrl: own("chapter-art"),
            artGridImages: [own("chapter-art-grid")],
          },
        ],
      }),
    );
    deletedObjects.length = 0;

    await deletePrintProject("user-1", "book-1");
    // The photo tidy-up runs after the delete returns.
    for (let tick = 0; tick < 20; tick += 1) await new Promise((resolve) => setTimeout(resolve, 5));

    expect(store.has(PARENT)).toBe(false);
    expect(deletedObjects).toEqual([]);
  });
});
