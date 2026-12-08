import { execSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { loadavg } from "node:os";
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
 * phone or an older laptop); PERF_RUNS fresh pages per throttle (default 3);
 * PERF_SIZES lists book sizes in recipes (default "120"); PERF_STORAGE=1 also
 * counts bytes written to session and local storage per scenario (it wraps
 * setItem, so leave it off when comparing timings). Every row records how busy
 * the machine was before and after its page (`contention`), so pages
 * measured while another session was building can be set aside.
 * Summarize with scripts/perf-compare.mjs.
 *
 * Also per scenario, for the three components with the widest props (the
 * deck, the rail, the settings panel): how often each rendered, and how many
 * of those renders had no prop change at all (the parent re-rendered and took
 * them along). They're found by props only they have, because a production
 * build renames functions.
 */
test.skip(!process.env.E2E_PERF, "measurement only: E2E_PERF=1");
test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "CDP metrics are Chromium's");
test.describe.configure({ timeout: 600_000 });

const SIZES = (process.env.PERF_SIZES ?? process.env.PERF_RECIPES ?? "120").split(",").map(Number);
const CHAPTERS = 8;

function book(RECIPES: number) {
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
function instrument(countStorage: boolean) {
  const w = window as unknown as Record<string, unknown>;
  const perf = { storageBytes: 0, storageWrites: 0, commits: 0, rendered: 0, events: [] as number[], longTasks: 0, longTaskMs: 0, watch: {} as Record<string, { renders: number; unchanged: number; callbacksOnly: number; changed: Record<string, number> }> };
  w.__perf = perf;
  // Bytes the page writes to session and local storage (two bytes a character,
  // as browsers count them against the ~5 MB quota).
  // Only when asked (PERF_STORAGE=1): wrapping setItem costs a little on every write.
  if (countStorage) {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      perf.storageWrites++;
      perf.storageBytes += (key.length + String(value).length) * 2;
      return setItem.call(this, key, value);
    };
  }
  // Props only each of these components takes (PrintDeck, PageRail, PrintConfigPanel).
  const WATCH: Array<[string, string[]]> = [
    ["deck", ["singleRecipePrintView", "previewMeasuring", "showCutLines"]], // showCutLines: DeckPane takes the other two as well
    ["rail", ["bookCapReached", "hasRecipes"]],
    ["panel", ["configPanelRef", "setCardSize"]],
  ];
  const watchName = (props: unknown) => {
    if (!props || typeof props !== "object") return null;
    for (const [name, keys] of WATCH) if (keys.every((key) => key in (props as object))) return name;
    return null;
  };
  type Watched = { memoizedProps: Record<string, unknown> | null };
  const COMPONENT = new Set([0, 1, 11, 14, 15]); // function, class, forwardRef, memo, simple memo
  type Fiber = Watched & { tag: number; flags: number; alternate: Fiber | null; child: Fiber | null; sibling: Fiber | null };
  const visit = (root: Fiber) => {
    const stack: Fiber[] = [root];
    while (stack.length) {
      const fiber = stack.pop()!;
      // PerformedWork (1): this fiber rendered in this commit. A fresh fiber mounted.
      if (COMPONENT.has(fiber.tag) && (!fiber.alternate || fiber.flags & 1)) {
        perf.rendered++;
        const name = watchName(fiber.memoizedProps);
        if (name) {
          const entry = (perf.watch[name] ??= { renders: 0, unchanged: 0, callbacksOnly: 0, changed: {} });
          entry.renders++;
          const before = fiber.alternate?.memoizedProps;
          if (before) {
            const changed = Object.keys(fiber.memoizedProps!).filter((key) => !Object.is(before[key], fiber.memoizedProps![key]));
            if (changed.length === 0) entry.unchanged++;
            // Only new functions or elements (rebuilt by the parent each
            // render), no data: a render a stable parent would have spared.
            const rebuilt = (value: unknown) =>
              typeof value === "function" || (!!value && typeof value === "object" && "$$typeof" in (value as object));
            if (changed.length > 0 && changed.every((key) => rebuilt(fiber.memoizedProps![key]))) entry.callbacksOnly++;
            for (const key of changed) entry.changed[key] = (entry.changed[key] ?? 0) + 1;
          }
        }
      }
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
          // A frame first: after some changes (a text-size step down) Chrome hands out no
        // idle period until it draws one, so the wait ran to its timeouts on a quiet page.
        n === 0 ? resolve() : requestAnimationFrame(() => requestIdleCallback(() => setTimeout(() => idle(n - 1), 50), { timeout: 4000 }));
        idle(3);
      }),
  );
}

async function measure(page: Page, cdp: CDPSession, name: string, act: () => Promise<void>) {
  await settle(page);
  await page.evaluate(() => {
    const perf = (window as unknown as { __perf: Record<string, unknown> }).__perf;
    Object.assign(perf, { storageBytes: 0, storageWrites: 0, commits: 0, rendered: 0, events: [], longTasks: 0, longTaskMs: 0, watch: {} });
  });
  const before = await metrics(cdp);
  const started = Date.now();
  await act();
  await settle(page);
  const wall = Date.now() - started;
  const after = await metrics(cdp);
  const perf = await page.evaluate(() => (window as unknown as { __perf: { storageBytes: number; storageWrites: number; commits: number; rendered: number; events: number[]; longTasks: number; longTaskMs: number; watch: Record<string, { renders: number; unchanged: number; callbacksOnly: number; changed: Record<string, number> }> } }).__perf);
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
    storageKB: Math.round(perf.storageBytes / 1024),
    storageWrites: perf.storageWrites,
  };
  for (const [watched, entry] of Object.entries(perf.watch)) {
    result[`${watched}Renders`] = entry.renders;
    result[`${watched}Unchanged`] = entry.unchanged;
    result[`${watched}CallbacksOnly`] = entry.callbacksOnly;
    result[`${watched}ChangedProps`] = Object.entries(entry.changed)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([key, n]) => `${key}:${n}`)
      .join(" ");
  }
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


