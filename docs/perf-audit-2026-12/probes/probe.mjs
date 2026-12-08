// Exploratory perf probe for the audit. Usage:
// node probe.mjs <recipes> <photos 0|1> <cpu> <label> [viewport WxH] [mobile 0|1]
import { createRequire } from "node:module";
import { appendFileSync } from "node:fs";
import { loadavg } from "node:os";
const require = createRequire(`${process.cwd()}/package.json`);
const { chromium, webkit, devices } = require("@playwright/test");
const ENGINE = process.env.ENGINE ?? "chromium";

const [RECIPES = "60", PHOTOS = "0", CPU = "1", LABEL = "arch", VP = "1440x900", MOBILE = "0"] = process.argv.slice(2);
const N = Number(RECIPES), WITH_PHOTOS = PHOTOS === "1", cpu = Number(CPU);
const BASE = process.env.BASE ?? "http://127.0.0.1:3220";
const OUT = process.env.OUT ?? "probe.jsonl";
const [vw, vh] = VP.split("x").map(Number);

function book() {
  const items = Array.from({ length: N }, (_, i) => {
    const title = `Recipe ${String(i + 1).padStart(3, "0")} ${["Lemon Chicken", "Banana Bread", "Tomato Soup", "Apple Pie", "Beef Stew"][i % 5]}`;
    return {
      id: `r${i + 1}`, method: "manual", source: "test", status: "ready", title, addedAt: i,
      recipe: {
        title,
        note: "Family favourite. Double the sauce if serving a crowd, and save a cup of the cooking water.",
        servings: "4",
        ingredients: Array.from({ length: 10 }, (_, k) => ({ raw: `${k + 1} cup ingredient number ${k + 1}, chopped` })),
        instructions: Array.from({ length: 7 }, (_, k) => ({ step: k + 1, text: `Step ${k + 1}: stir everything together over medium heat until it is smooth and just starting to bubble.` })),
        // Every recipe its own photo URL (as in a real book), 2560px JPEGs.
        image: WITH_PHOTOS ? (process.env.STORAGE_PHOTOS ? `http://127.0.0.1:9299/v0/b/demo-recipeprinter.appspot.com/o/${encodeURIComponent(`recipeprinter/photos/users/audit/r${i + 1}.p.jpg`)}?alt=media&token=t${i}` : `/audit-photos/p${(i % 30) + 1}.jpg?r=${i}`) : undefined,
      },
    };
  });
  const per = Math.ceil(N / 8);
  const sections = Array.from({ length: 8 }, (_, c) => ({ id: `s${c + 1}`, title: `Chapter ${c + 1}`, itemIds: items.slice(c * per, (c + 1) * per).map((x) => x.id) }));
  return { items, sections };
}

const settle = (page) => page.evaluate(() => new Promise((res) => {
  requestAnimationFrame(() => {
    const ric = window.requestIdleCallback ?? ((f) => setTimeout(f, 50));
    const idle = (n) => (n === 0 ? res() : ric(() => setTimeout(() => idle(n - 1), 50), { timeout: 4000 }));
    idle(3);
  });
}));

const browser = await (ENGINE === "webkit" ? webkit : chromium).launch();
const ctx = await browser.newContext(MOBILE === "1" ? { ...devices["iPhone 15"], viewport: { width: vw, height: vh } } : { viewport: { width: vw, height: vh } });
const page = await ctx.newPage();
const cdp = ENGINE === "chromium" ? await ctx.newCDPSession(page) : null;
if (cdp) await cdp.send("Performance.enable");
if (cdp && cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
const metrics = async () => cdp ? Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value])) : {};
const { items, sections } = book();
await page.addInitScript(() => {
  const w = window; w.__ev = []; w.__lt = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) w.__ev.push(Math.round(e.duration)); }).observe({ type: "event", durationThreshold: 16, buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lt += e.duration; }).observe({ type: "longtask", buffered: true }); } catch {}
});
await page.addInitScript(([q, s]) => {
  if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
  const parsed = JSON.parse(q);
  sessionStorage.setItem("recipeprinter:queue:v1", q);
  sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: parsed.map((x) => x.id) }));
  sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true, sections: JSON.parse(s) }));
}, [JSON.stringify(items), JSON.stringify(sections)]);

let imgBytes = 0, imgCount = 0;
page.on("response", async (r) => { if (r.url().includes("/audit-photos/") || r.url().includes("recipeprinter%2Fphotos%2F")) { imgCount++; const h = r.headers()["content-length"]; imgBytes += h ? Number(h) : (await r.body().catch(() => Buffer.alloc(0))).length; } });

