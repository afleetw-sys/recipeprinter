// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import { IMPORT_LIMIT_TRIGGER, proUpgradeCopy } from "@/lib/proUpgradeCopy";
import { isGeneralUpgradeTrigger, upgradeOfferFor } from "@/lib/upgradeOffer";
import { STUDIO_TRIGGERS, studioUpgradeCopy } from "@/lib/studioUpgradeCopy";

const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track }));
vi.mock("@/components/CookPilotAuth", () => ({ CookPilotLoginDialog: () => null }));
vi.mock("@/lib/proDeclineAsked", () => ({
  loadProDeclineAskedOnAccount: async () => true,
  markProDeclineAsked: async () => {},
  markProPaywallSeen: () => {},
  proDeclineAskedOnDevice: () => true,
  proPaywallSeenBefore: () => false,
}));

afterEach(() => {
  cleanup();
  track.mockClear();
});

/** The dialog as its hosts open it, for a signed-in cook on the free plan. */
function open(trigger: string, { inBook = false, freeWay = false } = {}) {
  const offer = upgradeOfferFor(trigger, "free", inBook)!;
  const studioWords = offer.start === "studio" && offer.layout !== "choice";
  const copy = studioWords
    ? studioUpgradeCopy(trigger === STUDIO_TRIGGERS.cover ? trigger : STUDIO_TRIGGERS.general)
    : proUpgradeCopy(trigger === "print_button" ? ["card_size"] : [], trigger, { limit: 10, nextFreeAt: null }, null, { revertable: true, reusable: true });
  const onChoose = vi.fn();
  const onFreeWay = vi.fn();
  render(
    <ProUpgradeDialog
      {...copy}
      onClose={vi.fn()}
      onChoose={onChoose}
      onFreeWay={freeWay ? onFreeWay : undefined}
      busy={false}
      cookPilotUser={{ uid: "cook-1" } as never}
      offer={offer}
      general={isGeneralUpgradeTrigger(trigger)}
      trigger={trigger}
    />,
  );
  return { copy, onChoose, onFreeWay };
}

const radios = () => screen.queryAllByRole("radio");
const checked = () => radios().filter((radio) => radio.getAttribute("aria-checked") === "true");
const getButtons = () => screen.getAllByRole("button").filter((button) => /^Get /.test(button.textContent ?? ""));

/** Cookbook upgrades keep what they had when the card dialogs went back to
    Pro first (Amelia, 2026-12-24): Studio first, by the month. */
describe("inside a cookbook, and at a cookbook tool", () => {
  test("a Pro feature offers both plans, opening on Studio monthly", () => {
    const { onChoose } = open(IMPORT_LIMIT_TRIGGER, { inBook: true });
    expect(radios()).toHaveLength(2);
    expect(checked()).toHaveLength(1);
    expect(checked()[0].textContent).toContain("Studio");
    fireEvent.click(getButtons()[0]);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("monthly", "studio");
  });

  test("the header's Upgrade has two equal plans, by the month", () => {
    const { onChoose } = open("topbar_button_cookbook", { inBook: true });
    const [pro, studio] = getButtons();
    expect(pro.className).toBe(studio.className);
    fireEvent.click(pro);
    fireEvent.click(studio);
    expect(onChoose.mock.calls).toEqual([["monthly", "pro"], ["monthly", "studio"]]);
  });

  test("a cookbook tool sells Studio alone, by the month", () => {
    const { onChoose } = open(STUDIO_TRIGGERS.cover);
    expect(radios()).toHaveLength(0);
    fireEvent.click(getButtons()[0]);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("monthly", "studio");
  });
});

/** Pro first again for someone printing recipe cards (Amelia, 2026-12-24). */
describe("a Pro feature on recipe cards", () => {
  test("shows its own title and reason, and Pro by the year with the total", () => {
    const { copy, onChoose } = open("print_button");
    expect(screen.getByRole("heading").textContent).toBe(copy.title);
    expect(screen.getByText(copy.context!, { exact: false }).textContent).toContain(copy.freeNote);
    // The only choice is the period: yearly, with what the year costs.
    expect(radios()).toHaveLength(2);
    expect(checked()).toHaveLength(1);
    expect(checked()[0].textContent).toContain("$39.99");
    fireEvent.click(getButtons()[0]);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("annual", "pro");
  });

  test("Monthly is one press away", () => {
    const { onChoose } = open("print_button");
    fireEvent.click(radios().find((radio) => !checked().includes(radio))!);
    fireEvent.click(getButtons()[0]);
    expect(onChoose).toHaveBeenCalledExactlyOnceWith("monthly", "pro");
  });

  test("Studio is a line that quotes the price it opens on, and leads back to Pro as it was", () => {
    const { onChoose } = open("print_button");
    const swap = () => document.querySelector<HTMLButtonElement>("[data-switch-plan]")!;
    expect(swap().dataset.switchPlan).toBe("studio");
    const quoted = swap().textContent!.match(/\$[\d.]+/)![0];
    fireEvent.click(swap());
    expect(checked()[0].textContent).toContain(quoted);
    fireEvent.click(getButtons()[0]);
    expect(onChoose).toHaveBeenLastCalledWith("monthly", "studio");
    fireEvent.click(swap());
    expect(checked()[0].textContent).toContain("$39.99");
  });

  test("the free way is there, and is not drawn as a button", () => {
    const { copy, onFreeWay } = open("print_button", { freeWay: true });
    const link = document.querySelector<HTMLButtonElement>("[data-free-way]")!;
    expect(link.classList.contains("btn")).toBe(false);
    // Once, in the line under the title, not again under the button.
    expect(document.querySelectorAll("[data-free-way]")).toHaveLength(1);
    expect(link.closest("p")!.textContent).toContain(copy.context);
    fireEvent.click(link);
    expect(onFreeWay).toHaveBeenCalledOnce();
  });

  test("closing it is counted, and a dialog left through Continue isn't", () => {
    open("print_button");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(track).toHaveBeenCalledWith("paywall_closed", expect.objectContaining({ trigger: "print_button", plan: "pro", cycle: "annual" }));
    cleanup();
    track.mockClear();
    open("print_button");
    fireEvent.click(getButtons()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(track.mock.calls.map(([name]) => name)).toEqual(["pro_continue_clicked"]);
  });
});

test("the header's Upgrade leads with Pro, yearly, and still sells both", () => {
  const { onChoose } = open("topbar_button");
  const [pro, studio] = getButtons();
  expect(pro.classList.contains("btn-primary")).toBe(true);
  expect(studio.classList.contains("btn-primary")).toBe(false);
  fireEvent.click(pro);
  fireEvent.click(studio);
  expect(onChoose.mock.calls).toEqual([["annual", "pro"], ["annual", "studio"]]);
});
