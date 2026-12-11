// Records the homepage Cookbook tab's demo from the real /print designer, on
// the sample book in deck.mjs. Frames come from Chrome's screencast, so they
// are what the app drew; a pointer is drawn where each real click lands.
// Every step's time and target box go to steps-<cut>.json, which
// compose.mjs reads to frame the recording and zoom in on each action.
//
// Needs a local dev server with Studio on and the book grandfathered (so
// the design tools are open and the header says Download):
//   NEXT_PUBLIC_STUDIO_LIVE=true NEXT_PUBLIC_STUDIO_LAUNCHED_AT=2027-01-01T00:00:00Z npm run dev -- -p 3330
//
//   node tools/cookbook-demo/record.mjs desktop|phone [origin]
//
// Never point it at production (analytics) or import anything (ScraperAPI):
// the book arrives by hand-off link.
import { chromium, devices } from "playwright";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deckUrl } from "./deck.mjs";

const cut = process.argv[2] ?? "desktop";
const origin = process.argv[3] ?? "http://localhost:3330";
const phone = cut === "phone";
const APP = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const D = join(tmpdir(), "cookbook-demo");
const FR = join(D, `raw-${cut}`);
fs.rmSync(FR, { recursive: true, force: true });
fs.mkdirSync(FR, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext(phone
  ? { ...devices["iPhone 13"], viewport: { width: 390, height: 680 } }
  : { viewport: { width: 1120, height: 700 }, deviceScaleFactor: 2 });
// A returning visitor's designer: the one-time hints (swipe up, sign in to
// save, the gift banner) already seen.
await ctx.addInitScript(() => {
  localStorage.setItem("recipeprinter:deck-swipe-hint:v1", "1");
  localStorage.setItem("rp.signInToSaveHintDismissed", "1");
  localStorage.setItem("rp.giftBanner.dismissed", "1");
});
const page = await ctx.newPage();
const { width: W, height: H } = page.viewportSize();
await page.goto(deckUrl(APP, origin, D));
await page.waitForTimeout(8000);
// Not the designer: the dev badge, and the prompts a signed-out visitor sees.
await page.addStyleTag({ content: `
  nextjs-portal, [data-nextjs-toast] { display: none !important; }
  #demo-cursor { position: fixed; z-index: 2147483647; left: 0; top: 0; pointer-events: none;
    transition: transform 560ms cubic-bezier(.45,0,.2,1); transform: translate(${W * 0.62}px, ${H * 0.72}px); }
  #demo-cursor svg { display: ${phone ? "none" : "block"}; filter: drop-shadow(0 1px 2px rgba(0,0,0,.3)); }
  #demo-cursor .ring { position: absolute; left: -14px; top: -14px; width: 28px; height: 28px; border-radius: 50%;
    background: rgba(34,48,58,.16); border: 2px solid rgba(34,48,58,.35); opacity: ${phone ? 1 : 0}; transform: scale(${phone ? 0 : .4}); }
  #demo-cursor.click .ring { animation: demo-ring 480ms ease-out; }
  @keyframes demo-ring { 0% { opacity: .9; transform: scale(.5); } 100% { opacity: 0; transform: scale(1.5); } }
`});
await page.getByRole("button", { name: "Dismiss" }).click().catch(() => {});
await page.evaluate(() => {
  const c = document.createElement("div");
  c.id = "demo-cursor";
  c.innerHTML = '<span class="ring"></span><svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13.2 19.3 L10.3 13 L16.5 13 Z" fill="#1f2a37" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  document.body.appendChild(c);
});
const hide = () => page.evaluate(() => {
  document.querySelectorAll("nextjs-portal").forEach((el) => el.remove());
  for (const el of document.querySelectorAll("button, a, span, p")) {
    const t = (el.textContent || "").trim();
    if (/^Upgrade$|Buy once for|Sign in to save/.test(t)) (el.closest("button,a") || el).style.visibility = "hidden";
  }
}).catch(() => {});
const hideTimer = setInterval(hide, 150);

const cdp = await ctx.newCDPSession(page);
const stamps = [];
cdp.on("Page.screencastFrame", async ({ data, metadata, sessionId }) => {
  const f = join(FR, `${String(stamps.length).padStart(5, "0")}.jpg`);
  fs.writeFileSync(f, Buffer.from(data, "base64"));
  stamps.push([f, metadata.timestamp]);
  await cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});
const pause = (ms) => page.waitForTimeout(ms);
const steps = [];
const mark = (name, box) => steps.push({ name, at: Date.now() / 1000, box: box && { x: box.x / W, y: box.y / H, w: box.width / W, h: box.height / H } });
async function pointAt(locator) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  const b = await locator.boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.evaluate(([x, y]) => { document.getElementById("demo-cursor").style.transform = `translate(${x}px, ${y}px)`; }, [x, y]);
  await pause(600);
  await page.mouse.move(x, y);
  return { x, y, b };
}
async function click(name, locator, after = 900) {
  const { b } = await pointAt(locator);
  mark(name, b);
  await page.evaluate(() => { const c = document.getElementById("demo-cursor"); c.classList.remove("click"); void c.offsetWidth; c.classList.add("click"); });
  await (phone ? locator.tap() : locator.click());
  await pause(after);
}

