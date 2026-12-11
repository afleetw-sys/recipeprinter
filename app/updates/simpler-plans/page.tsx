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
  PRO_MONTHLY_PRICE,
  SIMPLER_PLANS_PATH,
  SIMPLER_PLANS_TITLE,
  STUDIO_LIVE,
  STUDIO_MONTHLY_PRICE,
  STUDIO_MONTHLY_PROMISE,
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

const CONTACT_EMAIL = "recipeprinter@goodproblem.studio";

export const metadata: Metadata = pageMetadata({
  title: SIMPLER_PLANS_TITLE,
  description:
    "RecipePrinter now has three plans that build on each other: Free, Pro and Studio, our new cookbook designer. Here's why we made the change and how your cookbooks and purchases are kept.",
  path: SIMPLER_PLANS_PATH,
});

const PLANS = [
  { name: "Free", price: "$0", says: "Import any recipe and print it as a clean full page. Make and preview cookbooks, too." },
  {
    name: "Pro",
    price: `${PRO_MONTHLY_PRICE} a month`,
    says: "Beautiful 4×6 recipe cards, every theme, unlimited imports and several recipes at once.",
  },
  { name: "Studio", price: `${STUDIO_MONTHLY_PRICE} a month`, says: "Everything in Pro, plus the full cookbook designer." },
];

const STUDIO_POINTS = [
  "Custom covers, chapters and page layouts",
  "As many cookbooks as you like, with as many recipes as you like",
  "Print-ready PDFs for home, a copy shop, Lulu or Blurb, yours to keep",
  "Everything in Pro for your recipe cards",
];

/** What existing customers keep, by what they had. Bought and unbought
    cookbooks are told apart (Amelia's words, 2026-12-10): a bought one needs
    no plan at all; an unbought one keeps its work and editing tools, and can
    still be bought once at the original price, or finished with Studio
    (Amelia, 2026-12-10: lib/access/plans downloadOffer). */
const KEPT: { who: string; says: string }[] = [
  {
    who: "Cookbooks you bought",
    says: "They're still yours. Edit and download them whenever you like, with no subscription.",
  },
  {
    who: "Cookbooks you started",
    says: "If you started one before we introduced Studio, you keep your existing work and editing tools. Buy it once at the original price to keep it for good, or finish it with Studio.",
  },
  {
    who: "Pro members",
    says: "Your plan and price haven't changed. If you'd like Studio, upgrade from Settings and you're refunded for the Pro time you haven't used.",
  },
  {
    who: "Gifts and credits",
    says: "We continue to honor all previously purchased gifts and cookbook credits.",
  },
];

