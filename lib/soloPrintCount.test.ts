import { describe, expect, test } from "vitest";
import { printedOneAtATime, recordFinishedPrint } from "@/lib/soloPrintCount";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
}

const recipe = (id: string, sourceUrl?: string) => ({ id, recipe: { title: id, sourceUrl } });
const today = new Date(2026, 11, 15, 9);

describe("recipes printed one at a time, per tab and per day", () => {
  test("counts distinct one-recipe jobs, and nothing else", () => {
    const storage = memoryStorage();
    expect(printedOneAtATime(storage, today)).toBe(0);
    recordFinishedPrint([recipe("a", "https://x.test/soup")], storage, today);
    expect(printedOneAtATime(storage, today)).toBe(1);
    // The same recipe again, even as a new item: still one.
    recordFinishedPrint([recipe("a2", "https://x.test/soup")], storage, today);
    recordFinishedPrint([recipe("a")], storage, today);
    expect(printedOneAtATime(storage, today)).toBe(2);
    // A job of several, an empty job and a job of imports still running don't count.
    recordFinishedPrint([recipe("b"), recipe("c")], storage, today);
    recordFinishedPrint([], storage, today);
    recordFinishedPrint([{ id: "d" }], storage, today);
    expect(printedOneAtATime(storage, today)).toBe(2);
    recordFinishedPrint([{ id: "page" }, recipe("e")], storage, today);
    expect(printedOneAtATime(storage, today)).toBe(3);
  });

  test("starts again the next day, and reads anything unexpected as none", () => {
    const storage = memoryStorage();
    recordFinishedPrint([recipe("a")], storage, today);
    recordFinishedPrint([recipe("b")], storage, today);
    expect(printedOneAtATime(storage, new Date(2026, 11, 16, 0, 1))).toBe(0);
    for (const junk of ["{", "null", "[]", '{"day":"2026-12-15","recipes":"a"}', '{"recipes":["a"]}']) {
      storage.setItem("rpPrintedOneAtATime", junk);
      expect(printedOneAtATime(storage, today), junk).toBe(0);
      recordFinishedPrint([recipe("z")], storage, today);
      expect(printedOneAtATime(storage, today), junk).toBe(1);
    }
  });

  test("no storage, no count, no error", () => {
    expect(() => recordFinishedPrint([recipe("a")], null, today)).not.toThrow();
    expect(printedOneAtATime(null, today)).toBe(0);
  });
});
