// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipePrinterUserProfile } from "@/lib/recipePrinterUserProfile";

const loadProfile = vi.fn<(uid: string) => Promise<RecipePrinterUserProfile>>();
const track = vi.fn();
const markAccount = vi.fn();

vi.mock("@/components/CookPilotAuth", () => ({
  useCookPilotAuth: () => ({ user: { uid: "u1", isAnonymous: false }, ready: true }),
}));
vi.mock("@/lib/recipePrinterUserProfile", () => ({
  loadRecipePrinterUserProfile: (uid: string) => loadProfile(uid),
}));
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));
vi.mock("@/lib/proCancelAsked", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/proCancelAsked")>();
  return {
    ...actual,
    markProCancelAsked: (uid: string) => {
      markAccount(uid);
      window.localStorage.setItem("rp:pro-cancel-asked-at", "1");
      return Promise.resolve();
    },
  };
});

import { ProCancelReasonCheck } from "@/components/ProCancelReasonCheck";
import { PRO_CHANGED_EVENT } from "@/lib/proWelcome";

function profile(willRenew: boolean | null, askedAt: number | null = null): RecipePrinterUserProfile {
  return {
    mirroredEntitlements: { pro: { active: true, expiresAtMs: null, productIdentifier: "pro_monthly", willRenew } },
    syncedAtMs: null,
    firstCookbookGrantedAt: null,
    cancelQuestionAskedAt: askedAt,
  };
}

const title = () => screen.queryByRole("heading", { name: /cancel/i });

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  loadProfile.mockReset();
  track.mockReset();
  markAccount.mockReset();
});
afterEach(cleanup);

describe("ProCancelReasonCheck", () => {
  it("asks a cancelled member once, marks it asked as it opens, and records the answer", async () => {
    loadProfile.mockResolvedValue(profile(false));
    const first = render(<ProCancelReasonCheck />);
    await waitFor(() => expect(title()).not.toBeNull());
    expect(markAccount).toHaveBeenCalledWith("u1");
    expect(track).toHaveBeenCalledWith("pro_cancel_reason_asked", { plan: "pro" });

    fireEvent.click(screen.getByRole("button", { name: "Other" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Moving to paper  " } });
    fireEvent.submit(screen.getByRole("textbox").closest("form")!);
    expect(track).toHaveBeenCalledWith("pro_cancel_reason_answered", {
      plan: "pro",
      reason: "other",
      detail: "Moving to paper",
    });
    expect(title()).toBeNull();
    first.unmount();

    // A new tab, the portal visited again: never a second time.
    window.sessionStorage.clear();
    loadProfile.mockClear();
    render(<ProCancelReasonCheck />);
    act(() => void window.dispatchEvent(new Event(PRO_CHANGED_EVENT)));
    await Promise.resolve();
    expect(loadProfile).not.toHaveBeenCalled();
    expect(title()).toBeNull();
  });

  it("asks right after a cancel in the portal, not before", async () => {
    loadProfile.mockResolvedValue(profile(true));
    render(<ProCancelReasonCheck />);
    await waitFor(() => expect(loadProfile).toHaveBeenCalledTimes(1));
    expect(title()).toBeNull();

    loadProfile.mockResolvedValue(profile(false));
    act(() => void window.dispatchEvent(new Event(PRO_CHANGED_EVENT)));
    await waitFor(() => expect(title()).not.toBeNull());
  });

  it("never asks when another device already asked, and remembers that here", async () => {
    loadProfile.mockResolvedValue(profile(false, 1_700_000_000_000));
    render(<ProCancelReasonCheck />);
    await waitFor(() => expect(window.localStorage.getItem("rp:pro-cancel-asked-at")).not.toBeNull());
    expect(title()).toBeNull();
    expect(track).not.toHaveBeenCalled();
  });

  it("reads the account once per tab session", async () => {
    loadProfile.mockResolvedValue(profile(true));
    const first = render(<ProCancelReasonCheck />);
    await waitFor(() => expect(loadProfile).toHaveBeenCalledTimes(1));
    first.unmount();
    render(<ProCancelReasonCheck />);
    await Promise.resolve();
    expect(loadProfile).toHaveBeenCalledTimes(1);
  });
});
