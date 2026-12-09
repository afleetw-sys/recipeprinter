// What the customer sees while a new theme re-measures a large book.
// node visual.mjs <recipes> <cpu>
import { createRequire } from "node:module";
const require = createRequire(`${process.cwd()}/package.json`);
const { chromium } = require("@playwright/test");
const [RECIPES = "175", CPU = "1"] = process.argv.slice(2);
const N = Number(RECIPES);
const DIR = process.env.SHOTS ?? "shots";
const items = Array.from({ length: N }, (_, i) => {
  const title = `Recipe ${String(i + 1).padStart(3, "0")} ${["Lemon Chicken", "Banana Bread", "Tomato Soup", "Apple Pie", "Beef Stew"][i % 5]}`;
  return { id: `r${i + 1}`, method: "manual", source: "test", status: "ready", title, addedAt: i, recipe: {
    title, note: "Family favourite. Double the sauce if serving a crowd, and save a cup of the cooking water.", servings: "4",
    ingredients: Array.from({ length: 10 + (i % 7) * 3 }, (_, k) => ({ raw: `${k + 1} cup ingredient number ${k + 1}, chopped` })),
    instructions: Array.from({ length: 7 + (i % 5) * 2 }, (_, k) => ({ step: k + 1, text: `Step ${k + 1}: stir everything together over medium heat until it is smooth and just starting to bubble.` })),
    image: `/audit-photos/p${(i % 30) + 1}.jpg?r=${i}` } };
});
const per = Math.ceil(N / 8);
const sections = Array.from({ length: 8 }, (_, c) => ({ id: `s${c + 1}`, title: `Chapter ${c + 1}`, itemIds: items.slice(c * per, (c + 1) * per).map((x) => x.id) }));
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const cdp = await page.context().newCDPSession(page);
if (Number(CPU) > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(CPU) });
await page.addInitScript(([q, s]) => {
  if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
  sessionStorage.setItem("recipeprinter:queue:v1", q);
  sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: JSON.parse(q).map((x) => x.id) }));
  sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true, sections: JSON.parse(s) }));
}, [JSON.stringify(items), JSON.stringify(sections)]);
const t0 = Date.now();
await page.goto("http://127.0.0.1:3220/print");
// Filmstrip of the first load.
for (const ms of [500, 1000, 2000, 4000]) { await page.waitForTimeout(Math.max(0, ms - (Date.now() - t0))); await page.screenshot({ path: `${DIR}/load-${N}-${CPU}x-${ms}.png` }); }
const laidOut = async () => { let last = -1, same = 0; for (let i = 0; i < 2000; i++) { const st = await page.evaluate(() => ({ m: document.querySelectorAll(".recipe-face-measurer").length, s: document.querySelectorAll("#recipe-page-deck .recipe-page-slide").length })); if (st.m === 0 && st.s === last) { if (++same >= 4) return; } else same = 0; last = st.s; await page.waitForTimeout(50); } };
await laidOut();
console.log("laid out", Date.now() - t0);
for (let i = 0; i < 5 && (await page.locator(".cookbook-tour").count()); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
await page.locator(`[data-rail-recipe="r${Math.round(N * 0.7)}"]`).first().click();
await page.waitForTimeout(1500);
const before = await page.evaluate(() => document.querySelector("#recipe-page-deck .recipe-page-slide.is-active")?.innerText.slice(0, 60));
await page.screenshot({ path: `${DIR}/theme-${N}-${CPU}x-before.png` });
const tile = page.locator('div[role="button"][aria-pressed][aria-label^="Typewriter"]').first();
const t1 = Date.now();
await tile.click();
const marks = [];
for (const ms of [150, 600, 1500, 3000]) {
  await page.waitForTimeout(Math.max(0, ms - (Date.now() - t1)));
  const st = await page.evaluate(() => {
    const a = document.querySelector("#recipe-page-deck .recipe-page-slide.is-active");
    const card = a?.querySelector(".recipe-card");
    const over = [...(a?.querySelectorAll(".recipe-card, .recipe-card__cols") ?? [])].filter((e) => e.scrollHeight > e.clientHeight + 2).length;
    return { tpl: a?.querySelector("[class*=recipe-template--]")?.className.match(/recipe-template--\w+/)?.[0], overflowing: over, measurers: document.querySelectorAll(".recipe-face-measurer").length, text: a?.innerText.slice(0, 60), scrollY: document.querySelector("#recipe-page-deck")?.scrollTop };
  });
  marks.push({ ms, ...st });
  await page.screenshot({ path: `${DIR}/theme-${N}-${CPU}x-${ms}.png` });
}
await laidOut();
console.log(JSON.stringify({ before, themeLaidOutMs: Date.now() - t1, marks }, null, 1));
await page.screenshot({ path: `${DIR}/theme-${N}-${CPU}x-settled.png` });
await browser.close();
