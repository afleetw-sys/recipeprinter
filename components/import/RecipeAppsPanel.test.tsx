// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecipeAppsPanel } from "@/components/import/RecipeAppsPanel";

// Signed out: the Paprika card needs no account, and this keeps Firebase out.
vi.mock("@/components/CookPilotAuth", () => ({
  useCookPilotAuth: () => ({ user: null, ready: true }),
}));

// The Pro upgrade hook starts cookbooks through Next's router, which only a
// real page mounts.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

describe("Opening a Paprika export through the file window", () => {
  // Kurt (Mac Safari, 2026-12-07) opened the file window five times and no
  // pick ever reached the page. One way that happens: Safari's window filters
  // by the macOS file type it maps `accept` to, and Paprika installs claim
  // that extension under their own types, so a real export can fail the
  // filter. Our own file-name check is the only filter, on every way in.
  it("never lets the browser's file-type filter decide, on the card or the drop zone", () => {
    for (const primarySource of [undefined, "paprika"] as const) {
      render(
        <RecipeAppsPanel
          items={[]}
          onAddRecipes={() => 0}
          commitLabel="Add"
          singleSelect={false}
          primarySource={primarySource}
        />,
      );
      const label = primarySource ?? "recipe apps card";
      const inputs = document.querySelectorAll<HTMLInputElement>('input[type="file"]');
      expect(inputs.length, label).toBeGreaterThan(0);
      inputs.forEach((input) => expect(input.getAttribute("accept"), label).toBeNull());
      cleanup();
    }
  });
});
