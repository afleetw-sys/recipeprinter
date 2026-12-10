// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";

/**
 * A big import records one `recipe_imported` per recipe, all in the same
 * moment. posthog-js drops anything past 100 events in a burst on the client,
 * so a 142-recipe Paprika import on 2026-12-10 reached PostHog as 99. Runs the
 * real posthog-js, not a mock, because its rate limiter is the thing that drops
 * them.
 */
vi.mock("@/lib/appEnvironment", () => ({ isProductionRuntime: () => true }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("a big import", () => {
  test("every recipe in it reaches PostHog, whichever import path recorded it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })),
    );
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
    vi.useFakeTimers();
    const { initAnalytics, track } = await import("./analytics");
    initAnalytics();
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    // The posthog bundle is a dynamic import; wait until it has booted.
    const { default: posthog } = await import("posthog-js");
    for (let i = 0; i < 100 && !posthog.__loaded; i++) await new Promise((r) => setTimeout(r, 20));
    expect(posthog.__loaded).toBe(true);

    const captured: string[] = [];
    posthog.on("eventCaptured", (event: { event: string }) => captured.push(event.event));

    // The three shapes lib/queue.ts records: a library/file batch, a picked
    // batch (first plus `extra`s), and a roundup (first plus `extra`s).
    const recipes = 250;
    for (let i = 0; i < recipes; i++) track("recipe_imported", { source: "paprika" });
    track("recipe_imported", { source: "paprika" });
    for (let i = 1; i < recipes; i++) track("recipe_imported", { source: "paprika", extra: true });
    track("recipe_imported", { source: "url", importId: "roundup" });
    for (let i = 1; i < recipes; i++) track("recipe_imported", { source: "url", importId: "roundup", extra: true });

    expect(captured.filter((name) => name === "recipe_imported")).toHaveLength(recipes * 3);
  });
});
