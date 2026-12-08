import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrintProject, QueueItem, Recipe } from "@/types/recipe";

/* Your recipes is a history: every recipe the cook has brought in stays until
   they delete it from Your recipes itself. Taking a recipe out of a project,
   or deleting the project, must leave it there (Amelia, 2026-12-03, after both
   did take recipes with them).

   Runs the real save, delete and load against Firestore as an in-memory map,
   because the bug was in what those paths stored, not in how rows are drawn. */

const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock("firebase/firestore", () => {
  const snap = (ref: string) => ({
    id: ref.split("/").pop(),
    exists: () => store.has(ref),
    data: () => store.get(ref),
  });
  return {
    doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
    collection: (_db: unknown, ...segments: string[]) => segments.join("/"),
    query: (ref: string) => ref,
    orderBy: () => null,
    limit: () => null,
    where: () => null,
    runTransaction: async (
      _db: unknown,
      body: (transaction: {
        get: (ref: string) => Promise<ReturnType<typeof snap>>;
        set: (ref: string, data: Record<string, unknown>) => void;
        delete: (ref: string) => void;
      }) => Promise<unknown>,
    ) =>
      body({
        get: async (ref) => snap(ref),
        set: (ref, data) => void store.set(ref, JSON.parse(JSON.stringify(data))),
        delete: (ref) => void store.delete(ref),
      }),
    getDoc: async (ref: string) => snap(ref),
    deleteDoc: async (ref: string) => void store.delete(ref),
    getDocs: async (ref: string) => ({ docs: childrenOf(ref).map(snap) }),
    getDocsFromServer: async (ref: string) => ({ docs: childrenOf(ref).map(snap) }),
  };

  function childrenOf(collectionPath: string): string[] {
    const depth = collectionPath.split("/").length + 1;
    return Array.from(store.keys()).filter(
      (key) => key.startsWith(`${collectionPath}/`) && key.split("/").length === depth,
    );
  }
});

vi.mock("@/lib/firebase/db", () => ({ getDb: () => ({}), restartFirestoreNetwork: () => undefined }));
vi.mock("@/lib/firebase/client", () => ({
  currentFirebaseAuth: () => ({ currentUser: { uid: "user-1", isAnonymous: false } }),
}));
vi.mock("firebase/storage", () => ({
  ref: (_storage: unknown, path: string) => path,
  listAll: async () => ({ items: [], prefixes: [] }),
  deleteObject: async () => undefined,
}));
vi.mock("@/lib/firebase/storage", () => ({ getFirebaseStorage: () => ({}) }));

import { deletePrintProject, savePrintProject } from "@/lib/printProjects";
import { buildLibraryRows, loadLibrary } from "@/lib/recipeLibrary";

const UID = "user-1";

function recipe(title: string, extra: Partial<Recipe> = {}): Recipe {
  return {
    title,
    ingredients: [{ raw: `1 cup ${title.toLowerCase()}` }],
    instructions: [{ step: 1, text: `Make the ${title.toLowerCase()}.` }],
    ...extra,
  } as Recipe;
}

function item(id: string, r: Recipe, method: QueueItem["method"], extra: Partial<QueueItem> = {}): QueueItem {
  return { id, method, source: "", status: "ready", title: r.title, recipe: r, addedAt: 10, ...extra } as QueueItem;
}

function project(id: string, kind: PrintProject["kind"], items: QueueItem[], revision = 0): PrintProject {
  return {
    id,
    kind,
    revision,
    ownerUid: UID,
    title: id,
    sections: [{ id: "s", title: "", items }],
    settings: {} as PrintProject["settings"],
    createdAt: 1,
    updatedAt: 2,
  } as PrintProject;
}

async function yourRecipes(listedProjectIds: string[]): Promise<string[]> {
  const { docs, projects } = await loadLibrary(UID, listedProjectIds);
  return buildLibraryRows(docs, projects)
    .map((row) => row.title)
    .sort();
}

describe("Your recipes keeps every recipe after it leaves its project", () => {
  beforeEach(() => store.clear());

  it("keeps a recipe removed from a project, and every recipe of a deleted project", async () => {
    // Recipes that were never a parsed import, so nothing but the project ever
    // held them: typed by hand, picked from CookPilot, and a linked book copy.
    const typed = item("typed", recipe("Grandma's Shortbread"), "manual");
    const picked = item("picked", recipe("Lemon Chicken", { sourceUrl: "https://cookpilot.app/r/lemon" }), "cookpilot");
    const linked = item("linked", recipe("Apple Pie"), "manual", {
      link: { id: "link-1", rev: 1, base: {} } as unknown as QueueItem["link"],
    });
    const stays = item("stays", recipe("Tomato Soup"), "manual");

    // A deck of cards, saved; then one card removed and saved again.
    const deck = await savePrintProject(project("deck", "printProject", [typed, stays]));
    await savePrintProject(project("deck", "printProject", [stays], deck.revision));

    // A cookbook, saved, then deleted.
    await savePrintProject(project("book", "cookbook", [picked, linked]));
    await deletePrintProject(UID, "book");

    const everything = ["Apple Pie", "Grandma's Shortbread", "Lemon Chicken", "Tomato Soup"];
    // Saving keeps its recipes without holding the save, so give it a moment.
    await vi.waitFor(async () => expect(await yourRecipes(["deck"])).toEqual(everything));
  });
});
