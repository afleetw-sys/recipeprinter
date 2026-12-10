import { expect, it, vi } from "vitest";
import type { PrintProject } from "@/types/recipe";

/*
 * A save's background work can be waited for, and every test file waits for
 * it before it is torn down (vitest.setup.ts).
 *
 * `savePrintProject` files the saved recipes in Your recipes without waiting
 * (a dynamic import of lib/recipeLibrary, so it never holds a save or a
 * print). Nothing waited for it in tests, so on a slow CI runner the import
 * could land after vitest tore the file down: EnvironmentTeardownError, and
 * `verify` failed with every test passed (2026-12-09, twice, from
 * lib/bigBookSave.test.ts and lib/printProjectOwnWrites.test.ts; 17 test
 * files save a project). Patching one file at a time kept missing the next.
 *
 * The race itself can't be timed in a test (when it loses, the worker is
 * stopped mid-import), so this pins the rule that removes it: the work is
 * registered (lib/backgroundWork.ts) and `settleBackgroundWork` resolves only
 * once it's done, however slowly the library module loads.
 */

const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
  runTransaction: async (
    _db: unknown,
    body: (transaction: {
      get: (ref: string) => Promise<{ exists: () => boolean; data: () => unknown }>;
      set: (ref: string, data: Record<string, unknown>) => void;
    }) => Promise<unknown>,
  ) => {
    const pending: Array<[string, Record<string, unknown>]> = [];
    const result = await body({
      get: async (ref: string) => ({ exists: () => store.has(ref), data: () => store.get(ref) }),
      set: (ref, data) => void pending.push([ref, data]),
    });
    for (const [ref, data] of pending) store.set(ref, data);
    return result;
  },
}));
vi.mock("@/lib/firebase/db", () => ({ getDb: () => ({}) }));

const filed = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/lib/recipeLibrary", async (importOriginal) => {
  // Longer than the rest of this file takes to finish.
  await new Promise((resolve) => setTimeout(resolve, 400));
  // The real module graph loading this late is what tripped the teardown in CI.
  await importOriginal();
  return { keepProjectRecipes: () => void (filed.count += 1) };
});

import { savePrintProject } from "@/lib/printProjects";
import { settleBackgroundWork } from "@/lib/backgroundWork";

it("a save files its recipes in the background, and that work can be waited for", async () => {
  const project = {
    id: "cards-1",
    kind: "printProject",
    ownerUid: "user-1",
    title: "Soups",
    createdAt: 1,
    updatedAt: 1,
    revision: 0,
    items: [],
    sections: [],
  } as unknown as PrintProject;
  await savePrintProject(project);
  // The save didn't wait for the filing (it never holds a save or a print)...
  expect(filed.count).toBe(0);
  // ...but nothing is left running once the background work is settled.
  await settleBackgroundWork();
  expect(filed.count).toBe(1);
});
