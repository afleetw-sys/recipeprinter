import type { Metadata } from "next";
import Link from "next/link";
import { LandingCta, LandingFrame, LandingHero, LandingSection } from "@/components/seo/LandingFrame";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { FaqCards } from "@/components/seo/FaqCards";
import { PricingPlans } from "@/components/seo/PricingPlans";
import {
  FREE_IMPORTS_PHRASE,
  PRO_INCLUDES_PHRASE,
  SIMPLER_PLANS_PATH,
  STUDIO_INCLUDES_PHRASE,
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

export const metadata: Metadata = pageMetadata({
  title: "Pricing: Free, Pro, and Studio",
  description:
    "Print full-page recipes free, with no account. Pro adds 4×6 recipe cards, every theme, and printing several recipes at once. Studio adds cookbooks: downloads, covers, chapters and page layouts.",
  path: "/pricing",
});

const TRAIL = [
  { name: "Home", href: "/" },
  { name: "Pricing", href: "/pricing" },
];

// In the order people ask them (Amelia, 2026-12-10):
// every price and plan claim is read from lib/marketingFacts.
const FAQS = [
  {
    question: "Can I try a cookbook before I subscribe?",
    answer: `Yes. Start a cookbook on any plan and see your own recipes laid out as pages, from recipes you import or already have saved. Studio is the full cookbook designer: it lets you design the cover, chapters and pages, and download the book ready to print. On Free you get ${FREE_IMPORTS_PHRASE}, shared across your cards and cookbooks, and Pro and Studio make them unlimited.`,
  },
  {
    question: "What's the difference between Pro and Studio?",
    answer: `Pro is for faster, personalized printing: ${PRO_INCLUDES_PHRASE}. Studio is everything in Pro, plus the full cookbook designer: ${STUDIO_INCLUDES_PHRASE}, with as many cookbooks as you like and print-ready PDFs that are yours to keep.`,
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
          lede="From printable recipes to personalized cookbooks, find the right plan for you."
          above={<Breadcrumb trail={TRAIL} />}
        />

        {/* Free, Pro and Studio under one Yearly / Monthly switch, each with
            its own Get button (components/seo/PricingPlans, shared with
            Settings through PlanColumns). */}
        <section aria-label="Plans" className="mx-auto w-full max-w-[72rem]">
          <PricingPlans />
        </section>

        <p className="mx-auto max-w-[40rem] text-center text-cp-body text-ink-soft">
          Already using RecipePrinter?{" "}
          <Link href={SIMPLER_PLANS_PATH} className="font-semibold text-ink underline underline-offset-2">
            Learn about our new plans
          </Link>
          .
        </p>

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
