import { beforeEach, describe, expect, it, vi } from "vitest";

/* Opening a saved book reads it in one request, not through the live connection.

   Firestore's live connection (the Listen stream every getDoc in the full SDK
   goes through) hands back a large document slowly: staging's 400-recipe book
   is 4.6 MB as JSON, served in 0.35 s as a single request, and took about 8 s
   through the stream in Chrome on a Mac (2026-12-09). On an iPhone that passed
   the 15 s a read is given (lib/serverReadDeadline) and the book showed "That
   project didn't load". Firestore Lite reads a document with one request, at
   the speed of the single request.

   Here the live connection never answers, as it effectively didn't on the phone;
   one-shot reads answer from memory. */

const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const live = vi.hoisted(() => ({ reads: 0 }));

vi.mock("firebase/firestore", () => ({
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => undefined,
  disableNetwork: async () => undefined,
  enableNetwork: async () => undefined,
  doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
  getDoc: () => {
    live.reads += 1;
    return new Promise<never>(() => {});
  },
}));
vi.mock("firebase/firestore/lite", () => ({
  getFirestore: () => ({}),
  connectFirestoreEmulator: () => undefined,
  doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
  getDoc: async (path: string) => ({ exists: () => store.has(path), data: () => store.get(path) }),
}));
vi.mock("@/lib/firebase/client", () => ({ getFirebaseApp: () => ({}) }));

import { loadPrintProject } from "@/lib/printProjects";

const PARENT = "products/recipePrinter/users/user-1/printProjects/book-1";
const RECIPES = 400;

const within = <T,>(read: Promise<T>, ms: number) =>
  Promise.race([read, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms))]);

beforeEach(() => {
  store.clear();
  live.reads = 0;
  const items = Array.from({ length: RECIPES }, (_, i) => ({ id: `r${i}`, status: "ready", recipe: { title: `Recipe ${i}` } }));
  store.set(PARENT, { id: "book-1", kind: "cookbook", ownerUid: "user-1", title: "Big book", revision: 2, contentVersion: 2, sections: [{ id: "s1", title: "", itemIds: items.map((item) => item.id) }] });
  store.set(`${PARENT}/content/main`, { sections: [{ id: "s1", title: "", items }] });
});

describe("opening a saved book", () => {
  it("reads the book and its recipes without waiting on the live connection", async () => {
    const book = await within(loadPrintProject("user-1", "book-1"), 2_000);
    expect(book?.sections[0].items).toHaveLength(RECIPES);
    expect(live.reads).toBe(0);
  });

  it("still says a missing book is missing", async () => {
    store.clear();
    await expect(within(loadPrintProject("user-1", "book-1"), 2_000)).resolves.toBeNull();
  });
});
