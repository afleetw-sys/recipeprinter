/**
 * The fonts a measured card's text is drawn in that the browser hasn't loaded
 * yet, and a wait for them.
 *
 * `document.fonts.status` only speaks for fonts something has already asked
 * for. A theme's fonts are fetched the first time its text is drawn, so a
 * hidden card in a theme nothing else on the page uses reads "loaded" while it
 * is still in the fallback font, and a split measured then overflows once the
 * real font lands (the layout harness's Garden long-notes clip,
 * docs/perf-audit-2026-12). Asking for the card's own fonts closes that gap.
 *
 * A font is several files, one per group of letters (app/fonts/more-letters.css),
 * and the browser only looks at the ones the text it is asked about needs. So
 * each font is checked against the letters drawn in it beyond the basic ones.
 */

export interface MissingFont {
  font: string;
  /** The letters it is missing for. */
  text: string;
}

const keyOf = ({ font, text }: MissingFont) => `${font}|${text}`;
const known = new Set<string>();

function fontOf(el: Element): string | null {
  const style = getComputedStyle(el);
  const family = style.fontFamily;
  if (!family) return null;
  // The size doesn't pick a face; a fixed one keeps the key short.
  return `${style.fontStyle} ${style.fontWeight} 16px ${family}`;
}

function ownText(el: Element): string {
  let text = "";
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
  }
  return text.trim();
}

/** Fonts used by text inside these elements that aren't loaded yet. */
export function unloadedFonts(roots: ReadonlyArray<Element | null>): MissingFont[] {
  if (typeof document === "undefined" || !document.fonts?.check) return [];
  const seen = new Map<string, Set<string>>();
  for (const root of roots) {
    if (!root) continue;
    for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
      const text = ownText(el);
      if (!text) continue;
      const font = fontOf(el);
      if (!font) continue;
      let letters = seen.get(font);
      if (!letters) seen.set(font, (letters = new Set()));
      // Both cases: text-transform can draw a ł as Ł.
      for (const letter of text.match(/[^\u0000-\u00ff]/g) ?? []) {
        letters.add(letter).add(letter.toUpperCase()).add(letter.toLowerCase());
      }
    }
  }
  const missing: MissingFont[] = [];
  for (const [font, letters] of Array.from(seen)) {
    // The "a" stands for the basic letters, which every font keeps in one file.
    const entry = { font, text: `a${Array.from(letters).sort().join("")}` };
    if (known.has(keyOf(entry))) continue;
    let ready = true;
    try {
      ready = document.fonts.check(font, entry.text);
    } catch {
      // A family string the API can't parse: nothing to wait for.
    }
    if (ready) known.add(keyOf(entry));
    else missing.push(entry);
  }
  return missing;
}

/**
 * Resolves once these fonts have loaded, failed, or ten seconds have passed.
 * It always resolves: nothing downstream recovers from a measurement that
 * never starts (see RecipeFaceMeasurer's `fontsReady`).
 */
export function loadFonts(fonts: MissingFont[]): Promise<void> {
  const loads = Promise.all(fonts.map(({ font, text }) => document.fonts.load(font, text).catch(() => [])));
  const deadline = new Promise((resolve) => setTimeout(resolve, 10_000));
  return Promise.race([loads, deadline]).then(() => {
    fonts.forEach((entry) => known.add(keyOf(entry)));
  });
}
