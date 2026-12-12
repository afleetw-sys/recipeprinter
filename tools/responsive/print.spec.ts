import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type Page } from "@playwright/test";
import { handoff } from "./fixture";

/**
 * Print is untouched: what this records must be identical between production
 * and a responsive change. Run by tools/responsive/print-untouched.sh, which
 * renders both and compares them (print-compare.mjs).
 *
 * For each deck (full-page cards, 4x6 cards, a cookbook) under print media:
 * every printed card's box, the number of cards and pages, the PDF's page
 * count and page sizes, and a full-page screenshot. On a desktop and on a
 * touch phone (Pixel 7, Chromium so it can make a PDF): app layout differs
 * between the two, and none of it may reach paper.
 */
const OUT = join(__dirname, "out", process.env.RESPONSIVE_LABEL ?? "current", "print");

const DECKS = [
  ["cards-letter", () => handoff(false, { cardSize: "letter" })],
  ["cards-4x6", () => handoff(false, { cardSize: "card-6x4" })],
  ["cookbook", () => handoff(true)],
] as const;

async function printed(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10);
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    const cards = [...document.querySelectorAll(".recipe-card")].filter(visible);
    return {
      cards: cards.map((el) => ({ cls: el.className.toString().split(/\s+/).filter((c) => !c.startsWith("is-")).sort().join(" "), box: box(el) })),
      docHeight: document.documentElement.scrollHeight,
    };
  });
}

/** Page count and each page's MediaBox, read from the PDF's own objects. */
function pdfPages(pdf: Buffer) {
  const text = pdf.toString("latin1");
  const boxes = [...text.matchAll(/\/Type\s*\/Page\b[^s][\s\S]*?\/MediaBox\s*\[([^\]]+)\]/g)].map((m) => m[1].trim().split(/\s+/).map(Number));
  return { pages: boxes.length, mediaBoxes: boxes };
}

test("print output", async ({ page, browserName }, info) => {
  test.setTimeout(240_000);
  const dir = join(OUT, info.project.name);
  mkdirSync(dir, { recursive: true });
  for (const [name, link] of DECKS) {
    await page.emulateMedia({ media: "screen" });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.goto(link(), { waitUntil: "domcontentloaded" });
    await page.locator(".recipe-card").filter({ visible: true }).first().waitFor({ timeout: 60_000 });
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    await page.emulateMedia({ media: "print" });
    await page.waitForTimeout(300);
    const record: Record<string, unknown> = { deck: name, viewport: page.viewportSize(), ...(await printed(page)) };
    await page.screenshot({ path: join(dir, `${name}.png`), fullPage: true });
    if (browserName === "chromium") {
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      writeFileSync(join(dir, `${name}.pdf`), pdf);
      record.pdf = pdfPages(pdf);
    }
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(record, null, 1));
  }
});
