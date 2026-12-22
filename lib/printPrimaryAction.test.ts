// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { readPrintPrimaryAction, rememberPrintPrimaryAction } from "@/lib/printPrimaryAction";

const KEY = "recipeprinter:print-primary-action:v1";

/* The split button's main half, kept in this browser. "copy" is new
 * (2026-12-22); every value a release ever wrote still reads, and one it
 * can't read is Print. */
describe("the Print button's remembered action", () => {
  beforeEach(() => localStorage.clear());

  it("reads back every action it remembers, Copy recipe text included", () => {
    for (const action of ["print", "copy", "pdf", "png", "jpg"] as const) {
      rememberPrintPrimaryAction(action);
      expect(readPrintPrimaryAction()).toBe(action);
    }
  });

  it("is Print with nothing stored, or with a value it doesn't know", () => {
    expect(readPrintPrimaryAction()).toBe("print");
    localStorage.setItem(KEY, "fax");
    expect(readPrintPrimaryAction()).toBe("print");
  });
});
