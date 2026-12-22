import { describe, expect, it, vi } from "vitest";
import { autosaveVerdict, hasSomethingToSave, keepsItself, LOADED_BASELINE, shouldFlushOnHide, type FlushOnHideState, shouldSaveOnLeave } from "@/lib/printAutosave";

describe("autosaveVerdict", () => {
  it("does nothing when the book matches what was last saved", () => {
    expect(autosaveVerdict("a", "a", null)).toBe("unchanged");
  });

  it("saves a genuine change", () => {
    expect(autosaveVerdict("b", "a", null)).toBe("save");
    expect(autosaveVerdict("b", null, null)).toBe("save");
  });

  it("does not retry the same change that already had its turn", () => {
    // The retry-storm guard: a failed save never advances the saved baseline.
    expect(autosaveVerdict("b", "a", "b")).toBe("already-attempted");
  });

  it("offers a NEW change even after an earlier one was attempted", () => {
    expect(autosaveVerdict("c", "a", "b")).toBe("save");
  });

  it("prefers 'unchanged' when both would apply", () => {
    expect(autosaveVerdict("a", "a", "a")).toBe("unchanged");
  });
});

describe("shouldFlushOnHide", () => {
  const ready: FlushOnHideState = {
    autosaveEnabledForCurrentMode: true,
    projectAttachChecked: true,
    itemCount: 3,
    saveInFlight: false,
    saveQueued: false,
    lastSavedFingerprint: "saved",
  };

  it("flushes an edit made since the last save", () => {
    expect(shouldFlushOnHide(ready, () => "edited")).toBe(true);
  });

  it("does not write when nothing changed, so closing a tab never bumps the revision", () => {
    expect(shouldFlushOnHide(ready, () => "saved")).toBe(false);
  });

  it.each([
    ["autosave is not on for this mode", { autosaveEnabledForCurrentMode: false }],
    ["the working copy has not been matched to its saved document", { projectAttachChecked: false }],
    ["there is nothing on the desk", { itemCount: 0 }],
    ["a save is already in flight", { saveInFlight: true }],
    ["a save is already waiting its turn", { saveQueued: true }],
    ["the book was just opened and has no baseline yet", { lastSavedFingerprint: LOADED_BASELINE }],
    // Production 2026-12-20: a tab showing "Newer version found" wrote again
    // every time the cook switched to their other tab, six refused writes in
    // eight minutes, each uploading the book's new photos first.
    ["the account refused this book's last save as out of date", { refusedAsOutOfDate: true }],
  ] satisfies Array<[string, Partial<FlushOnHideState>]>)("stands down when %s", (_label, change) => {
    expect(shouldFlushOnHide({ ...ready, ...change }, () => "edited")).toBe(false);
  });

  it("only computes the fingerprint once every cheaper check has passed", () => {
    // It is a JSON.stringify of the whole book.
    const fingerprint = vi.fn(() => "edited");
    shouldFlushOnHide({ ...ready, saveInFlight: true }, fingerprint);
    shouldFlushOnHide({ ...ready, itemCount: 0 }, fingerprint);
    shouldFlushOnHide({ ...ready, lastSavedFingerprint: LOADED_BASELINE }, fingerprint);
    expect(fingerprint).not.toHaveBeenCalled();

    shouldFlushOnHide(ready, fingerprint);
    expect(fingerprint).toHaveBeenCalledTimes(1);
  });

  it("treats a book with no baseline at all as changed", () => {
    expect(shouldFlushOnHide({ ...ready, lastSavedFingerprint: null }, () => "edited")).toBe(true);
  });
});

describe("shouldSaveOnLeave", () => {
  const idle = { saveInFlight: false, saveQueued: false };

  it("doesn't save a book that hasn't changed since it was saved", () => {
    expect(shouldSaveOnLeave({ ...idle, lastSavedFingerprint: "book" }, () => "book")).toBe(false);
  });

  it("saves a book edited since its last save", () => {
    expect(shouldSaveOnLeave({ ...idle, lastSavedFingerprint: "book" }, () => "book, edited")).toBe(true);
  });

  it("doesn't save over a newer version the cook hasn't answered about", () => {
    // The answer to "Newer version found" decides what is written; leaving isn't one.
    expect(shouldSaveOnLeave({ ...idle, lastSavedFingerprint: "book", refusedAsOutOfDate: true }, () => "book, edited")).toBe(false);
    expect(shouldSaveOnLeave({ saveInFlight: true, saveQueued: false, lastSavedFingerprint: "book", refusedAsOutOfDate: true }, () => "book")).toBe(false);
  });

  it("asks for one more save behind one already under way, so an edit made during it isn't left behind", () => {
    const fingerprint = () => "book";
    expect(shouldSaveOnLeave({ saveInFlight: true, saveQueued: false, lastSavedFingerprint: "book" }, fingerprint)).toBe(true);
    expect(shouldSaveOnLeave({ saveInFlight: false, saveQueued: true, lastSavedFingerprint: "book" }, fingerprint)).toBe(true);
  });
});

describe("keepsItself", () => {
  it("keeps a job the cook already asked to keep, whatever it shrinks to and grows back to", () => {
    // A single card saved from the cloud, emptied (which takes its account copy
    // away), then given a recipe back by Undo: it was asked for, so it is kept
    // again, the same as a cookbook or a two-card job would be.
    for (const cookbookMode of [false, true]) {
      for (const recipeCount of [1, 2, 5]) {
        expect(keepsItself({ cookbookMode, recipeCount, askedToKeep: true })).toBe(true);
      }
    }
  });

  it("still leaves a single card nobody asked to keep as a quick print", () => {
    expect(keepsItself({ cookbookMode: false, recipeCount: 1, askedToKeep: false })).toBe(false);
    expect(keepsItself({ cookbookMode: false, recipeCount: 2, askedToKeep: false })).toBe(true);
    expect(keepsItself({ cookbookMode: true, recipeCount: 1, askedToKeep: false })).toBe(true);
  });
});

describe("hasSomethingToSave", () => {
  // A cookbook bought before it had any recipes was never written to the
  // account (2026-11-28, a Black Friday customer): "no recipes" meant "nothing
  // to save", so the save the purchase asks for wrote nothing and the paid book
  // lived only in one browser.
  // And an unpaid one: a cookbook with only a cover and a dedication so far
  // couldn't be saved at all, so that work stayed in one browser (2026-11-29).
  it("saves any cookbook with or without recipes, and a card job only once it has one", () => {
    for (const itemCount of [0, 1, 3]) {
      expect(hasSomethingToSave({ itemCount, cookbook: true })).toBe(true);
      expect(hasSomethingToSave({ itemCount, cookbook: false })).toBe(itemCount > 0);
    }
    // And kept like any other once saved: an edit is still written on the way out.
    const leaving = {
      autosaveEnabledForCurrentMode: true,
      projectAttachChecked: true,
      itemCount: 0,
      saveInFlight: false,
      saveQueued: false,
      lastSavedFingerprint: "saved",
    };
    expect(shouldFlushOnHide({ ...leaving, cookbook: true }, () => "edited")).toBe(true);
    expect(shouldFlushOnHide({ ...leaving, cookbook: false }, () => "edited")).toBe(false);
  });
});
