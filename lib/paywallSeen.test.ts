import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track }));

import { PAYWALL_SEEN_DAYS, PAYWALL_SEEN_KEY, paywallSeenRecently, paywallViewed, resetPaywallSeenForTest, UPGRADE_DESIGN } from "@/lib/paywallSeen";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 23, 12);
const viewed = { trigger: "theme_picker", offered: "pro", start: "pro" } as const;

let values: Map<string, string>;

beforeEach(() => {
  resetPaywallSeenForTest();
  track.mockClear();
  values = new Map();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("remembering a paywall", () => {
  it("counts the view and remembers it across pages, for the window and no longer", () => {
    expect(paywallSeenRecently(NOW)).toBe(false);
    paywallViewed(viewed, NOW);
    expect(track).toHaveBeenCalledExactlyOnceWith("paywall_viewed", { ...viewed, design: UPGRADE_DESIGN });

    resetPaywallSeenForTest(); // a new page: only storage is left
    expect(paywallSeenRecently(NOW)).toBe(true);
    expect(paywallSeenRecently(NOW + PAYWALL_SEEN_DAYS * DAY - 1)).toBe(true);
    expect(paywallSeenRecently(NOW + PAYWALL_SEEN_DAYS * DAY)).toBe(false);
  });

  it("a later paywall starts the window again", () => {
    paywallViewed(viewed, NOW);
    paywallViewed(viewed, NOW + 20 * DAY);
    expect(paywallSeenRecently(NOW + 40 * DAY)).toBe(true);
  });

  it.each(["", "1", "yes", "null", "{}", String(NOW + 400 * DAY)])("reads an unusable stored value (%j) as not seen", (stored) => {
    values.set(PAYWALL_SEEN_KEY, stored);
    expect(paywallSeenRecently(NOW)).toBe(false);
  });

  it("still remembers for this page when the browser blocks site data", () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("blocked");
      },
    });
    expect(paywallSeenRecently(NOW)).toBe(false);
    paywallViewed(viewed, NOW);
    expect(paywallSeenRecently(NOW)).toBe(true);
  });
});

/** A paywall that counts itself straight to analytics isn't remembered, and
    its cook gets the pre-print upsell on top. */
it("every paywall is counted through paywallViewed", () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sources(path);
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
  const direct = ["app", "components", "lib"]
    .flatMap(sources)
    .filter((path) => /track\(\s*"paywall_viewed"/.test(readFileSync(path, "utf8")));
  expect(direct).toEqual([join("lib", "paywallSeen.ts")]);
});
