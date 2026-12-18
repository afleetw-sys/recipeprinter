import { expect, test } from "./guarded";
import { DEFAULT_FONT_SCALE, FONT_SCALES, type FontScale } from "../lib/fontScale";

/**
 * Every fixture recipe, on every theme, at both card sizes, with and without a
 * photo and a source link: nothing falls off the card, nothing goes missing,
 * no face comes out blank, ingredients stay ahead of the method, and the
 * corrector always settles. It is the sweep `/print/harness` runs by hand
 * (app/print/harness/README.md), which only ever caught anything on the days
 * somebody remembered to open it.
 *
 * At more than one render scale, because the live preview never draws a card
 * at 1.0: it shrinks a letter card to about 0.47 to fit the pane and enlarges a
 * 6x4. A measurement that mixes screen px with CSS px agrees with itself at 1.0
 * and nowhere else, which is how a clipped last step once shipped past a
 * harness reading 816/816 (0e97724).
 *
 * At every text size a cook can pick (lib/fontScale.ts), because each one is a
 * different card as far as fitting goes: Biggest is a long recipe on a short
 * card, Smallest is the under-fill case. Every step at 1×; the two extremes at
 * the other render scales, where a step in between can't fail unless one of
 * its neighbours already has. And cookbook pages, which are their own card
 * (book chrome, the preset's sheet), at every text size.
 *
 * Not on every pull request: a full sweep takes minutes. The Layout workflow
 * runs it nightly and on any change to the cards, the themes or the engine,
 * sharded across machines. Locally: `npm run test:layout`, or one run with
 * `npm run test:layout -- -g "1.2"`.
 */

interface Run {
  scale: number;
  font: FontScale;
  book: boolean;
  /** Customize theme's Side by side layout, which carries its columns onto
      later pages instead of stacking: every text size on cards, and the
      extremes on cookbook pages. */
  side?: boolean;
}

const EXTREMES: FontScale[] = [FONT_SCALES[0], DEFAULT_FONT_SCALE, FONT_SCALES[FONT_SCALES.length - 1]];
const RUNS: Run[] = [
  ...FONT_SCALES.map((font) => ({ scale: 1, font, book: false })),
  ...[0.47, 1.4].flatMap((scale) => EXTREMES.map((font) => ({ scale, font, book: false }))),
  ...FONT_SCALES.map((font) => ({ scale: 1, font, book: true })),
  ...FONT_SCALES.map((font) => ({ scale: 1, font, book: false, side: true })),
  ...EXTREMES.map((font) => ({ scale: 1, font, book: true, side: true })),
];

interface HarnessReport {
  complete: boolean;
  envHealthy: boolean;
  renderScale: number;
  fontScales: number[];
  book: boolean;
  sideBySide: boolean;
  summary: Record<string, number>;
  inv1Failures: { id: string; overflowPx: number }[];
  structuralFailures: { id: string; incomplete: boolean; emptyFace: boolean; outOfOrder: boolean }[];
  timedOut: string[];
}

const report = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const harness = (window as unknown as { __layoutHarness?: HarnessReport }).__layoutHarness;
    if (!harness) return null;
    const { complete, envHealthy, renderScale, fontScales, book, sideBySide, summary, inv1Failures, structuralFailures, timedOut } =
      harness;
    return { complete, envHealthy, renderScale, fontScales, book, sideBySide, summary, inv1Failures, structuralFailures, timedOut };
  });

for (const { scale, font, book, side = false } of RUNS) {
  const what = `${book ? "cookbook page" : "card"}${side ? " side by side" : ""}`;
  test(`every recipe fits its ${what} at text size ${font}, rendered at ${scale}×`, async ({ page }, testInfo) => {
    test.setTimeout(20 * 60_000);
    await page.goto(`/print/harness?scale=${scale}&font=${font}${book ? "&book=1" : ""}${side ? "&layout=side" : ""}`);

    // The harness refuses to run when print.css hasn't applied, because every
    // face would then measure as fitting and the sweep would pass on nothing.
    await expect.poll(async () => (await report(page))?.envHealthy, { timeout: 30_000 }).toBe(true);
    await expect.poll(async () => (await report(page))?.renderScale).toBe(scale);
    // A typo'd or dropped parameter would sweep Normal cards and pass.
    expect((await report(page))?.fontScales).toEqual([font]);
    expect((await report(page))?.book).toBe(book);
    expect((await report(page))?.sideBySide).toBe(side);

    await page.getByRole("button", { name: "Run all" }).click();
    await expect
      .poll(async () => (await report(page))?.complete, { timeout: 18 * 60_000, intervals: [2_000] })
      .toBe(true);

    const result = (await report(page))!;
    await testInfo.attach(`layout-${book ? "book-" : ""}${side ? "side-" : ""}f${font}-${scale}x.json`, {
      body: JSON.stringify(result, null, 2),
      contentType: "application/json",
    });

    expect(result.summary.total, "combos measured").toBeGreaterThan(0);
    expect(result.timedOut, "combos the corrector never settled").toEqual([]);
    expect(result.inv1Failures, "combos whose text runs off the card").toEqual([]);
    expect(result.structuralFailures, "combos missing a line, with a blank face, or out of order").toEqual([]);
  });
}

/**
 * Notes after the steps (lib/recipeFields.ts) that are longer than a face
 * holds run on to the next face, sentences at a time, rather than being
 * shrunk to fit or cut off. Every theme, both sizes, photo and link on and
 * off, at Normal and Biggest text, through the `long-notes` fixture. Its
 * notes can't fit on one 6x4 face, so there they must cover more than one.
 */
interface NotesResult {
  id: string;
  pass: boolean;
  shrunk: boolean;
  tailFaces: number;
  settledShape: string;
}

for (const font of [DEFAULT_FONT_SCALE, FONT_SCALES[FONT_SCALES.length - 1]]) {
  test(`long notes run on to the next page without shrinking, at text size ${font}`, async ({ page }) => {
    test.setTimeout(10 * 60_000);
    await page.goto(`/print/harness?only=long-notes&font=${font}`);
    await expect.poll(async () => (await report(page))?.envHealthy, { timeout: 30_000 }).toBe(true);
    await page.getByRole("button", { name: "Run all" }).click();
    await expect
      .poll(async () => (await report(page))?.complete, { timeout: 8 * 60_000, intervals: [2_000] })
      .toBe(true);

    const results = await page.evaluate(
      () =>
        (window as unknown as { __layoutHarness: { dump: () => { results: NotesResult[] } } }).__layoutHarness.dump()
          .results,
    );
    expect(results.length, "long-notes combos measured").toBeGreaterThan(0);
    const describe = (r: NotesResult) => `${r.id}: ${r.settledShape}`;
    expect(results.filter((r) => !r.pass).map(describe), "combos clipped or missing part of the notes").toEqual([]);
    expect(results.filter((r) => r.shrunk).map(describe), "combos whose type was shrunk to fit").toEqual([]);
    expect(
      results.filter((r) => r.id.includes("|card-6x4|") && r.tailFaces < 2).map(describe),
      "6x4 combos whose notes didn't run on to another face",
    ).toEqual([]);
  });
}
