/**
 * The example cookbook the SEO pages show as proof: a real RecipePrinter
 * download, hosted once under public/examples so every page links the same
 * file. The PDF is only ever a plain link, so it loads when someone asks for
 * it and never with the page. The pages shown in the preview are small WebP
 * renders of the PDF's own pages (pdftoppm, then cwebp at 640px wide).
 *
 * Facts below are counted from the PDF itself. Change the file and recount.
 */
const DIR = "/examples/apt-305-recipes";

export const EXAMPLE_COOKBOOK = {
  title: "Apt 305 Recipes",
  pdfHref: `${DIR}/apt-305-recipes.pdf`,
  downloadName: "Apt-305-Recipes-RecipePrinter-example.pdf",
  pageCount: 25,
  recipeCount: 15,
  chapterCount: 5,
  /** 8.5 × 11 in with 0.125 in bleed on every edge (630 × 810 pt). */
  format: "US Letter, edge to edge",
  /** Left to right in the fan; the middle one sits in front. */
  pages: [
    { src: `${DIR}/page-03.webp`, alt: "The cookbook's contents page, with five chapters and page numbers." },
    { src: `${DIR}/page-01.webp`, alt: "The cover of Apt 305 Recipes." },
    { src: `${DIR}/page-22.webp`, alt: "A recipe page for Peanut Butter Blossoms, with a photo of the cookies." },
  ],
  /** Rendered size of each page image, in pixels (the PDF's 630 × 810 pt). */
  pageWidth: 640,
  pageHeight: 823,
} as const;
