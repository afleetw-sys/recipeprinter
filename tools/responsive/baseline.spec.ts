import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, type Page } from "@playwright/test";
import { strToU8, zlibSync } from "fflate";
import { returningUser, signIn } from "../../e2e/account";

/**
 * Records sizes and screenshots for every page and state the responsive audit
 * covers, per device profile (see playwright.config.ts beside this file). It
 * never fails on a size: a state that can't be reached is written down as an
 * error and the run carries on, so a before/after pair always compares.
 */
const LABEL = process.env.RESPONSIVE_LABEL ?? "current";
const OUT = join(__dirname, "out", LABEL);

const recipe = (id: string, title: string) => ({
  id,
  method: "url",
  source: "example.com",
  status: "ready",
  title,
  recipe: {
    title,
    description: "A weeknight favourite that comes together in one pan.",
    ingredients: [
      "2 tbsp olive oil", "1 onion, diced", "3 cloves garlic, minced", "400 g tin chopped tomatoes",
      "1 tsp smoked paprika", "Salt and pepper", "200 g dried pasta", "Fresh basil to serve",
    ].map((raw) => ({ raw })),
    instructions: [
      "Heat the oil in a large pan over medium heat.", "Add the onion and cook until soft, about 8 minutes.",
      "Stir in the garlic and paprika and cook for 1 minute.", "Add the tomatoes, season, and simmer for 15 minutes.",
      "Meanwhile cook the pasta until al dente, then toss with the sauce.", "Serve topped with basil.",
    ].map((text, i) => ({ step: i + 1, text })),
    prepTime: "10 min",
    cookTime: "25 min",
    servings: "4",
  },
});
const items = [recipe("r1", "Tomato and Basil Pasta"), recipe("r2", "Lemon Drizzle Cake"), recipe("r3", "Chicken Noodle Soup")];

/** A /print hand-off link (lib/printHandoff.ts): the deck travels in the fragment. */
function handoff(cookbook: boolean): string {
  const meta = cookbook
    ? { projectId: `rsp-book-${crypto.randomUUID()}`, cookbookMode: true, cookbookWelcomeCompleted: true }
    : { projectId: `rsp-cards-${crypto.randomUUID()}` };
  const bytes = zlibSync(strToU8(JSON.stringify({ v: 1, items, meta, settings: null })), { level: 9 });
  const packed = Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `/print?handoff=1#rp=${packed}`;
}

/** Everything sized on screen, read in the page. */
function measure() {
  const vis = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
  };
  const inView = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  };
  const px = (v: string) => Math.round(parseFloat(v) * 10) / 10;
  const label = (el: Element) =>
    (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
  const rect = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const dialog = [...document.querySelectorAll('[role="dialog"], .recipe-config-panel.is-mobile-open, .recipe-mobile-sheet.is-open')]
    .filter(vis)
    // A closed sheet stays laid out below the screen; only an open one counts.
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top < innerHeight - 40 && r.bottom > 40;
    })
    .pop();
  const scope: ParentNode = dialog ?? document;
  const controls = [
    ...scope.querySelectorAll(
      "button, a.btn, a[class*='btn'], [role='button'], [role='tab'], [role='radio'], input:not([type=hidden]), select, textarea",
    ),
  ]
    .filter(vis)
    .filter(inView)
    .slice(0, 80)
    .map((el) => ({
      label: label(el),
      cls: (el.getAttribute("class") || "").split(/\s+/).filter((c) => /btn|icon|close|toggle|tool|tab|option|chip/.test(c)).slice(0, 3).join(" "),
      fs: px(getComputedStyle(el).fontSize),
      ...rect(el),
    }));
  const headings = [...scope.querySelectorAll("h1, h2, h3")]
    .filter(vis)
    .filter(inView)
    .slice(0, 12)
    .map((h) => ({ tag: h.tagName, text: label(h), fs: px(getComputedStyle(h).fontSize), ...rect(h) }));
  const text: Record<string, number> = {};
  [...scope.querySelectorAll("p, li, label, span, dd, dt")]
    .filter((el) => el.children.length === 0 && (el.textContent ?? "").trim().length > 20)
    .filter(vis)
    .filter(inView)
    .forEach((el) => {
      const f = String(px(getComputedStyle(el).fontSize));
      text[f] = (text[f] ?? 0) + 1;
    });
  const bars = [...document.querySelectorAll("body *")]
    .filter((el) => {
      const p = getComputedStyle(el).position;
      return (p === "fixed" || p === "sticky") && vis(el) && el.getBoundingClientRect().height < innerHeight * 0.9;
    })
    .map((el) => ({ cls: ((el.getAttribute("class") || el.tagName).split(" ")[0] ?? "").slice(0, 40), ...rect(el) }))
    .slice(0, 12);
  let panel = null;
  if (dialog) {
    const p = (dialog.querySelector(".panel, [class*='__panel'], [class*='-panel']") as Element | null) ?? dialog;
    const s = getComputedStyle(p);
    panel = { cls: (p.getAttribute("class") || "").slice(0, 80), pad: s.padding, scrollH: p.scrollHeight, ...rect(p) };
  }
  return {
    vw: innerWidth,
    vh: innerHeight,
    coarse: matchMedia("(pointer: coarse)").matches,
    deckMobile: matchMedia(
      "(max-width: 820px) and (pointer: fine), (max-width: 820px) and (pointer: none), (pointer: coarse) and (max-width: 819.98px), (pointer: coarse) and (max-device-width: 999px), (pointer: coarse) and (max-device-height: 999px)",
    ).matches,
    docH: document.documentElement.scrollHeight,
    panel,
    bars,
    headings,
    controls,
    text,
  };
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
}

