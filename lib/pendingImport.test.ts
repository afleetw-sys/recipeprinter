import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPendingImport,
  hasPendingImport,
  stashPendingImport,
  takePendingImport,
  type PendingImport,
} from "@/lib/pendingImport";
import type { QueueItem } from "@/types/recipe";

/**
 * The handoff carrier, which every import in the product now travels through.
 *
 * It used to serve the SEO landing pages alone, so a bug in it cost those
 * visitors their first paste. Now the home page hands off through it too — a
 * link, a photo, pasted text, or a whole library pick — and the print page is
 * the only thing that ever starts a parse. That makes this the single narrow
 * place a recipe can be dropped between two pages, which is worth pinning down.
 *
 * Same in-memory stand-in as the queue tests: lib/storage resolves its area per
 * call, so defining `window` is enough to make it usable. IndexedDB is left
 * undefined on purpose — see the last block, which is about what happens when
 * storage refuses the stash.
 */
class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
  key(index: number) { return Array.from(this.values.keys())[index] ?? null; }
  get length() { return this.values.size; }
}

const DESCRIPTOR_KEY = "recipeprinter:pending-import:v1";
const session = new MemoryStorage();

function readyItem(id: string, title: string): QueueItem {
  return {
    id,
    method: "paprika",
    source: "Paprika",
    status: "ready",
    title,
    recipe: { title, ingredients: [{ raw: "2 cups flour" }], instructions: [{ text: "Mix." }] },
    addedAt: 0,
  } as unknown as QueueItem;
}

beforeEach(() => {
  session.clear();
  vi.stubGlobal("window", { sessionStorage: session, localStorage: new MemoryStorage() });
  // A payload held in memory outlives a test the way it outlives a navigation.
  clearPendingImport();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the capture handoff", () => {
  it("carries a link across", async () => {
    expect(await stashPendingImport({ kind: "url", url: "https://example.com/soup" })).toBe(true);
    expect(await takePendingImport()).toEqual({ kind: "url", url: "https://example.com/soup" });
  });

  it("carries pasted text across", async () => {
    await stashPendingImport({ kind: "text", text: "Grandma's banana bread\n2 cups flour" });
    expect(await takePendingImport()).toEqual({
      kind: "text",
      text: "Grandma's banana bread\n2 cups flour",
    });
  });

  it("carries a whole library pick across, in the order it was chosen", async () => {
    const recipes = [readyItem("a", "Bruschetta"), readyItem("b", "Borscht")];
    await stashPendingImport({ kind: "ready", recipes });
    const pending = await takePendingImport();
    expect(pending?.kind).toBe("ready");
    expect(pending?.kind === "ready" && pending.recipes.map((r) => r.title)).toEqual([
      "Bruschetta",
      "Borscht",
    ]);
  });
});

describe("consume-and-delete", () => {
  it("hands the payload over exactly once", async () => {
    await stashPendingImport({ kind: "url", url: "https://example.com/soup" });
    expect(await takePendingImport()).not.toBeNull();
    // The print page's effect is guarded against running twice, but a RELOAD
    // mounts a fresh one. Without this, refreshing the print page would import
    // the same recipe again, every time.
    expect(await takePendingImport()).toBeNull();
  });

  it("answers null when nothing was ever stashed", async () => {
    expect(await takePendingImport()).toBeNull();
  });

  it("drops a waiting payload without importing it", async () => {
    await stashPendingImport({ kind: "url", url: "https://example.com/soup" });
    clearPendingImport();
    expect(await takePendingImport()).toBeNull();
  });

  it("supersedes an abandoned capture rather than queueing behind it", async () => {
    // Pasting on one landing page, changing your mind, and pasting on another
    // should import the second link, not the first.
    await stashPendingImport({ kind: "url", url: "https://example.com/first" });
    await stashPendingImport({ kind: "url", url: "https://example.com/second" });
    expect(await takePendingImport()).toEqual({ kind: "url", url: "https://example.com/second" });
    expect(await takePendingImport()).toBeNull();
  });
});

describe("descriptors written by an older deploy", () => {
  it("still reads a `cookpilot` payload as `ready`", async () => {
    // A tab that captured before the rename can still be sitting open after it,
    // and its recipes are perfectly good.
    session.setItem(
      DESCRIPTOR_KEY,
      JSON.stringify({ kind: "cookpilot", recipes: [readyItem("a", "Bruschetta")] }),
    );
    const pending = await takePendingImport();
    expect(pending?.kind).toBe("ready");
    expect(pending?.kind === "ready" && pending.recipes).toHaveLength(1);
  });
});

