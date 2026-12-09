import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, deckSettled } from "./workspace";

/**
 * Opening a cookbook downloads the photos of the pages near the view, not the
 * whole book's.
 *
 * Two things downloaded every photo at full size on a device's first visit
 * (docs/perf-audit-2026-12): the hidden copies that measure each recipe's page
 * split (hidden, but in the view, so their photos load like visible ones), and
 * a print prefetch left over from when a cookbook printed through the browser
 * (it renders on the server now). A 175-recipe photo book was 89 MB.
 *
 * Network behaviour of a real page, so a browser test. Desktop Chromium is
 * enough; the book comes from session storage, so nothing is imported.
 */
test.skip(({ isMobile }) => isMobile, "desktop layout");

const RECIPES = 60;
const PHOTO = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

const recipe = (n: number) => ({
  id: `r${n}`,
  method: "manual",
  source: "test",
  status: "ready",
  title: `Recipe ${n}`,
  addedAt: n,
  recipe: {
    title: `Recipe ${n}`,
    ingredients: [{ raw: "1 cup flour" }, { raw: "2 eggs" }],
    instructions: [{ step: 1, text: "Mix and bake." }],
    image: `http://localhost:4599/e2e-photos/recipe-${n}.jpg`,
  },
});

test("a cookbook with photos downloads only the photos near the view", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const requested = new Set<string>();
  await page.route("http://localhost:4599/e2e-photos/**", (route) => {
    requested.add(route.request().url());
    return route.fulfill({ contentType: "image/jpeg", body: PHOTO });
  });
  await page.addInitScript((items) => {
    if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
    const queue = JSON.parse(items) as Array<{ id: string }>;
    sessionStorage.setItem("recipeprinter:queue:v1", items);
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: queue.map((item) => item.id) }));
    sessionStorage.setItem(
      "recipeprinter:project-meta:v1",
      JSON.stringify({
        cookbookIntent: true,
        photoStyle: "card",
        websitePhotos: true,
        sections: [{ id: "s1", title: "Dinners", itemIds: queue.map((item) => item.id) }],
      }),
    );
  }, JSON.stringify(Array.from({ length: RECIPES }, (_, i) => recipe(i + 1))));

  await page.goto("/print");
  await closeCookbookWalkthrough(page);
  await deckSettled(page);
  // The photos are on, and the page in view draws its own.
  await expect.poll(() => requested.size).toBeGreaterThan(0);
  // Long past the moment anything queued "shortly after the deck loads" runs.
  await page.waitForTimeout(4_000);

  // The pages near the view (the deck's window and the rail's) need their
  // photos; the rest of the book does not.
  expect(requested.size, `photos downloaded: ${requested.size} of ${RECIPES}`).toBeLessThan(RECIPES / 2);
});
