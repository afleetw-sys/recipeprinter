import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CheckIcon, ICON_SIZE } from "@/components/icons";
import { LandingCta, LandingFrame } from "@/components/seo/LandingFrame";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { FaqCards } from "@/components/seo/FaqCards";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { PriceText } from "@/components/PriceText";
import {
  STUDIO_BOOKS_BENEFIT,
  STUDIO_DESIGN_TOOLS_BENEFIT,
  STUDIO_DOWNLOAD_BENEFIT,
  STUDIO_INCLUDES_PRO_BENEFIT,
} from "@/lib/planBenefits";
import {
  PRO_MONTHLY_PRICE,
  SIMPLER_PLANS_PATH,
  SIMPLER_PLANS_TITLE,
  STUDIO_LIVE,
  STUDIO_MONTHLY_PRICE,
} from "@/lib/marketingFacts";
import { absoluteUrl, breadcrumbNode, faqJsonLd, pageMetadata } from "@/lib/seo";

// ─────────────────────────────────────────────────────────────────────────────
// The product update for the move to Free, Pro and Studio, which every
// announcement links to. Set as an article, not an SEO page (Amelia,
// 2026-12-10): one reading column, modest headings, related things grouped,
// the cookbook photo beside Studio. It exists only once Studio is live:
// before that it's a 404 and out of the sitemap. Prices come from
// lib/marketingFacts; the plan lists live on /pricing, not here.
// ─────────────────────────────────────────────────────────────────────────────

const TRAIL = [
  { name: "Home", href: "/" },
  { name: "Pricing", href: "/pricing" },
  { name: "Simpler plans", href: SIMPLER_PLANS_PATH },
];

export const metadata: Metadata = pageMetadata({
  title: SIMPLER_PLANS_TITLE,
  description:
    "RecipePrinter now has three plans that build on each other: Free, Pro and Studio, our new cookbook designer. Here's why we made the change and how your cookbooks and purchases are kept.",
  path: SIMPLER_PLANS_PATH,
});

// Amelia's copy, 2026-12-10. Prices from lib/marketingFacts, localized by PriceText.
const PLANS = [
  { name: "Free", price: "$0", says: "Import, edit and print recipes, and preview your own cookbooks." },
  {
    name: "Pro",
    price: `${PRO_MONTHLY_PRICE}/month`,
    says: "Everything in Free, plus unlimited imports, premium themes, customization and more printing options.",
  },
  { name: "Studio", price: `${STUDIO_MONTHLY_PRICE}/month`, says: "Everything in Pro, plus our full cookbook designer." },
];

/** Studio's list (lib/planBenefits), led by what it adds, as a marketing
    section may. */
const STUDIO_POINTS = [
  STUDIO_DESIGN_TOOLS_BENEFIT,
  STUDIO_BOOKS_BENEFIT,
  STUDIO_DOWNLOAD_BENEFIT,
  STUDIO_INCLUDES_PRO_BENEFIT,
];

/** What existing customers keep. A cookbook in progress is one started
    before Studio: it can still be bought once at its original price, or
    finished with Studio (lib/access/plans downloadOffer). */
const KEPT: { who: string; says: string }[] = [
  { who: "Purchased cookbooks", says: "Continue editing and downloading your purchased cookbooks without a subscription." },
  {
    who: "Cookbooks in progress",
    says: "Finish your existing cookbook and purchase it at the original one-time price, or choose Studio.",
  },
  { who: "Pro members", says: "Your existing subscription price and benefits haven't changed." },
  { who: "Gifts and credits", says: "All previously purchased gifts and credits are still honored." },
];

/** Only what the sections above don't already say (Amelia, 2026-12-10). */
const FAQS = [
  {
    question: "How do I switch from Pro to Studio?",
    answer: "Upgrade from Settings in one step. You're refunded for the Pro time you haven't used.",
  },
  {
    question: "What happens if I cancel Studio?",
    answer:
      "Studio continues until the end of the period you've paid for. Your cookbooks stay saved in your account, every PDF you've downloaded is yours to keep, and you can come back to Studio whenever you want to download or redesign a book.",
  },
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${absoluteUrl(SIMPLER_PLANS_PATH)}#webpage`,
      url: absoluteUrl(SIMPLER_PLANS_PATH),
      name: SIMPLER_PLANS_TITLE,
      inLanguage: "en",
    },
    breadcrumbNode(TRAIL.map((crumb) => ({ name: crumb.name, url: absoluteUrl(crumb.href) }))),
    { ...faqJsonLd(FAQS), "@id": `${absoluteUrl(SIMPLER_PLANS_PATH)}#faq` },
  ],
};

/** A section of the article: a heading a step under the title, not an SEO
    page's hero-sized one, so a short section doesn't sit under a huge one. */
function Part({ id, heading, children }: { id: string; heading: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-cp-4">
      <h2 id={id} className="text-cp-section-sm font-extrabold leading-[1.2] tracking-[-0.025em] text-ink">
        {heading}
      </h2>
      {children}
    </section>
  );
}

const prose = "max-w-[46rem] text-cp-body leading-relaxed text-ink-soft sm:text-cp-body-lg";