async function record(page: Page, project: string, state: string, run: () => Promise<void>) {
  const dir = join(OUT, project);
  mkdirSync(dir, { recursive: true });
  try {
    await run();
    await settle(page);
    const data = await page.evaluate(measure);
    writeFileSync(join(dir, `${state}.json`), JSON.stringify(data, null, 1));
    await page.screenshot({ path: join(dir, `${state}.png`) });
  } catch (error) {
    writeFileSync(join(dir, `${state}.json`), JSON.stringify({ error: String(error).slice(0, 400) }));
  }
}

/** The first visible element among candidates, in order. */
async function clickFirst(page: Page, names: (string | RegExp)[]) {
  for (const name of names) {
    const target = page.getByRole("button", { name }).filter({ visible: true }).first();
    if (await target.count()) {
      await target.click();
      return;
    }
  }
  throw new Error(`none of ${names.join(", ")} visible`);
}

/** A navigation, retried once if the app's own redirect or a reload cut it short. */
async function go(page: Page, path: string) {
  try {
    await page.goto(path, { waitUntil: "domcontentloaded" });
  } catch {
    await page.waitForTimeout(1500);
    await page.goto(path, { waitUntil: "domcontentloaded" });
  }
}

async function openPrint(page: Page, cookbook: boolean) {
  await go(page, "/");
  await go(page, handoff(cookbook));
  await page.locator(".recipe-card").filter({ visible: true }).first().waitFor({ timeout: 60_000 });
}

test("signed out", async ({ page }, info) => {
  const p = info.project.name;
  for (const [state, path] of [["home", "/"], ["pricing", "/pricing"], ["projects", "/projects"], ["account", "/account"]] as const) {
    await record(page, p, `out-${state}`, async () => {
      await go(page, path);
    });
  }
  await record(page, p, "out-home-upgrade", async () => {
    await go(page, "/");
    await settle(page);
    await clickFirst(page, ["Upgrade to Pro", /Upgrade/]);
  });
  await record(page, p, "out-print-cards", () => openPrint(page, false));
  await record(page, p, "out-print-cards-add", async () => {
    await clickFirst(page, ["Add recipe", "Add more", "Add recipes"]);
  });
  await record(page, p, "out-print-cards-themes", async () => {
    await openPrint(page, false);
    await settle(page);
    await clickFirst(page, ["Themes"]);
  });
  await record(page, p, "out-print-book", () => openPrint(page, true));
  await record(page, p, "out-print-book-buy", async () => {
    await clickFirst(page, [/Buy & download/, /Buy now/]);
  });
});

test("signed in", async ({ page, request }, info) => {
  const p = info.project.name;
  const { email } = await returningUser(request);
  await signIn(page, email);
  await record(page, p, "in-print-cards", () => openPrint(page, false));
  await record(page, p, "in-print-book", () => openPrint(page, true));
  // Signed in, the cookbook's buy step is the plan cards (one book, or Studio).
  await record(page, p, "in-print-book-buy", async () => {
    await clickFirst(page, [/Buy & download/, /Buy now/]);
    await page.locator(".plan-choice, .plan-choice__card").first().waitFor({ timeout: 15_000 }).catch(() => {});
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(4000); // autosave
  await record(page, p, "in-projects", async () => {
    await go(page, "/projects");
  });
  await record(page, p, "in-account", async () => {
    await go(page, "/account");
  });
  await record(page, p, "in-account-menu", async () => {
    await go(page, "/");
    await settle(page);
    await page.getByRole("button", { name: "Open account menu" }).first().click();
  });
});
