// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { showDoneToast, onPrintClosedRef } = vi.hoisted(() => ({
  showDoneToast: vi.fn(),
  onPrintClosedRef: { current: null as null | (() => void) },
}));

vi.mock("@/app/print/state/stores", () => ({
  usePageDialogsStore: () => ({ setShowDonateDialog: vi.fn() }),
  useToastStore: () => ({ showDoneToast }),
  usePrintJobStore: () => ({ items: [] }),
  useProjectMetaStore: () => ({ meta: { sections: [] } }),
  usePrintOutputStore: () => ({ onPrintClosedRef }),
}));
vi.mock("@/lib/soloPrintCount", () => ({ recordFinishedPrint: vi.fn() }));

import { usePrintReadiness } from "@/app/print/features/print-button/usePrintReadiness";

/**
 * "Ready for your next recipe?" came up after every card print and download
 * (Amelia, 2026-12-22: "should not show after every export… maybe we don't
 * need it at all"). Finishing an export says nothing, for free and Pro alike.
 */
describe("after a card print closes", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each([{ signedIn: false }, { signedIn: true }])("shows no next-recipe toast (signed in: $signedIn)", ({ signedIn }) => {
    showDoneToast.mockClear();
    renderHook(() =>
      usePrintReadiness({
        bookImageOf: () => undefined,
        cookbookMode: false,
        navItems: [],
        printLayoutReady: true,
        cookPilotUser: signedIn ? ({ uid: "u1" } as never) : null,
        cookPilotAuthReady: true,
        customerInfoStatus: "loaded" as never,
        profileSettledUid: signedIn ? "u1" : null,
      } as Parameters<typeof usePrintReadiness>[0]),
    );
    onPrintClosedRef.current?.();
    vi.advanceTimersByTime(5_000);
    expect(showDoneToast).not.toHaveBeenCalled();
  });
});
