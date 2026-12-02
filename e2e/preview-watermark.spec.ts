import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";

/**
 * A book printed before it's unlocked carries two marks (`.rp-print-locked`
 * in app/print/print.css): PREVIEW across the page, and a line saying where
 * to unlock it. That line used to sit 0.18in up from the bottom, on the same
 * line as a cookbook page's chapter name and page number: it read as part of
 * the footer (a customer's Ctrl+P, 2026-12-02), and a long chapter name ran
 * into it. On every theme, cookbook pages and cards, the unlock line must
 * print clear of the page's footer: the chapter name, the page number and a
 * card's own footer.
 *
 * The harness pages (`/print/harness?reveal=1`) are the real faces with the
 * real print CSS. The chapter name and page number are added here as
 * ScaledPage draws them, since the harness has no book around its pages.
 */

test.skip(({ browserName }) => browserName !== "chromium", "print media CSS is the same rule in every engine");

async function collisions(page: Page, book: boolean) {
  await page.goto(`/print/harness?reveal=1${book ? "&book=1" : ""}`);
  await page.locator("[data-reveal-specimens-ready]").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate((withFooter) => {
    document.body.classList.add("rp-print-locked");
    for (const sheet of Array.from(document.querySelectorAll('[data-variant="plain"] .recipe-card-page'))) {
      if (!withFooter) continue;
      const runhead = document.createElement("div");
      runhead.className = "recipe-book-runhead";
      // A long chapter name: the running head runs up to 4.5in, past the
      // middle of the page.
      runhead.textContent = "Grandma Ruth's Favorite Holiday Desserts";
      const folio = document.createElement("div");
      folio.className = "recipe-book-folio";
      folio.textContent = "12";
      sheet.append(runhead, folio);
    }
  }, book);
  await page.emulateMedia({ media: "print" });
  return page.evaluate(() => {
    const canvas = document.createElement("canvas").getContext("2d")!;
    type Box = { left: number; top: number; right: number; bottom: number };
    const overlaps = (a: Box, b: Box) =>
      a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

    /** Where the unlock line's text is drawn: whichever of the page's two
        marks says "Unlock", its text centred in its box, then turned by its
        transform about its origin. */
    const unlockText = (sheet: HTMLElement): Box | null => {
      for (const which of ["::before", "::after"] as const) {
        const style = getComputedStyle(sheet, which);
        if (!style.content.includes("Unlock")) continue;
        const text = style.content.replace(/^"|"$/g, "").split("\\A").find((line) => line.includes("Unlock"))!;
        canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        canvas.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
        const width = canvas.measureText(text.trim()).width;
        const height = parseFloat(style.fontSize) * 1.25;
        const page = sheet.getBoundingClientRect();
        const left = page.left + parseFloat(style.left);
        const top = page.top + parseFloat(style.top);
        const boxW = parseFloat(style.width);
        const boxH = parseFloat(style.height);
        const cx = boxW / 2;
        const cy = boxH / 2;
        const corners = [
          [cx - width / 2, cy - height / 2],
          [cx + width / 2, cy - height / 2],
          [cx - width / 2, cy + height / 2],
          [cx + width / 2, cy + height / 2],
        ];
        const [ox, oy] = style.transformOrigin.split(" ").map(parseFloat);
        const m = style.transform === "none" ? new DOMMatrix() : new DOMMatrix(style.transform);
        const placed = corners.map(([x, y]) => {
          const p = m.transformPoint(new DOMPoint(x - ox, y - oy));
          return [left + ox + p.x, top + oy + p.y];
        });
        return {
          left: Math.min(...placed.map((p) => p[0])),
          right: Math.max(...placed.map((p) => p[0])),
          top: Math.min(...placed.map((p) => p[1])),
          bottom: Math.max(...placed.map((p) => p[1])),
        };
      }
      return null;
    };

    const out: string[] = [];
    let checked = 0;
    for (const pair of Array.from(document.querySelectorAll<HTMLElement>("[data-reveal-pair]"))) {
      const sheet = pair.querySelector<HTMLElement>('[data-variant="plain"] .recipe-card-page')!;
      const note = unlockText(sheet);
      if (!note) {
        out.push(`${pair.dataset.revealPair}: no unlock line`);
        continue;
      }
      checked += 1;
      const footer = Array.from(
        sheet.querySelectorAll<HTMLElement>(".recipe-book-runhead, .recipe-book-folio, .recipe-card__footer *"),
      ).filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.textContent?.trim());
      for (const el of footer) {
        if (overlaps(note, el.getBoundingClientRect())) {
          out.push(`${pair.dataset.revealPair}: on "${el.textContent!.trim()}"`);
        }
      }
    }
    return { checked, out };
  });
}

for (const book of [true, false]) {
  test(`a locked ${book ? "cookbook page" : "card"} prints its unlock line clear of the footer, on every theme`, async ({ page }) => {
    test.setTimeout(120_000);
    const { checked, out } = await collisions(page, book);
    expect(checked, "pages checked").toBeGreaterThan(30);
    expect(out).toEqual([]);
  });
}
