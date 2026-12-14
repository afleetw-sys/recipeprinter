// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

let clock = 0;
let visibility: DocumentVisibilityState = "visible";

function setVisibility(next: DocumentVisibilityState): void {
  visibility = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

function sent(event: string): Array<Record<string, unknown>> {
  return track.mock.calls.filter(([name]) => name === event).map(([, props]) => props as Record<string, unknown>);
}

async function freshTelemetry() {
  vi.resetModules();
  return import("@/lib/perfTelemetry");
}

describe("perfTelemetry", () => {
  beforeEach(() => {
    track.mockClear();
    clock = 0;
    visibility = "visible";
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
    window.history.pushState({}, "", "/print");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // An iPhone customer who leaves for the photo picker mid-relayout came back to
  // "re-layouts" of 12 s to 3 min on a one-card book: the timers ran on while
  // the page was hidden. Every wait the events report is time the page was on
  // screen: the first layout, a re-layout and the stretch's minutes alike.
  it("never counts time the page spent hidden as waiting", async () => {
    const { noteBookLayout } = await freshTelemetry();

    // First layout, with a 30 s trip away in the middle: 150 ms on screen.
    noteBookLayout(false, 1, false);
    clock = 50;
    setVisibility("hidden");
    clock = 30_050;
    setVisibility("visible");
    clock = 30_150;
    noteBookLayout(true, 1, false);
    expect(sent("book_ready")).toEqual([{ ms: 150, recipes: 1, cookbook: false }]);

    // A re-layout that starts, the page hidden for a minute, then finishes:
    // 200 ms before leaving and 300 ms after coming back.
    clock = 31_000;
    noteBookLayout(false, 1, false);
    clock = 31_200;
    setVisibility("hidden");
    clock = 91_200;
    setVisibility("visible");
    clock = 91_500;
    noteBookLayout(true, 1, false);

    // Two minutes on screen since coming back, then leaving again.
    clock = 211_200;
    setVisibility("hidden");

    const summaries = sent("book_session_performance");
    expect(summaries).toHaveLength(2);
    expect(summaries[1]).toMatchObject({ relayouts: 1, slowestRelayoutMs: 500, minutes: 2 });
  });

  // The save failure rate in scripts/reliability-report.mjs is failures out of
  // these counts, so they have to be per stretch on screen: each summary
  // counts the saves since the last one and no more, and saves alone (no book
  // laid out yet) send nothing of their own.
  it("counts the stretch's account saves and failures into its summary, once", async () => {
    const { noteBookLayout, noteBookSave } = await freshTelemetry();

    // Earlier tests' pages still listen (a module reset can't remove their
    // listeners); this book is the 2-recipe cookbook.
    const ours = () => sent("book_session_performance").filter((s) => s.recipes === 2 && s.cookbook === true);
    noteBookSave(true);
    expect(ours()).toHaveLength(0);

    noteBookLayout(false, 2, true);
    clock = 100;
    noteBookLayout(true, 2, true);
    noteBookSave(true);
    noteBookSave(false);
    noteBookSave(true);
    setVisibility("hidden");
    expect(ours()).toHaveLength(1);
    expect(ours()[0]).toMatchObject({ saves: 3, saveFailures: 1 });

    // Back on screen: a new stretch starts from nothing.
    setVisibility("visible");
    noteBookSave(false);
    setVisibility("hidden");
    expect(ours()[1]).toMatchObject({ saves: 0, saveFailures: 1 });

    // Hidden twice in a row sends nothing twice.
    window.dispatchEvent(new Event("pagehide"));
    expect(ours()).toHaveLength(2);
  });
});
