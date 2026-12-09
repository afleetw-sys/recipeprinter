// Does a reopened book lay out faster, and into exactly the same pages?
// node reopen.mjs <recipes> <cpu> <label>   (env BASE, STORAGE_PHOTOS, THEME)
import { createRequire } from "node:module";
import { appendFileSync } from "node:fs";
const require = createRequire(`${process.cwd()}/package.json`);
const { chromium } = require("@playwright/test");
const [RECIPES = "175", CPU = "1", LABEL = "x"] = process.argv.slice(2);
const N = Number(RECIPES), BASE = process.env.BASE ?? "http://127.0.0.1:3221";
const items = Array.from({ length: N }, (_, i) => {
  const title = `Recipe ${String(i + 1).padStart(3, "0")} ${["Lemon Chicken", "Banana Bread", "Tomato Soup", "Apple Pie", "Beef Stew"][i % 5]}`;
  return { id: `r${i + 1}`, method: "manual", source: "test", status: "ready", title, addedAt: i, recipe: {
    title, note: "Family favourite. Double the sauce if serving a crowd, and save a cup of the cooking water.", servings: "4",
    // Varied lengths, so recipes split across pages in different places.
    ingredients: Array.from({ length: 6 + (i % 9) * 3 }, (_, k) => ({ raw: `${k + 1} cup ingredient number ${k + 1}, chopped${k % 4 === 0 ? " finely, then set aside in a small bowl for later" : ""}` })),
    instructions: Array.from({ length: 4 + (i % 7) * 3 }, (_, k) => ({ step: k + 1, text: `Step ${k + 1}: stir everything together over medium heat until it is smooth and just starting to bubble.${k % 3 === 0 ? " Taste, season, and keep stirring so nothing catches on the bottom of the pan." : ""}` })),
    image: process.env.PHOTOS_ON ? `http://127.0.0.1:9299/v0/b/demo-recipeprinter.appspot.com/o/${encodeURIComponent(`recipeprinter/photos/users/audit/r${i + 1}.p.jpg`)}?alt=media&token=t${i}` : `/audit-photos/p${(i % 30) + 1}.jpg?r=${i}` } };
});
const per = Math.ceil(N / 8);
const sections = Array.from({ length: 8 }, (_, c) => ({ id: `s${c + 1}`, title: `Chapter ${c + 1}`, itemIds: items.slice(c * per, (c + 1) * per).map((x) => x.id) }));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
if (Number(CPU) > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(CPU) });
await page.addInitScript(([q, s]) => {
  if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
  sessionStorage.setItem("recipeprinter:queue:v1", q);
  sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: JSON.parse(q).map((x) => x.id) }));
  sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true, sections: JSON.parse(s) }));
}, [JSON.stringify(items), JSON.stringify(sections)]);
const laidOut = async () => { let last = -1, same = 0;
  for (let i = 0; i < 2400; i++) { const st = await page.evaluate(() => ({ m: document.querySelectorAll(".recipe-face-measurer").length, s: document.querySelectorAll("#recipe-page-deck .recipe-page-slide").length }));
    if (st.m === 0 && st.s === last) { if (++same >= 4) return; } else same = 0; last = st.s; await page.waitForTimeout(50); } };
const escTour = async () => { for (let i = 0; i < 5 && (await page.locator(".cookbook-tour").count()); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); } };
// Every page's text, walking the deck slide by slide.
const signature = () => page.evaluate(async () => {
  const deck = document.querySelector("#recipe-page-deck");
  const slides = () => [...deck.querySelectorAll(".recipe-page-slide")];
  const out = [];
  for (let k = 0; k < slides().length; k++) {
    const s = slides()[k];
    s.scrollIntoView({ block: "center" });
    for (let w = 0; w < 40 && s.getElementsByTagName("*").length < 8; w++) await new Promise((r) => setTimeout(r, 25));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const text = s.innerText.replace(/\s+/g, " ").trim();
    const scaled = [...s.querySelectorAll("[style*='scale('], [style*='--recipe-title-fit']")].map((e) => e.getAttribute("style")).join("|");
    out.push(`${text}#${scaled}`);
  }
  return out;
});
const visit = async (how) => {
  const t0 = Date.now();
  if (how === "goto") await page.goto(`${BASE}/print`); else await page.reload();
  await page.locator("#recipe-page-deck .recipe-page-slide.is-active").first().waitFor({ timeout: 180000 });
  const usable = Date.now() - t0;
  await laidOut();
  return { usableMs: usable, laidOutMs: Date.now() - t0 };
};
const rows = [];
const cold = await visit("goto");
await escTour();
if (process.env.PHOTOS_ON) { await page.getByText(process.env.PHOTOS_ON, { exact: true }).first().click(); await page.getByText("Use website photos", { exact: true }).first().click(); await laidOut(); }
const theme = (process.env.THEME || "") + (process.env.PHOTOS_ON ? `+${process.env.PHOTOS_ON.replace(/ /g, "")}` : "") || undefined;
const themeTile = process.env.THEME;
if (themeTile) { await page.locator(`div[role="button"][aria-pressed][aria-label^="${themeTile}"]`).first().click(); await laidOut(); }
await page.waitForTimeout(2500); // the cache writes 1.5 s after the last measurement
const sigCold = await signature();
const warm = await visit("reload");
await escTour();
const sigWarm = await signature();
import("node:fs").then((fs) => { fs.writeFileSync(`sig-${LABEL}-${theme ?? "default"}-cold.json`, JSON.stringify(sigCold)); fs.writeFileSync(`sig-${LABEL}-${theme ?? "default"}-warm.json`, JSON.stringify(sigWarm)); });
const diffs = sigCold.map((s, k) => (s === sigWarm[k] ? null : k)).filter((k) => k !== null);
const cacheKB = await page.evaluate(() => Math.round((localStorage.getItem("recipeprinter:measured-faces:v1") ?? "").length / 1024));
rows.push({ label: LABEL, recipes: N, cpu: Number(CPU), theme: theme ?? "default", coldLaidOutMs: cold.laidOutMs, warmLaidOutMs: warm.laidOutMs, coldUsableMs: cold.usableMs, warmUsableMs: warm.usableMs, pagesCold: sigCold.length, pagesWarm: sigWarm.length, differingPages: diffs.length, firstDiff: diffs.length ? { k: diffs[0], cold: sigCold[diffs[0]].slice(0, 160), warm: (sigWarm[diffs[0]] ?? "").slice(0, 160) } : null, cacheKB });
for (const r of rows) { appendFileSync("reopen.jsonl", JSON.stringify(r) + "\n"); console.log(JSON.stringify(r)); }
await browser.close();
