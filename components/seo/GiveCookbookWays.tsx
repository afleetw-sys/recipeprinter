import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRightIcon, ICON_SIZE } from "@/components/icons";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { PriceText } from "@/components/PriceText";
import { SectionHeading } from "@/components/seo/LandingFrame";
import { GIFT_COOKBOOK_PRICE, STUDIO_MONTHLY_PRICE } from "@/lib/marketingFacts";
import { FEATURE_IMAGES, landingImageQuality } from "@/lib/seoAssets";

/**
 * A gift page's section after its steps: the two ways to give a cookbook, side by side
 * (Amelia, 2026-12-14), each with a picture of what's given. Make it for them
 * is the page's own path, so it keeps the one filled button; giving it to
 * them to make goes to /gift, sold as the outcome, never the plan behind it.
 *
 * One section for every gift page; a page picks its own photos (FEATURE_IMAGES
 * keys) through `images`, and anything it leaves out keeps the default.
 */
export function GiveCookbookWays({ images }: { images?: { make?: string; gift?: string } } = {}) {
  const book = FEATURE_IMAGES[images?.make ?? "cookbook-cover-wide"];
  const GIFT_CARD_PHOTO = FEATURE_IMAGES[images?.gift ?? "gift-card-on-tree"];
  return (
    <section aria-labelledby="give-ways-heading">
      <div id="give-ways-heading" className="text-center">
        <SectionHeading>Two ways to give a cookbook</SectionHeading>
      </div>
      {/* Capped so each card, and its photo, stays a modest size on a wide
          screen instead of filling half the page. */}
      <div className="mx-auto mt-cp-5 grid max-w-[46rem] gap-cp-4 sm:grid-cols-2">
        <WayCard
          picture={
            <Image
              src={book.src}
              width={book.width}
              height={book.height}
              alt={book.alt}
              sizes="(max-width: 639px) 92vw, 370px"
              quality={landingImageQuality(book)}
              className="h-full w-full object-cover"
            />
          }
          title="Make it for them"
          body="Create a personalized cookbook filled with their favorite recipes, ready to print and wrap."
          price={`${STUDIO_MONTHLY_PRICE}/mo · Cancel anytime`}
          action={<CookbookStartButton />}
        />
        <WayCard
          picture={
            <Image
              src={GIFT_CARD_PHOTO.src}
              width={GIFT_CARD_PHOTO.width}
              height={GIFT_CARD_PHOTO.height}
              alt={GIFT_CARD_PHOTO.alt}
              sizes="(max-width: 639px) 92vw, 370px"
              quality={landingImageQuality(GIFT_CARD_PHOTO)}
              className="h-full w-full object-cover"
            />
          }
          title="Let them make their own"
          body="Give them a printable gift card with two months of Studio to create their own cookbook."
          price={`${GIFT_COOKBOOK_PRICE} · One-time purchase`}
          action={
            <Link href="/gift" className="btn btn-primary">
              Gift a cookbook
              <ArrowRightIcon size={ICON_SIZE.md} />
            </Link>
          }
        />
      </div>
    </section>
  );
}

function WayCard({
  picture,
  title,
  body,
  price,
  action,
}: {
  picture: ReactNode;
  title: string;
  body: string;
  price: string;
  action: ReactNode;
}) {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-card">
      {/* Both photos are landscape, so each fills the card's top at 3:2:
          the gift card photo exactly, and the 4:3 cookbook photo loses only
          table above and below the book. */}
      <div className="aspect-[3/2] w-full overflow-hidden border-b border-line">{picture}</div>
      <div className="flex flex-1 flex-col p-cp-5">
        <h3 className="text-cp-body-lg font-bold text-ink">{title}</h3>
        {/* The text takes the slack, so both cards' prices and buttons line
            up whatever its length. */}
        <p className="mt-cp-2 flex-1 text-cp-body leading-relaxed text-ink-soft">{body}</p>
        <p className="mt-cp-4 text-cp-body font-semibold text-ink">
          <PriceText>{price}</PriceText>
        </p>
        <div className="mt-cp-4">{action}</div>
      </div>
    </div>
  );
}
