import { devices } from "@playwright/test";
import { strToU8, zlibSync } from "fflate";
import { expect, test } from "./guarded";

/**
 * On a phone the print page's toast puts its X at the right edge, without an
 * outline, with a 44px tap area.
 *
 * The bug: on a phone the toast spans the screen, but the message didn't fill
 * the row, so the X sat straight after the words, mid-toast. It also drew a
 * bordered 26px box, and a finger slightly off it missed.
 */
// The phone's size and touch, in whichever browser the project runs.
const { defaultBrowserType: _browser, ...phone } = devices["iPhone SE (3rd gen)"];
test.use(phone);

const SOLO_CARDS_KEY = "recipeprinter:solo-cards:v1";

function handoff(): string {
  const items = [
    {
      id: "t1",
      method: "url",
      source: "example.com",
      status: "ready",
      title: "Tomato Pasta",
      recipe: {
        title: "Tomato Pasta",
        ingredients: [{ raw: "2 tbsp olive oil" }],
        instructions: [{ step: 1, text: "Heat the oil." }],
      },
    },
  ];
  const bytes = zlibSync(strToU8(JSON.stringify({ v: 1, items, meta: { projectId: "toast-cards" }, settings: null })), { level: 9 });
  return `/print?handoff=1#rp=${Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

test("the phone toast's X is at the right edge, unoutlined, with a 44px tap area", async ({ page }) => {
  // Any page of the site, for its sessionStorage; /terms never redirects.
  await page.goto("/terms");
  await page.waitForLoadState("networkidle").catch(() => {});
  // Arriving from "print this one on its own" says the job is still saved.
  await page.evaluate((key) => sessionStorage.setItem(key, JSON.stringify({ at: Date.now() })), SOLO_CARDS_KEY);
  await page.goto(handoff());

  const toast = page.locator(".recipe-toast");
  const dismiss = toast.getByRole("button", { name: "Dismiss" });
  await expect(dismiss).toBeVisible();

  // Right-aligned whatever the message's length: the long one fills the row
  // anyway, a short one ("Moved") is where it showed.
  for (const message of [null, "Moved"]) {
    if (message) await toast.locator("span").first().evaluate((el, text) => (el.textContent = text), message);
    const box = await toast.boundingBox();
    const x = await dismiss.boundingBox();
    expect(box && x).toBeTruthy();
    // No more than the toast's padding between the X and its edge.
    expect(box!.x + box!.width - (x!.x + x!.width), `X at the right edge (${message ?? "long message"})`).toBeLessThanOrEqual(16);
  }

  const style = await dismiss.evaluate((el) => {
    const s = getComputedStyle(el);
    return { border: s.borderTopWidth, outline: s.outlineStyle };
  });
  expect(style, "no outline around the X").toEqual({ border: "0px", outline: "none" });

  // A tap 21px from the X's centre, each way, still lands on it.
  const misses = await dismiss.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    return [[cx - 21, cy], [cx + 21, cy], [cx, cy - 21], [cx, cy + 21]].filter(([px, py]) => {
      const hit = document.elementFromPoint(px, py);
      return !(hit === el || (hit && el.contains(hit)));
    });
  });
  expect(misses, "44px tap area").toEqual([]);
});
