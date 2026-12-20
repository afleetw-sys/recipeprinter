// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { QueueItem } from "@/types/recipe";

const { prepareCookbookPages, dispatchExport, job } = vi.hoisted(() => ({
  prepareCookbookPages: vi.fn(async () => ({
    project: {},
    preset: "us-letter",
    file: { name: "book.pdf", downloadUrl: "https://example.test/book.pdf", role: "pages" },
    pageCount: 4,
    coversInline: true,
  })),
  dispatchExport: vi.fn(),
  job: { items: [] as unknown[] },
}));

vi.mock("@/lib/cookbookPdfExport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cookbookPdfExport")>()),
  prepareCookbookPages,
  prepareCookbookCover: vi.fn(),
  downloadPreparedFile: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

vi.mock("@/app/print/state/stores", () => ({
  usePrintOutputStore: () => ({ cardDownloadBusy: false, setCardDownloadBusy: vi.fn() }),
  useCookbookExportStore: () => ({ dispatchExport }),
  usePrintJobStore: () => ({ items: job.items }),
  useProjectMetaStore: () => ({
    meta: { sections: [], cover: { title: "Grandma's Kitchen" } },
    setCookbookPreset: vi.fn(),
    updateSection: vi.fn(),
  }),
  useToastStore: () => ({ setToastTone: vi.fn(), setToastMessage: vi.fn(), showErrorToast: vi.fn() }),
}));

import { useExportActions } from "@/app/print/features/print-button/useExportActions";

const RECIPE = { id: "r1", url: "", status: "ready", recipe: { title: "Soup", ingredients: ["water"], instructions: [] } } as unknown as QueueItem;

/**
 * A cookbook downloads whatever it holds. A book with no recipes yet is its
 * cover and front pages, and Download in the print dialog used to do nothing
 * at all for one: no file, no error (Amelia, 2026-12-11).
 */
describe("downloading a cookbook", () => {
  it.each([
    { what: "with no recipes yet", queue: [] as QueueItem[] },
    { what: "with recipes", queue: [RECIPE] },
  ])("renders the book $what", async ({ queue }) => {
    job.items = queue;
    prepareCookbookPages.mockClear();
    const { result } = renderHook(() =>
      useExportActions({
        proLocked: false,
        proLockFeature: () => "theme",
        openProUpgradeDialog: vi.fn(),
        choosePrintPrimary: vi.fn(),
        sections: [],
        currentLayoutSettings: () => ({
          cardSize: "letter",
          template: "bistro",
          doubleSided: false,
          showPhoto: true,
          showSourceUrl: true,
          showCutLines: false,
          showDescription: true,
        }),
        revenueCatUserId: null,
        browserHasPro: false,
        offerFeedbackDialog: vi.fn(),
        printBlocked: false,
        sheets: [],
        cookbookAccessReady: async () => true,
        cookbookProjectId: "book-1",
        cookPilotUser: null,
        downloadsEveryBook: true,
      }),
    );
    await act(() => result.current.exportCookbookAs("us-letter"));
    expect(prepareCookbookPages).toHaveBeenCalledTimes(1);
  });
});
