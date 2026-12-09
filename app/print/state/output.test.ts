import { describe, expect, it } from "vitest";
import { cookbookExportReducer, NO_COOKBOOK_EXPORT, type CookbookExportEvent } from "@/app/print/state/output";
import type { PreparedCookbookPages, PreparedPdfFile } from "@/lib/cookbookPdfExport";

/* A cookbook export's steps, each doing what the page used to do field by
 * field before the Output store (docs/print-architecture.md). The dialog
 * reads these fields directly, so a step that forgot one would leave a stale
 * error, a spinner, or a cover prompt on screen. */

const interior = { role: "pages" } as PreparedPdfFile;
const cover = { role: "cover" } as PreparedPdfFile;
const pages = { preset: "hardcover-8x10", file: interior } as unknown as PreparedCookbookPages;

const run = (events: CookbookExportEvent[], from = NO_COOKBOOK_EXPORT) => events.reduce(cookbookExportReducer, from);

describe("a cookbook export, step by step", () => {
  it("a hardcover downloads its interior, waits for the printer's cover size, then downloads the cover", () => {
    const waiting = run([
      { type: "export_started", presetId: "hardcover-8x10" },
      { type: "progress", progress: "rendering-pages" },
      { type: "interior_downloaded", presetId: "hardcover-8x10", file: interior },
      { type: "cover_awaited", pages },
      { type: "settled" },
    ]);
    expect(waiting).toEqual({
      ...NO_COOKBOOK_EXPORT,
      progress: "rendering-pages",
      lastExport: { presetId: "hardcover-8x10", files: [interior] },
      coverPending: pages,
    });
    const done = run(
      [
        { type: "cover_started", presetId: "hardcover-8x10" },
        { type: "cover_downloaded", presetId: "hardcover-8x10", files: [interior, cover] },
        { type: "settled" },
      ],
      waiting,
    );
    expect(done).toEqual({
      ...NO_COOKBOOK_EXPORT,
      progress: "rendering-cover",
      lastExport: { presetId: "hardcover-8x10", files: [interior, cover] },
    });
  });

  it("a new export clears every trace of the last one, and a closed dialog clears its result", () => {
    const failed = run([
      { type: "export_started", presetId: "us-letter" },
      { type: "export_failed", error: "Sign in to download.", needsAuth: true, needsAccount: true },
      { type: "settled" },
    ]);
    expect(failed).toMatchObject({ error: "Sign in to download.", needsAuth: true, needsAccount: true, exportingPreset: null });
    expect(run([{ type: "export_started", presetId: "us-letter" }], { ...failed, coverPending: pages })).toEqual({
      ...NO_COOKBOOK_EXPORT,
      exportingPreset: "us-letter",
    });
    expect(run([{ type: "result_cleared" }], { ...failed, lastExport: { presetId: "us-letter", files: [interior] }, coverPending: pages })).toMatchObject({
      lastExport: null,
      coverPending: null,
      error: null,
    });
  });

  it("a cover that fails keeps the interior and the cover prompt, and says nothing about signing in", () => {
    const before = { ...NO_COOKBOOK_EXPORT, lastExport: { presetId: "hardcover-8x10" as const, files: [interior] }, coverPending: pages };
    const failed = run(
      [
        { type: "cover_started", presetId: "hardcover-8x10" },
        { type: "cover_failed", error: "Your interior pages PDF downloaded, but the cover couldn't be prepared." },
        { type: "settled" },
      ],
      before,
    );
    expect(failed).toMatchObject({ lastExport: before.lastExport, coverPending: pages, needsAuth: false, needsAccount: false, exportingPreset: null });
    expect(failed.error).not.toBeNull();
  });
});
