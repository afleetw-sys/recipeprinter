// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { User } from "firebase/auth";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import { bookOrStudioCopy, STUDIO_ADDON_CARDS, studioUpgradeCopy, STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";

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
    const go = () => fireEvent.click(document.querySelector("[data-studio-addon-continue]")!);
    // The add-on is picked to start with.
    go();
    expect(onAddStudio).toHaveBeenCalledTimes(1);
    fireEvent.click(document.querySelector('[data-studio-addon="year"]')!);
    go();
    expect(onSwitchPlan).toHaveBeenCalledTimes(1);
    // A cook with no book to buy isn't offered one.
    expect(document.querySelector('[data-studio-addon="book"]')).toBeNull();
    expect(onChoose).not.toHaveBeenCalled();
  });

  test("shows the add-on's monthly price", () => {
    open();
    expect(document.querySelector('[data-studio-addon="add"]')!.textContent).toContain("$5");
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

/**
 * A Pro Annual member who can still buy this book once (lib/access/plans
 * "book_or_studio") lost that option when the add-on dialog took over every
 * Studio door for them (Cindy, 2026-12-19). Both offers apply to them, so
 * both are in the one dialog, whichever way the book qualifies.
 */
describe("Pro Annual member whose book can still be bought once", () => {
  for (const startedThisBook of [true, false]) {
    test(`offers the book beside the add-on, and buying it takes the book (${startedThisBook ? "book started before Studio" : "window to January 31"})`, () => {
      const onFreeWay = vi.fn();
      const onAddStudio = vi.fn();
      const onChoose = vi.fn();
      render(
        <ProUpgradeDialog
          {...bookOrStudioCopy("$19.99", { trigger: STUDIO_TRIGGERS.cover, startedThisBook })}
          onClose={() => {}}
          onChoose={onChoose}
          onFreeWay={onFreeWay}
          busy={false}
          cookPilotUser={user}
          plan="studio"
          onSwitchPlan={() => {}}
          onAddStudio={onAddStudio}
        />,
      );
      const book = document.querySelector('[data-studio-addon="book"]');
      expect(book).not.toBeNull();
      expect(screen.getByText("$19.99")).toBeTruthy();
      // Only a book bought through the window says when the offer ends.
      expect(Boolean(document.querySelector("[data-book-offer-ends]"))).toBe(!startedThisBook);

      fireEvent.click(book!);
      fireEvent.click(document.querySelector("[data-studio-addon-continue]")!);
      expect(onFreeWay).toHaveBeenCalledWith(expect.objectContaining({ kind: "buy_book" }));
      expect(onAddStudio).not.toHaveBeenCalled();
      expect(onChoose).not.toHaveBeenCalled();
      cleanup();
    });
  }
});
