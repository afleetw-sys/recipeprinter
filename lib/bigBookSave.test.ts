import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrintProject, QueueItem, Section } from "@/types/recipe";

/* A book too big for one Firestore document saves, and opens again.

   2026-12-09, production: a customer brought 681 Paprika recipes into a
   cookbook. Its recipes came to 1,120 KB, past the 1,024 KB one document can
   hold, and every save after that failed ("too_large", 17 times in 23
   minutes); the book lived only in that browser. Saving the recipes across
   several documents (lib/projectContentParts, roadmap A-5) is the fix.

   Covered as shipped, not with the switch forced on: the size check the save
   makes first, the save itself, and opening the book again through the
   one-request read (lib/printProjectOpenRead.test.ts), for books from just
   past one document up to the largest a book may now hold. Firestore is an
   in-memory map shared by the full SDK's transaction and Firestore Lite. */

const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());
/** Firestore refuses a field set to `undefined`; an in-memory map doesn't. */
const assertNoUndefined = vi.hoisted(() => {
  const check = (value: unknown, path: string): void => {
    if (value === undefined) throw new Error(`Unsupported field value: undefined (found in field ${path})`);
    if (value && typeof value === "object") for (const [key, entry] of Object.entries(value)) check(entry, path ? `${path}.${key}` : key);
  };
  return (data: unknown) => check(data, "");
});
const live = vi.hoisted(() => ({ reads: 0 }));

vi.mock("firebase/firestore", () => ({
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => undefined,
  disableNetwork: async () => undefined,
  enableNetwork: async () => undefined,
  doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
  runTransaction: async (_db: unknown, body: (transaction: unknown) => Promise<unknown>) =>
    body({
      get: async (ref: string) => ({ exists: () => store.has(ref), data: () => structuredClone(store.get(ref)) }),
      set: (ref: string, data: Record<string, unknown>) => {
        assertNoUndefined(data);
        store.set(ref, structuredClone(data));
      },
      delete: (ref: string) => {
        store.delete(ref);
      },
    }),
  getDoc: (ref: string) => {
    live.reads += 1;
    return Promise.resolve({ exists: () => store.has(ref), data: () => structuredClone(store.get(ref)) });
  },
}));
vi.mock("firebase/firestore/lite", () => ({
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => undefined,
  doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
  getDoc: async (ref: string) => ({ exists: () => store.has(ref), data: () => structuredClone(store.get(ref)) }),
}));
vi.mock("@/lib/firebase/client", () => ({ getFirebaseApp: () => ({}) }));
// A save files its recipes in the library in the background (lib/printProjects,
// not awaited). Left real, that import can land after this file is torn down
// and fail the run (EnvironmentTeardownError) with every test passed.
vi.mock("@/lib/recipeLibrary", () => ({ keepProjectRecipes: vi.fn() }));

import { loadPrintProject, savePrintProject } from "@/lib/printProjects";
import { contentLimitBytes } from "@/lib/projectContentParts";
import { FIRESTORE_DOCUMENT_LIMIT_BYTES, projectContentBytes, projectTooLargeToSave } from "@/lib/projectSize";

const PARENT = "products/recipePrinter/users/user-1/printProjects/book-1";

/** About the size of a Paprika recipe once saved (~1.6 KB). */
function item(i: number): QueueItem {
  return {
    id: `r${i}`,
    method: "paprika",
    status: "ready",
    title: `Recipe ${i}`,
    recipe: {
      title: `Grandma's recipe number ${i}`,
      ingredients: Array.from({ length: 10 }, (_, n) => ({ raw: `${n + 1} cups of ingredient ${n} for recipe ${i}, chopped` })),
      instructions: Array.from({ length: 6 }, (_, n) => ({ text: `Step ${n + 1}: stir recipe ${i} for a few minutes until it looks right and smells done.` })),
      notes: `Notes for recipe ${i}. `.repeat(20),
    },
  } as unknown as QueueItem;
}

function book(recipes: number): PrintProject {
  const items = Array.from({ length: recipes }, (_, i) => item(i));
  const sections: Section[] = [
    { id: "s1", title: "Soups", items: items.slice(0, Math.floor(recipes / 3)) },
    { id: "s2", title: "Mains", items: items.slice(Math.floor(recipes / 3)) },
  ];
  return {
    id: "book-1",
    kind: "cookbook",
    revision: 0,
    ownerUid: "user-1",
    title: "Family Favorites",
    sections,
    itemPlacements: {},
    settings: { doubleSided: false } as unknown as PrintProject["settings"],
    createdAt: 1,
    updatedAt: 2,
  } as PrintProject;
}

const recipeCount = (project: PrintProject | null) =>
  project?.sections.reduce((sum, section) => sum + section.items.length, 0) ?? 0;

beforeEach(() => {
  store.clear();
  live.reads = 0;
});

describe("a book too big for one document", () => {
  it("passes the size check, saves, and opens again with every recipe", { timeout: 30_000 }, async () => {
    const reported = book(681);
    const reportedBytes = projectContentBytes(reported);
    // The customer's book: past one document, as it was in production.
    expect(reportedBytes).toBeGreaterThan(FIRESTORE_DOCUMENT_LIMIT_BYTES);

    // From just past one document to near the most a book may now hold.
    const perRecipe = reportedBytes / 681;
    const largest = Math.floor((contentLimitBytes() * 0.95) / perRecipe);
    for (const recipes of [681, largest]) {
      store.clear();
      live.reads = 0;
      const project = book(recipes);
      expect(projectTooLargeToSave(projectContentBytes(project), contentLimitBytes())).toBe(false);

      await savePrintProject(project);
      const opened = await loadPrintProject("user-1", "book-1");
      expect(recipeCount(opened)).toBe(recipes);
      expect(opened?.sections.map((section) => section.title)).toEqual(["Soups", "Mains"]);
      // Opened through the one-request read, not the slow live connection.
      expect(live.reads).toBe(0);
      // No document over Firestore's limit was written.
      for (const [path, data] of Array.from(store)) {
        if (path.startsWith(PARENT)) expect(JSON.stringify(data).length).toBeLessThan(FIRESTORE_DOCUMENT_LIMIT_BYTES);
      }
    }
  });
});
