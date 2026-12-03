import { readFileSync } from "node:fs";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

// The title font can be a face that ships one weight and no italic: Caprasimo
// (Diner's, and pickable on any theme), DM Serif Display, Berkshire Swash,
// Anton, Creepster. Asked for 700 or 800, or italic, the browser fakes it by
// smearing the glyphs, and Caprasimo's chapter titles, contents, facts and
// picked recipe titles came out too heavy to read. Faces with a real bold or
// italic are unaffected by `font-synthesis: none`; it only stops the faking.
describe("text set in the recipe title font", () => {
  it("never asks the browser to fake a weight or italic the font doesn't have", () => {
    const root = postcss.parse(readFileSync("app/print/print.css", "utf8"));
    const usesTitleFont: string[] = [];
    const faked: string[] = [];
    root.walkRules((rule) => {
      const setsTitleFont = rule.nodes.some(
        (node) => node.type === "decl" && node.prop === "font-family" && node.value.includes("--recipe-title-font"),
      );
      if (!setsTitleFont) return;
      usesTitleFont.push(rule.selector);
      const synthesis = rule.nodes.find((node) => node.type === "decl" && node.prop === "font-synthesis");
      if (!synthesis || synthesis.type !== "decl" || synthesis.value !== "none") faked.push(rule.selector);
    });
    expect(usesTitleFont.length).toBeGreaterThan(0);
    expect(faked).toEqual([]);
  });
});
