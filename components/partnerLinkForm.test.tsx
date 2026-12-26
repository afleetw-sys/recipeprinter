// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PartnerLinkForm } from "@/components/PartnerLinkForm";
import { usePartnerMenuRow, rememberPartnerRow } from "@/lib/partnerMenu";
import { setPartnerLink } from "@/lib/partner";

vi.mock("@/lib/partner", async (original) => ({
  ...(await original<typeof import("@/lib/partner")>()),
  setPartnerLink: vi.fn(),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.mocked(setPartnerLink).mockReset();
});

test("a refused name stays in the field to fix, and only an accepted one is saved", async () => {
  const onSaved = vi.fn(async () => undefined);
  render(<PartnerLinkForm suggested="JANE" hint="" action="Get my link" onSaved={onSaved} />);
  const field = screen.getByRole<HTMLInputElement>("textbox");
  const submit = () => fireEvent.click(screen.getByRole("button", { name: "Get my link" }));
  expect(field.value).toBe("jane");

  // Not a possible name: never sent.
  fireEvent.change(field, { target: { value: "J!" } });
  submit();
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(setPartnerLink).not.toHaveBeenCalled();

  fireEvent.change(field, { target: { value: "Jane Cooks" } });
  expect(field.value).toBe("jane-cooks");
  expect(screen.queryByRole("alert")).toBeNull();
  for (const answer of [
    async () => ({ ok: false as const, reason: "taken" as const }),
    async () => Promise.reject(new Error("offline")),
  ]) {
    vi.mocked(setPartnerLink).mockImplementationOnce(answer);
    submit();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(field.value).toBe("jane-cooks");
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button").disabled).toBe(false));
  }
  expect(onSaved).not.toHaveBeenCalled();

  vi.mocked(setPartnerLink).mockResolvedValueOnce({ ok: true, referralLink: "JANE-COOKS" });
  submit();
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
});

test("the menu row this device remembers, including answers kept before Share and earn", () => {
  const row = (uid: string) => renderHook(() => usePartnerMenuRow(uid, false)).result.current;
  localStorage.setItem("rp.partnerRow:old", JSON.stringify({ partner: true, at: Date.now() }));
  localStorage.setItem("rp.partnerRow:old-none", JSON.stringify({ partner: false, at: Date.now() }));
  rememberPartnerRow("gift", "join");
  rememberPartnerRow("joined", "join");
  rememberPartnerRow("joined", "partner");
  expect(["old", "old-none", "gift", "joined", "stranger"].map(row)).toEqual(["partner", null, "join", "partner", null]);
});
