#!/usr/bin/env node
/**
 * Print is untouched: compares tools/responsive/out/<before>/print with
 * out/<after>/print (written by print.spec.ts) and exits 1 on any difference
 * in printed card boxes, card or page counts, PDF pages and page sizes, or the
 * print-media screenshots (pixel for pixel, anti-aliasing tolerated).
 *
 *   node tools/responsive/print-compare.mjs [before] [after]
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(import.meta.url)("sharp");
const [before = "before", after = "after"] = process.argv.slice(2);
const root = (label) => join(here, "out", label, "print");

let problems = 0;
let checked = 0;
const fail = (what) => {
  problems++;
  console.log(`  DIFFERS  ${what}`);
};

async function pixels(a, b) {
  const [x, y] = await Promise.all([a, b].map((p) => sharp(p).raw().ensureAlpha().toBuffer({ resolveWithObject: true })));
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) return `size ${x.info.width}x${x.info.height} vs ${y.info.width}x${y.info.height}`;
  let n = 0;
  for (let i = 0; i < x.data.length; i += 4) {
    if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 30) n++;
  }
  // A caret or a font hinting step can flip a handful of pixels; a layout change moves thousands.
  return n > 50 ? `${n} pixels` : null;
}

if (!existsSync(root(before)) || !existsSync(root(after))) {
  console.error(`Missing ${root(before)} or ${root(after)}: run tools/responsive/print-untouched.sh`);
  process.exit(2);
}
for (const device of readdirSync(root(before)).filter((d) => statSync(join(root(before), d)).isDirectory())) {
  for (const file of readdirSync(join(root(before), device)).filter((f) => f.endsWith(".json"))) {
    const name = `${device}/${file.replace(/\.json$/, "")}`;
    const b = join(root(before), device, file);
    const a = join(root(after), device, file);
    if (!existsSync(a)) { fail(`${name}: no after`); continue; }
    checked++;
    const x = JSON.parse(readFileSync(b, "utf8"));
    const y = JSON.parse(readFileSync(a, "utf8"));
    if (x.cards.length !== y.cards.length) fail(`${name}: ${x.cards.length} printed cards vs ${y.cards.length}`);
    else x.cards.forEach((c, i) => {
      if (JSON.stringify(c.box) !== JSON.stringify(y.cards[i].box)) fail(`${name}: card ${i + 1} box ${c.box} vs ${y.cards[i].box}`);
    });
    if (x.docHeight !== y.docHeight) fail(`${name}: printed height ${x.docHeight} vs ${y.docHeight}`);
    for (const [side, r] of [["before", x], ["after", y]]) {
      if (r.pdf && (!r.pdf.pages || r.pdf.pages !== r.pdf.count)) fail(`${name}: ${side} PDF read ${r.pdf.pages} pages, its page tree says ${r.pdf.count}`);
      if (!r.cards.length) fail(`${name}: ${side} printed no cards`);
    }
    if (x.pdf || y.pdf) {
      if (x.pdf?.pages !== y.pdf?.pages) fail(`${name}: PDF ${x.pdf?.pages} pages vs ${y.pdf?.pages}`);
      if (JSON.stringify(x.pdf?.mediaBoxes) !== JSON.stringify(y.pdf?.mediaBoxes)) fail(`${name}: PDF page sizes differ`);
    }
    const png = (dir) => join(dir, device, file.replace(/\.json$/, ".png"));
    if (existsSync(png(root(before))) && existsSync(png(root(after)))) {
      const diff = await pixels(png(root(before)), png(root(after)));
      if (diff) fail(`${name}: print screenshot differs (${diff})`);
    }
    console.log(`  checked  ${name}: ${x.cards.length} cards${x.pdf ? `, ${x.pdf.pages} PDF pages` : ""}`);
  }
}
console.log(problems ? `\nPrint changed: ${problems} difference(s).` : `\nPrint untouched: ${checked} decks identical.`);
process.exit(problems || !checked ? 1 : 0);
