import { expect, test } from "./guarded";
import { addFirstRecipe } from "./workspace";

/**
 * Nothing the app prints on its own is forced on the cook (Amelia,
 * 2026-12-21). A cookbook's page numbers and the chapter name beside them
 * come off together from the panel's Recipe headings & fields page, for every page at once,
 * and come back the same way. The faces' own rules are unit tests
 * (components/printedExtrasOnFace.test.tsx); this is the panel reaching the
 * pages through the book's saved switches.
 */
test("a cookbook's page numbers come off and back from the panel", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "iphone", "The phone's settings sheet is the same component; one width is enough here.");
  await page.goto("/cookbook-maker");
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);
  await addFirstRecipe(page);

  const folios = page.locator("#recipe-page-deck .recipe-book-folio");
  await expect(folios.first()).toBeAttached();
  // On Layout's "Recipe headings & fields" page, with the other printed words.
  await page.locator(".recipe-design-panel__tabs").getByRole("button", { name: "Layout", exact: true }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Recipe headings & fields" }).filter({ visible: true }).first().click();
  const box = page.getByRole("switch", { name: "Page numbers" }).filter({ visible: true }).first();
  await expect(box).toBeChecked();
  await box.click();
  await expect(folios).toHaveCount(0);
  await box.click();
  await expect(folios.first()).toBeAttached();
});
