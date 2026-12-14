import type { Metadata } from "next";
import Link from "next/link";
import {
  LandingCta,
  LandingFrame,
  LandingHero,
  LandingSection,
} from "@/components/seo/LandingFrame";
import { FeatureCards } from "@/components/seo/FeatureCards";
import { PickerRow } from "@/components/seo/PickerRow";
import { LandingClose } from "@/components/seo/LandingClose";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { SeoCapture } from "@/components/seo/SeoCapture";
import { absoluteUrl, breadcrumbNode, pageMetadata } from "@/lib/seo";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";
import { IMPORT_CARDS, PRINT_CARDS, YOURS_CARDS } from "@/lib/seoFeatureCards";

export const metadata: Metadata = pageMetadata({
  title: "Turn Any Recipe Into a Card, a Page or a Cookbook",
  description:
    "Gather recipes from links, screenshots and Grandma's handwritten cards in one place. Print a page free, make 4×6 cards with Pro, or turn them into a cookbook.",
  path: "/features",
});

const TRAIL = [
  { name: "Home", href: "/" },
  { name: "Features", href: "/features" },
];

// The visible breadcrumb needs its BreadcrumbList to mean anything to a
// crawler, and this page had neither before it moved onto the landing frame.
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${absoluteUrl("/features")}#webpage`,
      url: absoluteUrl("/features"),
      name: "Recipe Printing Tool for Recipes Worth Keeping",
      description:
        "Gather recipes from links, screenshots and Grandma's handwritten cards in one place. Print a page free, make 4×6 cards with Pro, or turn them into a cookbook.",
      inLanguage: "en",
    },
    breadcrumbNode(
      TRAIL.map((crumb) => ({ name: crumb.name, url: absoluteUrl(crumb.href) })),
    ),
  ],
};

// Grouped by what the reader is actually choosing between, which `intent`
// could not express: it drives page layout, and it filed the Just the Recipe
// comparison under "Utility SEO", putting a competitor page in the list of
// ways you might have found a recipe.
const byGroup = (group: string) =>
  SEO_LANDING_PAGES.filter((page) => page.pickerGroup === group);

export default function FeaturesPage() {
  const comparisons = byGroup("comparison");

  return (
    <LandingFrame headerActions={<LandingCta label="Go to printer" href="/" compact />}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      <LandingHero
        align="centered"
        h1="A recipe printer for the ones worth keeping"
        lede="Recipes live on screens and get cooked in kitchens. RecipePrinter turns them into clean pages and recipe cards you can print, save, and keep."
        above={<Breadcrumb trail={TRAIL} />}
        // The import box itself, where the button used to send visitors to
        // the homepage to find it (Round 1, R1-04). This page ranks for
        // "recipe printer", so the printer belongs on its first screen.
        actions={
          // The homepage's width (its one column, `max-w-home`), so the
          // same box is the same size on both pages.
          <div className="mx-auto w-full max-w-home text-left">
            <SeoCapture />
          </div>
        }
      />

      <LandingSection
        id="print-heading"
        heading="Print recipes how you want"
      >
        <FeatureCards items={PRINT_CARDS} />
        {/* One link into the cookbook pages, not a chip for each. Eight
            cookbook chips outnumbered the printing guides in the row below;
            /cookbook-maker lists the main ones (its `cookbookGuides`). Sits
            straight under the Cookbook builder card it follows on from. */}
        <p className="mt-cp-6 text-cp-body-lg text-ink-soft leading-relaxed">
          Making a cookbook? Start with the{" "}
          <Link href="/cookbook-maker" className="font-bold text-ink hover:underline">
            online cookbook maker
          </Link>
          , with a guide for every kind of book, from family cookbooks to gifts.
        </p>
        <PickerRow label="Guides by what you end up with" pages={byGroup("output")} />
      </LandingSection>

      <LandingSection
        id="import-heading"
        heading="Import from links, photos, PDFs and apps"
      >
        <FeatureCards items={IMPORT_CARDS} />
        <PickerRow label="Guides by what you import" pages={byGroup("source")} />
      </LandingSection>

      <LandingSection
        id="yours-heading"
        heading="Make it yours"
      >
        <FeatureCards items={YOURS_CARDS} />
      </LandingSection>

      <LandingClose>
  {comparisons.length > 0 && (
            <p className="text-ink-soft text-cp-body leading-relaxed">
              Comparing tools? See RecipePrinter next to{" "}
              {comparisons.map((page, index) => (
                <span key={page.slug}>
                  {index > 0 && (index === comparisons.length - 1 ? " or " : ", ")}
                  <Link href={`/${page.slug}`} className="font-bold text-ink hover:underline">
                    {page.shortLabel}
                  </Link>
                </span>
              ))}
              .
            </p>
          )}
      </LandingClose>

    </LandingFrame>
  );
}
