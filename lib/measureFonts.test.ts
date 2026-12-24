// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { loadFonts, unloadedFonts } from "@/lib/measureFonts";

// A font comes in several files, one per group of letters (app/fonts/more-letters.css).
// `check` and `load` only look at the files the text they're given needs, and
// at a space when given none, so a card with a ł or ⅓ was measured before
// those letters arrived.
function fakeFonts() {
  const loaded = new Set(["latin"]);
  const filesFor = (text = " ") => Array.from(new Set(Array.from(text, (c) => (c <= "ÿ" ? "latin" : c <= "ſ" ? "latin-ext" : "fractions"))));
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: {
      check: (_font: string, text?: string) => filesFor(text).every((file) => loaded.has(file)),
      load: async (_font: string, text?: string) => {
        filesFor(text).forEach((file) => loaded.add(file));
        return [];
      },
    },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "fonts");
});

it("waits for the letters a card uses, not only its fonts' basic ones", async () => {
  fakeFonts();
  const card = (text: string) => {
    const el = document.createElement("p");
    el.style.fontFamily = "Manrope";
    el.textContent = text;
    return el;
  };

  expect(unloadedFonts([card("Beef stew")])).toEqual([]);

  // Same font, already known to be loaded for plain letters.
  for (const text of ["Żurek", "⅓ cup milk"]) {
    const missing = unloadedFonts([card(text)]);
    expect(missing, text).toHaveLength(1);
    await loadFonts(missing);
    expect(unloadedFonts([card(text)]), text).toEqual([]);
  }
});
