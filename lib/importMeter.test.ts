// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { flushQueueWrites, useQueue } from "@/lib/queue";
import {
  meterGateFor,
  meterReachableHere,
  IMPORT_METER_CALLABLE,
  IMPORT_METER_RESERVE_PATIENCE_MS,
  METER_GRACE_PER_DAY,
  clearImportsUnlimited,
  countsAsImport,
  importRefused,
  importsKnownUnlimited,
  importsSpent,
  markImportsUnlimited,
  meterDedupeInput,
  refreshImportUsage,
  refuseImportIfSpent,
  subscribeImportRefusal,
  rememberedImportUsage,
  reserveImport,
  resetImportUsageForTest,
  settleImport,
  usageNow,
  importsLeftFor,
  rememberedExtraImports,
  waitForExtraImports,
  type MeterAnswer,
  type Reservation,
} from "@/lib/importMeter";

/**
 * The import meter's client rules (docs/import-meter-plan.md, 10.1): who is
 * metered, that the reservation lands before any parser request, that every
 * import settles exactly once, and that a missing or slow meter never stops an
 * import. The callable doesn't exist in production yet, which is the
 * "rejects" case below.
 *
 * Everything that talks to a server is a mock. Never a live import: those
 * bill ScraperAPI through CookPilot.
 */

const { parseUrlAll, parseImages, parseText, callCookPilotParser, track } = vi.hoisted(() => ({
  parseUrlAll: vi.fn(),
  parseImages: vi.fn(),
  parseText: vi.fn(),
  callCookPilotParser: vi.fn(),
  track: vi.fn(),
}));

vi.mock("@/lib/parser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/parser")>()),
  parseUrlAll,
  parseImages,
  parseText,
  callCookPilotParser,
}));
// The allowance as it is once it's live. The switch ships off until go-live.
vi.mock("@/lib/freeImports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/freeImports")>()),
  IMPORT_ALLOWANCE_LIVE: true,
}));
// The meter is only ever asked from the real site; these tests stand there.
const onProductionHost = vi.hoisted(() => ({ value: true }));
const builtFor = vi.hoisted(() => ({ value: "production" as "production" | "staging" | "development" }));
vi.mock("@/lib/appEnvironment", () => ({ isProductionRuntime: () => onProductionHost.value, appEnvironment: () => builtFor.value }));
vi.mock("@/lib/analytics", () => ({ track, truncateReason: (e: unknown) => String(e) }));
vi.mock("@/lib/failedImportCapture", () => ({
  captureFailedImportImages: vi.fn(() => null),
  recordFailedImport: vi.fn(async () => undefined),
}));
vi.mock("@/lib/importCorrections", () => ({ noteImported: vi.fn(), noteRecipeEdited: vi.fn() }));
vi.mock("@/lib/importPreviews", () => ({ setImportPreview: vi.fn(), releaseImportPreview: vi.fn() }));

function recipe(title: string) {
  return { title, ingredients: [{ raw: "2 beets" }], instructions: [{ text: "Simmer." }] };
}

const NEXT_FREE = Date.UTC(2026, 9, 21);
const RESERVED = { mode: "enforce", allowed: true, used: 4, limit: 10, nextFreeAt: NEXT_FREE, subjectKind: "browser" };
const REFUSED = { ...RESERVED, allowed: false, reason: "limit", used: 10 };

/** The meter calls the queue made, as `op`s in order. */
function meterOps(): Array<{ op: string; outcome?: string }> {
  return callCookPilotParser.mock.calls
    .filter(([name]) => name === IMPORT_METER_CALLABLE)
    .map(([, data]) => data as { op: string; outcome?: string });
}

/** Each way a parser-backed import starts, and the parser mock it reaches. */
const METHODS = [
  { method: "url", parser: parseUrlAll, start: (q: ReturnType<typeof useQueue>, o?: { meterExempt?: boolean }) => q.addUrl("https://example.com/borscht", o) },
  { method: "image", parser: parseImages, start: (q: ReturnType<typeof useQueue>, o?: { meterExempt?: boolean }) => q.addImages(["data:image/png;base64,AAAA"], "Photo", o) },
  { method: "text", parser: parseText, start: (q: ReturnType<typeof useQueue>, o?: { meterExempt?: boolean }) => q.addText("Borscht\n2 beets\nSimmer.", o) },
] as const;

const onImportLimitReached = vi.fn();

