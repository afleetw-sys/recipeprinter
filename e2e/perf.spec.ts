import { appendFileSync } from "node:fs";
import type { CDPSession, Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { closeCookbookWalkthrough } from "./workspace";

/**
 * How /print performs for a cook with a large cookbook, measured the same way
 * on any commit, so an architecture change can be compared with production
 * (docs/engineering-roadmap.md, "Performance: production vs refactor").
 *
 * Measurement only: never part of the every-push run (E2E_PERF=1 turns it
 * on), never a pass/fail threshold. Runs against the e2e server, whose real
 * services are blanked, on a book opened straight from session storage:
 * nothing imported, billed or sent anywhere.
 *
 * Each scenario reports:
 * - interaction latency: the browser's own Event Timing duration (input to
 *   the next paint), the measure behind INP;
 * - React work: commits, and components that actually rendered (a stub of
 *   React DevTools' hook; flags say which fibers did work this commit);
 * - main-thread cost: long tasks, script, style recalcs and layouts (CDP
 *   Performance metrics);
 * - memory: JS heap after a forced GC, and DOM nodes.
 *
 * PERF_OUT names a JSON-lines file each run appends to; PERF_LABEL tags the
 * build; PERF_CPU lists CPU throttles (default "1,4"; 4 is roughly a mid-range
 * phone or an older laptop); PERF_RUNS fresh pages per throttle (default 3).
 * Summarize with scripts/perf-compare.mjs.
 */
test.skip(!process.env.E2E_PERF, "measurement only: E2E_PERF=1");
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "CDP metrics are Chromium's");
test.describe.configure({ timeout: 600_000 });

const RECIPES = Number(process.env.PERF_RECIPES ?? 120);
const CHAPTERS = 8;

function book() {
  const items = Array.from({ length: RECIPES }, (_, i) => {
    const title = `Recipe ${String(i + 1).padStart(3, "0")} ${["Lemon Chicken", "Banana Bread", "Tomato Soup", "Apple Pie", "Beef Stew"][i % 5]}`;
    const recipe = {
      title,
      note: "Family favourite. Double the sauce if serving a crowd, and save a cup of the cooking water.",
      servings: "4",
      ingredients: Array.from({ length: 10 }, (_, k) => ({ raw: `${k + 1} cup ingredient number ${k + 1}, chopped` })),
      instructions: Array.from({ length: 7 }, (_, k) => ({
        step: k + 1,
        text: `Step ${k + 1}: stir everything together over medium heat until it is smooth and just starting to bubble.`,
      })),
      image: i % 3 === 0 ? "/images/tomatoes.svg" : undefined,
    };
    return { id: `r${i + 1}`, method: "manual", source: "test", status: "ready", title, addedAt: i, recipe };
  });
  const per = Math.ceil(RECIPES / CHAPTERS);
  const sections = Array.from({ length: CHAPTERS }, (_, c) => ({
    id: `s${c + 1}`,
    title: `Chapter ${c + 1}`,
    itemIds: items.slice(c * per, (c + 1) * per).map((item) => item.id),
  }));
  return { items, sections };
}

/** Installed before the app: counts React commits and the components each one rendered. */
function instrument() {
  const w = window as unknown as Record<string, unknown>;
  const perf = { commits: 0, rendered: 0, events: [] as number[], longTasks: 0, longTaskMs: 0 };
  w.__perf = perf;
  const COMPONENT = new Set([0, 1, 11, 14, 15]); // function, class, forwardRef, memo, simple memo
  type Fiber = { tag: number; flags: number; alternate: Fiber | null; child: Fiber | null; sibling: Fiber | null };
  const visit = (root: Fiber) => {
    const stack: Fiber[] = [root];
    while (stack.length) {
      const fiber = stack.pop()!;
      // PerformedWork (1): this fiber rendered in this commit. A fresh fiber mounted.
      if (COMPONENT.has(fiber.tag) && (!fiber.alternate || fiber.flags & 1)) perf.rendered++;
      // A subtree React skipped keeps its old children: nothing below rendered.
      const skipped = fiber.alternate && fiber.child === fiber.alternate.child;
      if (fiber.child && !skipped) stack.push(fiber.child);
      if (fiber.sibling && fiber !== root) stack.push(fiber.sibling);
    }
  };
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    isDisabled: false,
    renderers: new Map(),
    inject: () => 1,
    checkDCE: () => {},
    onScheduleFiberRoot: () => {},
    onCommitFiberUnmount: () => {},
    onPostCommitFiberRoot: () => {},
    onCommitFiberRoot: (_id: number, root: { current: Fiber }) => {
      perf.commits++;
      if (root.current.child) visit(root.current.child);
    },
  };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as Array<PerformanceEventTiming & { interactionId?: number }>) {
      if (entry.interactionId) perf.events.push(entry.duration);
    }
  }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      perf.longTasks++;
      perf.longTaskMs += entry.duration;
    }
  }).observe({ type: "longtask", buffered: true });
}

const METRICS = ["ScriptDuration", "TaskDuration", "LayoutCount", "LayoutDuration", "RecalcStyleCount", "RecalcStyleDuration"] as const;

async function metrics(cdp: CDPSession) {
  const { metrics: list } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(list.map((m) => [m.name, m.value])) as Record<string, number>;
}

/** Until the page has been idle twice: what a change set off has finished. */
async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const idle = (n: number) =>
          n === 0 ? resolve() : requestIdleCallback(() => setTimeout(() => idle(n - 1), 50), { timeout: 4000 });
        idle(3);
      }),
  );
}

