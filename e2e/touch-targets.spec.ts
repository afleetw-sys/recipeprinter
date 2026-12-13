import { devices, type Browser, type Page } from "@playwright/test";
import { strToU8, zlibSync } from "fflate";
import { expect, test } from "./guarded";

/**
 * Every control on a touch screen can be tapped anywhere within 44px of its
 * centre, and that tap lands on it rather than on its neighbour.
 *
 * The bug: buttons on phones were 34px tall, header icons 38px, the page
 * toolbar's 28px, so a finger slightly off the glyph missed, or hit the next
 * control. Tap size now follows the pointer (lib/breakpoints.ts `touch`), so
 * the 13-inch iPad on the desktop layout is held to it too.
 *
 * A tap is checked at four points 21px from the centre (inside a 44px square),
 * with `elementFromPoint`. Too small a tap area fails as a miss; tap areas that
 * overlap fail as a hit on the neighbour, which is what makes the rule safe to
 * apply to tight rows.
 */
const CONTROLS = [
  ".btn",
  ".btn-ghost",
  ".icon-button",
  ".icon-close-btn",
  ".btn-toggle__option",
  ".recipe-page-toolbar__btn",
  ".recipe-page-toolbar__photo",
  ".recipe-mobile-toolbar__btn",
  "[role='switch']",
].join(", ");

const recipe = (id: string, title: string) => ({
  id,
  method: "url",
  source: "example.com",
  status: "ready",
  title,
  recipe: {
    title,
    ingredients: ["2 tbsp olive oil", "1 onion, diced"].map((raw) => ({ raw })),
    instructions: ["Heat the oil.", "Cook the onion until soft."].map((text, i) => ({ step: i + 1, text })),
  },
});

function handoff(cookbook: boolean): string {
  const items = [recipe("t1", "Tomato Pasta"), recipe("t2", "Lemon Cake")];
  const meta = cookbook ? { projectId: "touch-book", cookbookMode: true, cookbookWelcomeCompleted: true } : { projectId: "touch-cards" };
  const bytes = zlibSync(strToU8(JSON.stringify({ v: 1, items, meta, settings: null })), { level: 9 });
  return `/print?handoff=1#rp=${Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Controls whose 44px tap square misses them or lands on something else. */
async function misses(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const reach = 21;
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      if (el.closest("[aria-hidden='true'], [inert]") || (el as HTMLButtonElement).disabled) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (cx < reach || cy < reach || cx > innerWidth - reach || cy > innerHeight - reach) continue;
      const atCentre = document.elementFromPoint(cx, cy);
      // Covered by something else (a sheet, a scrim): not tappable now.
      if (!atCentre || !(atCentre === el || el.contains(atCentre))) continue;
      for (const [x, y] of [[cx - reach, cy], [cx + reach, cy], [cx, cy - reach], [cx, cy + reach]]) {
        const hit = document.elementFromPoint(x, y);
        if (hit === el || (hit && el.contains(hit))) continue;
        const name = (el.getAttribute("aria-label") || el.textContent || el.className).trim().replace(/\s+/g, " ").slice(0, 30);
        const other = hit?.closest(selector);
        out.push(`${name} (${Math.round(r.width)}x${Math.round(r.height)}) ${other ? "overlaps a neighbour" : "is too small"}`);
        break;
      }
    }
    return out;
  }, CONTROLS);
}

async function check(browser: Browser, device: string, context: Parameters<Browser["newContext"]>[0]) {
  const found: string[] = [];
  const ctx = await browser.newContext({ ...context, baseURL: test.info().project.use.baseURL });
  const page = await ctx.newPage();
  const pages: [string, string][] = [
    ["home", "/"],
    ["account", "/account"],
    ["print cards", handoff(false)],
    ["print cookbook", handoff(true)],
  ];
  for (const [name, path] of pages) {
    await page.goto("/");
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(800);
    for (const miss of await misses(page)) found.push(`${device} ${name}: ${miss}`);
  }
  await ctx.close();
  return found;
}

test("every control has a 44px tap area that doesn't overlap its neighbours", async ({ browser }) => {
  test.setTimeout(180_000);
  const found = [
    ...(await check(browser, "phone", devices["iPhone SE (3rd gen)"])),
    ...(await check(browser, "11-inch iPad", devices["iPad Pro 11"])),
    ...(await check(browser, "13-inch iPad", {
      ...devices["iPad Pro 11"],
      viewport: { width: 1024, height: 1366 },
      screen: { width: 1024, height: 1366 },
    })),
  ];
  expect(found).toEqual([]);
});
