// A photos-on cookbook: photo requests and bytes on the first visit and on a
// reload, each until laid out + 6 s. node firstvisit.mjs <base> <recipes> [label]
import { createRequire } from "node:module";
import { appendFileSync } from "node:fs";
const require = createRequire(`${process.cwd()}/package.json`.includes("scratchpad") ? "/Users/ameliawinger/Documents/recipeprinter-parent/rp-perf/package.json" : `${process.cwd()}/package.json`);
const { chromium } = require("@playwright/test");
const [BASE, N = "175", LABEL = ""] = process.argv.slice(2);
const items = Array.from({ length: Number(N) }, (_, i) => ({ id: `r${i + 1}`, method: "manual", source: "test", status: "ready", title: `Recipe ${i + 1}`, addedAt: i, recipe: { title: `Recipe ${i + 1}`,
  ingredients: Array.from({ length: 10 }, (_, k) => ({ raw: `${k + 1} cup ingredient ${k + 1}` })), instructions: Array.from({ length: 7 }, (_, k) => ({ step: k + 1, text: `Step ${k + 1}: stir everything together until smooth.` })),
  image: `http://127.0.0.1:9299/v0/b/demo-recipeprinter.appspot.com/o/${encodeURIComponent(`recipeprinter/photos/users/audit/r${i + 1}.p.jpg`)}?alt=media&token=t${i}` } }));
const per = Math.ceil(items.length / 8);
const sections = Array.from({ length: 8 }, (_, c) => ({ id: `s${c + 1}`, title: `Chapter ${c + 1}`, itemIds: items.slice(c * per, (c + 1) * per).map((x) => x.id) }));
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await ctx.newPage();
await p.addInitScript(([q, s]) => { if (sessionStorage.getItem("recipeprinter:queue:v1")) return; sessionStorage.setItem("recipeprinter:queue:v1", q); sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: JSON.parse(q).map((x) => x.id) })); sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true, photoStyle: "card", websitePhotos: true, sections: JSON.parse(s) })); }, [JSON.stringify(items), JSON.stringify(sections)]);
const cdp = await ctx.newCDPSession(p); await cdp.send("Network.enable");
let reqs = {}, kind = {};
cdp.on("Network.requestWillBeSent", (e) => { if (/9299/.test(e.request.url)) { reqs[e.requestId] = 0; kind[e.requestId] = /preview/.test(decodeURIComponent(e.request.url)) ? "preview" : "original"; } });
cdp.on("Network.loadingFinished", (e) => { if (e.requestId in reqs) reqs[e.requestId] = e.encodedDataLength; });
const laidOut = async () => { let last = -1, same = 0; for (let i = 0; i < 2400; i++) { const st = await p.evaluate(() => ({ m: document.querySelectorAll(".recipe-face-measurer").length, s: document.querySelectorAll("#recipe-page-deck .recipe-page-slide").length })); if (st.m === 0 && st.s === last) { if (++same >= 4) return; } else same = 0; last = st.s; await p.waitForTimeout(50); } };
const tally = () => { const ids = Object.keys(reqs); const sum = (k) => ids.filter((i) => kind[i] === k); return { originals: sum("original").length, previews: sum("preview").length, MB: +(ids.reduce((a, i) => a + reqs[i], 0) / 1048576).toFixed(1) }; };
const row = { label: LABEL, base: BASE, recipes: Number(N) };
let t0 = Date.now(); await p.goto(`${BASE}/print`); await laidOut(); row.firstLaidOutMs = Date.now() - t0;
for (let i = 0; i < 5 && (await p.locator(".cookbook-tour").count()); i++) { await p.keyboard.press("Escape"); await p.waitForTimeout(300); }
await p.waitForTimeout(6000); row.first = tally();
await p.waitForLoadState("networkidle").catch(() => {}); await p.waitForTimeout(20000);
reqs = {}; kind = {};
t0 = Date.now(); await p.reload(); await laidOut(); row.reopenLaidOutMs = Date.now() - t0; await p.waitForTimeout(6000); row.reopen = tally();
console.log(JSON.stringify(row)); appendFileSync("firstvisit.jsonl", JSON.stringify(row) + "\n");
await b.close();
