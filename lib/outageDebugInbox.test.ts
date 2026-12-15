// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { flushQueueWrites, useQueue } from "@/lib/queue";
import { IMPORT_METER_CALLABLE } from "@/lib/importMeter";

/**
 * An AI outage of ours stays out of the debug inbox (roadmap row 42, G9).
 *
 * The inbox is the list read to find real parser bugs. During an AI-provider
 * outage (CookPilot `ai-unavailable`) or a held-back spend budget (`ai-busy`,
 * release 2c) every import that needed the model failed, and each one wrote a
 * row, photo bytes included, though nothing about the input was wrong. The
 * failure event still counts them; the inbox doesn't. A failure that is about
 * the input still goes in.
 *
 * Only the network is a mock. Never a live import: those bill ScraperAPI.
 */

const { callable, track, recordFailedImport, captureFailedImportImages } = vi.hoisted(() => ({
  callable: vi.fn(),
  track: vi.fn(),
  recordFailedImport: vi.fn(),
  captureFailedImportImages: vi.fn(() => null),
}));

vi.mock("firebase/functions", () => ({
  httpsCallable: (_fns: unknown, name: string) => (data: unknown) => callable(name, data),
}));
vi.mock("@/lib/firebase/functions", () => ({ getFns: () => ({}) }));
vi.mock("@/lib/appEnvironment", () => ({ isProductionRuntime: () => true }));
vi.mock("@/lib/analytics", () => ({ track, truncateReason: (e: unknown) => String(e) }));
vi.mock("@/lib/failedImportCapture", () => ({ captureFailedImportImages, recordFailedImport }));
vi.mock("@/lib/importCorrections", () => ({ noteImported: vi.fn(), noteRecipeEdited: vi.fn() }));

const RESERVED = { mode: "measure", allowed: true, used: 1, limit: 10 };

const OUTAGES = [
  { reason: "ai-unavailable", code: "unavailable", failure: "backend_unavailable", status: 503 },
  { reason: "ai-busy", code: "resource-exhausted", failure: "rate_limited", status: 429 },
];
const INPUT_FAILURE = { reason: "recipe-in-comments", code: "not-found", failure: "no_recipe", status: 422 };

type Answer = typeof INPUT_FAILURE;

/** CookPilot answers every parser callable with this failure, and the link route with its own copy of it. */
function answerWith(answer: Answer) {
  const thrown = Object.assign(new Error(`CookPilot's sentence for ${answer.reason}.`), {
    code: `functions/${answer.code}`,
    details: { reason: answer.reason },
  });
  callable.mockImplementation((name: string, data: { op?: string }) => {
    if (name === IMPORT_METER_CALLABLE) return Promise.resolve({ data: data.op === "reserve" ? RESERVED : { ok: true } });
    return Promise.reject(thrown);
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: thrown.message,
          failure: answer.failure,
          reason: answer.reason,
          parserExhausted: true,
        }),
        { status: answer.status, headers: { "content-type": "application/json" } },
      ),
    ),
  );
}

type Queue = ReturnType<typeof useQueue>;

const IMPORTS: Array<[string, (queue: Queue) => void]> = [
  ["a link", (queue) => queue.addUrl("https://beetroot-kitchen.com/borscht")],
  ["pasted text", (queue) => queue.addText("Borscht\n2 beets\nBoil them.")],
  ["photos", (queue) => queue.addImages(["data:image/jpeg;base64,AAAA"], "Photo")],
];

function failures() {
  return track.mock.calls.filter(([event]) => event === "recipe_import_failed").map(([, props]) => props);
}

async function importFailing(run: (queue: Queue) => void, answer: Answer) {
  answerWith(answer);
  const hook = renderHook(() => useQueue());
  act(() => hook.result.current.configureImportGates({ singleRecipeOnly: false }));
  act(() => run(hook.result.current));
  await vi.waitFor(() => expect(failures()).toHaveLength(1));
  hook.unmount();
}

function reset() {
  vi.clearAllMocks();
  recordFailedImport.mockResolvedValue(undefined);
  flushQueueWrites();
  window.sessionStorage.clear();
  window.localStorage.clear();
}

beforeEach(reset);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  reset();
});

test("an AI outage is counted but never written to the debug inbox; a failure about the input still is", async () => {
  for (const [path, run] of IMPORTS) {
    for (const outage of OUTAGES) {
      const what = `${path}: ${outage.reason}`;
      await importFailing(run, outage);
      expect(recordFailedImport, what).not.toHaveBeenCalled();
      expect(captureFailedImportImages, what).not.toHaveBeenCalled();
      expect(failures()[0], what).toEqual(expect.objectContaining({ cookPilotReason: outage.reason }));
      reset();
    }

    await importFailing(run, INPUT_FAILURE);
    expect(recordFailedImport, `${path}: ${INPUT_FAILURE.reason}`).toHaveBeenCalledTimes(1);
    reset();
  }
});
