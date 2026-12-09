import { beforeEach, describe, expect, it, vi } from "vitest";

/* The Projects page's reads don't wait on the live connection.

   After opening the 400-recipe book on an iPhone (staging, 2026-12-09), going
   back to Projects sat on "Loading projects…" for about 10 seconds, a list that
   had loaded a minute earlier. That is how long Firestore gives its live
   connection (the Listen stream every full-SDK read goes through) before it
   decides it is gone and reconnects. The list itself is about 200 KB and comes
   back in about 0.3 s as one plain request. The same thing made big books fail
   to open (lib/printProjectOpenRead.test.ts).

   Every read the page waits on before it shows the list is covered here: the
   saved projects, and the unlocks that mark which ones are bought. The live
   connection never answers; one-shot reads answer from memory. */

const store = vi.hoisted(() => new Map<string, Array<{ id: string; data: Record<string, unknown> }>>());
const live = vi.hoisted(() => ({ reads: 0 }));

vi.mock("firebase/firestore", () => ({
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => undefined,
  disableNetwork: async () => undefined,
  enableNetwork: async () => undefined,
  collection: (_db: unknown, ...segments: string[]) => segments.join("/"),
  query: (path: string) => path,
  orderBy: () => undefined,
  getDocsFromServer: () => {
    live.reads += 1;
    return new Promise<never>(() => {});
  },
}));
vi.mock("firebase/firestore/lite", () => ({
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => undefined,
  collection: (_db: unknown, ...segments: string[]) => segments.join("/"),
  query: (path: string) => path,
  orderBy: () => undefined,
  getDocs: async (path: string) => ({
    docs: (store.get(path) ?? []).map((entry) => ({ id: entry.id, data: () => entry.data })),
  }),
}));
vi.mock("@/lib/firebase/client", () => ({ getFirebaseApp: () => ({}) }));

import { loadCookbookProjectUnlocks } from "@/lib/cookbookUnlocks";
import { loadPrintProjectSummaries } from "@/lib/printProjects";

const USER = "products/recipePrinter/users/user-1";

const within = <T,>(read: Promise<T>, ms: number) =>
  Promise.race([read, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms))]);

beforeEach(() => {
  store.clear();
  live.reads = 0;
  store.set(`${USER}/printProjects`, [
    { id: "book-1", data: { id: "book-1", kind: "cookbook", title: "Big book", contentVersion: 2, recipeCount: 400, updatedAt: 2 } },
    { id: "cards-1", data: { id: "cards-1", kind: "printProject", title: "Cards", contentVersion: 2, recipeCount: 3, updatedAt: 1 } },
  ]);
  store.set(`${USER}/cookbookUnlocks`, [{ id: "book-1", data: { source: "purchase" } }]);
});

describe("the Projects page's reads", () => {
  it("answer without waiting on the live connection", { timeout: 15_000 }, async () => {
    const projects = await within(loadPrintProjectSummaries("user-1"), 5_000);
    expect(projects.map((project) => project.id)).toEqual(["book-1", "cards-1"]);

    const unlocks = await within(loadCookbookProjectUnlocks("user-1"), 5_000);
    expect(Array.from(unlocks.ids)).toEqual(["book-1"]);

    expect(live.reads).toBe(0);
  });
});
