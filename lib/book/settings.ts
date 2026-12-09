/**
 * A book's print settings, and how a saved project's become the working
 * copy's (docs/print-architecture.md, `BookStore`, settings first; roadmap
 * Initiative 1, step 8).
 *
 * These are the settings the print page keeps beside the book's metadata:
 * the card size and theme, two-sided printing, cut lines, two to a sheet,
 * whether photos, source links and website blurbs show, and every theme's
 * customization. The working copy keeps them in the same keys and shapes as
 * before (`usePrintSettingsPersistence`); this only names them and the one
 * rule for opening a saved project.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import type { FontScale } from "@/lib/fontScale";
import { isPrintCardSize, isRecipePrintTemplate } from "@/lib/printSettings";
import { normalizeThemeLooks, type ThemeLooks } from "@/lib/themeLooks";
import type { PrintCardSize, PrintProjectSettings, RecipePrintTemplate } from "@/types/recipe";

export interface BookSettings {
  cardSize: PrintCardSize;
  template: RecipePrintTemplate;
  doubleSided: boolean;
  showCutLines: boolean;
  /** 4x6 cards two to a Letter sheet. A device preference: a saved project
      never carries it. */
  twoPerSheet: boolean;
  showPhoto: boolean;
  showSourceUrl: boolean;
  /** The website's blurb in each recipe's note (the cook's own words always
      show; lib/recipeNote.ts). */
  showDescription: boolean;
  /** Each theme's customization (lib/themeLooks.ts). */
  themeLooks: ThemeLooks;
}

/**
 * The settings after opening a saved project: what the document says, where
 * it can be read. An unknown size or theme keeps the one on screen; a project
 * saved before blurbs could be hidden shows them; a project saved before
 * per-theme looks gets its old single text size as every theme's. Two to a
 * sheet stays as it was.
 */
export function settingsFromSaved(current: BookSettings, saved: PrintProjectSettings): BookSettings {
  return {
    cardSize: isPrintCardSize(saved.cardSize) ? saved.cardSize : current.cardSize,
    template: isRecipePrintTemplate(saved.template) ? saved.template : current.template,
    doubleSided: saved.doubleSided,
    showCutLines: saved.showCutLines,
    twoPerSheet: current.twoPerSheet,
    showPhoto: saved.showPhoto,
    showSourceUrl: saved.showSourceUrl,
    showDescription: saved.showDescription ?? true,
    themeLooks: normalizeThemeLooks(saved.themeLooks, saved),
  };
}

/**
 * The settings undo and redo track (lib/editHistory's `settings` channel):
 * the book's, plus the current theme's text size. Two to a sheet is a device
 * preference, and a theme's other customizations aren't tracked yet.
 */
export interface HistorySettings {
  cardSize: PrintCardSize;
  template: RecipePrintTemplate;
  doubleSided: boolean;
  showCutLines: boolean;
  showPhoto: boolean;
  showSourceUrl: boolean;
  showDescription: boolean;
  fontScale: FontScale;
}

/** In the order an undo writes them back. */
const HISTORY_SETTING_KEYS = [
  "cardSize",
  "template",
  "doubleSided",
  "showCutLines",
  "showPhoto",
  "showSourceUrl",
  "showDescription",
  "fontScale",
] as const satisfies readonly (keyof HistorySettings)[];

/**
 * What an undo or redo to `next` changes: only the settings that differ from
 * `current`, so a setting nobody touched isn't written (and a theme put back
 * goes through the picker only when it actually changes).
 */
export function changedHistorySettings(current: HistorySettings, next: HistorySettings): Partial<HistorySettings> {
  const changed: Partial<HistorySettings> = {};
  for (const key of HISTORY_SETTING_KEYS) {
    if (next[key] !== current[key]) (changed as Record<string, unknown>)[key] = next[key];
  }
  return changed;
}