const snapshot = async (name) => {
  await settle(page);
  if (cdp) await cdp.send("HeapProfiler.collectGarbage");
  const m = await metrics();
  const dom = await page.evaluate(() => {
    const count = (sel) => [...document.querySelectorAll(sel)].reduce((n, el) => n + el.getElementsByTagName("*").length + 1, 0);
    const imgs = [...document.images].filter((i) => i.complete && i.naturalWidth > 0);
    const big = imgs.filter((i) => i.naturalWidth >= 1000);
    return {
      all: document.getElementsByTagName("*").length,
      deck: count("#recipe-page-deck"),
      rail: count(".recipe-page-rail"),
      railThumbsDrawn: document.querySelectorAll(".recipe-page-rail__thumb .recipe-card, .recipe-page-rail__thumb .recipe-page-sheet, .recipe-page-rail__thumb > div:not(.recipe-page-scaler:empty)").length,
      railScaledPages: [...document.querySelectorAll(".recipe-page-rail__thumb")].filter((t) => t.querySelector("*:not(.recipe-page-scaler)") && t.getElementsByTagName("*").length > 5).length,
      railThumbSlots: document.querySelectorAll(".recipe-page-rail__thumb").length,
      measurers: count(".recipe-face-measurer"),
      deckSlides: document.querySelectorAll("#recipe-page-deck .recipe-page-slide").length,
      imgsDecodedBig: big.length,
      imgDecodedMB: Math.round(imgs.reduce((n, i) => n + i.naturalWidth * i.naturalHeight * 4, 0) / 1048576),
      imgDisplayMB: Math.round(imgs.reduce((n, i) => n + Math.max(1, i.clientWidth * devicePixelRatio) * Math.max(1, i.clientHeight * devicePixelRatio) * 4, 0) / 1048576),
      styleSheetsRules: [...document.styleSheets].reduce((n, s) => { try { return n + s.cssRules.length; } catch { return n; } }, 0),
    };
  });
  return { scenario: name, heapMB: Math.round(m.JSHeapUsedSize / 1048576), nodes: m.Nodes, photoRequests: imgCount, photoMB: Math.round(imgBytes / 1048576 * 10) / 10, ...dom };
};
const measure = async (name, act) => {
  await settle(page);
  await page.evaluate(() => { window.__ev = []; window.__lt = 0; });
  const b = await metrics(); const t = Date.now();
  await act();
  await settle(page);
  const wall = Date.now() - t; const a = await metrics();
  const { ev, lt } = await page.evaluate(() => ({ ev: window.__ev, lt: window.__lt }));
  const d = (k) => Math.round(((a[k] ?? 0) - (b[k] ?? 0)) * 1000);
  return { scenario: name, wallMs: wall, worstMs: Math.max(0, ...ev), interactions: ev.length, longTaskMs: Math.round(lt), scriptMs: d("ScriptDuration"), styleMs: d("RecalcStyleDuration"), styleCount: (a.RecalcStyleCount - b.RecalcStyleCount), layoutMs: d("LayoutDuration"), layoutCount: a.LayoutCount - b.LayoutCount, taskMs: d("TaskDuration") };
};

