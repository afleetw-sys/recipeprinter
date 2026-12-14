import { afterEach, describe, expect, it, vi } from "vitest";
import { daysArg, failureRate, hogql, table } from "./posthog-query.mjs";

// The post-release evaluation reads production through these. Their failure
// mode is a report that looks fine because a query quietly returned nothing.
describe("the report scripts' PostHog helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("fail loudly instead of reporting an empty window", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("POSTHOG_PERSONAL_API_KEY", "phx_test");
    const answers = [
      new Response(JSON.stringify({ detail: "Invalid token" }), { status: 401 }),
      new Response(JSON.stringify({ error: "timeout" }), { status: 200 }),
      new Response("not json", { status: 502 }),
    ];
    for (const answer of answers) {
      fetch.mockResolvedValueOnce(answer);
      await expect(hogql("select 1")).rejects.toThrow(/PostHog said/);
    }

    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ results: [] }), { status: 200 }));
    await expect(hogql("select 1")).resolves.toEqual([]);
    expect(fetch.mock.calls.at(-1)?.[1]?.headers?.authorization).toBe("Bearer phx_test");
  });

  it("refuse to run without a key", async () => {
    vi.stubEnv("POSTHOG_PERSONAL_API_KEY", "");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const cwd = process.cwd();
    process.chdir("/");
    try {
      await expect(hogql("select 1")).rejects.toThrow(/POSTHOG_PERSONAL_API_KEY/);
    } finally {
      process.chdir(cwd);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("read the window, rates and tables the same way every time", () => {
    expect(daysArg(undefined)).toBe(7);
    expect(daysArg("1")).toBe(1);
    expect(daysArg("28")).toBe(28);
    expect(daysArg("0")).toBe(7);
    expect(daysArg("-3")).toBe(1);
    expect(daysArg("400")).toBe(90);
    expect(daysArg("2.5")).toBe(2);
    expect(daysArg("seven")).toBe(7);

    expect(failureRate(3, 97, "saves")).toBe("3.0% of 100 saves");
    expect(failureRate(0, 12, "attempts")).toBe("0.0% of 12 attempts");
    // HogQL sums come back null over an empty window.
    expect(failureRate(null, null, "saves")).toBeNull();
    expect(failureRate(0, 0, "saves")).toBeNull();

    const lines = [];
    vi.spyOn(console, "log").mockImplementation((line) => lines.push(line));
    table(["Plan", "People"], [["pro|studio", 3], [null, 0]]);
    expect(lines.join("\n")).toBe("| Plan | People |\n|---|---|\n| pro/studio | 3 |\n| - | 0 |");
  });
});
