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
 */

const known = new Set<string>();

function fontOf(el: Element): string | null {
  const style = getComputedStyle(el);
  const family = style.fontFamily;
  if (!family) return null;
  // The size doesn't pick a face; a fixed one keeps the key short.
  return `${style.fontStyle} ${style.fontWeight} 16px ${family}`;
}

function drawsText(el: Element): boolean {
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return true;
  }
  return false;
}

/** Fonts used by text inside these elements that aren't loaded yet. */
export function unloadedFonts(roots: ReadonlyArray<Element | null>): string[] {
  if (typeof document === "undefined" || !document.fonts?.check) return [];
  const seen = new Set<string>();
  for (const root of roots) {
    if (!root) continue;
    for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
      if (!drawsText(el)) continue;
      const font = fontOf(el);
      if (font && !known.has(font)) seen.add(font);
    }
  }
  const missing: string[] = [];
  for (const font of Array.from(seen)) {
    let ready = true;
    try {
      ready = document.fonts.check(font);
    } catch {
      // A family string the API can't parse: nothing to wait for.
    }
    if (ready) known.add(font);
    else missing.push(font);
  }
  return missing;
}

/**
 * Resolves once these fonts have loaded, failed, or ten seconds have passed.
 * It always resolves: nothing downstream recovers from a measurement that
 * never starts (see RecipeFaceMeasurer's `fontsReady`).
 */
export function loadFonts(fonts: string[]): Promise<void> {
  const loads = Promise.all(fonts.map((font) => document.fonts.load(font).catch(() => [])));
  const deadline = new Promise((resolve) => setTimeout(resolve, 10_000));
  return Promise.race([loads, deadline]).then(() => {
    fonts.forEach((font) => known.add(font));
  });
}
