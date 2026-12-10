// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __scheduleQueueWriteForTest, flushQueueWrites } from "@/lib/queue";
import { markWorkingCopyEdited, rememberWorkingBase, unsavedEditsBase } from "@/lib/workingBase";
import { QUEUE_SESSION_KEY } from "@/lib/workingDraft";
import type { QueueItem } from "@/types/recipe";

/* The tab's copy of a book lives in sessionStorage, and a reopened tab trusts
   it as "the saved version it records, plus edits" (lib/workingBase,
   lib/unsavedLocalCopy). A big book can outgrow the tab's storage: the write
   fails, the stored copy stays at its older content, and the page carries on
   from memory, saving to the account as it goes. If the recorded saved version
   kept moving with those saves, a reload would offer the old stored copy as the
   newest version plus edits, open it, and autosave it over the newer book.

   The rule: while the tab's copy couldn't be stored, the saved version it
   records stays where the stored copy really is, so a reload either opens the
   account's copy or asks ("Newer version found"), never overwrites. */

function items(count: number, tag: string): QueueItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${tag}-${i}`,
    method: "manual",
    source: "fixture",
    status: "ready",
    title: `${tag} ${i}`,
    recipe: { title: `${tag} ${i}`, ingredients: [{ raw: "1 egg" }], instructions: [{ step: 1, text: "Cook." }] },
  })) as QueueItem[];
}

let failQueueWrites = false;
const realSetItem = Storage.prototype.setItem;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  failQueueWrites = false;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
    if (failQueueWrites && this === window.sessionStorage && key === QUEUE_SESSION_KEY) {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    }
    return realSetItem.call(this, key, value);
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a tab copy that couldn't be stored", () => {
  it("never records a later save as the version it holds, so a reload can't write it over the newer book", () => {
    rememberWorkingBase("book", 5);
    __scheduleQueueWriteForTest(items(2, "stored"));
    flushQueueWrites();
    expect(JSON.parse(sessionStorage.getItem(QUEUE_SESSION_KEY) ?? "[]")).toHaveLength(2);

    // The book grows past what the tab can store: the write fails and the
    // stored copy keeps its two recipes.
    failQueueWrites = true;
    __scheduleQueueWriteForTest(items(3, "grown"));
    flushQueueWrites();
    expect(JSON.parse(sessionStorage.getItem(QUEUE_SESSION_KEY) ?? "[]")).toHaveLength(2);

    // The page saves its in-memory book to the account (revision 6), then the
    // cook edits again.
    rememberWorkingBase("book", 6);
    markWorkingCopyEdited();

    // What a reload reads: the stored copy must not claim to be revision 6
    // plus edits. Revision 5 is where it really is, so its save conflicts.
    expect(unsavedEditsBase("book")).toBe(5);

    // Once the tab can store its copy again and the next save lands, the
    // record moves on as usual.
    failQueueWrites = false;
    __scheduleQueueWriteForTest(items(1, "trimmed"));
    flushQueueWrites();
    rememberWorkingBase("book", 7);
    expect(unsavedEditsBase("book")).toBeNull();
    markWorkingCopyEdited();
    expect(unsavedEditsBase("book")).toBe(7);
  });
});
