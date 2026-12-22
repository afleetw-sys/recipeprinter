import Image from "next/image";
import { EXAMPLE_COOKBOOK as BOOK } from "@/lib/exampleCookbook";

/**
 * A real cookbook, shown as three of its own pages laid flat (cover,
 * contents, a full-page food photo); the pages and the link under them both
 * open the whole PDF.
 * Product proof, not a call to action: the link is quiet text, so the page's
 * Start a cookbook button stays the only button. The PDF is a plain link and
 * loads only when it is asked for.
 *
 * Kept plain on purpose (Amelia, 2026-12-21): one light panel, no borders on
 * the pages (tone and a faint ring separate them), three large pages.
 *
 * `slot` fills a feature row's 3:2 image slot (FeatureRows), in place of a
 * photo. `inline` is a short card for a page with no feature rows, set where
 * the page's own copy is about the finished book.
 */

const openLabel = `Open ${BOOK.title}, the example cookbook PDF, in a new tab`;

function PageGrid({ sizes }: { sizes: string }) {
  return (
    <a
      href={BOOK.pdfHref}
      target="_blank"
      rel="noopener"
      aria-label={openLabel}
      className="block rounded-2xl border border-line bg-page px-[6%] py-[6%] transition-colors hover:border-line-strong"
    >
      <span className="grid grid-cols-3 gap-x-[4%]">
        {BOOK.pages.map((src) => (
          <span key={src} className="block overflow-hidden rounded-sm ring-1 ring-black/5">
            <Image
              src={src}
              width={BOOK.pageWidth}
              height={BOOK.pageHeight}
              alt=""
              sizes={sizes}
              loading="lazy"
              className="block h-auto w-full"
            />
          </span>
        ))}
      </span>
    </a>
  );
}

function PdfLink() {
  return (
    <a
      href={BOOK.pdfHref}
      target="_blank"
      rel="noopener"
      className="inline-flex items-center gap-1 font-bold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink touch:min-h-11"
    >
      View example cookbook (PDF)
      <span aria-hidden>↗</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

const facts = `${BOOK.recipeCount} recipes across ${BOOK.chapterCount} chapters`;

export function ExampleCookbook({
  variant = "slot",
  heading = "See a finished cookbook",
  body,
}: {
  variant?: "slot" | "inline";
  /** `inline` only. */
  heading?: string;
  /** `inline` only: one sentence about the example, in the page's terms. */
  body?: string;
}) {
  if (variant === "inline") {
    return (
      <aside
        aria-label="An example cookbook"
        className="grid items-center gap-cp-5 rounded-2xl border border-line bg-card p-cp-5 lg:grid-cols-[minmax(0,26rem)_1fr]"
      >
        <PageGrid sizes="(max-width: 1023px) 30vw, 130px" />
        <div>
          <h3 className="text-cp-body-lg font-extrabold">{heading}</h3>
          <p className="mt-cp-1 text-cp-body leading-relaxed text-ink-soft">
            {body ?? `${BOOK.title} is a real RecipePrinter cookbook: ${facts}.`}
          </p>
          <div className="mt-cp-2 text-cp-body">
            <PdfLink />
          </div>
        </div>
      </aside>
    );
  }

  return (
    <>
      <PageGrid sizes="(max-width: 1023px) 30vw, 160px" />
      <figcaption className="mt-cp-3 flex flex-wrap items-start justify-between gap-x-cp-4 text-cp-small text-ink-soft">
        <span>
          <span className="block font-bold text-ink">{BOOK.title}</span>
          <span className="block">{facts}.</span>
        </span>
        <span className="ml-auto">
          <PdfLink />
        </span>
      </figcaption>
    </>
  );
}
