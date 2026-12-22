/**
 * Which books Recipe design has already opened on the theme library for.
 *
 * A book still on its starting theme, untouched, opens on the library so the
 * first thing offered is the themes. Once: keeping the starting theme is a
 * choice too, and a reload that opened on the library again every time sent
 * the cook back through it (Amelia, 2026-12-21).
 *
 * A list of book ids in localStorage, newest last, capped. Nothing else reads
 * or writes it, and a missing or unreadable list reads as "never offered", so
 * an older release ignores it and a newer one starts from an empty list.
 */
const KEY = "recipeprinter:theme-library-offered:v1";
const LIMIT = 100;

function read(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function wasThemeLibraryOffered(bookKey: string): boolean {
  return read().includes(bookKey);
}

export function noteThemeLibraryOffered(bookKey: string): void {
  const ids = read().filter((id) => id !== bookKey);
  ids.push(bookKey);
  try {
    localStorage.setItem(KEY, JSON.stringify(ids.slice(-LIMIT)));
  } catch {
    // Storage full or blocked: it offers the themes again next time, no worse.
  }
}
