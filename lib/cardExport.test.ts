// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrintProject } from "@/types/recipe";

vi.mock("@/lib/photoStorage", () => ({
  hasAccountSession: () => false,
  isLocalImage: () => false,
  mapProjectPhotoUrls: async (project: PrintProject) => project,
  materializeProjectPhotos: async () => ({ photos: {} }),
}));
vi.mock("@/lib/firebase/client", () => ({ getFirebaseAuth: () => ({ currentUser: null }) }));

import { CardExportError, downloadCards } from "@/lib/cardExport";

const project = { id: "card-export", sections: [] } as unknown as PrintProject;

const refused = () =>
  new Response(JSON.stringify({ error: "needs pro", reason: "needs_pro", needsPro: true, reasons: ["theme"] }), {
    status: 403,
  });
const served = () => new Response(JSON.stringify({ downloadUrl: "https://files.test/card.pdf", fileName: "Card.pdf" }));

describe("downloadCards when the server's Pro mirror lags the browser", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits for the mirror only when the browser believes the customer has Pro", async () => {
    // Just bought Pro: refused twice while the webhook catches up, then served.
    const justBought = vi.fn().mockResolvedValueOnce(refused()).mockResolvedValueOnce(refused()).mockResolvedValue(served());
    vi.stubGlobal("fetch", justBought);
    const download = downloadCards({ project, output: "pdf", revenueCatUserId: "rc-1", browserHasPro: true }).catch(
      (error: unknown) => error,
    );
    await vi.runAllTimersAsync();
    expect(await download).toEqual({ skippedPhotos: [] });
    expect(justBought).toHaveBeenCalledTimes(3);

    // No Pro in the browser either: the refusal comes back at once, one request, no waiting.
    const free = vi.fn().mockImplementation(async () => refused());
    vi.stubGlobal("fetch", free);
    const refusal = downloadCards({ project, output: "pdf", revenueCatUserId: "rc-2", browserHasPro: false }).catch(
      (error: unknown) => error,
    );
    const error = await refusal;
    expect(error).toBeInstanceOf(CardExportError);
    expect(error).toMatchObject({ needsPro: true, reason: "needs_pro", status: 403 });
    expect(free).toHaveBeenCalledTimes(1);
  });
});