/** How busy the machine was apart from this run: the 1-minute load average,
    and CPU % of build, test and dev processes running from other checkouts
    (other sessions share this machine). Recorded per page so a report can
    set aside pages measured while something else was working. */
function contention(): { load1: number; otherCpu: number } {
  const load1 = Math.round(loadavg()[0] * 10) / 10;
  let otherCpu = 0;
  try {
    const here = process.cwd();
    const lines = execSync("ps -Ao pid=,pcpu=,command=", { encoding: "utf8" }).split("\n");
    for (const line of lines) {
      const match = line.trim().match(/^(\d+)\s+([\d.]+)\s+(.*)$/);
      if (!match || !/next (build|start|dev)|next-server|vitest|playwright test|tsc|eslint|webpack/.test(match[3])) continue;
      const cwd = execSync(`lsof -a -p ${match[1]} -d cwd -Fn 2>/dev/null || true`, { encoding: "utf8" }).split("\n").find((l) => l.startsWith("n"))?.slice(1) ?? "";
      if (cwd && !cwd.startsWith(here)) otherCpu += Number(match[2]);
    }
  } catch {
    otherCpu = -1;
  }
  return { load1, otherCpu: Math.round(otherCpu) };
}

const RUNS = Number(process.env.PERF_RUNS ?? 3);
const CPUS = (process.env.PERF_CPU ?? "1,4").split(",").map(Number);

for (const size of SIZES) {
  for (const cpu of CPUS) {
    for (let run = 1; run <= RUNS; run++) {
      test(`a ${size}-recipe cookbook at ${cpu}x CPU, run ${run}`, async ({ page }) => {
        await largeCookbook(page, cpu, run, size);
      });
    }
  }
}

/** One fresh page: load, theme, navigate, edit, memory. */
async function largeCookbook(page: Page, cpu: number, run: number, RECIPES: number) {
  const busyBefore = contention();
  await page.setViewportSize({ width: 1440, height: 900 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });

  const { items, sections } = book(RECIPES);
  await page.addInitScript(instrument, Boolean(process.env.PERF_STORAGE));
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
  // Usable: the open page is drawn in the deck and the rail lists a recipe to
  // go to. (A cookbook opens on its cover, which has no recipe lines.)
  const loadStart = Date.now();
  await page.goto("/print");
  await page.locator("#recipe-page-deck .recipe-page-slide.is-active").first().waitFor({ timeout: 120_000 });
  await page.locator("[data-rail-recipe]").first().waitFor({ timeout: 120_000 });
  const usableMs = Date.now() - loadStart;
  await closeCookbookWalkthrough(page);
  await expect(page.locator("[data-rail-recipe]")).toHaveCount(RECIPES, { timeout: 120_000 });
  await settle(page);
  const load = await page.evaluate(() => (window as unknown as { __perf: { commits: number; rendered: number; longTasks: number; longTaskMs: number } }).__perf);
  results.push({ scenario: "load", usableMs, settleWallMs: Date.now() - loadStart, commits: load.commits, componentsRendered: load.rendered, longTasks: load.longTasks, longTaskMs: Math.round(load.longTaskMs) });
  results.push(await memory(page, cdp, "memory after load"));
  results.push({
    scenario: "storage after load",
    ...(await page.evaluate(() => {
      const kb = (store: Storage) => Math.round(Array.from({ length: store.length }, (_, i) => store.key(i)!).reduce((n, key) => n + (key.length + (store.getItem(key) ?? "").length) * 2, 0) / 1024);
      return { sessionKB: kb(sessionStorage), localKB: kb(localStorage) };
    })),
  });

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

  // Customizing: the theme's text size, two steps up and back.
  const customize = page.getByRole("button", { name: /^Customize/ }).first();
  if (await customize.isVisible().catch(() => false)) {
    await customize.click();
    const slider = page.locator(".recipe-text-size__slider input[type=range]").first();
    if (await slider.isVisible({ timeout: 5000 }).catch(() => false)) {
      results.push(
        await measure(page, cdp, "text size x4", async () => {
          for (const key of ["ArrowRight", "ArrowRight", "ArrowLeft", "ArrowLeft"]) {
            await slider.focus();
            await page.keyboard.press(key);
            await settle(page);
          }
        }),
      );
    }
    await page.keyboard.press("Escape");
  }

  // Navigation: jump to recipes spread through the book from the rail.
  results.push(
    await measure(page, cdp, "rail navigation x8", async () => {
      for (const n of [10, 40, 80, 115, 60, 5, 95, 30].map((n) => Math.max(1, Math.round((n / 120) * RECIPES)))) {
        await page.locator(`[data-rail-recipe="r${n}"]`).first().click();
        await settle(page);
      }
    }),
  );

  // Editing: open an ingredient line and type, as a cook fixing a recipe does.
  results.push(
    await measure(page, cdp, "typing 40 characters in an ingredient", async () => {
      await page.locator(`[data-rail-recipe="r${Math.ceil(RECIPES / 2)}"]`).first().click();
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

  const busyAfter = contention();
  const busy = { load1Before: busyBefore.load1, load1After: busyAfter.load1, otherCpuBefore: busyBefore.otherCpu, otherCpuAfter: busyAfter.otherCpu };
  const label = process.env.PERF_LABEL ?? "unlabelled";
  const out = process.env.PERF_OUT;
  if (out) for (const row of results) appendFileSync(out, JSON.stringify({ label, cpu, run, recipes: RECIPES, ...busy, ...row }) + "\n");
}
