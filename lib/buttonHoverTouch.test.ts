import { readFileSync } from "node:fs";
import postcss, { type AtRule, type Container, type Document } from "postcss";
import { describe, expect, it } from "vitest";

/**
 * A phone keeps :hover on whatever was tapped last. Tapping Next in the new
 * cookbook's welcome left Next, then the Add dialog's Add in the same place,
 * in the primary's lighter hover shade, which reads as disabled (Amelia,
 * 2026-12-22). A labelled button's hover colour is for a mouse only.
 */
const BUTTON_HOVER = /(\.btn(?![a-z_])[\w-]*|\.rp-[\w-]*btn[\w-]*|\.recipe-page-rail__add-menu-trigger)[^\s,]*:hover/;

function mouseOnly(node: Container | Document | undefined): boolean {
  if (!node) return false;
  if (node.type === "atrule") {
    const rule = node as unknown as AtRule;
    if (rule.name === "media" && rule.params.includes("(hover: hover)") && rule.params.includes("(pointer: fine)")) return true;
  }
  return mouseOnly(node.parent as Container | Document | undefined);
}

describe("button hover colours", () => {
  it("never apply on a touch screen, where they'd stick after a tap", () => {
    let found = 0;
    const sticky: string[] = [];
    for (const file of ["app/globals.css", "app/print/print.css"]) {
      postcss.parse(readFileSync(file, "utf8")).walkRules(BUTTON_HOVER, (rule) => {
        found += 1;
        if (!mouseOnly(rule.parent as Container)) sticky.push(`${file}:${rule.source?.start?.line} ${rule.selector}`);
      });
    }
    expect(found).toBeGreaterThan(8);
    expect(sticky).toEqual([]);
  });
});