function setup(gates: { cookbookMode?: boolean; clientPro?: boolean } = {}) {
  const hook = renderHook(() => useQueue());
  act(() => hook.result.current.configureImportGates({ singleRecipeOnly: false, onImportLimitReached, ...gates }));
  return hook;
}

beforeEach(() => {
  parseUrlAll.mockResolvedValue([recipe("Borscht")]);
  parseImages.mockResolvedValue([recipe("Borscht")]);
  parseText.mockResolvedValue(recipe("Borscht"));
  callCookPilotParser.mockImplementation(async (_name: string, data: { op: string }) =>
    data.op === "reserve" ? RESERVED : { ok: true, mode: "enforce", used: 5, limit: 10, nextFreeAt: NEXT_FREE },
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  // The queue persists on a throttle; without this, the next test's queue
  // hydrates this one's recipes and dedupes the same link away.
  flushQueueWrites();
  window.sessionStorage.clear();
  window.localStorage.clear();
  resetImportUsageForTest();
  onProductionHost.value = true;
  builtFor.value = "production";
});

describe("who the meter sees", () => {
  test.each([
    { name: "a visitor this browser knows is Pro", gates: { clientPro: true }, opts: undefined },
  ])("never meters $name, for any import method", async ({ gates, opts }) => {
    for (const { start, parser } of METHODS) {
      const { result, unmount } = setup(gates);
      act(() => start(result.current, opts));
      await vi.waitFor(() => expect(parser).toHaveBeenCalled());
      unmount();
    }
    await vi.waitFor(() => expect(track.mock.calls.filter(([e]) => e === "recipe_imported")).toHaveLength(3));
    expect(meterOps()).toEqual([]);
  });

  test("meters a free card-mode import: one reserve, then one settle", async () => {
    for (const { start, method } of METHODS) {
      callCookPilotParser.mockClear();
      const { result, unmount } = setup();
      act(() => start(result.current));
      await vi.waitFor(() => expect(meterOps()).toHaveLength(2));
      expect(meterOps()).toMatchObject([{ op: "reserve", method }, { op: "settle", outcome: "success" }]);
      unmount();
    }
  });
});

describe("the reservation comes before the parse", () => {
  test.each(METHODS)("$method: the parser isn't asked until reserve resolves", async ({ start, parser }) => {
    let answer: (value: unknown) => void = () => {};
    callCookPilotParser.mockImplementation((_name: string, data: { op: string }) =>
      data.op === "reserve" ? new Promise((resolve) => (answer = resolve)) : Promise.resolve({ ok: true }),
    );
    const { result } = setup();
    act(() => start(result.current));
    await vi.waitFor(() => expect(meterOps()).toHaveLength(1));
    // Give anything that wasn't waiting on the meter every chance to run.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(parser).not.toHaveBeenCalled();

    answer(RESERVED);
    await vi.waitFor(() => expect(parser).toHaveBeenCalledTimes(1));
  });
});

describe("every import settles once", () => {
  test.each(METHODS)("$method: a parser failure settles as a failure", async ({ start, parser }) => {
    parser.mockRejectedValue(new Error("no recipe"));
    const { result } = setup();
    act(() => start(result.current));
    await vi.waitFor(() => expect(meterOps()).toHaveLength(2));
    expect(meterOps()[1]).toMatchObject({ op: "settle", outcome: "failure" });
    expect(track).toHaveBeenCalledWith("recipe_import_failed", expect.anything());
  });

  test("a roundup that blooms into three recipes counts as three imports", async () => {
    parseUrlAll.mockResolvedValue([recipe("One"), recipe("Two"), recipe("Three")]);
    const { result } = setup();
    act(() => result.current.addUrl("https://example.com/roundup"));
    await vi.waitFor(() => expect(result.current.items.filter((it) => it.status === "ready")).toHaveLength(3));
    await vi.waitFor(() => expect(meterOps()).toHaveLength(6));
    expect(meterOps().filter((call) => call.op === "settle")).toEqual([
      expect.objectContaining({ outcome: "success" }),
      expect.objectContaining({ outcome: "success" }),
      expect.objectContaining({ outcome: "success" }),
    ]);
  });
});

/** The day's grace already taken by this browser (lib/importMeter `meterGrace`). */
function graceUsedToday(count: number) {
  const rows = Array.from({ length: count }, (_, index) => ({ id: `earlier-${index}`, method: "url", at: Date.now() - 1000 }));
  window.localStorage.setItem("recipeprinter:import-grace:v1", JSON.stringify(rows));
}

describe("a missing or slow meter", () => {
  test.each(METHODS)("$method: reserve rejects, and the import goes ahead on the day's grace", async ({ start, parser }) => {
    callCookPilotParser.mockRejectedValue(Object.assign(new Error("not-found"), { code: "functions/not-found" }));
    graceUsedToday(METER_GRACE_PER_DAY - 1);
    const { result } = setup();
    act(() => start(result.current));
    await vi.waitFor(() => expect(result.current.items[0]?.status).toBe("ready"));
    expect(parser).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith(
      "import_meter_unavailable",
      expect.objectContaining({ op: "reserve", reason: "error" }),
    );
    expect(track).toHaveBeenCalledWith("import_meter_grace", { granted: true, usedToday: METER_GRACE_PER_DAY });
  });

  test.each(METHODS)("$method: reserve takes longer than its patience, with the day's grace used", async ({ start, parser }) => {
    graceUsedToday(METER_GRACE_PER_DAY);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let asked: () => void = () => {};
    const reserveAsked = new Promise<void>((resolve) => (asked = resolve));
    callCookPilotParser.mockImplementation((_name: string, data: { op: string }) => {
      if (data.op !== "reserve") return Promise.resolve({ ok: true });
      asked();
      return new Promise(() => {});
    });
    const { result } = setup();
    act(() => start(result.current));
    // The request has to be out before the clock moves. Hashing the dedupe key
    // is real work off the fake clock, and a reserve that only goes out after
    // the 5 seconds are up lands in a later test's call list.
    await reserveAsked;
    await vi.advanceTimersByTimeAsync(IMPORT_METER_RESERVE_PATIENCE_MS - 1);
    expect(parser).not.toHaveBeenCalled();
    expect(result.current.items[0]?.status).toBe("parsing");

    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(result.current.items[0]?.errorCode).toBe("meter_unavailable"));
    expect(parser).not.toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith("import_meter_grace", { granted: false, usedToday: METER_GRACE_PER_DAY });
    expect(track).toHaveBeenCalledWith(
      "import_meter_unavailable",
      expect.objectContaining({ op: "reserve", reason: "timeout" }),
    );
  });
});

