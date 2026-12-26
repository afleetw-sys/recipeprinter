// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import { CUSTOMIZE_TRIGGER, IMAGE_IMPORT_LIMIT_TRIGGER, IMPORT_LIMIT_TRIGGER, MULTI_RECIPE_FOUND_TRIGGER, PRINT_ALL_CONTEXT, proUpgradeCopy, REMOVE_BRANDING_TRIGGER } from "@/lib/proUpgradeCopy";
import type { ProLockReason } from "@/lib/recipePrinterPurchases";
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
function open(
  trigger: string,
  { inBook = false, freeWay = false, reasons = trigger === "print_button" ? ["card_size"] : [], plans }: { inBook?: boolean; freeWay?: boolean; reasons?: ProLockReason[]; plans?: "both" | "pro" } = {},
) {
  const offer = upgradeOfferFor(trigger, "free", inBook)!;
  const studioWords = offer.start === "studio" && offer.layout !== "choice";
  const copy = studioWords
    ? studioUpgradeCopy(trigger === STUDIO_TRIGGERS.cover ? trigger : STUDIO_TRIGGERS.general)
    : proUpgradeCopy(reasons, trigger, { limit: 10, nextFreeAt: null }, { count: 6, source: "url" }, {
        revertable: true,
        reusable: true,
        swappable: true,
        soloable: true,
        anotherWay: true,
        inCookbook: inBook,
      });
  const onChoose = vi.fn();
  const onFreeWay = vi.fn();
  render(
    <ProUpgradeDialog
      {...copy}
      {...(plans ? { proLedPlans: plans } : {})}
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

/** In a cookbook Studio is the plan picked. */
describe("inside a cookbook, and at a cookbook tool", () => {
  // The recipe cards' dialog, with Studio picked (Amelia, 2026-12-24 and 26).
  test.each([IMPORT_LIMIT_TRIGGER, IMAGE_IMPORT_LIMIT_TRIGGER])("%s is the recipe cards' dialog, opening on Studio", (trigger) => {
    open(trigger, { freeWay: true });
    const said = () => [screen.getByRole("heading").textContent, document.querySelector("[data-free-way]")!.closest("p")!.textContent, radios().map((radio) => radio.textContent)];
    const onCards = said();
    cleanup();
    const { onChoose } = open(trigger, { inBook: true, freeWay: true });
    expect(said()).toEqual(onCards);
    expect(checked()).toHaveLength(1);
    expect(checked()[0].textContent).toContain("Studio");
    fireEvent.click(getButtons()[0]);
    fireEvent.click(radios()[0]);
    fireEvent.click(getButtons()[0]);
    expect(onChoose.mock.calls).toEqual([["annual", "studio"], ["annual", "pro"]]);
  });

  // One layout for every door both plans open (Amelia, 2026-12-26).
  test.each([
    ["a customized theme", CUSTOMIZE_TRIGGER, ["font_size"]],
    ["a customized Pro theme", CUSTOMIZE_TRIGGER, ["theme", "font_size"]],
    ["the branding", REMOVE_BRANDING_TRIGGER, []],
    ["out of imports", IMPORT_LIMIT_TRIGGER, []],
    ["the photo limit", IMAGE_IMPORT_LIMIT_TRIGGER, []],
  ] as [string, string, ProLockReason[]][])("%s: the plans side by side, one list, and the free way in the line", (_name, trigger, reasons) => {
    const { copy, onChoose, onFreeWay } = open(trigger, { inBook: true, freeWay: true, reasons });
    const plans = screen.getByRole("radiogroup", { name: "Plan" }).querySelectorAll("[role=radio]");
    const lines = () => screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(checked()).toEqual([plans[1]]);
    // Only the picked plan's lines are on the page, not the other's hidden.
    expect(lines()).toEqual(copy.studioLed);
    const link = document.querySelectorAll<HTMLButtonElement>("[data-free-way]");
    expect(link).toHaveLength(1);
    expect(link[0].closest("p")!.textContent).toContain(copy.freeWay!.sentence);
    fireEvent.click(getButtons()[0]);
    fireEvent.click(plans[0]);
    expect(lines()).toEqual(copy.proLed);
    fireEvent.click(getButtons()[0]);
    expect(onChoose.mock.calls).toEqual([["annual", "studio"], ["annual", "pro"]]);
    fireEvent.click(link[0]);
    expect(onFreeWay).toHaveBeenCalledOnce();
    // They were working on a book, not printing.
    const button = getButtons()[0].textContent;
    expect(`${screen.getByRole("heading").textContent} ${link[0].textContent} ${button}`).not.toMatch(/\b(print|download)/i);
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

/** The four doors that sell both plans as equals (Amelia, 2026-12-24). */
describe.each([
  ["Add more", "add_more_recipes", ["multi_recipe"]],
  ["out of imports", IMPORT_LIMIT_TRIGGER, []],
  ["the hourly photo limit", IMAGE_IMPORT_LIMIT_TRIGGER, []],
  ["several recipes found", MULTI_RECIPE_FOUND_TRIGGER, ["multi_recipe"]],
] as [string, string, ProLockReason[]][])("%s offers Pro and Studio side by side", (_name, trigger, reasons) => {
  const plan = (name: string) => screen.getByRole("radiogroup", { name: "Plan" }).querySelectorAll<HTMLButtonElement>("[role=radio]")[name === "pro" ? 0 : 1];
  const lines = () => screen.getAllByRole("listitem").map((item) => item.textContent);

  test("opens on Pro by the year, and Studio is a press away at the same period", () => {
    const { onChoose } = open(trigger, { reasons });
    expect(checked()).toEqual([plan("pro")]);
    // Both prices are there to compare, each with what its year costs.
    expect(plan("studio").textContent).toContain("$79.99");
    expect(document.querySelector("[data-switch-plan]")).toBeNull();
    expect(checked()[0].textContent).toContain("$39.99");
    const proLines = lines();
    fireEvent.click(plan("studio"));
    expect(track).toHaveBeenCalledWith("upgrade_plan_switched", expect.objectContaining({ plan: "studio" }));
    expect(checked()[0].textContent).toContain("$79.99");
    // What stopped them leads for either plan; the rest is the plan's own.
    expect(lines()[0]).toBe(proLines[0]);
    expect(lines().slice(1)).not.toEqual(proLines.slice(1));
    fireEvent.click(getButtons()[0]);
    // Monthly picked on Studio is still Monthly back on Pro.
    fireEvent.click(screen.getByRole("switch"));
    expect(plan("pro").textContent).not.toContain("$39.99");
    fireEvent.click(plan("pro"));
    fireEvent.click(getButtons()[0]);
    expect(onChoose.mock.calls).toEqual([["annual", "studio"], ["monthly", "pro"]]);
  });

  test("keeps its free way, once", () => {
    const { onFreeWay } = open(trigger, { reasons, freeWay: true });
    expect(document.querySelectorAll("[data-free-way]")).toHaveLength(1);
    fireEvent.click(document.querySelector("[data-free-way]")!);
    expect(onFreeWay).toHaveBeenCalledOnce();
  });
});

test("printing several recipes sells Pro, with Studio at the foot at the period picked", () => {
  const { onChoose } = open("print_button", { reasons: ["multi_recipe"] });
  expect(screen.queryByRole("radiogroup", { name: "Plan" })).toBeNull();
  fireEvent.click(document.querySelector("[data-switch-plan]")!);
  expect(checked()[0].textContent).toContain("$79.99");
  fireEvent.click(getButtons()[0]);
  expect(onChoose).toHaveBeenCalledExactlyOnceWith("annual", "studio");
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

/** The doors that stop a print, in both presentations
    (Amelia, 2026-12-24): only how the plans are shown may differ. */
describe.each([
  ["4×6 cards", "print_button", ["card_size"]],
  ["a Pro theme", "print_button", ["theme"]],
  ["a customized theme", "print_button", ["font_size"]],
  ["a Pro theme on 4×6 cards", "print_button", ["theme", "card_size"]],
  ["several recipes", "print_button", ["multi_recipe"]],
  ["a Pro theme to download", "download_button", ["theme"]],
  ["the branding", REMOVE_BRANDING_TRIGGER, []],
] as [string, string, ProLockReason[]][])("%s, Pro first or side by side", (_name, trigger, reasons) => {
  const pickStudio = (plans: "both" | "pro") =>
    fireEvent.click(plans === "both" ? screen.getByRole("radiogroup", { name: "Plan" }).querySelectorAll("[role=radio]")[1] : document.querySelector("[data-switch-plan]")!);
  const said = () => ({
    title: screen.getByRole("heading").textContent,
    line: document.querySelector("[data-free-way]")!.closest("p")!.textContent,
    list: screen.getAllByRole("listitem").map((item) => item.textContent),
    button: getButtons()[0].textContent,
  });

  test("says the same on either plan, and buys the plan and period shown", () => {
    const seen = (["pro", "both"] as const).map((plans) => {
      const { onChoose, onFreeWay } = open(trigger, { reasons, plans, freeWay: true });
      const pro = said();
      expect(checked()[0].textContent).toContain("$39.99");
      expect(document.querySelectorAll("[data-free-way]")).toHaveLength(1);
      fireEvent.click(getButtons()[0]);
      pickStudio(plans);
      const studio = said();
      // Still yearly, and nothing on screen says the feature needs Pro.
      expect(checked()[0].textContent).toContain("$79.99");
      expect(studio.title).toBe(pro.title);
      expect(`${studio.line} ${studio.button}`).not.toMatch(/\bPro\b/);
      expect(studio.list[0]).toBe(pro.list[0]);
      fireEvent.click(getButtons()[0]);
      expect(onChoose.mock.calls).toEqual([["annual", "pro"], ["annual", "studio"]]);
      fireEvent.click(document.querySelector("[data-free-way]")!);
      expect(onFreeWay).toHaveBeenCalledOnce();
      // Both ways are told apart in the numbers, by what was on screen.
      const presentation = plans === "both" ? "side_by_side" : "pro_first";
      expect(track).toHaveBeenCalledWith("pro_continue_clicked", expect.objectContaining({ trigger, presentation }));
      cleanup();
      return { pro, studio };
    });
    expect(seen[0]).toEqual(seen[1]);
  });
});

/** The line under the title is about the plan that's picked (Amelia,
    2026-12-24). Recipe apps' line went on saying Pro with Studio picked,
    because what's free follows it. */
test("no door's line says a feature is Pro's while Studio is picked", () => {
  const doors: [string, string | undefined][] = [
    ["recipe_apps_upgrade", PRINT_ALL_CONTEXT],
    ...(["print_button", "download_button", CUSTOMIZE_TRIGGER] as const).flatMap((trigger) =>
      ([["theme"], ["card_size"], ["font_size"], ["multi_recipe"], ["theme", "card_size"], ["theme", "card_size", "font_size", "multi_recipe"]] as ProLockReason[][]).map(
        (reasons): [string, string | undefined] => [trigger, proUpgradeCopy(reasons, trigger).context],
      ),
    ),
    ["add_more_recipes", proUpgradeCopy(["multi_recipe"], "add_more_recipes").context],
    [REMOVE_BRANDING_TRIGGER, proUpgradeCopy([], REMOVE_BRANDING_TRIGGER).context],
    [IMPORT_LIMIT_TRIGGER, proUpgradeCopy([], IMPORT_LIMIT_TRIGGER).context],
    [IMAGE_IMPORT_LIMIT_TRIGGER, proUpgradeCopy([], IMAGE_IMPORT_LIMIT_TRIGGER).context],
    [MULTI_RECIPE_FOUND_TRIGGER, proUpgradeCopy([], MULTI_RECIPE_FOUND_TRIGGER, null, { count: 3, source: "url" }).context],
  ];
  for (const [trigger, context] of doors) {
    render(<ProUpgradeDialog onClose={vi.fn()} onChoose={vi.fn()} busy={false} cookPilotUser={null} offer={upgradeOfferFor(trigger, "free")!} trigger={trigger} title="A title" context={context} />);
    const line = () => screen.getByRole("heading").nextElementSibling!.textContent!;
    const pro = line();
    fireEvent.click(document.querySelector("[data-switch-plan]")!);
    const studio = line();
    if (/\bPro\b/.test(pro)) expect(studio, `${trigger}: ${pro}`).toContain("Studio");
    fireEvent.click(document.querySelector("[data-switch-plan]")!);
    expect(line(), trigger).toBe(pro);
    cleanup();
  }
});
