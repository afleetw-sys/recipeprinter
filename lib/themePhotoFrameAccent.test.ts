import { readFileSync } from "node:fs";
import { join } from "node:path";
import postcss, { type Rule } from "postcss";
import { describe, expect, it } from "vitest";
import { THEME_PALETTES } from "@/lib/themeAccent";

/**
 * A photo frame drawn in one of its theme's colours follows the colour the
 * cook picks. Bistro's frame was its blue, which the pick leaves alone, so
 * changing Bistro's colour recoloured the title and labels but left the
 * frame round the photo as it was, and Diner's sky-blue mat the same
 * (Amelia, 2026-12-14). A frame in a theme colour of its own is drawn in
 * `--recipe-photo-frame`, so this sees it. Checked for every
 * theme that offers a colour: each colour variable its photo frame is drawn
 * in must be one the theme's colour pick sets.
 */
const root = postcss.parse(readFileSync(join(process.cwd(), "app/print/print.css"), "utf8"));
const FRAME_PROPS = /^(border(-color)?|background(-color)?|box-shadow|outline(-color)?)$/;
const THEME_COLOUR_VAR = /var\((--recipe-(?:accent[\w-]*|photo-[\w-]+))/g;

function rulesMatching(test: (selector: string) => boolean): Rule[] {
  const found: Rule[] = [];
  root.walkRules((rule) => {
    if (rule.parent?.type === "atrule" && (rule.parent as { name?: string }).name === "media") return;
    if (rule.selectors.some(test)) found.push(rule);
  });
  return found;
}

describe("a theme's photo frame and the cook's colour", () => {
  it("every theme colour a photo frame is drawn in is one the colour pick sets", () => {
    const themes = Object.keys(THEME_PALETTES);
    expect(themes).toEqual(expect.arrayContaining(["bistro", "diner"]));
    for (const theme of themes) {
      const frameVars = new Set<string>();
      for (const rule of rulesMatching((s) => s.trim() === `.recipe-template--${theme} .recipe-card__photo`)) {
        rule.walkDecls((decl) => {
          if (!FRAME_PROPS.test(decl.prop)) return;
          for (const match of decl.value.matchAll(THEME_COLOUR_VAR)) frameVars.add(match[1]);
        });
      }
      const picked = new Set<string>();
      for (const rule of rulesMatching(
        (s) => s.includes(".recipe-accent-custom") && new RegExp(`\\.recipe-template--${theme}\\b`).test(s),
      )) {
        rule.walkDecls((decl) => {
          if (decl.prop.startsWith("--")) picked.add(decl.prop);
        });
      }
      for (const name of frameVars) {
        expect(picked, `${theme}'s photo frame is drawn in ${name}`).toContain(name);
      }
    }
  });
});
