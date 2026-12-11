// Records the homepage Cookbook tab's demo from the real /print designer, on
// the sample book in deck.mjs. Frames come from Chrome's screencast, so they
// are what the app drew; a pointer is drawn where each real click lands.
// Every step's time and target box go to steps.json, which
// compose.mjs reads to frame the recording and zoom in on each action.
//
// It records as a Studio member (account.mjs: an emulator account, never a
// real one), so it shows what a member sees, with nothing locked. Needs a
// local dev server with Studio launched:
//   NEXT_PUBLIC_STUDIO_LIVE=true NEXT_PUBLIC_STUDIO_LAUNCHED_AT=2026-12-01T00:00:00Z npm run dev -- -p 3330
//
//   DEMO_AUTH=9197 DEMO_FIRESTORE=8181 node tools/cookbook-demo/record.mjs [origin]
//
// Never point it at production (analytics). The book arrives by hand-off
// link, and the one recipe imported on camera is answered inside this
// browser (`/api/parse` and its photo are stubbed), so nothing is fetched and
// ScraperAPI is never billed.
//
// Each beat is marked "beat:<id>"; compose.mjs turns those into the title
// times the homepage shows beside the video (lib/cookbookDemo.ts).
import { chromium } from "playwright";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { demoDeck } from "./deck.mjs";
import { studioMember } from "./account.mjs";


const origin = process.argv[2] ?? "http://localhost:3330";
const APP = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const D = join(tmpdir(), "cookbook-demo");
const FR = join(D, "raw");
fs.rmSync(FR, { recursive: true, force: true });
fs.mkdirSync(FR, { recursive: true });

// Without forcing the scale factor, headless Chrome's screencast sends
// CSS-pixel frames whatever the context's deviceScaleFactor, and the
// compositor's zooms blew them up soft.
const browser = await chromium.launch({ args: ["--force-device-scale-factor=2"] });
const ctx = await browser.newContext({ viewport: { width: 1120, height: 700 }, deviceScaleFactor: 2 });
// A returning visitor's designer: the one-time hints (swipe up, sign in to
// save, the gift banner) already seen.
await ctx.addInitScript(() => {
  localStorage.setItem("recipeprinter:deck-swipe-hint:v1", "1");
  localStorage.setItem("rp.signInToSaveHintDismissed", "1");
  localStorage.setItem("rp.giftBanner.dismissed", "1");
});
const page = await ctx.newPage();
const { width: W, height: H } = page.viewportSize();

// Sign in as a Studio member, the way a cook does.
const member = await studioMember();
await page.goto(`${origin}/`);
// The emulators have no mail function to send a code, so the request for one
// is answered here as a password account's would be, and the cook signs in
// with the password.
await page.route("**/recipePrinterEmailCodeSend", (route) => route.fulfill({ status: 200, contentType: "application/json",
  body: JSON.stringify({ result: { status: "sent", hasPassword: true } }) }));
const accountButton = page.getByRole("button", { name: "Open account or sign in" });
await accountButton.waitFor();
await page.waitForTimeout(2500);
await accountButton.click();
await page.getByRole("button", { name: "Continue with email" }).click();
const emailField = page.locator('input[type="email"]').first();
await emailField.fill(member.email);
await emailField.press("Enter");
await page.getByRole("button", { name: "Use my password instead" }).click();
await page.locator('input[type="password"]').fill(member.password);
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.getByRole("button", { name: "Open account menu" }).waitFor({ timeout: 20000 });