async function measure(page: Page, cdp: CDPSession, name: string, act: () => Promise<void>) {
  await settle(page);
  await page.evaluate(() => {
    const perf = (window as unknown as { __perf: Record<string, unknown> }).__perf;
    Object.assign(perf, { commits: 0, rendered: 0, events: [], longTasks: 0, longTaskMs: 0 });
  });
  const before = await metrics(cdp);
  const started = Date.now();
  await act();
  await settle(page);
  const wall = Date.now() - started;
  const after = await metrics(cdp);
  const perf = await page.evaluate(() => (window as unknown as { __perf: { commits: number; rendered: number; events: number[]; longTasks: number; longTaskMs: number } }).__perf);
  const events = [...perf.events].sort((a, b) => a - b);
  const result: Record<string, number | string> = {
    scenario: name,
    interactions: events.length,
    worstInteractionMs: events.at(-1) ?? 0,
    medianInteractionMs: events.length ? events[Math.floor(events.length / 2)]! : 0,
    commits: perf.commits,
    componentsRendered: perf.rendered,
    longTasks: perf.longTasks,
    longTaskMs: Math.round(perf.longTaskMs),
    settleWallMs: wall,
  };
  for (const key of METRICS) {
    const delta = (after[key] ?? 0) - (before[key] ?? 0);
    result[key] = key.endsWith("Duration") ? Math.round(delta * 1000) : delta;
  }
  return result;
}

async function memory(page: Page, cdp: CDPSession, name: string) {
  await settle(page);
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
  const m = await metrics(cdp);
  return { scenario: name, heapMB: Math.round((m.JSHeapUsedSize / 1048576) * 10) / 10, domNodes: m.Nodes };
}

const RUNS = Number(process.env.PERF_RUNS ?? 3);
const CPUS = (process.env.PERF_CPU ?? "1,4").split(",").map(Number);

for (const cpu of CPUS) {
  for (let run = 1; run <= RUNS; run++) {
    test(`a large cookbook at ${cpu}x CPU, run ${run}`, async ({ page }) => {
      await largeCookbook(page, cpu, run);
    });
  }
}

/** One fresh page: load, theme, navigate, edit, memory. */
async function largeCookbook(page: Page, cpu: number, run: number) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });

  const { items, sections } = book();
  await page.addInitScript(instrument);
  await page.addInitScript(
    ([queue, chapters]) => {
      if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
      const parsed = JSON.parse(queue) as Array<{ id: string }>;
      sessionStorage.setItem("recipeprinter:queue:v1", queue);
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: parsed.map((item) => item.id) }));
      sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true, sections: JSON.parse(chapters) }));
    },
    [JSON.stringify(items), JSON.stringify(sections)] as const,
  );

  const results: Record<string, number | string>[] = [];

  // Load: from navigation until every recipe is in the rail and the page is idle.
  const loadStart = Date.now();
  await page.goto("/print");
  await closeCookbookWalkthrough(page);
  await expect(page.locator("[data-rail-recipe]")).toHaveCount(RECIPES, { timeout: 120_000 });
  await settle(page);
  const load = await page.evaluate(() => (window as unknown as { __perf: { commits: number; rendered: number; longTasks: number; longTaskMs: number } }).__perf);
  results.push({ scenario: "load", settleWallMs: Date.now() - loadStart, commits: load.commits, componentsRendered: load.rendered, longTasks: load.longTasks, longTaskMs: Math.round(load.longTaskMs) });
  results.push(await memory(page, cdp, "memory after load"));

  // Theme switching: the two themes free on every book, back and forth.
  const themeTile = (name: string) => page.locator('div[role="button"][aria-pressed]').filter({ hasText: new RegExp(`^${name}`) }).first();
  const themeTileByLabel = async (name: string) => {
    const byLabel = page.locator(`div[role="button"][aria-pressed][aria-label^="${name}"]`).first();
    return (await byLabel.count()) ? byLabel : themeTile(name);
  };
  results.push(
    await measure(page, cdp, "theme switch x6", async () => {
      for (let i = 0; i < 6; i++) {
        const tile = await themeTileByLabel(i % 2 === 0 ? "Pantry" : "Document");
        await tile.click();
        await expect(tile).toHaveAttribute("aria-pressed", "true");
        await settle(page);
      }
    }),
  );

  // Navigation: jump to recipes spread through the book from the rail.
  results.push(
    await measure(page, cdp, "rail navigation x8", async () => {
      for (const n of [10, 40, 80, 115, 60, 5, 95, 30].filter((n) => n <= RECIPES)) {
        await page.locator(`[data-rail-recipe="r${n}"]`).first().click();
        await settle(page);
      }
    }),
  );

  // Editing: open an ingredient line and type, as a cook fixing a recipe does.
  results.push(
    await measure(page, cdp, "typing 40 characters in an ingredient", async () => {
      await page.locator('[data-rail-recipe="r60"]').first().click();
      await settle(page);
      // The page the rail went to. The deck draws a window of pages around
      // it, so the first ingredient in the deck is a neighbour's: clicking it
      // scrolls the deck there, which measured that scroll (and, about half
      // the time, an editor that closed under the typing) instead of typing.
      const line = page.locator("#recipe-page-deck .recipe-page-slide.is-active .recipe-card__ingredients li [data-edit-text]").first();
      const field = page.locator("#recipe-page-deck [contenteditable='true']:focus");
      await line.click();
      if ((await field.count()) === 0) await line.click();
      await expect(field).toBeVisible();
      await page.keyboard.press("End");
      await page.keyboard.type(" and a little more salt to finish it off", { delay: 60 });
      await page.keyboard.press("Escape");
    }),
  );

  results.push(await memory(page, cdp, "memory after all"));

  const label = process.env.PERF_LABEL ?? "unlabelled";
  const out = process.env.PERF_OUT;
  if (out) for (const row of results) appendFileSync(out, JSON.stringify({ label, cpu, run, recipes: RECIPES, ...row }) + "\n");
}