describe("a meter call that never answers", () => {
  // Safari 18, 2026-11-12: every reserve and settle on one page timed out at
  // stage `call` and none ever came back, not even as the SDK's own 70-second
  // error. The callable was stuck before its request left, so every later call
  // on that page queued behind the same wait: each import paid the full five
  // seconds again, and each reported another reserve and settle "unavailable".
  test("later imports don't wait on it again, and it's reported once", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let answerFirst: (value: unknown) => void = () => {};
    let asks = 0;
    callCookPilotParser.mockImplementation(() => {
      asks += 1;
      return asks === 1 ? new Promise((resolve) => (answerFirst = resolve)) : new Promise(() => {});
    });
    const unavailable = () => track.mock.calls.filter(([name]) => name === "import_meter_unavailable");

    const first = reserveImport({ importId: "a", method: "url" });
    await vi.advanceTimersByTimeAsync(IMPORT_METER_RESERVE_PATIENCE_MS);
    expect(await first).toMatchObject({ status: "unavailable", reason: "timeout" });
    settleImport("a", "success");

    for (const importId of ["b", "c"]) {
      let done = false;
      const next = reserveImport({ importId, method: "text" }).finally(() => (done = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(done).toBe(true);
      expect(await next).toMatchObject({ status: "unavailable", reason: "timeout" });
      settleImport(importId, "failure");
    }
    await vi.advanceTimersByTimeAsync(IMPORT_METER_RESERVE_PATIENCE_MS * 2);
    expect(unavailable()).toEqual([["import_meter_unavailable", { op: "reserve", reason: "timeout", stage: "call" }]]);

    // Once it does answer (a cold start, just slow), the meter is asked again.
    answerFirst(RESERVED);
    callCookPilotParser.mockResolvedValue(RESERVED);
    await vi.advanceTimersByTimeAsync(0);
    expect(await reserveImport({ importId: "d", method: "url" })).toMatchObject({ status: "reserved" });
  });
});

describe("out of free imports", () => {
  test.each(METHODS)("$method: a refused import never reaches the parser or settles", async ({ start, parser }) => {
    callCookPilotParser.mockImplementation(async (_name: string, data: { op: string }) =>
      data.op === "reserve" ? REFUSED : { ok: true },
    );
    const { result } = setup();
    act(() => start(result.current));
    await vi.waitFor(() => expect(onImportLimitReached).toHaveBeenCalledTimes(1));
    expect(onImportLimitReached.mock.calls[0][0]).toMatchObject({ usage: { used: 10, limit: 10 } });
    expect(parser).not.toHaveBeenCalled();
    // The placeholder is gone, not left as a failed card to retry.
    expect(result.current.items).toEqual([]);
    expect(meterOps()).toEqual([expect.objectContaining({ op: "reserve" })]);
    expect(track).toHaveBeenCalledWith("import_limit_reached", expect.objectContaining({ used: 10, limit: 10 }));
    expect(track).not.toHaveBeenCalledWith("recipe_import_failed", expect.anything());
  });

  test("a refusal leaves the recipes already there alone", async () => {
    const { result } = setup();
    act(() => result.current.addText("Borscht\n2 beets\nSimmer."));
    await vi.waitFor(() => expect(result.current.items[0]?.status).toBe("ready"));
    callCookPilotParser.mockResolvedValue(REFUSED);
    act(() => result.current.addUrl("https://example.com/second"));
    await vi.waitFor(() => expect(onImportLimitReached).toHaveBeenCalled());
    expect(result.current.items.map((it) => it.status)).toEqual(["ready"]);
  });

  test("the server's answers are what the import boxes show", async () => {
    const { result } = setup();
    act(() => result.current.addText("Borscht\n2 beets\nSimmer."));
    // The settle's answer is the count with this import in it.
    await vi.waitFor(() => expect(rememberedImportUsage()).toMatchObject({ used: 5, limit: 10, enforcing: true }));

    callCookPilotParser.mockResolvedValue({ mode: "enforce", allowed: true, used: 7, limit: 10, nextFreeAt: NEXT_FREE });
    await refreshImportUsage();
    expect(rememberedImportUsage()).toMatchObject({ used: 7 });

    // Pro, or the allowance switched off: nothing to show.
    callCookPilotParser.mockResolvedValue({ mode: "enforce", allowed: true, reason: "pro" });
    await refreshImportUsage();
    expect(rememberedImportUsage()).toBeNull();
  });

  // A meter we can't reach: a browser whose last answer was "none left" gets
  // the limit; anyone else goes ahead on the day's grace (lib/importMeter
  // `meterGrace`), until it's used, then gets a card to try again.
  test.each([
    { name: "last answer was none left", last: { used: 10 }, refused: true },
    { name: "last answer had imports left", last: { used: 9 }, refused: false },
    { name: "the 30 days have since ended", last: { used: 10, nextFreeAt: Date.UTC(2020, 0, 1) }, refused: false },
    { name: "the last answer wasn't enforcing", last: { used: 10, mode: "measure" }, refused: false },
    { name: "there is no answer on record", last: null, refused: false },
  ])("meter unreachable, $name: refused is $refused", async ({ last, refused }) => {
    if (last) {
      callCookPilotParser.mockResolvedValue({ mode: "enforce", allowed: true, limit: 10, nextFreeAt: Date.UTC(2099, 0, 1), ...last });
      await refreshImportUsage();
    }
    callCookPilotParser.mockRejectedValue(new Error("offline"));
    const { result } = setup();
    act(() => result.current.addText("Borscht\n2 beets\nSimmer."));
    if (refused) {
      await vi.waitFor(() => expect(onImportLimitReached).toHaveBeenCalled());
      expect(parseText).not.toHaveBeenCalled();
    } else {
      await vi.waitFor(() => expect(result.current.items[0]?.status).toBe("ready"));
      expect(onImportLimitReached).not.toHaveBeenCalled();
    }
  });

  test("nothing is refused while the allowance isn't live, whatever the server says", () => {
    const refusal = { status: "reserved", meterMs: 1, result: { mode: "enforce", allowed: false } } as const;
    expect(importRefused(refusal, Date.now(), true)).toBe(true);
    expect(importRefused(refusal, Date.now(), false)).toBe(false);
    // A server that only counts never refuses either.
    expect(importRefused({ ...refusal, result: { mode: "measure", allowed: false } }, Date.now(), true)).toBe(false);
  });

  test("a remembered count is back to zero once its reset time has passed", () => {
    const usage = { used: 10, limit: 10, nextFreeAt: 1_000 };
    expect(usageNow(usage, 999)).toEqual(usage);
    expect(usageNow(usage, 1_000)).toEqual({ used: 0, limit: 10, nextFreeAt: null });
  });
});

describe("a link or text already counted in the 30 days", () => {
  // Importing it again uses nothing (decision D2), so being out of imports
  // must not stop it: not at the homepage's check before /print, and not when
  // the meter can't be reached. The meter's own answer is CookPilot's rule.
  test.each([
    {
      method: "url",
      parser: parseUrlAll,
      start: (q: ReturnType<typeof useQueue>) => q.addUrl("https://example.com/borscht"),
      again: { kind: "url", url: "example.com/borscht/?utm_source=pin" },
      other: { kind: "url", url: "https://example.com/stew" },
    },
    {
      method: "text",
      parser: parseText,
      start: (q: ReturnType<typeof useQueue>) => q.addText("Borscht\n2 beets\nSimmer."),
      again: { kind: "text", text: " borscht 2 beets\n\nsimmer. " },
      other: { kind: "text", text: "Stew\n1 onion" },
    },
  ] as const)("$method: the same link again is let through after the last free one is used", async ({ parser, start, again, other }) => {
    const atLimit = { mode: "enforce", allowed: true, used: 10, limit: 10, nextFreeAt: Date.UTC(2099, 0, 1) };
    callCookPilotParser.mockImplementation(async (_name: string, data: { op: string }) =>
      data.op === "reserve" ? { ...atLimit, used: 9 } : { ok: true, ...atLimit },
    );
    const { result } = setup();
    act(() => start(result.current));
    await vi.waitFor(() => expect(importsSpent()).toBe(true));

    const opened = vi.fn();
    const stop = subscribeImportRefusal(opened);
    expect(await refuseImportIfSpent(meterDedupeInput(other))).toBe(true);
    expect(await refuseImportIfSpent(meterDedupeInput(again))).toBe(false);
    expect(opened).toHaveBeenCalledTimes(1);
    stop();

    act(() => result.current.remove(result.current.items[0].id));
    // With the meter out of reach, a repeat still goes ahead: it counts for
    // nothing, so it takes none of the day's grace.
    callCookPilotParser.mockRejectedValue(new Error("offline"));
    act(() => start(result.current));
    await vi.waitFor(() => expect(parser).toHaveBeenCalledTimes(2));
    expect(onImportLimitReached).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalledWith("import_meter_grace", expect.anything());
  });
});

describe("an unbought cookbook's free size", () => {
  const onBookCapReached = vi.fn();
  function book(bookCap: number | null) {
    const hook = renderHook(() => useQueue());
    act(() =>
      hook.result.current.configureImportGates({ singleRecipeOnly: false, cookbookMode: true, bookCap, onBookCapReached }),
    );
    return hook;
  }
  const ready = (id: string) =>
    ({ id, method: "paprika", source: "Paprika", status: "ready", title: id, recipe: recipe(id), addedAt: 1 }) as never;

  test("a roundup past the cap keeps the first recipe and what fits, and says so", async () => {
    parseUrlAll.mockResolvedValue([recipe("One"), recipe("Two"), recipe("Three"), recipe("Four")]);
    const { result } = book(2);
    act(() => result.current.addUrl("https://example.com/roundup"));
    await vi.waitFor(() => expect(onBookCapReached).toHaveBeenCalledWith({ found: 4, kept: 2 }));
    expect(result.current.items.map((it) => it.title)).toEqual(["One", "Two"]);
  });

  test("recipes from a recipe app take the room that's left", async () => {
    const { result } = book(2);
    let added = 0;
    await act(async () => {
      added = await result.current.addReadyRecipes([ready("a"), ready("b"), ready("c")]);
    });
    expect(added).toBe(2);
    expect(onBookCapReached).toHaveBeenCalledWith(expect.objectContaining({ found: 3, kept: 2 }));
    await act(async () => {
      added = await result.current.addReadyRecipes([ready("d")]);
    });
    expect(added).toBe(0);
  });

  test("a bought book takes everything", async () => {
    parseUrlAll.mockResolvedValue([recipe("One"), recipe("Two"), recipe("Three")]);
    const { result } = book(null);
    act(() => result.current.addUrl("https://example.com/roundup"));
    await vi.waitFor(() => expect(result.current.items).toHaveLength(3));
    expect(onBookCapReached).not.toHaveBeenCalled();
  });
});

describe("a page that hands imports off to /print", () => {
  // The homepage and the SEO pages ask before navigating, so a cook who is out
  // of imports sees the upgrade dialog where they are.
  test.each([
    { name: "out of imports", answer: { used: 10 }, refuses: true },
    { name: "imports left", answer: { used: 9 }, refuses: false },
    { name: "Pro", answer: { reason: "pro" }, refuses: false },
    { name: "a first-time visitor (no answer on record)", answer: null, refuses: false },
  ])("$name: stays put is $refuses", async ({ answer, refuses }) => {
    if (answer) {
      callCookPilotParser.mockResolvedValue({ mode: "enforce", allowed: true, limit: 10, nextFreeAt: Date.UTC(2099, 0, 1), ...answer });
      await refreshImportUsage();
    }
    const opened = vi.fn();
    const stop = subscribeImportRefusal(opened);
    expect(await refuseImportIfSpent()).toBe(refuses);
    expect(opened).toHaveBeenCalledTimes(refuses ? 1 : 0);
    stop();
    // With no banner on the page to open the dialog, the handoff goes ahead.
    expect(await refuseImportIfSpent()).toBe(false);
  });
});

describe("anywhere but the real site", () => {
  // localhost or a LAN address with a production build: it reaches the
  // production backend, so testing there must never use or record a real
  // allowance.
  test.each(METHODS)("$method: imports without asking the meter", async ({ start, parser }) => {
    onProductionHost.value = false;
    const { result } = setup();
    act(() => start(result.current));
    await vi.waitFor(() => expect(parser).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(result.current.items[0]?.status).toBe("ready"));
    await refreshImportUsage();
    expect(meterOps()).toEqual([]);
  });
});

test("off the real site, only a staging build counts imports, against the staging backend", () => {
  // Staging never counted a free import (2026-12-10), so the allowance
  // couldn't be tried there. A staging build only reaches the staging
  // backend; a development or production build off recipeprinter.com reaches
  // production, whose real allowances testing must never touch.
  onProductionHost.value = false;
  const reachable = Object.fromEntries(
    (["staging", "development", "production"] as const).map((env) => {
      builtFor.value = env;
      return [env, meterReachableHere()];
    }),
  );
  expect(reachable).toEqual({ staging: true, development: false, production: false });
});

describe("after buying Pro", () => {
  test("a count from the server never makes a Pro member limited again", async () => {
    // The homepage can ask before sign-in has loaded, and is then answered as
    // the bare browser, with that browser's old count.
    markImportsUnlimited();
    callCookPilotParser.mockResolvedValue({ mode: "enforce", allowed: true, used: 10, limit: 10, nextFreeAt: Date.UTC(2099, 0, 1) });
    await refreshImportUsage();
    expect(importsKnownUnlimited()).toBe(true);
    expect(importsSpent()).toBe(false);

    // Only something that knows they aren't Pro switches it off.
    clearImportsUnlimited();
    expect(importsSpent()).toBe(true);
  });

  test("the free count is forgotten at once, so nothing treats them as out of imports", async () => {
    callCookPilotParser.mockResolvedValue({ mode: "enforce", allowed: true, used: 10, limit: 10, nextFreeAt: Date.UTC(2099, 0, 1) });
    await refreshImportUsage();
    expect(importsSpent()).toBe(true);

    markImportsUnlimited();
    expect(importsSpent()).toBe(false);
    expect(rememberedImportUsage()).toBeNull();
    const opened = vi.fn();
    const stop = subscribeImportRefusal(opened);
    expect(await refuseImportIfSpent()).toBe(false);
    expect(opened).not.toHaveBeenCalled();
    stop();
  });
});

// One import is one import, whatever it came from (Amelia, 2026-12-10): a
// fresh pick from Paprika or a CookPilot library counts like a link, and at
// the limit it's refused. A copy of a recipe the cook already has (Your
// recipes, Print as recipe cards, one printed on its own) is not an import.
describe("recipe-app picks count; copies of your own recipes don't", () => {
  const item = (id: string, method: "paprika" | "cookpilot" | "url") =>
    ({ id, method, source: method, status: "ready", title: id, recipe: recipe(id), addedAt: 1 }) as never;
  const picks = [item("paprika:soup", "paprika"), item("cookpilot:stew", "cookpilot")];
  const copies = [item("copy-1", "paprika"), item("copy-2", "cookpilot"), item("copy-3", "url")];

  test("each fresh pick asks the meter, and lands", async () => {
    for (const pick of picks) {
      const { result, unmount } = setup();
      let added = 0;
      await act(async () => {
        added = await result.current.addReadyRecipes([pick]);
      });
      expect(added).toBe(1);
      expect(meterOps().filter((op) => op.op === "reserve")).toHaveLength(1);
      unmount();
      callCookPilotParser.mockClear();
      flushQueueWrites();
      window.sessionStorage.clear();
    }
  });

  test("at the limit a fresh pick is refused and opens the paywall", async () => {
    callCookPilotParser.mockImplementation(async (_name: string, data: { op: string }) =>
      data.op === "reserve" ? REFUSED : { ok: true },
    );
    const { result } = setup();
    let added = 1;
    await act(async () => {
      added = await result.current.addReadyRecipes([picks[0]!]);
    });
    expect(added).toBe(0);
    expect(onImportLimitReached).toHaveBeenCalled();
    expect(result.current.items).toHaveLength(0);
  });

  test("copies never ask the meter, even at the limit", async () => {
    callCookPilotParser.mockImplementation(async (_name: string, data: { op: string }) =>
      data.op === "reserve" ? REFUSED : { ok: true },
    );
    const { result } = setup();
    let added = 0;
    await act(async () => {
      added = await result.current.addReadyRecipes(copies);
    });
    expect(added).toBe(copies.length);
    expect(meterOps()).toHaveLength(0);
  });

  test("the homepage and SEO pages check the allowance for the same imports", () => {
    expect(countsAsImport({ kind: "ready", recipes: picks })).toBe(true);
    expect(countsAsImport({ kind: "ready", recipes: copies })).toBe(false);
    expect(countsAsImport({ kind: "url" })).toBe(true);
    expect(countsAsImport({ kind: "text" })).toBe(true);
    expect(countsAsImport({ kind: "empty" })).toBe(false);
  });
});

describe("which imports the meter counts", () => {
  test("the 10 count everywhere but a bought book or a plan", () => {
    const gate = (over: Partial<Parameters<typeof meterGateFor>[0]>) =>
      meterGateFor({ method: "url", cookbookMode: false, clientPro: false, deployed: true, ...over });
    expect(gate({}), "cards").toBe("reserve");
    expect(gate({ clientPro: true }), "plan").toBe("skip");
    expect(gate({ cookbookMode: true, bookBought: true }), "bought book").toBe("skip");
    expect(gate({ method: "pdf" as never }), "unmetered method").toBe("skip");
    expect(gate({ cookbookMode: true })).toBe("reserve");
    expect(gate({ override: true })).toBe("reserve");
  });
});

/**
 * Bought imports (docs/import-packs.md). The server decides when they're
 * spent (CookPilot recipePrinterImportCredits); this browser only has to stop
 * treating someone with bought imports left as out of imports, and say how
 * many there are.
 */
describe("bought imports", () => {
  const SPENT = { mode: "enforce", allowed: true, used: 10, limit: 10, nextFreeAt: Date.UTC(2099, 0, 1) };
  const STATUS_WITH_EXTRA = { ...SPENT, extraLeft: 25, packsBought: 1 };

  test("with free imports used up, a pack import goes ahead and the count of bought ones follows the server", async () => {
    callCookPilotParser.mockResolvedValue(STATUS_WITH_EXTRA);
    await refreshImportUsage();
    expect(rememberedExtraImports()).toEqual({ left: 25, onAccount: false, packsBought: 1 });
    // Not out: neither the page's own check nor a meter out of reach refuses.
    expect(importsSpent()).toBe(false);
    expect(await refuseImportIfSpent()).toBe(false);

    callCookPilotParser.mockImplementation(async (_name: string, data: { op: string }) =>
      data.op === "reserve" ? { ...SPENT, reason: "pack", extraLeft: 24 } : { ok: true, ...SPENT, extraLeft: 24 },
    );
    const { result } = setup();
    act(() => result.current.addText("Borscht\n2 beets\nSimmer."));
    await vi.waitFor(() => expect(result.current.items[0]?.status).toBe("ready"));
    expect(onImportLimitReached).not.toHaveBeenCalled();
    expect(rememberedExtraImports()).toMatchObject({ left: 24, packsBought: 1 });

    callCookPilotParser.mockRejectedValue(new Error("offline"));
    act(() => result.current.addUrl("https://example.com/second"));
    await vi.waitFor(() => expect(result.current.items.length).toBe(2));
    expect(onImportLimitReached).not.toHaveBeenCalled();
  });

  test("the last one spent, the limit applies again", async () => {
    callCookPilotParser.mockResolvedValue({ ...SPENT, extraLeft: 0, packsBought: 1 });
    await refreshImportUsage();
    expect(importsSpent()).toBe(true);
  });

  test("a status that says nothing of bought imports means none; a reserve that says nothing changes nothing", async () => {
    callCookPilotParser.mockResolvedValue(STATUS_WITH_EXTRA);
    await refreshImportUsage();
    callCookPilotParser.mockResolvedValue({ mode: "enforce", allowed: true, used: 3, limit: 10, nextFreeAt: NEXT_FREE });
    const { result } = setup();
    act(() => result.current.addText("Borscht\n2 beets\nSimmer."));
    await vi.waitFor(() => expect(result.current.items[0]?.status).toBe("ready"));
    expect(rememberedExtraImports().left).toBe(25);
    await refreshImportUsage();
    expect(rememberedExtraImports().left).toBe(0);
  });

  test("signed out, the server only says the account has some: none to spend here", async () => {
    callCookPilotParser.mockResolvedValue({ ...SPENT, extraOnAccount: true });
    await refreshImportUsage();
    expect(rememberedExtraImports()).toEqual({ left: 0, onAccount: true });
    expect(importsSpent()).toBe(true);
  });

  test("a Pro member's bought imports are still counted, kept for later", async () => {
    callCookPilotParser.mockResolvedValue({ mode: "enforce", allowed: true, reason: "pro", extraLeft: 12, packsBought: 1 });
    await refreshImportUsage();
    expect(rememberedImportUsage()).toBeNull();
    expect(rememberedExtraImports().left).toBe(12);
  });

  test("a recipe roundup may add as many recipes as free and bought imports cover", () => {
    const reserved = (result: MeterAnswer): Reservation => ({ status: "reserved", meterMs: 1, result });
    // Free imports gone, this one paid for by a pack, 4 bought left after it.
    expect(importsLeftFor(reserved({ mode: "enforce", allowed: true, reason: "pack", usage: { used: 10, limit: 10, nextFreeAt: null }, extra: { left: 4, onAccount: false } }))).toBe(5);
    // Free imports left: the free ones, then the bought ones.
    expect(importsLeftFor(reserved({ mode: "enforce", allowed: true, usage: { used: 8, limit: 10, nextFreeAt: null }, extra: { left: 25, onAccount: false } }))).toBe(27);
    // No pack: as before.
    expect(importsLeftFor(reserved({ mode: "enforce", allowed: true, usage: { used: 8, limit: 10, nextFreeAt: null } }))).toBe(2);
  });

  test("stored data: the count's key is unchanged and an older browser's reads; the bought count is its own key", async () => {
    // What a release before packs wrote.
    window.localStorage.setItem(
      "recipeprinter:import-usage:v1",
      JSON.stringify({ used: 6, limit: 10, nextFreeAt: Date.UTC(2099, 0, 1), enforcing: true }),
    );
    resetImportUsageForTest();
    expect(rememberedImportUsage()).toMatchObject({ used: 6, limit: 10 });
    expect(rememberedExtraImports()).toEqual({ left: 0, onAccount: false });

    callCookPilotParser.mockResolvedValue({ ...STATUS_WITH_EXTRA, used: 6 });
    await refreshImportUsage();
    const usageStored = JSON.parse(window.localStorage.getItem("recipeprinter:import-usage:v1")!);
    expect(Object.keys(usageStored).sort()).toEqual(["enforcing", "limit", "nextFreeAt", "used"]);
    expect(JSON.parse(window.localStorage.getItem("recipeprinter:import-extra:v1")!)).toEqual({ left: 25, onAccount: false, packsBought: 1 });

    // Read back by a fresh page; anything unreadable is nothing.
    resetImportUsageForTest();
    expect(rememberedExtraImports()).toEqual({ left: 25, onAccount: false, packsBought: 1 });
    window.localStorage.setItem("recipeprinter:import-extra:v1", "{not json");
    resetImportUsageForTest();
    expect(rememberedExtraImports()).toEqual({ left: 0, onAccount: false });
    window.localStorage.setItem("recipeprinter:import-extra:v1", JSON.stringify({ left: -3 }));
    resetImportUsageForTest();
    expect(rememberedExtraImports()).toEqual({ left: 0, onAccount: false });
  });

  test("waiting for a purchase: true once the server reports it, false when it doesn't in time", async () => {
    let calls = 0;
    callCookPilotParser.mockImplementation(async () => (++calls < 3 ? { ...SPENT, extraLeft: 0 } : { ...SPENT, extraLeft: 25 }));
    expect(await waitForExtraImports(25, 1_000, 1)).toBe(true);
    expect(calls).toBe(3);

    callCookPilotParser.mockResolvedValue({ ...SPENT, extraLeft: 0 });
    let clock = 0;
    expect(await waitForExtraImports(25, 50, 1, () => (clock += 20))).toBe(false);
  });
});
