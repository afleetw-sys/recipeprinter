// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { ProWelcomeHost } from "@/components/ProWelcomeHost";
import { announceProWelcome } from "@/lib/proWelcome";

/**
 * The welcome after a purchase or a redeemed gift names the plan that was
 * bought. Buying Studio said "You're on Pro" (Amelia, 2026-12-11), because
 * the welcome only knew one plan.
 */
describe("the welcome names the plan just bought", () => {
  afterEach(cleanup);

  it.each([
    { plan: "pro", gift: false, names: /pro/i, never: /studio/i },
    { plan: "studio", gift: false, names: /studio/i, never: /\bpro\b/i },
    { plan: "pro", gift: true, names: /pro/i, never: /studio/i },
    { plan: "studio", gift: true, names: /studio/i, never: /\bpro\b/i },
  ] as const)("$plan (gift: $gift)", async ({ plan, gift, names, never }) => {
    render(<ProWelcomeHost />);
    act(() => announceProWelcome({ plan, gift }));
    const heading = await screen.findByRole("heading");
    expect(heading.textContent).toMatch(names);
    expect(heading.textContent).not.toMatch(never);
  });
});
