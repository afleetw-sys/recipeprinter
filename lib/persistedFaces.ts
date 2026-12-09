"use client";

import type { Recipe } from "@/types/recipe";
import type { RecipeFace } from "@/lib/recipeCardLayout";

/**
 * Measured page splits kept between visits, so a book opened again lays out
 * at once instead of measuring every recipe from scratch.
 *
 * Measuring is the wait that grows with a book (docs/perf-audit-2026-12: 2 s
 * for 175 recipes on a fast laptop, 9 s on a phone-class CPU, every time the
 * book is opened). Its result only depends on things this cache keys on:
 *
 * - the build (CSS and the splitting code), via NEXT_PUBLIC_BUILD_STAMP;
 * - the browser that drew the text (user agent) and the screen's pixel ratio;
 * - every layout setting `usePrintSheets` puts in its `faceKey`;
 * - the recipe's own content, hashed.
 *
 * Any of those changing is a miss, and a miss is what happened before: the
 * recipe is measured. Results measured before the page's fonts finished
 * loading are never kept (they are the fallback-font layout the measurer
 * itself only accepts as a last resort). The layout harness, /export and
 * tests never read or write it: they are the references this is checked
 * against.
 *
 * Stored as which rows each page holds (start and count), never the rows
 * themselves, and read back against the recipe being drawn, so a stored entry
 * can only ever describe a recipe with exactly this content.
 */

const STORAGE_KEY = "recipeprinter:measured-faces:v1";
const MAX_ENTRIES = 1500;
const WRITE_DELAY_MS = 1500;

type EncodedFace = Omit<RecipeFace, "ingredients" | "instructions"> & { i: [number, number]; s: [number, number] };
type Stored = { env: string; entries: Record<string, [hash: string, faces: EncodedFace[]]> };

let store: Stored | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;
const decoded = new WeakMap<Recipe, Map<string, RecipeFace[] | null>>();

function environmentKey(): string {
  return [process.env.NEXT_PUBLIC_BUILD_STAMP ?? "dev", navigator.userAgent, window.devicePixelRatio].join("|");
}

function enabled(): boolean {
  if (typeof window === "undefined" || process.env.NODE_ENV === "test") return false;
  const path = window.location.pathname;
  if (!path.startsWith("/print") || path.startsWith("/print/harness") || path.startsWith("/print-")) return false;
  try {
    return Boolean(window.localStorage);
  } catch {
    return false;
  }
}

function load(): Stored | null {
  if (store) return store;
  if (!enabled()) return null;
  const env = environmentKey();
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Stored | null;
    store = parsed && parsed.env === env && parsed.entries ? parsed : { env, entries: {} };
  } catch {
    store = { env, entries: {} };
  }
  return store;
}

/** FNV-1a over the recipe's JSON: identifies its content, not its object. */
export function recipeContentHash(recipe: Recipe): string {
  const text = JSON.stringify(recipe);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(36)}.${text.length.toString(36)}`;
}

/** Where `items` sits in `all` as one unbroken run, by identity. */
function runOf<T>(all: readonly T[], items: readonly T[]): [number, number] | null {
  if (items.length === 0) return [0, 0];
  const start = all.indexOf(items[0]);
  if (start < 0) return null;
  for (let k = 1; k < items.length; k++) if (all[start + k] !== items[k]) return null;
  return [start, items.length];
}

export function encodeFaces(recipe: Recipe, pages: RecipeFace[]): EncodedFace[] | null {
  const out: EncodedFace[] = [];
  for (const { ingredients, instructions, ...rest } of pages) {
    const i = runOf(recipe.ingredients ?? [], ingredients ?? []);
    const s = runOf(recipe.instructions ?? [], instructions ?? []);
    if (!i || !s) return null;
    out.push({ ...rest, i, s });
  }
  return out;
}

export function decodeFaces(recipe: Recipe, faces: EncodedFace[]): RecipeFace[] | null {
  const ingredients = recipe.ingredients ?? [];
  const instructions = recipe.instructions ?? [];
  const pages: RecipeFace[] = [];
  for (const { i, s, ...rest } of faces) {
    if (i[0] + i[1] > ingredients.length || s[0] + s[1] > instructions.length) return null;
    pages.push({ ...rest, ingredients: ingredients.slice(i[0], i[0] + i[1]), instructions: instructions.slice(s[0], s[0] + s[1]) } as RecipeFace);
  }
  return pages;
}

function fontsSettled(): boolean {
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  return !fonts || fonts.status === "loaded";
}

/**
 * The stored pages for `recipe` under `key` (a `faceKey`), or null. The same
 * recipe object gets the same array back, so memos built on it hold.
 */
export function persistedFaces(key: string, recipe: Recipe): RecipeFace[] | null {
  const s = load();
  if (!s) return null;
  let byKey = decoded.get(recipe);
  if (byKey?.has(key)) return byKey.get(key)!;
  const entry = s.entries[key];
  const pages = entry && entry[0] === recipeContentHash(recipe) ? decodeFaces(recipe, entry[1]) : null;
  if (!byKey) decoded.set(recipe, (byKey = new Map()));
  byKey.set(key, pages);
  return pages;
}

/** Keeps a measurement for next time (written shortly after, in one go). */
export function persistFaces(key: string, recipe: Recipe, pages: RecipeFace[]): void {
  const s = load();
  if (!s || !fontsSettled()) return;
  const faces = encodeFaces(recipe, pages);
  if (!faces) return;
  delete s.entries[key];
  s.entries[key] = [recipeContentHash(recipe), faces];
  if (writeTimer) return;
  writeTimer = setTimeout(flush, WRITE_DELAY_MS);
}

function flush(): void {
  writeTimer = null;
  const s = store;
  if (!s) return;
  const keys = Object.keys(s.entries);
  for (const stale of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) delete s.entries[stale];
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Full or refused: drop the oldest half and try once more, else go without.
    for (const stale of Object.keys(s.entries).slice(0, Math.floor(keys.length / 2))) delete s.entries[stale];
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      // Measuring on the next visit is the old behaviour, not a failure.
    }
  }
}
