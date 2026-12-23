import { describe, expect, test } from "vitest";
import {
  PRINTED_EXTRA_IDS,
  cardSwitchesFromCookbook,
  extraPrinted,
  fieldsKey,
  normalizeFieldSwitches,
  pageFootShown,
  withFieldShown,
  withPageFootShown,
} from "@/lib/recipeFields";

/** The app's own printed words, each switched off for a whole book. */
describe("printed extras", () => {
  test("print until the book switches them off, and come back when switched on", () => {
    for (const id of PRINTED_EXTRA_IDS) {
      // Books saved before these existed have no switch: they print as ever.
      expect(extraPrinted(undefined, id)).toBe(true);
      expect(extraPrinted({ description: true }, id)).toBe(true);
      const off = withFieldShown(undefined, id, false, true);
      expect(extraPrinted(off, id)).toBe(false);
      expect(extraPrinted(withFieldShown(off, id, true, true), id)).toBe(true);
    }
  });

  test("a stored switch reads back, and an old book's switches read as before", () => {
    const stored = { description: true, continued: false, pageNumbers: false, runningHeader: true, junk: false };
    const read = normalizeFieldSwitches(JSON.parse(JSON.stringify(stored)));
    expect(read).toEqual({ description: true, continued: false, pageNumbers: false, runningHeader: true });
    expect(normalizeFieldSwitches({ note: false })).toEqual({ note: false });
    // A change redraws every face (the provider keys on this).
    expect(fieldsKey({ continued: false })).not.toBe(fieldsKey(undefined));
  });

  test("page numbers and the chapter name are one switch, whatever an earlier book stored", () => {
    const stored = [undefined, { note: true }, { pageNumbers: false }, { runningHeader: false }, { pageNumbers: false, runningHeader: false }];
    for (const switches of stored) {
      const prints = extraPrinted(switches, "pageNumbers") || extraPrinted(switches, "runningHeader");
      expect(pageFootShown(switches)).toBe(prints);
      for (const shown of [false, true]) {
        const next = withPageFootShown(switches, shown);
        expect(extraPrinted(next, "pageNumbers")).toBe(shown);
        expect(extraPrinted(next, "runningHeader")).toBe(shown);
        expect(next.note).toBe(switches?.note);
      }
    }
  });

  test("cards kept in step with a cookbook take its Continued choice, not its footer's", () => {
    const cards = cardSwitchesFromCookbook({ continued: false, pageNumbers: false, runningHeader: false });
    expect(extraPrinted(cards, "continued")).toBe(false);
    expect(cards.pageNumbers).toBeUndefined();
    expect(cards.runningHeader).toBeUndefined();
    expect(cardSwitchesFromCookbook(undefined).continued).toBeUndefined();
  });
});
