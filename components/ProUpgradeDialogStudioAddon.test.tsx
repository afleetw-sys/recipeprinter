// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { User } from "firebase/auth";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import { STUDIO_ADDON_CARDS, studioUpgradeCopy, STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";

vi.mock("@/lib/analytics", () => ({ track: () => {} }));

/**
 * A paying Pro Annual member's Studio dialog (lib/studioAddon.ts; Amelia,
 * 2026-12-18): Studio added beside the year, or the year switched to Studio
 * Annual. Never a checkout for full Studio on top of their Pro.
 */
const user = { uid: "u1", email: "cook@example.test" } as unknown as User;

function open({ addStudio = true, from = "cover" }: { addStudio?: boolean; from?: "cover" | "settings" } = {}) {
  const onChoose = vi.fn();
  const onAddStudio = vi.fn();
  const onSwitchPlan = vi.fn();
  render(
    <ProUpgradeDialog
      // Settings passes no copy, so the dialog's default (Pro's) title.
      {...(from === "cover" ? studioUpgradeCopy(STUDIO_TRIGGERS.cover) : {})}
      onClose={() => {}}
      onChoose={onChoose}
      busy={false}
      cookPilotUser={user}
      plan="studio"
      onSwitchPlan={onSwitchPlan}
      onAddStudio={addStudio ? onAddStudio : undefined}
    />,
  );
  return { onChoose, onAddStudio, onSwitchPlan };
}

afterEach(cleanup);

describe("Studio dialog for a Pro Annual member", () => {
  test("adding Studio buys the add-on; the year goes to the portal; nothing starts a full Studio checkout", () => {
    const { onChoose, onAddStudio, onSwitchPlan } = open();
    fireEvent.click(document.querySelector('[data-studio-addon="add"]')!);
    expect(onAddStudio).toHaveBeenCalledTimes(1);
    fireEvent.click(document.querySelector('[data-studio-addon="year"]')!);
    expect(onSwitchPlan).toHaveBeenCalledTimes(1);
    expect(onChoose).not.toHaveBeenCalled();
  });

  test("shows the add-on's monthly price", () => {
    open();
    expect(screen.getByText("$5")).toBeTruthy();
  });

  test("the heading sells Studio: the opening tool's title, never Pro's", () => {
    open({ from: "settings" });
    expect(document.getElementById("pro-upgrade-title")!.textContent).toBe(STUDIO_ADDON_CARDS.title);
    cleanup();
    open({ from: "cover" });
    expect(document.getElementById("pro-upgrade-title")!.textContent).toBe(studioUpgradeCopy(STUDIO_TRIGGERS.cover).title);
  });

  test("anyone else gets the usual Studio dialog, with no add-on", () => {
    open({ addStudio: false });
    expect(document.querySelector("[data-studio-addon]")).toBeNull();
  });
});
