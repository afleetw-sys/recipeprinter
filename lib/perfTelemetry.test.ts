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
});
