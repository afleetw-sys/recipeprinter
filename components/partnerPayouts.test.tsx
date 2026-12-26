// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PartnerPayouts } from "@/components/PartnerPayouts";
import { payoutDashboardLink, payoutSetupLink, type PartnerPayout } from "@/lib/partner";

vi.mock("@/lib/partner", async (original) => ({
  ...(await original<typeof import("@/lib/partner")>()),
  payoutSetupLink: vi.fn(),
  payoutDashboardLink: vi.fn(),
}));

const assign = vi.fn();
beforeEach(() => {
  vi.stubGlobal("location", { ...window.location, assign });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("each status opens the right Stripe page, or none", async () => {
  vi.mocked(payoutSetupLink).mockResolvedValue({ ok: true, url: "https://stripe.test/setup" });
  vi.mocked(payoutDashboardLink).mockResolvedValue({ ok: true, url: "https://stripe.test/home" });
  const opens: Record<PartnerPayout["status"], string | null> = {
    none: "https://stripe.test/setup",
    incomplete: "https://stripe.test/setup",
    ready: "https://stripe.test/home",
    review: null,
    unsupported: null,
  };
  for (const [status, url] of Object.entries(opens) as [PartnerPayout["status"], string | null][]) {
    assign.mockClear();
    render(<PartnerPayouts payout={{ status, country: status === "none" ? null : "CA" }} />);
    const button = screen.queryByRole("button");
    expect(Boolean(button), status).toBe(url !== null);
    // The country can only be picked before Stripe has everything.
    expect(Boolean(screen.queryByRole("combobox")), status).toBe(url === "https://stripe.test/setup");
    if (button) {
      fireEvent.click(button);
      await waitFor(() => expect(assign).toHaveBeenCalledWith(url));
    }
    cleanup();
  }
  expect(vi.mocked(payoutSetupLink).mock.calls).toEqual([["US"], ["CA"]]);
});

test("a link that can't be made says so and can be pressed again", async () => {
  vi.mocked(payoutSetupLink)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ok: false, reason: "not_available" })
    .mockResolvedValueOnce({ ok: true, url: "https://stripe.test/setup" });
  render(<PartnerPayouts payout={{ status: "none", country: null }} />);
  const button = screen.getByRole<HTMLButtonElement>("button");
  for (let i = 0; i < 2; i++) {
    fireEvent.click(button);
    expect(await screen.findByRole("alert")).toBeTruthy();
    await waitFor(() => expect(button.disabled).toBe(false));
  }
  fireEvent.click(button);
  await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("alert")).toBeNull();
});
