/**
 * The example cookbook the SEO pages show as proof: a real RecipePrinter
 * download, hosted once under public/examples so every page links the same
 * file. The PDF is only ever a plain link, so it loads when someone asks for
 * it and never with the page. The pages shown in the preview are small WebP
 * renders of the PDF's own pages (pdftoppm, then cwebp at 640px wide), named
 * by their page number in the PDF.
 *
 * Facts below are counted from the PDF itself. Change the file and recount.
 */
const DIR = "/examples/apt-305-recipes";

export const EXAMPLE_COOKBOOK = {
  title: "Apt 305 Recipes",
  pdfHref: `${DIR}/apt-305-recipes.pdf`,
  pageCount: 24,
  recipeCount: 15,
  chapterCount: 5,
  /** 8.5 × 11 in with 0.125 in bleed on every edge (630 × 810 pt). */
  format: "US Letter, edge to edge",
  /** Three pages, left to right: the cover, the contents page and the
      Mai Tai's full-page photo (Amelia, 2026-12-21: a large food photo).
      Every recipe page in this book has only a small corner photo, so the
      photo page is the one that shows food large. */
  pages: [1, 3, 6].map((n) => `${DIR}/page-${String(n).padStart(2, "0")}.webp`),
  /** Rendered size of each page image, in pixels (the PDF's 630 × 810 pt). */
  pageWidth: 640,
  pageHeight: 823,
};
