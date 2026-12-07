// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MobileSheet } from "@/components/print/MobileSheet";

/**
 * A closed sheet stays on the page, slid off screen, so it must take no
 * focus: at phone widths (and a desktop zoomed past ~200%) Tab used to walk
 * into the invisible Size and Add sheets and the focus vanished (N4,
 * docs/audit-2026-11-30.md).
 */
describe("MobileSheet: a closed sheet can't be reached", () => {
  afterEach(cleanup);
  function sheet(open: boolean, portal: boolean) {
    const { container, rerender } = render(
      <MobileSheet open={open} onClose={() => {}} title="Size" portal={portal}>
        <button type="button">Letter</button>
      </MobileSheet>,
    );
    const root = portal ? document.body : container;
    return { aside: () => root.querySelector("aside.recipe-mobile-sheet") as HTMLElement, rerender };
  }

  for (const portal of [false, true]) {
    it(portal ? "in a portal" : "in place", () => {
      const { aside, rerender } = sheet(false, portal);
      expect(aside().hasAttribute("inert")).toBe(true);
      rerender(
        <MobileSheet open onClose={() => {}} title="Size" portal={portal}>
          <button type="button">Letter</button>
        </MobileSheet>,
      );
      expect(aside().hasAttribute("inert")).toBe(false);
      rerender(
        <MobileSheet open={false} onClose={() => {}} title="Size" portal={portal}>
          <button type="button">Letter</button>
        </MobileSheet>,
      );
      expect(aside().hasAttribute("inert")).toBe(true);
    });
  }
});
