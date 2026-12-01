import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A theme's paper colour can be turned off (white cards), so art drawn on the
// card must never carry that colour in its own file: it would print as a
// coloured box on white paper. Anything paper-coloured has to come from
// `--recipe-bg` in CSS. Supper's utensils broke this with a beige patch.
const printCss = readFileSync(join(process.cwd(), "app/print/print.css"), "utf8");
const paperColours = Array.from(
  new Set(
    Array.from(printCss.matchAll(/--recipe-bg:\s*(#[0-9a-f]{6})\b/gi))
      .map((m) => m[1].toLowerCase())
      // White stays white when the background is off.
      .filter((c) => c !== "#ffffff"),
  ),
);

describe("theme art and the paper colour", () => {
  it("no image in public/images bakes in a theme's paper colour", () => {
    expect(paperColours.length).toBeGreaterThan(3);
    const dir = join(process.cwd(), "public/images");
    const offenders = readdirSync(dir)
      .filter((f) => f.endsWith(".svg"))
      .flatMap((f) => {
        const svg = readFileSync(join(dir, f), "utf8").toLowerCase();
        return paperColours.filter((c) => svg.includes(`"${c}"`)).map((c) => `${f} ${c}`);
      });
    expect(offenders).toEqual([]);
  });
});
