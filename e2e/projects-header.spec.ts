import { expect, test } from "./guarded";
import { untilHydrated } from "./hydrated";
import { returningUser, signIn } from "./account";

/**
 * The Recipes / Projects switch on /projects shares the title's row whenever
 * the two fit side by side, and drops below the title only when they don't.
 * It used to stack on every phone, even at 390px where there was room to spare.
 *
 * The rule, not one width: at each width and for both titles, work out from the
 * title's and the switch's own widths whether they fit on one line, and check
 * the page does exactly that.
 */
// Skipped while the switch is hidden (RECIPES_VIEW_SHOWN in app/projects/page.tsx,
// Amelia 2026-12-13). Turn it back on with the switch.
test.skip("the Recipes / Projects switch sits beside the title when it fits, below it when it doesn't", async ({
  page,
  request,
}) => {
  const { email } = await returningUser(request);
  await signIn(page, email);
  await page.goto("/projects");

  const header = page.locator("main > header").first();
  const title = header.getByRole("heading", { level: 1 });
  const switcher = header.getByRole("group", { name: "Show" });
  await untilHydrated(switcher.getByRole("button", { name: "Recipes" }));

  const outcomes: string[] = [];
  for (const view of ["Recipes", "Projects"] as const) {
    await switcher.getByRole("button", { name: view }).click();
    await expect(switcher.getByRole("button", { name: view })).toHaveAttribute("aria-pressed", "true");

    for (const width of [430, 390, 375, 360, 320, 280]) {
      await page.setViewportSize({ width, height: 800 });
      const layout = await header.evaluate((el) => {
        const heading = el.querySelector("h1")!;
        const titleGroup = heading.parentElement!;
        const group = el.querySelector('[role="group"]')!;
        const style = getComputedStyle(el);
        const gap = parseFloat(style.columnGap) || 0;
        const inner = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        // Widths each would take on a line of its own: the title group's children laid
        // end to end, and the switch's own content width.
        const titleWidth = Array.from(titleGroup.children).reduce(
          (sum, child, index) =>
            sum + child.getBoundingClientRect().width + (index ? parseFloat(getComputedStyle(titleGroup).columnGap) || 0 : 0),
          0,
        );
        const range = document.createRange();
        range.selectNodeContents(heading);
        const textWidth = range.getBoundingClientRect().width;
        const titleNatural = titleWidth - heading.getBoundingClientRect().width + textWidth;
        const switchWidth = group.getBoundingClientRect().width;
        const t = heading.getBoundingClientRect();
        const s = group.getBoundingClientRect();
        return {
          fits: titleNatural + gap + switchWidth <= inner + 0.5,
          // Same row: the two boxes overlap vertically.
          sameRow: s.top < t.bottom && t.top < s.bottom,
          switchBelow: s.top >= t.bottom - 0.5,
        };
      });
      const where = layout.sameRow ? "beside" : layout.switchBelow ? "below" : "above";
      outcomes.push(`${view} @${width}: ${layout.fits ? "fits" : "too narrow"}, switch ${where}`);
      expect(where, `${view} at ${width}px: ${layout.fits ? "fits" : "too narrow"}`).toBe(layout.fits ? "beside" : "below");
    }
  }

  // Not a vacuous pass: an ordinary phone fits both, the narrowest doesn't.
  expect(outcomes).toContain("Recipes @390: fits, switch beside");
  expect(outcomes.some((line) => line.includes("too narrow"))).toBe(true);
});