describe("when storage refuses the stash", () => {
  it("still hands the payload to /print, once, whatever storage did", async () => {
    // A recording (2026-10-24, iPhone, /print-recipe-from-photo): the cook
    // picked a photo, tapped Read the photo, and /print opened on "No recipes
    // yet". IndexedDB refused the File (WebKit private browsing will not store
    // a Blob), so no descriptor was written and the photo was dropped between
    // the two pages without a word. `router.push` is a client navigation in the
    // same document, so the payload can always ride across in memory.
    //
    // This window has no `indexedDB`, so every photo put fails. The last case
    // also makes sessionStorage throw, for the payloads that live there.
    const file = new File([new Uint8Array([1, 2, 3])], "image.jpg", { type: "image/jpeg" });
    const cases: { payload: PendingImport; breakSession?: boolean }[] = [
      { payload: { kind: "imageFiles", files: [file], label: "1 photo" } },
      { payload: { kind: "images", images: ["data:,x"], label: "1 photo" } },
      { payload: { kind: "url", url: "https://example.com/soup" }, breakSession: true },
    ];
    for (const { payload, breakSession } of cases) {
      const setItem = vi.spyOn(session, "setItem");
      if (breakSession) setItem.mockImplementation(() => { throw new Error("QuotaExceededError"); });
      expect(await stashPendingImport(payload)).toBe(true);
      setItem.mockRestore();

      // /print decides on its first render whether recipes are on the way.
      expect(hasPendingImport()).toBe(true);
      const pending = await takePendingImport();
      expect(pending).toEqual(payload);
      if (pending?.kind === "imageFiles") expect(pending.files[0]).toBe(file);
      // Consume-once holds for the in-memory copy too.
      expect(hasPendingImport()).toBe(false);
      expect(await takePendingImport()).toBeNull();
    }
  });
});

describe("photos read back from storage", () => {
  // iPhones, December 2026: 11 of 71 photo imports started on the home page or
  // a landing page failed as unreadable, and none of 470 started on /print.
  // Reproduced in iPhone Safari 26.5 and WebKit 27.2: a File from IndexedDB
  // can lose its bytes when its record is deleted, unless they were read
  // first. The fake here is that browser.
  function safariIndexedDB() {
    const records = new Map<string, unknown>();
    const deleted = new Set<File>();
    const later = (request: { result: unknown; onsuccess?: () => void }) => queueMicrotask(() => request.onsuccess?.());
    const stored = (value: unknown) =>
      (value as File[]).map((file) => {
        const copy = new File([file], file.name, { type: file.type });
        const read = copy.arrayBuffer.bind(copy);
        copy.arrayBuffer = async () => {
          if (deleted.has(copy)) throw new DOMException("The I/O read operation failed.", "NotReadableError");
          return read();
        };
        return copy;
      });
    const store = {
      put: (value: unknown, key: string) => void records.set(key, stored(value)),
      get: (key: string) => {
        const request = { result: records.get(key) };
        later(request);
        return request;
      },
      delete: (key: string) => {
        for (const file of (records.get(key) as File[] | undefined) ?? []) deleted.add(file);
        records.delete(key);
      },
    };
    const db = {
      objectStoreNames: { contains: () => true },
      close: () => {},
      transaction: () => {
        const tx: { oncomplete?: () => void; objectStore: () => typeof store } = { objectStore: () => store };
        setTimeout(() => tx.oncomplete?.(), 0);
        return tx;
      },
    };
    const open = () => {
      const request = { result: db };
      later(request);
      return request;
    };
    return { records, open };
  }

  it("can still be opened after storage lets them go", async () => {
    const { records, open } = safariIndexedDB();
    vi.stubGlobal("window", { sessionStorage: session, localStorage: new MemoryStorage(), indexedDB: { open } });
    const files = [
      new File([new Uint8Array([1, 2, 3])], "image.jpg", { type: "image/jpeg" }),
      new File([new Uint8Array([4, 5])], "IMG_1.HEIC", { type: "" }),
      new File([new Uint8Array([6])], "recipe.pdf", { type: "application/pdf" }),
    ];
    for (const batch of [files.slice(0, 1), files]) {
      await stashPendingImport({ kind: "imageFiles", files: batch, label: "photos" });
      const pending = await takePendingImport();
      // Nothing lingers: the photos leave this browser's storage once collected.
      await vi.waitFor(() => expect(records.size).toBe(0));
      if (pending?.kind !== "imageFiles") throw new Error("the photos didn't arrive");
      expect(pending.files.map((file) => [file.name, file.type])).toEqual(batch.map((file) => [file.name, file.type]));
      for (const [i, file] of pending.files.entries()) {
        expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array(await batch[i].arrayBuffer()));
      }
    }
  });
});
