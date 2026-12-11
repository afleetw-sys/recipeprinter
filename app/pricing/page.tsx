import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, CrownIcon, ICON_SIZE } from "@/components/icons";
import { LandingCta, LandingFrame, LandingHero, LandingSection } from "@/components/seo/LandingFrame";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { FaqCards } from "@/components/seo/FaqCards";
import { PricingProButton } from "@/components/seo/PricingProButton";
import { PricingPlans } from "@/components/seo/PricingPlans";
import { AnnualSavingsPercent, PriceText } from "@/components/PriceText";
import { COOKBOOK_PRICE_FALLBACK } from "@/lib/cookbookProduct";
import { FREE_COOKBOOK_RECIPES } from "@/lib/freeImports";
import {
  PRO_ANNUAL_PRICE_FALLBACK,
  PRO_MONTHLY_PRICE_FALLBACK,
} from "@/lib/proProduct";
import { BASIC_BENEFITS, PRO_BENEFITS } from "@/lib/planBenefits";
import {
  COOKBOOK_PRO_DISCOUNT_PERCENT,
  FREE_IMPORTS_PHRASE,
  PRO_INCLUDES_PHRASE,
  SIMPLER_PLANS_PATH,
  STUDIO_INCLUDES_PHRASE,
  STUDIO_LIVE,
} from "@/lib/marketingFacts";
import { absoluteUrl, breadcrumbNode, faqJsonLd, pageMetadata } from "@/lib/seo";

// ─────────────────────────────────────────────────────────────────────────────
// What each plan costs and includes, in one place.
//
// The SEO pages name "RecipePrinter Pro" dozens of times and, until this page,
// none of those mentions led anywhere. Every price and both benefit lists are
// read from the same constants the upgrade dialog, /account and checkout use,
// so nothing here can quietly disagree with what someone is actually charged.
// The cookbook list is written here because no shared list of it exists; keep
// it to what lib/cookbookPresets.ts and the export dialog really do.
// ─────────────────────────────────────────────────────────────────────────────

export const metadata: Metadata = pageMetadata(
  STUDIO_LIVE
    ? {
        title: "Pricing: Free, Pro, and Studio",
        description:
          "Print full-page recipes free, with no account. Pro adds 4×6 recipe cards, every theme, and printing several recipes at once. Studio adds cookbooks: downloads, covers, chapters and page layouts.",
        path: "/pricing",
      }
    : {
        title: "Pricing: Free, Pro, and Cookbooks",
        description:
          "Print full-page recipes free, with no account. RecipePrinter Pro adds unlimited imports, 4×6 recipe cards, premium themes, and printing several recipes at once. Each cookbook is its own purchase.",
        path: "/pricing",
      },
);

const TRAIL = [
  { name: "Home", href: "/" },
  { name: "Pricing", href: "/pricing" },
];

const COOKBOOK_POINTS = [
  `Preview it free with up to ${FREE_COOKBOOK_RECIPES} recipes before you buy`,
  "Your own cover and chapters, with the table of contents built for you",
  "Keep editing after you buy, and download again any time",
  "Print-ready files for home, a copy shop, Lulu, or Blurb",
];

