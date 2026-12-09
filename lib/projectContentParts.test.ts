import { describe, expect, it } from "vitest";
import { firestoreValueSize } from "@/lib/projectSize";
import type { PrintProjectContent, QueueItem, Section } from "@/types/recipe";
import {
  chooseContentForm,
  ContentPartsError,
  JOIN_BELOW_BYTES,
  joinContent,
  SPLIT_ABOVE_BYTES,
  splitContent,
} from "./projectContentParts";

function item(id: string, size: number): QueueItem {
  return {
    id,
    method: "url",
    status: "ready",
    title: id,
    recipe: { title: id, ingredients: [{ raw: "x".repeat(size) }], instructions: [{ text: "Mix." }] },
  } as unknown as QueueItem;
}

/** Chapters of varied length, an empty one in the middle, and one recipe far
    bigger than a part. */
function book(): PrintProjectContent {
  let n = 0;
  const chapter = (id: string, count: number, size = 300): Section => ({
    id,
    title: `Chapter ${id}`,
    items: Array.from({ length: count }, () => item(`r${n++}`, size)),
  });
  return {
    sections: [chapter("a", 7), chapter("b", 0), chapter("c", 23), chapter("d", 1, 5000), chapter("e", 4)],
    itemPlacements: { r1: { showPhoto: true } },
    stashedCookbook: { sections: [{ id: "old", title: "Old" }] } as unknown as PrintProjectContent["stashedCookbook"],
  };
}

describe("splitContent and joinContent", () => {
  it("puts every book back exactly, at every part size, with each part near its target", () => {
    const content = book();
    for (const target of [400, 1000, 2500, 6000, 100_000]) {
      const parts = splitContent(content, "w1", target);
      expect(joinContent(parts, { count: parts.length, contentWriteId: "w1" })).toEqual(content);
      for (const part of parts) {
        const items = part.sections.reduce((sum, section) => sum + section.items.length, 0);
        // Over target only when one recipe alone is bigger than it.
        if (items > 1) expect(firestoreValueSize(part)).toBeLessThanOrEqual(target + 400);
      }
      // Book-wide fields live in part 0 only.
      expect(parts.slice(1).every((part) => part.itemPlacements === undefined && part.stashedCookbook === undefined)).toBe(true);
    }
  });

  it("refuses a book missing a part, mixing two saves, or miscounted", () => {
    const parts = splitContent(book(), "w1", 1000);
    expect(parts.length).toBeGreaterThan(2);
    const expected = { count: parts.length, contentWriteId: "w1" };
    expect(() => joinContent(parts.slice(0, -1), expected)).toThrow(ContentPartsError);
    expect(() => joinContent([parts[0], undefined, ...parts.slice(2)], expected)).toThrow(ContentPartsError);
    expect(() => joinContent(parts.map((p, i) => (i === 1 ? { ...p, contentWriteId: "w0" } : p)), expected)).toThrow(ContentPartsError);
    expect(() => joinContent(parts, { ...expected, count: parts.length + 1 })).toThrow(ContentPartsError);
    expect(() => joinContent(parts, { count: 0, contentWriteId: "w1" })).toThrow(ContentPartsError);
  });
});

describe("chooseContentForm", () => {
  it("writes parts only when on and over the line (on as shipped), and a split book stays split until well under it", () => {
    const over = SPLIT_ABOVE_BYTES + 1;
    const between = JOIN_BELOW_BYTES + 1;
    const under = JOIN_BELOW_BYTES - 1;
    expect(chooseContentForm({ bytes: over, storedVersion: 2 })).toBe("parts"); // on, as shipped
    expect(chooseContentForm({ bytes: over, storedVersion: 2, enabled: false })).toBe("main");
    expect(chooseContentForm({ bytes: over, storedVersion: 2, enabled: true })).toBe("parts");
    expect(chooseContentForm({ bytes: between, storedVersion: 2, enabled: true })).toBe("main");
    expect(chooseContentForm({ bytes: between, storedVersion: 3, enabled: true })).toBe("parts");
    expect(chooseContentForm({ bytes: under, storedVersion: 3, enabled: true })).toBe("main");
    // Turned off after books split: they stay readable and keep their form.
    expect(chooseContentForm({ bytes: over, storedVersion: 3, enabled: false })).toBe("parts");
  });
});