// The recipe imported on camera: the chicken bowl, from a social post. The
// parse answers after a beat, as a real one does, so the importing state shows.
const deck = demoDeck(APP, origin, D, { omit: ["d1"] });
const PHOTO = "https://photos.recipe-demo.test/hot-honey-chicken-power-bowl.jpg";
const LINK = "instagram.com/p/C9xQ2mLtR4k";
await page.route("**/api/parse", async (route) => {
  await new Promise((done) => setTimeout(done, 300));
  await route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ success: true, recipes: [{ ...deck.recipes.d1, image: PHOTO, sourceUrl: `https://www.${LINK}/` }] }) });
});
await page.route(PHOTO, (route) => route.fulfill({ status: 200, contentType: "image/jpeg", body: fs.readFileSync(join(D, "chicken-bowl.jpg")) }));
// Signing in can still be settling; a load it aborts is retried once.
await page.waitForTimeout(1500);
await page.goto(deck.url).catch(() => page.waitForTimeout(1500).then(() => page.goto(deck.url)));
await page.waitForTimeout(8000);
// Not the designer: the dev badge.
await page.addStyleTag({ content: `
  nextjs-portal, [data-nextjs-toast] { display: none !important; }
  #demo-cursor { position: fixed; z-index: 2147483647; left: 0; top: 0; pointer-events: none;
    transition: transform 340ms cubic-bezier(.45,0,.2,1); transform: translate(${W * 0.62}px, ${H * 0.72}px); }
  #demo-cursor svg { display: block; filter: drop-shadow(0 1px 2px rgba(0,0,0,.3)); }
  #demo-cursor .ring { position: absolute; left: -14px; top: -14px; width: 28px; height: 28px; border-radius: 50%;
    background: rgba(34,48,58,.16); border: 2px solid rgba(34,48,58,.35); opacity: 0; transform: scale(.4); }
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
  await pause(380);
  await page.mouse.move(x, y);
  return { x, y, b };
}
// Clicked where it is: Playwright's own click scrolls its target into
// view first, and in the settings panel that read as the themes jumping.
async function clickInPlace(name, locator, after = 900) {
  const b = await locator.boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.evaluate(([x, y]) => { document.getElementById("demo-cursor").style.transform = `translate(${x}px, ${y}px)`; }, [x, y]);
  await pause(380);
  await page.mouse.move(x, y);
  mark(name, b);
  await page.evaluate(() => { const c = document.getElementById("demo-cursor"); c.classList.remove("click"); void c.offsetWidth; c.classList.add("click"); });
  await page.mouse.click(x, y);
  await pause(after);
}
async function click(name, locator, after = 900) {
  const { b } = await pointAt(locator);
  mark(name, b);
  await page.evaluate(() => { const c = document.getElementById("demo-cursor"); c.classList.remove("click"); void c.offsetWidth; c.classList.add("click"); });
  await locator.click();
  await pause(after);
}

const beat = (id) => mark(`beat:${id}`);
const rail = page.locator(".recipe-page-rail");
const railItem = (text) => rail.getByText(text).filter({ visible: true }).first();
async function scrollRailTo(text) {
  for (let i = 0; i < 14 && !(await railItem(text).count()); i++) {
    await page.mouse.move(W * 0.09, H * 0.6);
    await page.mouse.wheel(0, /Our Family Cookbook/.test(String(text)) ? -400 : 400);
    await pause(120);
  }
}

{
  // The scene before the camera rolls: the Weeknight Dinners chapter chosen,
  // so the import lands in it.
  // The cover's title at the size the printed book in the homepage photo
  // has, set with the title's own size control (Amelia, 2026-12-11), so the
  // cover the video ends on matches that book when it fades into it.
  await page.locator(".recipe-page-slide.is-active .recipe-card__cover-title").first().click();
  await page.getByRole("button", { name: /Title text size/ }).click();
  await page.getByRole("menuitemradio", { name: /^21\.5/ }).or(page.getByRole("option", { name: /^21\.5/ })).or(page.getByRole("menuitem", { name: /^21\.5/ })).first().click();
  await pause(300);
  await page.keyboard.press("Escape");
  await page.mouse.click(W * 0.5, H * 0.95);
  await pause(300);
  // Bistro set to teal ahead of time, then the book put back on its first
  // theme: on camera, Bistro arrives teal and one colour change makes it
  // the printed book's (Amelia, 2026-12-11: one colour, not two).
  const swatch = (name) => page.getByRole("button", { name, exact: true }).or(page.getByRole("radio", { name, exact: true })).filter({ visible: true }).first();
  const chosen = page.locator('.recipe-template-option[aria-pressed="true"]').first();
  await chosen.waitFor({ timeout: 20000 });
  const first = await chosen.getAttribute("aria-label");
  await page.locator('[aria-label="Bistro"]').first().click();
  await page.getByRole("button", { name: /^Customize/ }).filter({ visible: true }).first().click();
  await swatch("Teal").click();
  await page.getByRole("button", { name: "Back to themes" }).click();
  await pause(400);
  await page.locator(`[aria-label="${first}"]`).first().click();
  await pause(400);
  await page.mouse.move(W * 0.95, H * 0.3);
  await page.mouse.wheel(0, -2000);
  await pause(300);
  await scrollRailTo(/^Weeknight Dinners$/);
  await railItem(/^Weeknight Dinners$/).click();
  await pause(1200);
}
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1, maxWidth: W * 2, maxHeight: H * 2 });
mark("start");
await pause(700);
{
  // Showcase, don't tour (Amelia, 2026-12-11): five beats, one or two
  // clicks each, each with its title on the homepage.
  beat("import");
  await click("add-recipes", page.getByRole("button", { name: /^Add recipes/ }).first(), 350);
  // Pasted, as a cook does with a link they copied.
  const linkField = page.locator("[role=dialog] input").last();
  await click("paste", linkField, 0);
  await linkField.fill(LINK);
  await pause(300);
  await click("add", page.getByRole("button", { name: "Add", exact: true }), 1300);

  beat("chapters");
  await click("organize", page.getByRole("button", { name: /Organize/ }), 500);
  const bread = page.getByText(/^Chocolate Mint Cookies$/).filter({ visible: true }).first();
  const target = page.getByText(/Drag a recipe here/).first();
  const from = await pointAt(bread);
  mark("drag", from.b);
  await page.mouse.down();
  const tb = await target.boundingBox();
  const to = { x: tb.x + tb.width / 2, y: tb.y + tb.height / 2 };
  for (let i = 1; i <= 20; i++) {
    const x = from.x + ((to.x - from.x) * i) / 20, y = from.y + ((to.y - from.y) * i) / 20;
    await page.mouse.move(x, y);
    await page.evaluate(([x, y]) => { const c = document.getElementById("demo-cursor"); c.style.transition = "none"; c.style.transform = `translate(${x}px, ${y}px)`; }, [x, y]);
    await pause(30);
  }
  await pause(200);
  await page.mouse.up();
  mark("drop", tb);
  await page.evaluate(() => { document.getElementById("demo-cursor").style.transition = ""; });
  await pause(400);
  await click("back", page.getByRole("button", { name: "Back to pages" }), 500);

  beat("customize");
  // Customize everything (Amelia, 2026-12-11), on the cover: Bistro, then
  // its own colour, which makes it the book in the homepage photo the video
  // ends on. The cover is the first page in the rail.
  // The import left the rail down at the new recipe: back up to the cover,
  // gently.
  const coverItem = rail.getByText(/^Our Family Cookbook$/).filter({ visible: true }).last();
  await page.evaluate(([x, y]) => { document.getElementById("demo-cursor").style.transform = `translate(${x}px, ${y}px)`; }, [W * 0.1, H * 0.55]);
  await page.mouse.move(W * 0.1, H * 0.55);
  await pause(200);
  for (let i = 0; i < 80; i++) {
    const b = await coverItem.boundingBox().catch(() => null);
    if (b && b.y > H * 0.25) break;
    await page.mouse.wheel(0, -45);
    await pause(16);
  }
  await pause(150);
  await clickInPlace("open-cover", coverItem, 500);
  // Bistro sits below the panel's fold: a gentle scroll, as a hand on a
  // trackpad would, never a jump.
  const bistro = page.locator('[aria-label="Bistro"]').first();
  await page.evaluate(([x, y]) => { document.getElementById("demo-cursor").style.transform = `translate(${x}px, ${y}px)`; }, [W * 0.86, H * 0.6]);
  await page.mouse.move(W * 0.86, H * 0.6);
  await pause(250);
  for (let i = 0; i < 60; i++) {
    const b = await bistro.boundingBox();
    if (b && b.y + b.height < H * 0.9) break;
    await page.mouse.wheel(0, 30);
    await pause(16);
  }
  await pause(150);
  await clickInPlace("theme", bistro, 900);
  await clickInPlace("customize-open", page.getByRole("button", { name: /^Customize/ }).filter({ visible: true }).first(), 600);
  const swatch = (name) => page.getByRole("button", { name, exact: true }).or(page.getByRole("radio", { name, exact: true })).filter({ visible: true }).first();
  await clickInPlace("accent", swatch("Default"), 1000);

  beat("ready");
  // The finished book (Amelia, 2026-12-11: end on the spread, not on a page
  // being edited). The designer always marks one spread as the current one,
  // so what wouldn't print fades out here: the outline, the page toolbar,
  // the photo's reposition hint and zoom (no-print in the app), the deck
  // zoom and the pointer. The pages themselves are untouched.
  await page.mouse.move(W - 4, H * 0.5);
  const spread = await page.evaluate(() => {
    const active = document.querySelector(".recipe-page-slide.is-active");
    const style = document.createElement("style");
    style.textContent = `.recipe-page-toolbar, .recipe-deck-zoom, #demo-cursor, .recipe-page-slide.is-active .no-print { transition: opacity 450ms ease !important; opacity: 0 !important; }`;
    document.head.appendChild(style);
    // The frame round the pages, never anything printed on them (a list's
    // bullets are pseudo-elements too).
    const onPage = (el) => el.closest(".recipe-card, .recipe-image-spread, [class*='recipe-card__'], [class*='recipe-image-spread__']");
    for (const el of [active, ...active.querySelectorAll("*")].filter((el) => !onPage(el))) {
      for (const pseudo of [null, "::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo);
        const outlined = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
        if (pseudo) {
          if (cs.content !== "none" && (outlined || cs.borderStyle !== "none")) el.classList.add("demo-no-ring");
        } else if (outlined) {
          el.style.transition = "outline-color 450ms ease";
          el.style.outlineColor = "transparent";
        }
      }
    }
    style.textContent += `.demo-no-ring::before, .demo-no-ring::after { transition: opacity 450ms ease; opacity: 0 !important; }`;
    const r = active.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  mark("spread", spread);
  await pause(700);
}
await page.evaluate(() => { document.getElementById("demo-cursor").style.opacity = "0"; });
mark("end");
await pause(1000);
await page.screenshot({ path: join(D, "end.png") });
await cdp.send("Page.stopScreencast");
clearInterval(hideTimer);
await pause(300);
fs.writeFileSync(join(D, "steps.json"), JSON.stringify({ W, H, frames: stamps.map(([f, t]) => [f, t]), steps }, null, 1));
console.log("frames", stamps.length, "seconds", (stamps.at(-1)[1] - stamps[0][1]).toFixed(1), steps.map((s) => s.name).join(" "));
await browser.close();