// Once Studio is live. In the order people ask them (Amelia, 2026-12-10):
// every price and plan claim is read from lib/marketingFacts.
const STUDIO_FAQS = [
  {
    question: "Can I try a cookbook before I subscribe?",
    answer: `Yes. Start a cookbook on any plan and see your own recipes laid out as pages, from recipes you import or already have saved. Studio is the full cookbook designer: it lets you design the cover, chapters and pages, and download the book ready to print. On Free you get ${FREE_IMPORTS_PHRASE}, shared across your cards and cookbooks, and Pro and Studio make them unlimited.`,
  },
  {
    question: "What's the difference between Pro and Studio?",
    answer: `Pro is for everyday recipe printing: ${PRO_INCLUDES_PHRASE}. Studio is everything in Pro, plus the full cookbook designer: ${STUDIO_INCLUDES_PHRASE}, with as many cookbooks as you like and print-ready PDFs that are yours to keep.`,
  },
  {
    question: "Can I subscribe to Studio just to make one cookbook?",
    answer: `Yes, and plenty of people do. Pick monthly Studio and keep it for as long as your cookbook takes. When you download your cookbook, we'll remind you that you can switch to Pro or cancel, and you can do either from Settings whenever you like.`,
  },
  {
    question: "What happens to my cookbooks if I cancel?",
    answer:
      "They stay saved in your account, with their covers, chapters and pages, and every PDF you've downloaded is yours to keep. Studio stays on until the end of the period you've paid for. After that you can still open your books and add or edit their recipes. Whenever you want to change a book's design or download it again, pick Studio back up and carry on where you left off.",
  },
  {
    question: "Can I upgrade from Pro to Studio?",
    answer:
      "Yes, in one step from Settings. Studio starts straight away, and you're refunded for the Pro time you haven't used.",
  },
  {
    question: "What happens to cookbooks I previously purchased or started?",
    // Amelia's words (2026-12-10). Paragraphs split on a blank line.
    answer:
      "If you've already purchased a cookbook, you can continue editing and downloading it whenever you'd like, without a subscription.\n\nIf you started a cookbook before we introduced Studio, you'll keep your existing work and editing tools. When you're ready to download it, you can buy that cookbook once at the original one-time price and keep editing and downloading it for good, with no subscription. Or finish it with Studio if you'd rather.\n\nWe'll also continue to honor all previously purchased gifts and cookbook credits.",
    links: [{ href: SIMPLER_PLANS_PATH, label: "What changed" }],
  },
  {
    question: "Do I need a paid plan to print recipes?",
    answer: `No. Printing and downloading full-page recipes is free, with ${FREE_IMPORTS_PHRASE}. Pro is there when you want recipe cards and every theme.`,
  },
  {
    question: "Do I need an account?",
    answer:
      "Not to print. Signing in keeps your projects and cookbooks so you can come back to them on any device, and you'll need one to get Pro or Studio.",
  },
];

const FAQS = STUDIO_LIVE ? STUDIO_FAQS : [
  {
    question: "Do I need Pro to print recipes?",
    answer:
      `No. Printing or downloading full-page recipes is free, with no account and ${FREE_IMPORTS_PHRASE}. Pro adds ${PRO_INCLUDES_PHRASE}.`,
  },
  {
    question: "What's the difference between Pro and a cookbook?",
    answer: `Pro is a subscription for everyday printing: 4×6 cards, premium themes, and a way to print several recipes at once. You can preview a cookbook with up to ${FREE_COOKBOOK_RECIPES} recipes free; ${COOKBOOK_PRICE_FALLBACK} per cookbook lets you download it and add more recipes. You don't need Pro to buy one, and Pro members get ${COOKBOOK_PRO_DISCOUNT_PERCENT}% off their first cookbook.`,
  },
  {
    question: "Do I need an account?",
    answer:
      "Not to print. Signing in keeps your projects and cookbooks so you can come back to them on any device, and buying Pro or a cookbook needs an account.",
  },
  {
    question: "Can I cancel Pro?",
    answer:
      "Yes, any time, from Manage subscription in Settings. Pro stays on until the end of the period you've paid for.",
  },
  {
    question: "What happens to my recipes if Pro ends?",
    answer:
      `Anything you've printed or downloaded is yours to keep, and your saved recipes stay in your account. You can keep printing for free, with ${FREE_IMPORTS_PHRASE}, and come back to Pro whenever you like.`,
  },
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${absoluteUrl("/pricing")}#webpage`,
      url: absoluteUrl("/pricing"),
      name: "RecipePrinter Pricing",
      inLanguage: "en",
    },
    breadcrumbNode(TRAIL.map((crumb) => ({ name: crumb.name, url: absoluteUrl(crumb.href) }))),
    { ...faqJsonLd(FAQS), "@id": `${absoluteUrl("/pricing")}#faq` },
  ],
};

function PlanList({ items }: { items: readonly string[] }) {
  return (
    <ul className="mt-cp-4 flex flex-1 flex-col gap-cp-2">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-cp-2 text-cp-body text-ink-soft">
          <CheckIcon size={ICON_SIZE.sm} className="mt-[4px] shrink-0" />
          {item}
        </li>
      ))}
    </ul>
  );
}

