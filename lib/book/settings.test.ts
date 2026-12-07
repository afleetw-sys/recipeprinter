import { describe, expect, it } from "vitest";
import { settingsFromSaved, type BookSettings } from "@/lib/book/settings";
import { isPrintCardSize, isRecipePrintTemplate } from "@/lib/printSettings";
import { normalizeThemeLooks } from "@/lib/themeLooks";
import type { PrintProjectSettings } from "@/types/recipe";

/* Opening a saved project used to set each setting inline in the print page
 * (applyProject, before the BookStore). This pins that the move reads every
 * kind of saved document exactly as that code did: a working copy whose
 * settings come back different would print a different book. */

const current: BookSettings = {
  cardSize: "card-6x4",
  template: "heirloom",
  doubleSided: false,
  showCutLines: true,
  twoPerSheet: true,
  showPhoto: false,
  showSourceUrl: false,
  showDescription: false,
  themeLooks: { heirloom: { fontScale: 0.92 } },
};

/** The page's inline code on 2026-12-07, written out as it was. */
function before(start: BookSettings, saved: PrintProjectSettings): BookSettings {
  const next = { ...start };
  if (isPrintCardSize(saved.cardSize)) next.cardSize = saved.cardSize;
  if (isRecipePrintTemplate(saved.template)) next.template = saved.template;
  next.doubleSided = saved.doubleSided;
  next.showPhoto = saved.showPhoto;
  next.showSourceUrl = saved.showSourceUrl;
  next.showDescription = saved.showDescription ?? true;
  next.showCutLines = saved.showCutLines;
  next.themeLooks = normalizeThemeLooks(saved.themeLooks, saved);
  return next;
}

const base = {
  cardSize: "letter",
  template: "document",
  doubleSided: true,
  showPhoto: true,
  showSourceUrl: true,
  showCutLines: false,
} as PrintProjectSettings;

const SAVED: { name: string; saved: PrintProjectSettings }[] = [
  { name: "a current document", saved: { ...base, showDescription: false, themeLooks: { document: { fontScale: 1.1, accent: "sage" } } } as PrintProjectSettings },
  { name: "a size and theme this release can't read", saved: { ...base, cardSize: "card-5x7", template: "retired-theme" } as unknown as PrintProjectSettings },
  { name: "a document from before blurbs could be hidden", saved: { ...base } },
  { name: "a document from before per-theme looks", saved: { ...base, fontScale: 1.2 } as PrintProjectSettings },
  { name: "cut lines and photos off, links off", saved: { ...base, showCutLines: true, showPhoto: false, showSourceUrl: false, doubleSided: false } },
];

describe("opening a saved project's settings", () => {
  it("reads every kind of saved document exactly as the page did, and keeps two to a sheet", () => {
    for (const { name, saved } of SAVED) {
      expect(settingsFromSaved(current, saved), name).toEqual(before(current, saved));
      expect(settingsFromSaved(current, saved).twoPerSheet, name).toBe(true);
    }
  });
});
