import { createRequire } from "node:module";
const require = createRequire(`${process.cwd()}/package.json`);
const { chromium } = require("@playwright/test");
const BASE = process.argv[2];
const items = Array.from({ length: 30 }, (_, i) => ({ id: `r${i + 1}`, method: "manual", source: "test", status: "ready", title: `R${i}`, addedAt: i, recipe: { title: `R${i}`, ingredients: [{ raw: "1 egg" }], instructions: [{ step: 1, text: "Cook." }],
  image: `http://127.0.0.1:9299/v0/b/demo-recipeprinter.appspot.com/o/${encodeURIComponent(`recipeprinter/photos/users/audit/r${i + 1}.p.jpg`)}?alt=media&token=t${i}` } }));
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.addInitScript((q) => { if (sessionStorage.getItem("recipeprinter:queue:v1")) return; sessionStorage.setItem("recipeprinter:queue:v1", q); sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: JSON.parse(q).map((x) => x.id) })); sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true })); }, JSON.stringify(items));
await p.addInitScript(() => {
  window.__log = []; const t0 = performance.now();
  const tick = () => { const m = document.querySelectorAll(".recipe-face-measurer"); const mi = document.querySelectorAll(".recipe-face-measurer img").length;
    const last = window.__log[window.__log.length - 1]; const row = `${m.length}m/${mi}img/${document.querySelectorAll("#recipe-page-deck .recipe-page-slide").length}s`;
    if (!last || last[1] !== row) window.__log.push([Math.round(performance.now() - t0), row]); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
const t0 = Date.now(); const reqs = [];
p.on("request", (r) => { if (/9299/.test(r.url())) reqs.push(Date.now() - t0); });
await p.goto(`${BASE}/print`); await p.waitForTimeout(7000);
console.log("photo requests at ms:", reqs.join(","));
console.log((await p.evaluate(() => window.__log)).map((x) => x.join(" ")).join(" | "));
reqs.length = 0; const t1 = Date.now(); await p.reload(); await p.waitForTimeout(7000); console.log("REOPEN photo requests:", reqs.length, (await p.evaluate(() => window.__log)).map((x) => x.join(" ")).join(" | ")); await b.close();
