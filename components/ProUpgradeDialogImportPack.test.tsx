// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { User } from "firebase/auth";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";
import type { UpgradeOffer } from "@/lib/upgradeOffer";

vi.mock("@/lib/analytics", () => ({ track: () => {} }));
// The sign-in step: its heading, and a way to finish signing in.
vi.mock("@/components/CookPilotAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/CookPilotAuth")>()),
  CookPilotLoginDialog: ({
    intro,
    onAuthenticated,
    footer,
  }: {
    intro: { title: string };
    onAuthenticated: () => void;
    footer?: React.ReactNode;
  }) => (
    <div data-signin="">
      <h2 data-signin-title="">{intro.title}</h2>
      <button type="button" data-signin-done="" onClick={onAuthenticated}>
        done
      </button>
      {footer}
    </div>
  ),
}));

/**
 * The import pack in the import limit dialog (docs/import-packs.md): one quiet
 * line under everything Pro's, never a plan card, and never a second checkout
 * while a bought pack is still on its way.
 */
const user = { uid: "u1", email: "cook@example.test" } as unknown as User;
const PRO_LED: UpgradeOffer = { plans: ["pro", "studio"], start: "pro", layout: "choice" };
const PRO_ONLY: UpgradeOffer = { plans: ["pro"], start: "pro", layout: "single" };

function open({
  offer = PRO_LED,
  signedIn = true,
  pack = {},
  withPack = true,
}: { offer?: UpgradeOffer; signedIn?: boolean; pack?: Partial<ImportPackOffer>; withPack?: boolean } = {}) {
  const onChoose = vi.fn();
  const onBuy = vi.fn();
  const importPack: ImportPackOffer = { price: "$2.99", imports: 25, busy: false, pending: false, onAccount: false, onBuy, ...pack };
  render(
    <ProUpgradeDialog
      onClose={() => {}}
      onChoose={onChoose}
      busy={false}
      cookPilotUser={signedIn ? user : null}
      offer={offer}
      importPack={withPack ? importPack : undefined}
    />,
  );
  const line = () => document.querySelector("[data-import-pack]");
  const button = () => line()?.querySelector("button") ?? null;
  return { onChoose, onBuy, line, button };
}

afterEach(cleanup);

describe("import pack in the import limit dialog", () => {
  for (const [layout, offer] of [["Pro-led with Studio tucked", PRO_LED], ["Pro alone", PRO_ONLY]] as const) {
    test(`${layout}: one line at the foot, after Pro's button; pressing it buys the pack, not Pro`, () => {
      const { onChoose, onBuy, line, button } = open({ offer });
      expect(document.querySelectorAll("[data-import-pack]")).toHaveLength(1);
      // Below the primary button: Pro stays first.
      const primary = document.querySelector(".btn-primary")!;
      expect(primary.compareDocumentPosition(line()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(button()!.className).not.toContain("btn-primary");
      expect(button()!.className).toContain("btn-ghost--accent");
      expect(button()!.textContent).toContain("$2.99");
      fireEvent.click(button()!);
      expect(onBuy).toHaveBeenCalledTimes(1);
      expect(onChoose).not.toHaveBeenCalled();
    });
  }

  test("without a pack to offer, there's no line", () => {
    const { line } = open({ withPack: false });
    expect(line()).toBeNull();
  });

  test("a pack on its way: said, with nothing to press, so it can't be bought twice", () => {
    const { button, line } = open({ pack: { pending: true } });
    expect(line()!.querySelector("[role=status]")).not.toBeNull();
    expect(button()).toBeNull();
  });

  test("busy: the line can't be pressed again", () => {
    const { button } = open({ pack: { busy: true } });
    expect(button()!.hasAttribute("disabled")).toBe(true);
  });

  test("signed out: pressing it signs in for the pack, and signing in comes back here without starting Pro", () => {
    const { onChoose, onBuy, line } = open({ signedIn: false });
    const proSignInTitle = (() => {
      fireEvent.click(document.querySelector(".btn-primary")!);
      const title = document.querySelector("[data-signin-title]")!.textContent;
      fireEvent.click(document.querySelector("[data-signin] .btn-ghost")!);
      return title;
    })();
    fireEvent.click(line()!.querySelector("button")!);
    expect(onBuy).toHaveBeenCalledTimes(1);
    // Worded for the pack, not Pro.
    expect(document.querySelector("[data-signin-title]")!.textContent).not.toBe(proSignInTitle);
    fireEvent.click(document.querySelector("[data-signin-done]")!);
    expect(document.querySelector("[data-signin]")).toBeNull();
    expect(line()).not.toBeNull();
    expect(onChoose).not.toHaveBeenCalled();
  });

  test("signed out with bought imports on the account: the line says to sign in, with its own sign-in heading", () => {
    const offerLine = (() => {
      const { button } = open({ signedIn: false });
      const text = button()!.textContent;
      cleanup();
      return text;
    })();
    const { button, line } = open({ signedIn: false, pack: { onAccount: true } });
    expect(button()!.textContent).not.toBe(offerLine);
    expect(button()!.textContent).not.toContain("$2.99");
    // No "never expire" caption: nothing is being sold.
    expect(line()!.querySelectorAll("p")).toHaveLength(0);
    fireEvent.click(button()!);
    expect(document.querySelector("[data-signin]")).not.toBeNull();
  });
});
