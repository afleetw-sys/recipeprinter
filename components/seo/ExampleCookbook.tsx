import Image from "next/image";
import { EXAMPLE_COOKBOOK as BOOK } from "@/lib/exampleCookbook";

/**
 * A real cookbook, shown as three of its own pages fanned out, with a way to
 * open or download the whole PDF. Product proof, not a call to action: the
 * links are quiet text, so the page's Start a cookbook button stays the only
 * button. The PDF is a plain link and loads only when it is asked for.
 *
 * `slot` fills a feature row's 3:2 image slot (FeatureRows), in place of a
 * photo. `inline` is a short card for a page with no feature rows, set where
 * the page's own copy is about the finished book.
 */

/** Where each page sits in the fan, left to right. Percentages of the frame. */
const FAN = [
  { left: "8%", top: "14%", rotate: -7, z: 1 },
  { left: "31%", top: "9%", rotate: 0, z: 3 },
  { left: "54%", top: "14%", rotate: 7, z: 2 },
] as const;

function PageFan({ sizes, eager = false }: { sizes: string; eager?: boolean }) {
  return (
    <div className="relative h-full w-full">
      {BOOK.pages.map((page, i) => (
        <div
          key={page.src}
          className="absolute w-[38%] overflow-hidden rounded-sm border border-line bg-card"
          style={{
            left: FAN[i].left,
            top: FAN[i].top,
            zIndex: FAN[i].z,
            transform: `rotate(${FAN[i].rotate}deg)`,
          }}
        >
          <Image
            src={page.src}
            width={BOOK.pageWidth}
            height={BOOK.pageHeight}
            alt={page.alt}
            sizes={sizes}
            loading={eager ? "eager" : "lazy"}
            className="block h-auto w-full"
          />
        </div>
      ))}
    </div>
  );
}

function PdfLinks() {
  const link =
    "inline-flex items-center font-bold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink touch:min-h-11";
  return (
    <span className="flex flex-wrap items-center gap-x-cp-4">
      <a href={BOOK.pdfHref} target="_blank" rel="noopener" className={link}>
        View the example PDF
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      <a href={BOOK.pdfHref} download={BOOK.downloadName} className={link}>
        Download it
      </a>
    </span>
  );
}

const facts = `${BOOK.recipeCount} recipes in ${BOOK.chapterCount} chapters, ${BOOK.pageCount} pages`;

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
        className="grid items-center gap-cp-5 rounded-2xl border border-line bg-card p-cp-5 sm:grid-cols-[minmax(0,15rem)_1fr]"
      >
        <a
          href={BOOK.pdfHref}
          target="_blank"
          rel="noopener"
          aria-label={`Open ${BOOK.title}, the example cookbook PDF, in a new tab`}
          className="block aspect-[3/2] rounded-xl bg-page"
        >
          <PageFan sizes="(max-width: 639px) 34vw, 96px" />
        </a>
        <div>
          <h3 className="text-cp-body-lg font-extrabold">{heading}</h3>
          <p className="mt-cp-1 text-cp-body leading-relaxed text-ink-soft">
            {body ?? `${BOOK.title} is a real RecipePrinter cookbook: ${facts}.`}
          </p>
          <div className="mt-cp-2 text-cp-body">
            <PdfLinks />
          </div>
        </div>
      </aside>
    );
  }

  return (
    <>
      <a
        href={BOOK.pdfHref}
        target="_blank"
        rel="noopener"
        aria-label={`Open ${BOOK.title}, the example cookbook PDF, in a new tab`}
        className="block overflow-hidden rounded-2xl border border-line bg-card p-1.5"
      >
        <div className="rounded-xl bg-page" style={{ aspectRatio: "3 / 2" }}>
          <PageFan sizes="(max-width: 1023px) 36vw, 200px" />
        </div>
      </a>
      <figcaption className="mt-cp-3 text-cp-small text-ink-soft">
        <span className="font-bold text-ink">{BOOK.title}</span>, a real RecipePrinter cookbook: {facts}.
        <span className="mt-cp-1 block">
          <PdfLinks />
        </span>
      </figcaption>
    </>
  );
}
