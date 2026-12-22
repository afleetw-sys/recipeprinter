import { describe, expect, it } from "vitest";
import type { CSSProperties } from "react";
import { elementProps, type PageElementStyles } from "@/lib/pageLooks";
import { fontScaleVars } from "@/lib/fontScale";

/* A list's headings sit inside the list on the page. Sizing the list in the
 * Sizes panel moved its headings too, and sizing the headings moved nothing
 * else: each part is sized only when the cook sizes it (Amelia, 2026-12-21).
 *
 * The scale an element is drawn at is the CSS variable `--recipe-font-scale`
 * as it resolves on that element, inheriting from the elements around it.
 * `drawnScale` resolves it the way the browser does, for the var() and
 * calc() forms these styles use. */

type Vars = Record<string, string>;

function resolve(value: string, inherited: Vars): number {
  const expr = value.replace(/var\((--[\w-]+)(?:,\s*([^()]+))?\)/g, (_, name: string, fallback?: string) =>
    String(inherited[name] !== undefined ? resolve(inherited[name], inherited) : Number(fallback ?? NaN)),
  );
  const inner = expr.replace(/^calc\((.*)\)$/, "$1");
  return inner.split("*").reduce((product, part) => product * Number(part.trim()), 1);
}

/** The scale the last element in `chain` (outermost first) is drawn at. */
function drawnScale(chain: Array<CSSProperties | undefined>): number {
  const vars: Vars = {};
  for (const style of chain) {
    const own = Object.entries(style ?? {}).filter(([name]) => name.startsWith("--"));
    // Each element's own values resolve against what it inherits.
    const resolved = own.map(([name, value]) => [name, String(resolve(String(value), vars))] as const);
    for (const [name, value] of resolved) vars[name] = value;
  }
  return vars["--recipe-font-scale"] !== undefined ? Number(vars["--recipe-font-scale"]) : 1;
}

const LISTS = [
  ["ingredients", "ingredients-headings"],
  ["steps", "steps-headings"],
] as const;

const style = (elements: PageElementStyles, name: string) => elementProps("recipe:", elements, name).style;

describe("a list and its headings are sized apart", () => {
  for (const [list, headings] of LISTS) {
    for (const bookScale of [1, 1.2] as const) {
      const book = fontScaleVars(bookScale);

      it(`${list}: a size for the list leaves its headings at the book's (Text size ${bookScale})`, () => {
        const elements: PageElementStyles = { [list]: { partScale: 1.5 } };
        expect(drawnScale([book, style(elements, list)])).toBeCloseTo(bookScale * 1.5);
        expect(drawnScale([book, style(elements, list), style(elements, headings)])).toBeCloseTo(bookScale);
      });

      it(`${list}: a size for the headings leaves the list alone (Text size ${bookScale})`, () => {
        const elements: PageElementStyles = { [headings]: { partScale: 0.8 } };
        expect(drawnScale([book, style(elements, list)])).toBeCloseTo(bookScale);
        expect(drawnScale([book, style(elements, list), style(elements, headings)])).toBeCloseTo(bookScale * 0.8);
      });

      it(`${list}: each at its own size when both are sized (Text size ${bookScale})`, () => {
        const elements: PageElementStyles = { [list]: { partScale: 1.5 }, [headings]: { partScale: 0.8 } };
        expect(drawnScale([book, style(elements, list), style(elements, headings)])).toBeCloseTo(bookScale * 0.8);
      });
    }
  }
});
