// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueItem } from "@/types/recipe";

/* Going home starts a new project. A signed-in cook who clicks the logo on
   /print gets one last account save on the way out (`handleNavigateHome`), and
   the homepage files and releases the project on arrival. The save is still
   out when the homepage releases it.

   On 2026-12-22 Amelia, on Pro, went home, imported, and found the new recipe
   added to the old project. The save landed after the release and wrote back
   through the print page's own copies of the queue and meta, which never saw
   the release: the old recipes (with their new Storage photo links) and the
   old project id went back into the working copy. Since 2026-12-18 every save
   copies website photos to Storage, so nearly every save writes back.

   The print page and the homepage run the real hooks, in one tab. */

function recipe(id: string, title: string): QueueItem {
  return { id, method: "url", source: `https://example.com/${id}`, status: "ready", title, recipe: { title, image: `https://example.com/${id}.jpg`, ingredients: [{ raw: "1 egg" }], instructions: [{ text: "Cook" }] }, addedAt: 1 } as unknown as QueueItem;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type Case = { name: string; cookbook: boolean; adopting: boolean };
const CASES: Case[] = [
  { name: "recipe cards, already saved", cookbook: false, adopting: false },
  { name: "recipe cards, first save", cookbook: false, adopting: true },
  { name: "a cookbook, already saved", cookbook: true, adopting: false },
  { name: "a cookbook, first save", cookbook: true, adopting: true },
];

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.resetModules();
});

describe("a save still out when the cook goes home", () => {
  it.each(CASES)("lands without bringing $name back", async (c) => {
    vi.useFakeTimers();
    try {
      const { useQueue, readQueue, flushQueueWrites } = await import("@/lib/queue");
      const { useProjectMeta, readMeta } = await import("@/lib/project");
      const { writeProject, workingCopyWriteBack } = await import("@/lib/printSaveWrite");

      // /print, with the cook's project on it.
      const print = renderHook(() => ({ queue: useQueue(), meta: useProjectMeta() }));
      act(() => {
        if (c.cookbook) print.result.current.meta.setCookbookMode(true);
      });
      act(() => {
        print.result.current.queue.addReadyRecipes([recipe("r1", "Rye"), recipe("r2", "Soda bread")]);
      });
      const oldId = print.result.current.meta.meta.projectId!;
      // The document id the account gives it: its own on a saved project, a
      // different one when a first save adopts it.
      const savedId = c.adopting ? "account-doc" : oldId;

      // The logo: the save starts, then /print goes away.
      const landed = deferred<{ id: string; revision: number }>();
      const write = writeProject(
        {
          project: { id: oldId, ownerUid: "user-1", sections: [], settings: { cookbookMode: c.cookbook } },
          items: print.result.current.queue.items,
          meta: print.result.current.meta.meta,
          layout: {},
          overwriteApproved: false,
        } as never,
        {
          refs: {
            saveInFlight: { current: false },
            saveGeneration: { current: 0 },
            queuedSave: { current: null },
            lastSavedCookbookMode: { current: false },
            lastSavedFingerprint: { current: null },
          },
          materializePhotos: async () => ({
            photos: {},
            uploadedRecipeImages: new Map([["r1", "https://storage.example/r1.jpg"]]),
            uploadedUrls: new Map([["blob:cover", "https://storage.example/cover.jpg"]]),
          }),
          saveProject: () => landed.promise,
          adoptProject: () => landed.promise,
          isConflictError: () => false,
          adoptionFailed: () => false,
          setSaveStatus: () => undefined,
          attachedId: () => (c.adopting ? null : oldId),
          noteSaved: () => undefined,
          ...workingCopyWriteBack(print.result.current.queue, print.result.current.meta),
        } as never,
      );
      print.unmount();

      // The homepage: files the project and starts a new one.
      const home = renderHook(() => ({ queue: useQueue(), meta: useProjectMeta() }));
      act(() => {
        home.result.current.queue.clear();
        home.result.current.meta.startNewProject();
      });
      const newId = home.result.current.meta.meta.projectId;

      // Then the save lands.
      await act(async () => {
        landed.resolve({ id: savedId, revision: 1 });
        await write;
      });
      act(() => {
        flushQueueWrites();
        vi.runAllTimers();
      });

      expect(readQueue().map((item) => item.id)).toEqual([]);
      expect(readMeta().projectId).toBe(newId);
      expect(readMeta().projectId).not.toBe(oldId);
      expect(Boolean(readMeta().cookbookMode)).toBe(false);
      home.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