const FAQS = [
  {
    question: "Do I need to do anything?",
    answer: "No. Your recipes, cards and cookbooks are right where you left them, and anything you bought is still yours.",
  },
  {
    question: "I bought a cookbook before. Do I need Studio?",
    answer:
      "Not for that book. You can edit and download it whenever you like, with no subscription. Studio is for designing and downloading new cookbooks.",
  },
  {
    question: "What happened to the cookbook I hadn't bought yet?",
    answer:
      "You keep your existing work and editing tools. When you're ready to download it, you can buy that cookbook once at the original one-time price and keep editing and downloading it for good, with no subscription. Or finish it with Studio if you'd rather. Any cookbook credit you have still pays for it.",
  },
  {
    question: "I'm on Pro. Should I switch to Studio?",
    answer:
      "Only if you'd like to make cookbooks. Pro still covers everything for recipe cards. When you're ready for a book, upgrade from Settings in one step, and you're refunded for the Pro time you haven't used.",
  },
  {
    question: "Can I use Studio for just one cookbook?",
    answer: `Of course. ${STUDIO_MONTHLY_PROMISE} You can do either from Settings whenever you like.`,
  },
  {
    question: "What if I cancel Studio?",
    answer:
      "Your cookbooks stay saved in your account, and every PDF you've downloaded is yours to keep. Studio carries on until the end of the period you've paid for, and you can pick it back up whenever you want to download or redesign a book.",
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

const prose = "text-cp-body leading-relaxed text-ink-soft sm:text-cp-body-lg";

export default function SimplerPlansPage() {
  if (!STUDIO_LIVE) notFound();
  return (
    <LandingFrame headerActions={<LandingCta label="Go to printer" href="/" compact />}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      {/* One reading column, everything aligned to it. */}
      <article className="mx-auto flex w-full max-w-[46rem] flex-col gap-[48px] pt-cp-4 sm:pt-cp-6 lg:gap-[56px] lg:pt-[48px]">
        <header className="flex flex-col gap-cp-4">
          <Breadcrumb trail={TRAIL} />
          <p className="text-cp-small font-bold uppercase tracking-[0.08em] text-ink-soft">Product update</p>
          <h1 className="text-cp-panel-title font-extrabold leading-[1.15] tracking-[-0.03em] sm:text-cp-hero-sm">
            {SIMPLER_PLANS_TITLE}
          </h1>
          <p className={prose}>
            RecipePrinter now has three plans, Free, Pro and Studio, and each one builds on the one before. Here&rsquo;s
            why we made the change, what Studio adds, and how everything you already have is kept.
          </p>
        </header>

        <Part id="simpler-why" heading="Why we changed our plans">
          <p className={prose}>
            Since we introduced cookbooks, we&rsquo;ve heard from many of you who weren&rsquo;t sure what you needed: Pro,
            a cookbook purchase, or both. Recipe cards and cookbooks had become two separate things to buy, and working
            out which one you needed got in the way of actually making something.
          </p>
          <p className={prose}>
            So we rebuilt our plans around what you make. Each one includes everything in the plan before it, and the next
            step is always clear.
          </p>
        </Part>

        <Part id="simpler-plans" heading="Three plans that build on each other">
          <ul className="divide-y divide-line rounded-2xl border border-line bg-card">
            {PLANS.map((plan) => (
              <li key={plan.name} className="flex flex-col gap-1 p-cp-4 sm:flex-row sm:items-baseline sm:gap-cp-5 sm:p-cp-5">
                <span className="text-cp-body-lg font-extrabold text-ink sm:w-[5.5rem] sm:shrink-0">{plan.name}</span>
                <span className="text-cp-body text-ink-soft sm:flex-1">{plan.says}</span>
                <span className="text-cp-body font-bold text-ink sm:shrink-0 sm:text-right">
                  <PriceText>{plan.price}</PriceText>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-cp-body">
            <Link href="/pricing" className="font-semibold text-ink underline underline-offset-2">
              See full pricing
            </Link>
          </p>
          <p className={prose}>
            Recipe cards and cookbooks now work together, too. The recipes you import, the themes you pick and the edits
            you make carry over between a card and a cookbook page, so you can print a few favorites today and turn them
            into a book whenever you&rsquo;re ready, without starting over.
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
              sizes="(min-width: 640px) 300px, 100vw"
              className="object-cover"
            />
          </div>
          <div className="flex flex-col gap-cp-4 p-cp-5 sm:p-cp-6">
            <h2 id="simpler-studio" className="text-cp-section-sm font-extrabold leading-[1.2] tracking-[-0.025em] text-ink">
              Meet Studio, our full cookbook designer
            </h2>
            <p className="text-cp-body leading-relaxed text-ink-soft">
              Studio turns your recipes into a cookbook that&rsquo;s entirely yours, whether it&rsquo;s one book for the
              family or a whole shelf of them.
            </p>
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
            <p className="text-cp-small leading-relaxed text-ink-soft">
              Monthly Studio is there for as long as your book takes. After you download your cookbook, we&rsquo;ll remind you that
              you can switch to Pro or cancel.
            </p>
          </div>
        </section>

        <Part id="simpler-kept" heading="If you were already a customer">
          <p className={prose}>Everything you had is kept. Here&rsquo;s what that means for you.</p>
          <dl className="grid gap-px overflow-hidden rounded-2xl border border-line bg-[var(--cp-line)] sm:grid-cols-2">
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

        <Part id="simpler-faq" heading="Questions about the change">
          <FaqCards items={FAQS} />
        </Part>

        <section aria-labelledby="simpler-thanks" className="flex flex-col gap-cp-4 border-t border-line pt-[40px]">
          <h2 id="simpler-thanks" className="text-cp-section-sm font-extrabold leading-[1.2] tracking-[-0.025em] text-ink">
            A note from me
          </h2>
          <p className={prose}>
            Thank you for making RecipePrinter part of your kitchen. These plans came straight out of your messages and
            feedback, and they&rsquo;re built to make whatever you&rsquo;re making a little easier, from a single recipe card
            to a cookbook your family keeps for years.
          </p>
          <p className={prose}>
            If anything&rsquo;s unclear, or you&rsquo;d like a hand with your plan,{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-ink underline underline-offset-2">
              email us
            </a>
            . I&rsquo;d love to hear from you.
          </p>
          <p className="text-cp-body text-ink">
            <span className="font-extrabold">Amelia</span>
            <span className="block text-ink-soft">Founder, RecipePrinter</span>
          </p>
        </section>
      </article>
    </LandingFrame>
  );
}
