// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { flushQueueWrites, useQueue, type AddImportOptions } from "@/lib/queue";
import { IMPORT_METER_CALLABLE } from "@/lib/importMeter";
import { BOOK_PHOTOS_PAUSED_MESSAGE } from "@/lib/imageImportQuota";

/**
 * CookPilot's hourly photo limit, as the cook meets it.
 *
 * 2026-11-30: a cook filling a cookbook on an iPhone got "You've already done
 * 10 image imports this hour" as a failed import. The page had sent
 * `forCookbook`, but the deployed function ignored it, so the limit is
 * answered here too, whatever the backend does:
 *   - outside a cookbook, a free cook sees only the Pro offer, never a failed
 *     import;
 *   - inside a cookbook (or one being built in the same tick), no hourly limit
 *     and no Pro offer, only a neutral "try again shortly".
 *
 * Only the network is a mock. Never a live import: those bill ScraperAPI.
 */

const { callable, track, recordFailedImport } = vi.hoisted(() => ({
  callable: vi.fn(),
  track: vi.fn(),
  recordFailedImport: vi.fn(),
}));

vi.mock("firebase/functions", () => ({
  httpsCallable: (_fns: unknown, name: string) => (data: unknown) => callable(name, data),
}));
vi.mock("@/lib/firebase/functions", () => ({ getFns: () => ({}) }));
vi.mock("@/lib/appEnvironment", () => ({ isProductionRuntime: () => true }));
vi.mock("@/lib/analytics", () => ({ track, truncateReason: (e: unknown) => String(e) }));
vi.mock("@/lib/failedImportCapture", () => ({
  captureFailedImportImages: vi.fn(() => null),
  recordFailedImport,
}));
vi.mock("@/lib/importCorrections", () => ({ noteImported: vi.fn(), noteRecipeEdited: vi.fn() }));
vi.mock("@/lib/importedPhoto", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/importedPhoto")>()),
  storeImportedPhoto: vi.fn(() => Promise.resolve(undefined)),
}));

const PHOTO_PARSER = "parseRecipeFromImages";
const RESERVED = { mode: "enforce", allowed: true, used: 1, limit: 10 };

/** What the deployed function threw on 2026-11-30, `forCookbook` or not. */
function hourlyLimitError() {
  return Object.assign(
    new Error("You've reached the limit of 10 photo imports an hour. Try again later, or paste the recipe text instead."),
    {
      code: "functions/resource-exhausted",
      details: { reason: "image_hourly_limit", limit: 10, resetsAtMs: Date.now() + 30 * 60_000, pro: false },
    },
  );
}

function failures() {
  return track.mock.calls.filter(([event]) => event === "recipe_import_failed");
}

beforeEach(() => {
  recordFailedImport.mockResolvedValue(undefined);
  callable.mockImplementation((name: string, data: { op?: string }) => {
    if (name === PHOTO_PARSER) return Promise.reject(hourlyLimitError());
    if (name === IMPORT_METER_CALLABLE) return Promise.resolve({ data: data.op === "reserve" ? RESERVED : { ok: true } });
    return Promise.reject(new Error(`unexpected callable ${name}`));
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  flushQueueWrites();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("a photo import at the hourly photo limit", () => {
  test("offers Pro outside a cookbook with no failed import, and inside one never mentions the limit", async () => {
    const cases: Array<{
      where: string;
      gates: { singleRecipeOnly: boolean; cookbookMode?: boolean; importContext?: { context: "cookbook" | "recipe_cards" } };
      opts?: AddImportOptions;
      book: boolean;
    }> = [
      { where: "free recipe cards", gates: { singleRecipeOnly: true, importContext: { context: "recipe_cards" } }, book: false },
      {
        where: "a cookbook",
        gates: { singleRecipeOnly: false, cookbookMode: true, importContext: { context: "cookbook" } },
        book: true,
      },
      { where: "a cookbook built in the same tick", gates: { singleRecipeOnly: true }, opts: { meterExempt: true }, book: true },
    ];

    for (const { where, gates, opts, book } of cases) {
      track.mockClear();
      const onImportLimitReached = vi.fn();
      const hook = renderHook(() => useQueue());
      act(() => hook.result.current.configureImportGates({ ...gates, onImportLimitReached }));
      act(() => hook.result.current.addImages(["data:image/jpeg;base64,AAAA"], "Photo", opts));

      await vi.waitFor(() => expect(failures(), where).toHaveLength(1));
      const items = hook.result.current.items;

      if (book) {
        // An import into a book is metered too, so the meter's settle follows the parse.
        expect(callable, where).toHaveBeenCalledWith(PHOTO_PARSER, expect.objectContaining({ forCookbook: true }));
        expect(onImportLimitReached, where).not.toHaveBeenCalled();
        expect(items, where).toHaveLength(1);
        expect(items[0]?.error, where).toBe(BOOK_PHOTOS_PAUSED_MESSAGE);
        expect(items[0]?.offersPro, where).toBeFalsy();
      } else {
        expect(onImportLimitReached, where).toHaveBeenCalledTimes(1);
        expect(onImportLimitReached, where).toHaveBeenCalledWith(expect.objectContaining({ kind: "image_hourly" }));
        expect(items.filter((item) => item.status === "error"), where).toEqual([]);
      }
      hook.unmount();
      flushQueueWrites();
      window.sessionStorage.clear();
    }
  });
});
