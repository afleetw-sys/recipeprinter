import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { THEME_PALETTES } from "@/lib/themeAccent";

/**
 * Apple's PDF engine (Preview, Quick Look, Safari, iOS Files) ignores the soft
 * mask Chromium writes for a CSS `mask`, so a masked shape opens as a solid
 * box of its fill colour. Supper's utensil was an accent-filled box masked to
 * a fork, and every downloaded Supper PDF opened on a Mac or iPhone with a red
 * block over the bottom of the frame (found 2026-12-03); Heirloom's utensil
 * band did the same under a picked accent. Poppler and Chrome's own viewer
 * draw both correctly, so only opening the PDF in Preview shows it.
 *
 * So card artwork is drawn as real shapes (inline SVG paths, images), never
 * cut out with a CSS mask. The page rail's thumbnails fade out under a mask,
 * and that is fine: the rail is screen UI and never prints.
 */

const root = process.cwd();
const printCss = readFileSync(join(root, "app/print/print.css"), "utf8");
const cardTsx = readFileSync(join(root, "components/RecipeCardPrint.tsx"), "utf8");

const MASK = /(^|[\s;{"'])(-webkit-)?mask(-image)?\s*:/i;

describe("print artwork in Apple's PDF viewer", () => {
  it("cuts no card artwork out with a CSS mask", () => {
    const css = printCss.replace(/\/\*[\s\S]*?\*\//g, "");
    const masked: string[] = [];
    for (const [, selector, body] of Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g))) {
      if (!MASK.test(body)) continue;
      if (selector.split(",").every((part) => part.includes(".recipe-page-rail"))) continue;
      masked.push(selector.trim());
    }
    if (MASK.test(cardTsx.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ""))) masked.push("components/RecipeCardPrint.tsx");
    expect(masked, "CSS masks open as solid boxes in Preview").toEqual([]);

    // Heirloom's band can't take a colour from a variable, so every accent it
    // offers needs its own copy of the art, and a rule that draws it.
    const missing = (THEME_PALETTES.heirloom ?? []).flatMap(({ id }) =>
      ["whisk", "spatula", "turner", "tongs"]
        .map((tool) => `/images/heirloom-accent/${tool}-${id}.svg`)
        .filter((path) => !existsSync(join(root, "public", path)) || !css.includes(`.recipe-accent--${id} .recipe-template--heirloom`)),
    );
    expect(missing, "Heirloom accents without their own art").toEqual([]);
  });
});
