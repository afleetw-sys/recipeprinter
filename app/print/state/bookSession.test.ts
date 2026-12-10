// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ track }));

import { useBookIdentity } from "@/app/print/state/bookSession";

/* The A-1 shadow report (`book_identity_anomaly`) is the evidence the switch
 * waits on. Reporting each kind once per page load meant a harmless report
 * early in a visit hid a harmful one of the same kind later, on another book. */
describe("book_identity_anomaly: one report per kind of anomaly per document", () => {
  it("reports the same anomaly again for a different document, but not twice for one", () => {
    track.mockClear();
    const { result } = renderHook(() => useBookIdentity());
    const identity = () => result.current;
    act(() => identity().resetForAccount("alice"));
    // Saves land before the account was checked: on book-1 twice, then book-2.
    act(() => identity().attach("alice", "book-1", 1, "saved"));
    act(() => identity().attach("alice", "book-1", 2, "saved"));
    act(() => identity().detach("alice", "book-1"));
    act(() => identity().attach("alice", "book-2", 1, "saved"));

    const reports = track.mock.calls.filter(([name]) => name === "book_identity_anomaly").map(([, props]) => props.anomaly);
    expect(reports).toEqual(["saved_unchecked", "saved_unchecked"]);
  });
});
