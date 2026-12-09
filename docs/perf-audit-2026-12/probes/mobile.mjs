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
const page = await (await browser.newContext({ ...require("@playwright/test").devices["iPhone 15"] })).newPage();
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
await page.locator("#recipe-page-deck .recipe-page-slide.is-active").first().waitFor({ timeout: 180000 });
const usable = Date.now() - t0;
const laidOut = async () => { let last = -1, same = 0; for (let i = 0; i < 2000; i++) { const st = await page.evaluate(() => ({ m: document.querySelectorAll(".recipe-face-measurer").length, s: document.querySelectorAll("#recipe-page-deck .recipe-page-slide").length })); if (st.m === 0 && st.s === last) { if (++same >= 4) return; } else same = 0; last = st.s; await page.waitForTimeout(50); } };
await laidOut();
const laid = Date.now() - t0;
const snap = (n) => page.evaluate((n) => { const c = (s) => [...document.querySelectorAll(s)].reduce((k, e) => k + e.getElementsByTagName("*").length + 1, 0);
  const rail = document.querySelector(".recipe-page-rail");
  return { n, all: document.getElementsByTagName("*").length, deck: c("#recipe-page-deck"), rail: c(".recipe-page-rail"), railVisible: rail ? getComputedStyle(rail).display + "/" + rail.getBoundingClientRect().width : "none", pagesView: c(".recipe-pages-view"), photos: performance.getEntriesByType("resource").filter((r) => r.name.includes("audit-photos")).length,
    photoMB: Math.round(performance.getEntriesByType("resource").filter((r) => r.name.includes("audit-photos")).reduce((k, r) => k + r.decodedBodySize, 0) / 1048576) }; }, n);
console.log(JSON.stringify({ N, CPU, usable, laid }));
console.log(JSON.stringify(await snap("after load")));
await page.screenshot({ path: `${DIR}/mobile-${N}-${CPU}x-load.png` });
for (let i = 0; i < 5 && (await page.locator(".cookbook-tour").count()); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
// Open the Pages view and scroll it to the end, as a cook looking for a recipe.
const opener = page.locator(".recipe-mobile-toolbar__btn", { hasText: "Pages" }).first();
await opener.click().catch((e) => console.log("no pages button", String(e).slice(0, 80)));
await page.waitForTimeout(1500);
await page.evaluate(async () => { const sc = document.querySelector(".recipe-pages-view__scroll") ?? document.querySelector(".recipe-pages-view"); if (!sc) return; for (let y = 0; y <= sc.scrollHeight; y += 500) { sc.scrollTop = y; await new Promise((r) => setTimeout(r, 120)); } });
await page.waitForTimeout(1500);
console.log(JSON.stringify(await snap("pages view scrolled")));
await page.screenshot({ path: `${DIR}/mobile-${N}-${CPU}x-pages.png` });
await browser.close();