const VARIANT = process.env.VARIANT ?? "none";
if (VARIANT === "nothumbs") await page.addInitScript(() => {
  document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = ".recipe-page-rail__thumb > *{display:none!important}"; document.head.appendChild(st); });
});
const CSS_VARIANTS = {
  containmeasurer: ".recipe-face-measurer{contain:layout style!important}",
  cvrail: ".recipe-page-rail__thumb{content-visibility:auto!important;contain-intrinsic-size:auto 120px!important}",
};
if (CSS_VARIANTS[VARIANT]) await page.addInitScript((css) => {
  document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st); });
}, CSS_VARIANTS[VARIANT]);
const stripHas = (globalOnly) => page.evaluate((globalOnly) => {
  let removed = 0;
  const walk = (list, owner) => { for (let i = list.length - 1; i >= 0; i--) { const r = list[i];
    if (r.cssRules && !r.selectorText) walk(r.cssRules, r);
    else if (r.selectorText && r.selectorText.includes(":has(")) {
      const sel = r.selectorText;
      const isGlobal = /(^|,)\s*(html|body)?:has\(/.test(sel) || /(^|,)\s*:has\(/.test(sel);
      if (!globalOnly || isGlobal) { owner.deleteRule(i); removed++; }
    } } };
  for (const s of document.styleSheets) { try { walk(s.cssRules, s); } catch {} }
  return removed;
}, globalOnly);
const rows = [];
const load1 = loadavg()[0];
const t0 = Date.now();
await page.goto(`${BASE}/print`);
await page.locator("#recipe-page-deck .recipe-page-slide.is-active").first().waitFor({ timeout: 180000 });
const usableMs = Date.now() - t0;
// Close the cookbook walkthrough if it's open.
await page.locator(".cookbook-tour").waitFor({ timeout: 15000 }).catch(() => {});
for (let i = 0; i < 5 && (await page.locator(".cookbook-tour").count()); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
await settle(page);
// Laid out: no measurer left and the deck's slide count has stopped changing.
const laidOut = async () => { let last = -1, same = 0;
  for (let i = 0; i < 1200; i++) { const st = await page.evaluate(() => ({ m: document.querySelectorAll(".recipe-face-measurer").length, s: document.querySelectorAll("#recipe-page-deck .recipe-page-slide").length }));
    if (st.m === 0 && st.s === last) { if (++same >= 4) return; } else same = 0; last = st.s; await page.waitForTimeout(50); } };
await laidOut();
const laidOutMs = Date.now() - t0;
rows.push({ scenario: "load", usableMs, laidOutMs, idleMs: Date.now() - t0 });
if (VARIANT === "nohasglobal") rows.push({ scenario: "stripped", n: await stripHas(true) });
if (VARIANT === "nohasall") rows.push({ scenario: "stripped", n: await stripHas(false) });
rows.push(await snapshot("after load"));

const themeTile = async (name) => {
  const byLabel = page.locator(`div[role="button"][aria-pressed][aria-label^="${name}"]`).first();
  return (await byLabel.count()) ? byLabel : page.locator('div[role="button"][aria-pressed]').filter({ hasText: new RegExp(`^${name}`) }).first();
};
const pick = async (names, label) => { const per = []; const r = await measure(label, async () => {
  for (const n of names) { const t = await themeTile(n); const t1 = Date.now(); await t.click(); await laidOut(); per.push(Date.now() - t1); await settle(page); }
}); return { ...r, perThemeLaidOutMs: per.join("/") }; };
rows.push(await pick(["Classic", "Bistro", "Garden", "Heirloom"], "4 new themes"));
rows.push(await pick(["Classic", "Bistro", "Garden", "Heirloom"], "same 4 themes again (cached)"));

// A customer scrolling the page list from top to bottom.
rows.push(await measure("scroll rail to bottom", async () => {
  await page.evaluate(async () => {
    const el = document.querySelector(".recipe-page-rail");
    const sc = (() => { let e = el.querySelector("*"); const all = [el, ...el.querySelectorAll("*")]; return all.find((x) => x.scrollHeight > x.clientHeight + 50 && getComputedStyle(x).overflowY !== "visible") ?? el; })();
    for (let y = 0; y <= sc.scrollHeight; y += 400) { sc.scrollTop = y; await new Promise((r) => setTimeout(r, 60)); }
  });
}));
rows.push(await snapshot("after rail scroll"));
// Back up the rail at a brisk scroll: any thumbnail on screen but not drawn
// is a pop-in the customer would see.
rows.push({ scenario: "scroll rail back up", ...(await page.evaluate(async () => {
  const el = document.querySelector(".recipe-page-rail");
  const all = [el, ...el.querySelectorAll("*")];
  const sc = all.find((x) => x.scrollHeight > x.clientHeight + 50 && getComputedStyle(x).overflowY !== "visible") ?? el;
  const box = sc.getBoundingClientRect();
  let worst = 0, samples = 0;
  for (let y = sc.scrollTop; y >= 0; y -= 300) {
    sc.scrollTop = y;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const blank = [...sc.querySelectorAll(".recipe-page-rail__thumb")].filter((t) => {
      const r = t.getBoundingClientRect();
      return r.bottom > box.top && r.top < box.bottom && t.getElementsByTagName("*").length <= 3;
    }).length;
    worst = Math.max(worst, blank); samples++;
  }
  return { blankThumbsOnScreenWorst: worst, samples, nodesAtTop: document.getElementsByTagName("*").length };
})) });
rows.push(await pick(["Classic", "Bistro", "Garden", "Heirloom"], "same 4 again after rail scroll"));
rows.push(await pick(["Market", "Typewriter"], "2 new themes after rail scroll"));

rows.push(await measure("rail jumps x8", async () => {
  for (const f of [0.1, 0.35, 0.7, 0.95, 0.5, 0.05, 0.8, 0.25]) { await page.locator(`[data-rail-recipe="r${Math.max(1, Math.round(f * N))}"]`).first().click(); await settle(page); }
}));
rows.push(await snapshot("after jumps"));


for (const r of rows) appendFileSync(OUT, JSON.stringify({ label: LABEL, engine: ENGINE, variant: VARIANT, recipes: N, photos: WITH_PHOTOS, cpu, vp: VP, load1: Math.round(load1 * 10) / 10, ...r }) + "\n");
console.log(rows.map((r) => JSON.stringify(r)).join("\n"));
await browser.close();