export default function SimplerPlansPage() {
  if (!STUDIO_LIVE) notFound();
  return (
    <LandingFrame headerActions={<LandingCta label="Go to printer" href="/" compact />}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      {/* The pricing page's width (Amelia, 2026-12-10); paragraphs keep a
          reading measure inside it. */}
      <article className="mx-auto flex w-full max-w-[72rem] flex-col gap-[48px] pt-cp-4 sm:pt-cp-6 lg:gap-[56px] lg:pt-[48px]">
        <header className="flex flex-col gap-cp-4">
          <Breadcrumb trail={TRAIL} />
          <p className="text-cp-small font-bold uppercase tracking-[0.08em] text-ink-soft">Product update</p>
          <h1 className="text-cp-panel-title font-extrabold leading-[1.15] tracking-[-0.03em] sm:text-cp-hero-sm">
            {SIMPLER_PLANS_TITLE}
          </h1>
          <p className={prose}>
            Introducing RecipePrinter Studio, our full cookbook designer, and three plans that work together.
          </p>
        </header>

        <Part id="simpler-why" heading="Why we changed our plans">
          <p className={prose}>
            Since introducing cookbooks, I&rsquo;ve heard from many customers who weren&rsquo;t sure whether they needed
            Pro, a cookbook purchase, or both.
          </p>
          <p className={prose}>
            To make things simpler, our plans now build on one another, making it easier to move between recipe printing
            and cookbook design.
          </p>
        </Part>

        <Part id="simpler-plans" heading="Our new plans">
          <ul className="grid divide-y divide-line rounded-2xl border border-line bg-card md:grid-cols-3 md:divide-x md:divide-y-0">
            {PLANS.map((plan) => (
              <li key={plan.name} className="flex flex-col gap-cp-2 p-cp-5">
                <span className="flex items-baseline justify-between gap-cp-3">
                  <span className="text-cp-body-lg font-extrabold text-ink">{plan.name}</span>
                  <span className="text-cp-body font-bold text-ink">
                    <PriceText>{plan.price}</PriceText>
                  </span>
                </span>
                <span className="text-cp-body leading-relaxed text-ink-soft">{plan.says}</span>
              </li>
            ))}
          </ul>
          <p className="text-cp-body">
            <Link href="/pricing" className="font-semibold text-ink underline underline-offset-2">
              Compare plans
            </Link>
          </p>
        </Part>

        {/* Studio with the printed cookbook beside it: the one place the
            page shows what it's selling. */}
        <section
          aria-labelledby="simpler-studio"
          className="grid overflow-hidden rounded-2xl border border-line bg-card sm:grid-cols-[2fr_3fr]"
        >
          <div className="relative aspect-[4/3] sm:aspect-auto">
            <Image
              src="/images/cookbook-printed-cover.jpg"
              alt="A printed, spiral-bound family cookbook made with RecipePrinter Studio"
              fill
              sizes="(min-width: 1152px) 460px, (min-width: 640px) 40vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="flex flex-col gap-cp-4 p-cp-5 sm:p-cp-6 lg:p-[48px]">
            <h2 id="simpler-studio" className="text-cp-section-sm font-extrabold leading-[1.2] tracking-[-0.025em] text-ink">
              Introducing Studio
            </h2>
            <ul className="flex flex-col gap-cp-2">
              {STUDIO_POINTS.map((point) => (
                <li key={point} className="flex items-start gap-cp-2 text-cp-body text-ink">
                  <CheckIcon size={ICON_SIZE.sm} className="mt-[4px] shrink-0" />
                  {point}
                </li>
              ))}
            </ul>
            <div>
              <CookbookStartButton />
            </div>
            <p className="max-w-[34rem] text-cp-small leading-relaxed text-ink-soft">
              Subscribe monthly for as long as you need. We&rsquo;ll remind you that you can switch plans or cancel when
              you download your cookbook.
            </p>
          </div>
        </section>

        <Part id="simpler-kept" heading="What this means for you">
          <dl className="grid gap-px overflow-hidden rounded-2xl border border-line bg-[var(--cp-line)] sm:grid-cols-2 lg:grid-cols-4">
            {KEPT.map((item) => (
              <div key={item.who} className="flex flex-col gap-cp-2 bg-card p-cp-5">
                <dt className="flex items-center gap-cp-2 text-cp-body font-extrabold text-ink">
                  <CheckIcon size={ICON_SIZE.sm} className="shrink-0" />
                  {item.who}
                </dt>
                <dd className="text-cp-body leading-relaxed text-ink-soft">{item.says}</dd>
              </div>
            ))}
          </dl>
        </Part>

        <Part id="simpler-faq" heading="Frequently asked questions">
          <FaqCards items={FAQS} />
        </Part>

        <section aria-label="A note from Amelia" className="flex flex-col gap-cp-4 border-t border-line pt-[40px]">
          <p className={prose}>
            Thank you for all the feedback you&rsquo;ve shared with me as I&rsquo;ve continued to build RecipePrinter. It
            really does help shape the product.
          </p>
          <p className="text-cp-body text-ink">
            <span className="font-extrabold">Amelia</span>
            <span className="block text-ink-soft">Founder of RecipePrinter</span>
          </p>
        </section>
      </article>
    </LandingFrame>
  );
}
