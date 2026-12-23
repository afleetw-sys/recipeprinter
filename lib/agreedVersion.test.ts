// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ records: new Map<string, unknown>(), full: false, slow: null as Promise<void> | null }));
vi.mock("@/lib/idb", () => ({
  idbStore: () => ({
    put: async (key: string, value: unknown) => {
      await db.slow;
      if (db.full) return false;
      db.records.set(key, value);
      return true;
    },
    get: async (key: string) => db.records.get(key) ?? null,
    keys: async () => Array.from(db.records.keys()),
    remove: async (key: string) => void db.records.delete(key),
  }),
}));

import { keepAgreedVersion, readAgreedVersion } from "@/lib/agreedVersion";
import { markWorkingCopyEdited, markWorkingCopyRefused, noteWorkingCopyStored, rememberWorkingBase } from "@/lib/workingBase";

/* The version both sides last agreed on is only ever compared with the edits
   made from it. Paired with any other edits, the combine would take the other
   tab's changes for this one's, and undo them without asking. */

const BASE_KEY = "recipeprinter:working-base:v1";
const edited = (id: string, revision: number) => {
  rememberWorkingBase(id, revision);
  markWorkingCopyEdited();
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  db.records.clear();
  db.full = false;
  db.slow = null;
  noteWorkingCopyStored("queue", true);
});

describe("the agreed version", () => {
  it("is read back for the edits made from it, through a refusal and a reopening", async () => {
    edited("p", 6);
    await keepAgreedVersion("alice", "p", 6, "six");
    markWorkingCopyRefused();
    expect(await readAgreedVersion("alice", "p")).toBe("six");
    rememberWorkingBase("p", 6); // reopened at its own version (openProject.ts)
    markWorkingCopyEdited();
    expect(await readAgreedVersion("alice", "p")).toBe("six");
  });

  it("belongs to nobody once the tab moves on: a save, another book, another account", async () => {
    edited("p", 6);
    await keepAgreedVersion("alice", "p", 6, "six");
    expect(await readAgreedVersion("bob", "p")).toBeNull();
    expect(await readAgreedVersion("alice", "q")).toBeNull();
    edited("p", 7);
    expect(await readAgreedVersion("alice", "p")).toBeNull();
  });

  it("isn't named when a save lands before it is written", async () => {
    edited("p", 6);
    let write!: () => void;
    db.slow = new Promise((resolve) => (write = resolve));
    const keeping = keepAgreedVersion("alice", "p", 6, "six");
    edited("p", 7);
    write();
    await keeping;
    expect(await readAgreedVersion("alice", "p")).toBeNull();
  });

  it("isn't kept without edits, for another version, or while the tab's stored copy is behind the page", async () => {
    rememberWorkingBase("p", 6);
    await keepAgreedVersion("alice", "p", 6, "six");
    markWorkingCopyEdited();
    await keepAgreedVersion("alice", "p", 5, "five");
    noteWorkingCopyStored("queue", false);
    await keepAgreedVersion("alice", "p", 6, "newer than the stored copy");
    expect(db.records.size).toBe(0);
  });

  it("costs nothing but the comparison when the device can't hold it", async () => {
    db.full = true;
    edited("p", 6);
    await keepAgreedVersion("alice", "p", 6, "six");
    expect(await readAgreedVersion("alice", "p")).toBeNull();
    db.full = false; // room again: the next edit keeps it
    await keepAgreedVersion("alice", "p", 6, "six");
    expect(await readAgreedVersion("alice", "p")).toBe("six");
  });

  it("is written once for a run of edits, and old ones are cleared", async () => {
    edited("p", 1);
    await keepAgreedVersion("alice", "p", 1, "one");
    await keepAgreedVersion("alice", "p", 1, "one");
    expect(db.records.size).toBe(1);
    vi.useFakeTimers();
    for (let revision = 2; revision < 20; revision += 1) {
      vi.setSystemTime(Date.now() + 1000);
      edited("p", revision);
      await keepAgreedVersion("alice", "p", revision, `v${revision}`);
    }
    vi.useRealTimers();
    expect(db.records.size).toBe(8);
    expect(await readAgreedVersion("alice", "p")).toBe("v19");
  });

  it("reads a tab stored by the release before it, which has none", async () => {
    sessionStorage.setItem(BASE_KEY, JSON.stringify({ projectId: "p", revision: 6, unsaved: true, refused: true }));
    expect(await readAgreedVersion("alice", "p")).toBeNull();
  });
});
