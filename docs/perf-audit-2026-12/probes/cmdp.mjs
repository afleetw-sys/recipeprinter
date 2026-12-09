// Cookbook, photos on: what a cook's own Ctrl/Cmd+P captures (Chromium's print
// path via page.pdf, which fires beforeprint/afterprint). node cmdp.mjs <base> <recipes> <dwellMs>
import { createRequire } from "node:module";
const require = createRequire("/Users/ameliawinger/Documents/recipeprinter-parent/rp-perf/package.json");
const { chromium } = require("@playwright/test");
const [BASE, N = "60", DWELL = "10000"] = process.argv.slice(2);
const items = Array.from({ length: Number(N) }, (_, i) => ({ id: `r${i + 1}`, method: "manual", source: "test", status: "ready", title: `Recipe ${i + 1}`, addedAt: i, recipe: { title: `Recipe ${i + 1}`, ingredients: [{ raw: "1 egg" }], instructions: [{ step: 1, text: "Cook." }],
  image: `http://127.0.0.1:9299/v0/b/demo-recipeprinter.appspot.com/o/${encodeURIComponent(`recipeprinter/photos/users/audit/r${i + 1}.p.jpg`)}?alt=media&token=t${i}` } }));
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.addInitScript((q) => { if (sessionStorage.getItem("recipeprinter:queue:v1")) return; sessionStorage.setItem("recipeprinter:queue:v1", q); sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: JSON.parse(q).map((x) => x.id) })); sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true, photoStyle: "card", websitePhotos: true })); }, JSON.stringify(items));
await p.addInitScript(() => { window.addEventListener("afterprint", () => { const imgs = [...document.querySelectorAll("#recipe-page-deck img")].filter((i) => /9299/.test(i.src)); window.__printed = { photos: imgs.length, drawn: imgs.filter((i) => i.complete && i.naturalWidth > 0).length }; }); });
await p.goto(`${BASE}/print`); await p.waitForTimeout(Number(DWELL));
await p.pdf({ path: "/dev/null" }).catch((e) => console.log("pdf", e.message.slice(0, 80)));
await p.waitForTimeout(300);
console.log(BASE, `dwell ${DWELL} ms`, JSON.stringify(await p.evaluate(() => window.__printed)));
await b.close();
