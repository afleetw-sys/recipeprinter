import Image from "next/image";
import Link from "next/link";
import { PriceText } from "@/components/PriceText";
import { CustomerQuote } from "@/components/seo/CustomerQuote";
import { COOKBOOK_PRICE_FALLBACK } from "@/lib/cookbookProduct";
import { STUDIO_LIVE } from "@/lib/marketingFacts";
import { FEATURE_IMAGES, LANDING_IMAGE_QUALITY } from "@/lib/seoAssets";

/**
 * The sell, straight after the hero on every cookbook page: one finished book,
 * the three reasons to make it here, and a customer saying it in her own
 * words. Kept to one photo beside three short lines, the same shape as the
 * page's own feature rows: a row of reasons over a grid of three photos was
 * too much to take in at once.
 */

/** Photos of finished books, in the order the band prefers them. The first
    one the page doesn't already show is used. The list is long enough that
    every cookbook page has one left over; add to it if a page ever runs out. */
const BOOK_PHOTOS = [
  "bound-cookbook",
  "printed-cookbook",
  "handwritten-card-in-book",
  "spiral-and-binder",
  "handwritten-to-printed",
  "cookbook-cover-wide",
  "dedication-page",
  "binder-cover",
];

const linkClass = "font-bold text-ink hover:underline";

export function CookbookProof({
  usedImages,
  slug,
  firstReason,
  quoteOnly = false,
}: {
  usedImages: (string | undefined)[];
  slug: string;
  /** Replaces the first reason, for a page whose visitor starts somewhere
      other than links and photos (Paprika's export, say). */
  firstReason?: { title: string; text: string };
  /** Only the customer quote, without the reasons and photo above it. */
  quoteOnly?: boolean;
}) {
  if (quoteOnly) {
    return (
      <section aria-label="What a customer said">
        <CustomerQuote />
      </section>
    );
  }
  const available = BOOK_PHOTOS.filter((key) => FEATURE_IMAGES[key]);
  const imageKey = available.find((key) => !usedImages.includes(key)) ?? available[0];
  const image = FEATURE_IMAGES[imageKey];

  // A link in the copy of every cookbook page to the one meant to rank for
  // "cookbook maker", in those words. Plain text on that page itself.
  const maker =
    slug === "cookbook-maker" ? (
      "online cookbook maker"
    ) : (
      <Link href="/cookbook-maker" className={linkClass}>
        online cookbook maker
      </Link>
    );

  const reasons = [
    firstReason ?? {
      title: "No typing.",
      text: (
        <>Add links, screenshots, or handwritten cards to the {maker}, and they come in as finished recipes.</>
      ),
    },
    {
      // Not "Download once": with Studio you download whenever you like,
      // and once read as a one-time step you had to get right (Amelia,
      // 2026-12-11).
      title: STUDIO_LIVE ? "Print it anywhere." : "Pay once, print anywhere.",
      text: (
        <PriceText>
          {STUDIO_LIVE
            ? "Studio gets you a print-ready PDF of your cookbook. Print it at home, or take it to a print shop or an online book printer, as many times as you like, and just pay them for the printing."
            : `${COOKBOOK_PRICE_FALLBACK} gets you the cookbook as a PDF you keep. Print it at home or take it to a print shop or an online book printer as many times as you want, and just pay them for the printing.`}
        </PriceText>
      ),
    },
    {
      // Updates to the SAME book, in so many words: one purchase is one
      // cookbook, edited as long as you like, and a new cookbook is its own
      // purchase (Amelia, 2026-11-18). "Download the new copy" read like a
      // second book for free.
      // With Studio, editing comes with the subscription, so "yours to
      // keep editing" sold nothing (Amelia, 2026-12-11): the pages built for
      // you are the reason instead.
      title: STUDIO_LIVE ? "The book pages are made for you." : "Yours to keep editing.",
      text: (
        <>
          {STUDIO_LIVE ? (
            <>Pick a theme and the cover, table of contents, chapters and page numbers are made for you, ready to change however you like.</>
          ) : (
            <>
              Add next year&rsquo;s recipes to the same cookbook and download it again at no extra cost. Each new
              cookbook is its own purchase.
            </>
          )}
        </>
      ),
    },
  ];

  return (
    <section aria-labelledby="cookbook-proof-heading">
      <div className="grid items-center gap-cp-5 lg:grid-cols-2 lg:gap-cp-7">
        <div>
          <h2 id="cookbook-proof-heading" className="text-cp-h2-lg font-extrabold tracking-[-0.03em]">
            Why RecipePrinter
          </h2>
          <ul className="mt-cp-4 flex flex-col gap-cp-3 list-disc pl-[1.25em] marker:text-ink-soft">
            {reasons.map((reason) => (
              <li key={reason.title} className="text-ink-soft text-cp-body-lg leading-relaxed">
                <span className="font-bold text-ink">
                  <PriceText>{reason.title}</PriceText>
                </span>{" "}
                {reason.text}
              </li>
            ))}
          </ul>
        </div>
        <figure className="w-full max-w-[520px] mx-auto lg:max-w-none">
          <div className="overflow-hidden rounded-2xl border border-line bg-card p-1.5">
            <Image
              src={image.src}
              width={image.width}
              height={image.height}
              alt={image.alt}
              sizes="(max-width: 1023px) 92vw, 520px"
              quality={LANDING_IMAGE_QUALITY}
              className="w-full rounded-xl object-cover"
              style={{ aspectRatio: "3 / 2", objectPosition: image.objectPosition }}
            />
          </div>
        </figure>
      </div>

      <div className="mt-[56px]">
        <CustomerQuote />
      </div>
    </section>
  );
}