await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, everyNthFrame: 1 });
mark("start");
await pause(1000);
if (!phone) {
  // A theme restyles the cover and every page. Classic: the most-picked
  // paid theme (PostHog, 2026-12); the free ones are picked because they're free.
  await click("theme", page.locator('[aria-label="Classic"]'), 1600);
  // One recipe's layout: stacked, photo on top.
  await click("recipe", page.locator("aside button, nav button, [class*=rail] button").filter({ hasText: "Chicken Tzatziki" }).first(), 900);
  await click("customize", page.getByRole("button", { name: "Customize" }), 700);
  await click("layout", page.locator("label", { hasText: /^Stacked$/ }).first(), 1500);
  // A new chapter, and a recipe moved into it.
  await click("organize", page.getByRole("button", { name: /Organize/ }), 900);
  await click("add-chapter", page.getByRole("button", { name: "Add chapter" }), 400);
  await page.keyboard.type("Holidays", { delay: 70 });
  await page.keyboard.press("Enter");
  await pause(400);
  await page.mouse.click(W - 40, H - 20);
  await pause(300);
  const bread = page.getByText(/^Pumpkin Bread$/).filter({ visible: true }).first();
  const target = page.getByText(/Drag a recipe here/).first();
  const from = await pointAt(bread);
  mark("drag", from.b);
  await page.mouse.down();
  const tb = await target.boundingBox();
  const to = { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 };
  for (let i = 1; i <= 22; i++) {
    const x = from.x + ((to.x - from.x) * i) / 22, y = from.y + ((to.y - from.y) * i) / 22;
    await page.mouse.move(x, y);
    await page.evaluate(([x, y]) => { const c = document.getElementById("demo-cursor"); c.style.transition = "none"; c.style.transform = `translate(${x}px, ${y}px)`; }, [x, y]);
    await pause(32);
  }
  await pause(250);
  await page.mouse.up();
  mark("drop", tb);
  await page.evaluate(() => { document.getElementById("demo-cursor").style.transition = ""; });
  await pause(1000);
  // Back to the pages, open on the moved recipe.
  await click("back", page.getByRole("button", { name: "Back to pages" }), 900);
  // A click on the empty desk clears the selection, so the spread ends clean.
  const desk = { x: W * 0.47, y: H * 0.88 };
  await page.evaluate(([x, y]) => { document.getElementById("demo-cursor").style.transform = `translate(${x}px, ${y}px)`; }, [desk.x, desk.y]);
  await pause(600);
  mark("deselect", { x: desk.x - 10, y: desk.y - 10, width: 20, height: 20 });
  await page.mouse.click(desk.x, desk.y);
  await pause(600);
} else {
  await click("themes", page.getByRole("button", { name: "Themes" }).first(), 900);
  await click("theme", page.locator('[aria-label="Classic"]').first(), 1500);
  if (await page.getByRole("button", { name: "Close" }).first().isVisible().catch(() => false)) {
    await click("close", page.getByRole("button", { name: "Close" }).first(), 900);
  }
  await click("pages", page.getByRole("button", { name: "Pages" }).filter({ visible: true }).first(), 1000);
  await click("contents", page.getByRole("button", { name: /Add table of contents/ }).first(), 1500);
}
await page.evaluate(() => { document.getElementById("demo-cursor").style.opacity = "0"; });
mark("end");
await pause(2200);
await page.screenshot({ path: join(D, `end-${cut}.png`) });
await cdp.send("Page.stopScreencast");
clearInterval(hideTimer);
await pause(300);
fs.writeFileSync(join(D, `steps-${cut}.json`), JSON.stringify({ W, H, frames: stamps.map(([f, t]) => [f, t]), steps }, null, 1));
console.log(cut, "frames", stamps.length, "seconds", (stamps.at(-1)[1] - stamps[0][1]).toFixed(1), steps.map((s) => s.name).join(" "));
await browser.close();
