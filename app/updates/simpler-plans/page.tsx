import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckIcon, ICON_SIZE } from "@/components/icons";
import { LandingCta, LandingFrame, LandingHero, LandingSection } from "@/components/seo/LandingFrame";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { FaqCards } from "@/components/seo/FaqCards";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { PriceText } from "@/components/PriceText";
import {
  PRO_MONTHLY_PRICE,
  PRO_SHORT_PHRASE,
  SIMPLER_PLANS_PATH,
  SIMPLER_PLANS_TITLE,
  STUDIO_LIVE,
  STUDIO_MONTHLY_PRICE,
  STUDIO_MONTHLY_PROMISE,
} from "@/lib/marketingFacts";
import { absoluteUrl, breadcrumbNode, faqJsonLd, pageMetadata } from "@/lib/seo";

// ─────────────────────────────────────────────────────────────────────────────
// The product update page for the move to Free, Pro and Studio (pricing plan,
// "Telling customers about the change"). Every announcement links here rather
// than repeating it. It exists only once Studio is live: before that it's a
// 404 and out of the sitemap. Draft words, for review on staging.
// ─────────────────────────────────────────────────────────────────────────────

const TRAIL = [
  { name: "Home", href: "/" },
  { name: "Pricing", href: "/pricing" },
  { name: "Simpler plans", href: SIMPLER_PLANS_PATH },
];

export const metadata: Metadata = pageMetadata({
  title: SIMPLER_PLANS_TITLE,
  description:
    "RecipePrinter now has three plans that build on each other: Free, Pro and Studio. Here's what changed, why, and how cookbooks you've already bought are kept.",
  path: SIMPLER_PLANS_PATH,
});

const PLANS = [
  { name: "Free", says: "Import recipes and print them as clean full pages, with no ads and no account." },
  { name: "Pro", says: `Print them your way: ${PRO_SHORT_PHRASE}. ${PRO_MONTHLY_PRICE} a month.` },
  {
    name: "Studio",
    says: `Make cookbooks: your own cover, chapters and page layouts, any number of recipes, and as many downloads as you like. Everything in Pro is included. ${STUDIO_MONTHLY_PRICE} a month.`,
  },
];

const KEPT = [
  "Every cookbook you bought keeps editing and downloading for good, with no subscription.",
  "A cookbook you'd started keeps everything you'd made in it: its cover, chapters and pages.",
  "Pro stays Pro, at the price you pay today.",
  "Gifts and cookbook credits give exactly what was bought, whenever they're used.",
];

const FAQS = [
  {
    question: "Do I need to do anything?",
    answer: "No. Everything you have stays as it is, and your recipes and books are where you left them.",
  },
  {
    question: "Can I use Studio just for one cookbook?",
    answer: `Yes. ${STUDIO_MONTHLY_PROMISE} You can switch or cancel from Settings whenever you like.`,
  },
  {
    question: "What happens to my cookbook if I cancel Studio?",
    answer:
      "It stays saved, with its cover, chapters and pages, and any PDF you downloaded is yours to keep. Studio stays on until the end of the period you've paid for.",
  },
  {
    question: "I'm on Pro. Do I need Studio?",
    answer:
      "Only to make cookbooks. Pro still covers everything for recipe cards. If you start a book, moving up to Studio takes one step, and you're refunded for the Pro time you haven't used.",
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

function Ticks({ items }: { items: readonly string[] }) {
  return (
    <ul className="mt-cp-4 flex flex-col gap-cp-2">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-cp-2 text-cp-body text-ink-soft">
          <CheckIcon size={ICON_SIZE.sm} className="mt-[4px] shrink-0" />
          {item}
        </li>
      ))}
    </ul>
  );
}

export default function SimplerPlansPage() {
  if (!STUDIO_LIVE) notFound();
  return (
    <LandingFrame headerActions={<LandingCta label="Go to printer" href="/" compact />}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <div className="flex flex-col gap-[48px] lg:gap-[64px]">
        <LandingHero
          align="centered"
          compactOnPhone
          h1={SIMPLER_PLANS_TITLE}
          lede="RecipePrinter now has three plans, and each one builds on the one before. Recipe cards and cookbooks now work as one."
          above={<Breadcrumb trail={TRAIL} />}
        />

        <LandingSection id="simpler-why" heading="Why we made it simpler" compactOnPhone>
          <p className="max-w-[40rem] text-cp-body leading-relaxed text-ink-soft">
            Making a cookbook used to mean buying each book on its own, apart from Pro, and it wasn&rsquo;t always
            clear which one you needed. Now there&rsquo;s one clear step for each thing you make, and nothing to work
            out first.
          </p>
        </LandingSection>

        <LandingSection id="simpler-plans" heading="Three plans that build on each other" compactOnPhone>
          <div className="mx-auto grid w-full max-w-[64rem] gap-cp-5 md:grid-cols-3">
            {PLANS.map((plan) => (
              <div key={plan.name} className="rounded-2xl border border-line bg-card p-cp-6">
                <h3 className="text-cp-h2 font-extrabold text-ink">{plan.name}</h3>
                <p className="mt-cp-2 text-cp-body leading-relaxed text-ink-soft">
                  <PriceText>{plan.says}</PriceText>
                </p>
              </div>
            ))}
          </div>
          <p className="mt-cp-5 max-w-[40rem] text-cp-body text-ink-soft">
            <Link href="/pricing" className="font-semibold text-ink underline underline-offset-2">
              See every plan and price
            </Link>
          </p>
        </LandingSection>

        <LandingSection id="simpler-together" heading="Cards and cookbooks, together" compactOnPhone>
          <p className="max-w-[40rem] text-cp-body leading-relaxed text-ink-soft">
            The same recipes, themes and edits work on a card or a page of your book. Print a few favorites as cards
            today, and turn them into a cookbook whenever you&rsquo;re ready, without starting again.
          </p>
        </LandingSection>

        <LandingSection id="simpler-studio" heading="What Studio gives you" compactOnPhone>
          <div className="max-w-[40rem]">
            <Ticks
              items={[
                "As many cookbooks as you like, each with as many recipes as you like",
                "Your own cover, chapters and page layouts",
                "Download your book whenever you like, ready for home, a copy shop, Lulu or Blurb",
                "Everything in Pro, for every recipe card you print",
              ]}
            />
            <p className="mt-cp-4 flex items-start gap-cp-2 rounded-lg border border-line px-cp-3 py-cp-2 text-cp-body text-ink">
              <CheckIcon size={ICON_SIZE.sm} className="mt-[4px] shrink-0" />
              <span>Monthly Studio: {STUDIO_MONTHLY_PROMISE}</span>
            </p>
            <div className="mt-cp-6 flex justify-center">
              <CookbookStartButton />
            </div>
          </div>
        </LandingSection>

        <LandingSection id="simpler-kept" heading="If you're already a customer" compactOnPhone>
          <div className="max-w-[40rem]">
            <Ticks items={KEPT} />
          </div>
        </LandingSection>

        <LandingSection id="simpler-faq" heading="Questions" compactOnPhone>
          <FaqCards items={FAQS} />
        </LandingSection>
      </div>
    </LandingFrame>
  );
}