export default function PricingPage() {
  return (
    <LandingFrame headerActions={<LandingCta label="Go to printer" href="/" compact />}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      {/* One wrapper, hero included, with a tighter rhythm than LandingFrame's
          84-112px section gap: this page is a few short blocks, and at the
          full gap they read as unrelated pages stacked together. */}
      <div className="flex flex-col gap-[48px] lg:gap-[64px]">
        <LandingHero
          align="centered"
          compactOnPhone
          h1="Pricing"
          lede={
            STUDIO_LIVE
              ? "From printable recipes to personalized cookbooks, find the right plan for you."
              : "Printing full-page recipes is free. Pro adds unlimited imports, 4×6 cards, premium themes, and a way to print several recipes at once. Each cookbook is a separate purchase."
          }
          above={<Breadcrumb trail={TRAIL} />}
        />

        {/* With Studio live: Free, Pro and Studio under one Yearly / Monthly
            switch, each with its own Get button (components/seo/PricingPlans,
            shared with Settings through PlanColumns). */}
        {STUDIO_LIVE ? (
          <section aria-label="Plans" className="mx-auto w-full max-w-[72rem]">
            <PricingPlans />
          </section>
        ) : (
          <>
          {/* Two plans, side by side. The cookbook is NOT a third column: it is
              a separate purchase for one book, not a tier above Pro, and as the
              right-hand card of three it read as the most expensive plan. */}
          <section
            aria-label="Plans"
            className="mx-auto grid w-full max-w-[56rem] gap-cp-5 md:grid-cols-2"
          >
            <div className="flex flex-col rounded-2xl border border-line bg-card p-cp-6">
              <h2 className="text-cp-h2 font-extrabold text-ink">Free</h2>
              <p className="mt-cp-2 text-cp-body font-bold text-ink-soft">No account needed to print</p>
              <PlanList items={BASIC_BENEFITS} />
              <Link href="/" className="btn btn-secondary mt-cp-6 w-full">
                Start printing
              </Link>
            </div>

            <div className="flex flex-col rounded-2xl border border-line bg-[color-mix(in_srgb,var(--cp-premium-soft)_30%,transparent)] p-cp-6">
              <div className="flex items-center gap-2">
                <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
                <h2 className="text-cp-h2 font-extrabold text-ink">RecipePrinter Pro</h2>
              </div>
              <p className="mt-cp-2 text-cp-body font-bold text-ink">
                <PriceText>{`${PRO_MONTHLY_PRICE_FALLBACK} or ${PRO_ANNUAL_PRICE_FALLBACK}`}</PriceText>
              </p>
              <p className="text-cp-small text-ink-soft">
                Yearly saves <AnnualSavingsPercent />%. Cancel any time from Settings.
              </p>
              <PlanList items={PRO_BENEFITS} />
              <div className="mt-cp-6">
                <PricingProButton />
              </div>
            </div>
          </section>
          </>
        )}

        {STUDIO_LIVE && (
          <p className="mx-auto max-w-[40rem] text-center text-cp-body text-ink-soft">
            Already using RecipePrinter?{" "}
            <Link href={SIMPLER_PLANS_PATH} className="font-semibold text-ink underline underline-offset-2">
              Learn about our new plans
            </Link>
            .
          </p>
        )}

        {/* Centred and one card wide, under the two plans: a separate
            purchase, not a third tier, and no reason to span the page. */}
        {!STUDIO_LIVE && (
        <section aria-labelledby="pricing-cookbook-heading" className="mx-auto w-full max-w-[28rem] text-center">
          <h2 id="pricing-cookbook-heading" className="text-cp-section-sm font-extrabold tracking-[-0.03em] max-sm:leading-[1.2] sm:text-cp-hero-sm">
            Making a cookbook?
          </h2>
          <p className="mt-cp-2 text-ink-soft text-cp-body leading-relaxed">
            Cookbooks are separate from both plans: preview up to {FREE_COOKBOOK_RECIPES} recipes
            free, then buy that cookbook to download it or add more, on Free or Pro.
          </p>
          <div className="mt-cp-6 flex flex-col rounded-2xl border border-line bg-card p-cp-6 text-left">
            <p className="text-cp-body font-bold text-ink">
              <PriceText>{`${COOKBOOK_PRICE_FALLBACK} per cookbook to download or add more`}</PriceText>
            </p>
            <PlanList items={COOKBOOK_POINTS} />
            <Link href="/make-your-own-cookbook" className="btn btn-secondary mt-cp-6 w-full">
              How cookbooks work
            </Link>
          </div>
        </section>
        )}

        <LandingSection id="pricing-faq-heading" heading="Questions about pricing" compactOnPhone>
          <FaqCards
            items={FAQS.map((item) =>
              item.answer.includes("\n\n")
                ? {
                    ...item,
                    answer: (
                      <span className="flex flex-col gap-cp-2">
                        {item.answer.split("\n\n").map((paragraph) => (
                          <span key={paragraph}>{paragraph}</span>
                        ))}
                      </span>
                    ),
                  }
                : item,
            )}
          />
        </LandingSection>
      </div>
    </LandingFrame>
  );
}
