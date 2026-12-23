import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectionBlocksGoogle,
  failedForNoAnswer,
  noteGoogleFailure,
  resetConnectionBlockForTests,
  subscribeConnectionBlock,
} from "@/lib/googleReachability";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

const err = (code: string, message: string) => Object.assign(new Error(message), { code });

afterEach(() => {
  resetConnectionBlockForTests();
  vi.unstubAllGlobals();
});

describe("which failures mean a request got no answer", () => {
  it.each([
    ["a callable that got no response", err("functions/internal", "internal [0]"), true],
    ["the same, from an older SDK", err("functions/internal", "internal"), true],
    ["Google sign-in that couldn't connect", err("auth/network-request-failed", "Firebase: Error"), true],
    ["a photo upload that gave up retrying", err("storage/retry-limit-exceeded", "Max retry time"), true],
    ["a plain fetch that failed", new TypeError("Failed to fetch"), true],
    ["a function that crashed", err("functions/internal", "INTERNAL [500]"), false],
    ["a refusal by App Check", err("functions/unauthenticated", "Unauthenticated"), false],
    ["a wrong password", err("auth/invalid-credential", "Firebase: Error"), false],
  ])("%s", (_, failure, expected) => {
    expect(failedForNoAnswer(failure)).toBe(expected);
  });
});

describe("the notice", () => {
  function network(ownSite: boolean, google: boolean) {
    const fetch = vi.fn(async (url: string) => {
      const answers = String(url).includes("googleapis.com") ? google : ownSite;
      if (!answers) throw new TypeError("Failed to fetch");
      return { ok: true, status: 200 };
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it("appears only when our site answers and Google doesn't", async () => {
    for (const [ownSite, google, expected] of [
      [true, false, true],
      [true, true, false],
      [false, false, false],
    ] as const) {
      resetConnectionBlockForTests();
      network(ownSite, google);
      const told = vi.fn();
      subscribeConnectionBlock(told);

      noteGoogleFailure(err("auth/network-request-failed", "Firebase: Error"));
      await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(connectionBlocksGoogle()).toBe(expected);
      expect(told).toHaveBeenCalledTimes(expected ? 1 : 0);
    }
  });

  it("isn't checked for a failure that got an answer", () => {
    const fetch = network(true, false);
    noteGoogleFailure(err("auth/invalid-credential", "Firebase: Error"));
    expect(fetch).not.toHaveBeenCalled();
  });
});
