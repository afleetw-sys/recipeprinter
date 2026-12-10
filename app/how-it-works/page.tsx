import type { Metadata } from "next";
import {
  LandingCta,
  LandingFrame,
  LandingHero,
  LandingSection,
} from "@/components/seo/LandingFrame";
import { AppsIcon, ImageIcon, LinkIcon, TextIcon } from "@/components/icons";
import { FaqCards } from "@/components/seo/FaqCards";
import { OverviewGrid, type OverviewItem } from "@/components/seo/OverviewGrid";
import { FeatureCards } from "@/components/seo/FeatureCards";
import { PickerRow } from "@/components/seo/PickerRow";
import { LandingClose } from "@/components/seo/LandingClose";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { absoluteUrl, breadcrumbNode, pageMetadata } from "@/lib/seo";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";
import { POINTS } from "@/lib/seoFeatureCards";

export const metadata: Metadata = pageMetadata({
  title: "How Recipe Printer Works",
  description:
    "See how RecipePrinter turns recipes from links, screenshots, photos, and text into printable recipe cards, pages, and PDFs.",
  path: "/how-it-works",
});

// Questions about the machine, which is what this page is for. Deliberately not
// the ones /faq already answers: no "do I need an account", no "can I make a
// cookbook". These four are asked by someone who has read the steps above and
// wants to know how far to trust them.
const FAQS = [
  {
    question: "How does it tell the recipe from the story?",
    answer:
      "On a recipe site, it doesn't have to guess. Most sites keep a tidy copy of the recipe for search engines, with the ingredients, steps, times and servings, and RecipePrinter reads that copy. The story, ads and comments stay on the page where you found it.",
  },
  {
    question: "Why do some recipe links not import?",
    answer:
      "Some sites block anything that isn't a person clicking. Some posts only open when you're signed in. And some pages never publish the recipe anywhere a machine can read it. RecipePrinter says which one it hit, so you can paste the text or upload a screenshot instead.",
  },
  {
    question: "Does it change the recipe?",
    answer:
      "No. It copies rather than rewrites, so amounts, steps and times arrive as the source wrote them. Either way, you see the finished card and can change anything before it prints.",
  },
  {
    question: "What if the recipe only exists as a photo?",
    answer:
      "That's one of the ways in. A cookbook page, an old handwritten card, a screenshot of a Reel: RecipePrinter reads the recipe out of the picture.",
  },
];

const TRAIL = [
  { name: "Home", href: "/" },
  { name: "How it works", href: "/how-it-works" },
];

// HowTo came off with the numbering. The three points are not a procedure, and
// schema that says they are is a claim about the page that is not true; the
// landing pages still emit it because their howTo arrays really are steps.
// FAQPage is the one doing the work here, and it is the one Google still shows.
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${absoluteUrl("/how-it-works")}#webpage`,
      url: absoluteUrl("/how-it-works"),
      name: "How Recipe Printer Works",
      description:
        "See how RecipePrinter turns recipes from links, screenshots, photos, and text into printable recipe cards, pages, and PDFs.",
      inLanguage: "en",
    },
    breadcrumbNode(
      TRAIL.map((crumb) => ({ name: crumb.name, url: absoluteUrl(crumb.href) })),
    ),
    {
      "@type": "FAQPage",
      "@id": `${absoluteUrl("/how-it-works")}#faq`,
      mainEntity: FAQS.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    },
  ],
};

// Four ways in, side by side. These carried photographs until the three points
// above took that treatment: two picture grids on one page made everything look
// equally important, and a list of four entry points is a thing to scan, not a
// thing to be shown.
const SOURCES: OverviewItem[] = [
  {
    icon: LinkIcon,
    title: "A recipe link",
    body: "From a recipe site, a food blog, or a supported social post.",
  },
  {
    icon: ImageIcon,
    title: "A photo, screenshot or PDF",
    body: "A cookbook page, an old handwritten card, a screenshot of a Reel, a recipe PDF.",
  },
  {
    icon: TextIcon,
    title: "Pasted text",
    body: "From a message, an email, a document, or a site that won't import.",
  },
  {
    icon: AppsIcon,
    title: "Another app",
    body: "Open a Paprika export file, or sign in to CookPilot.",
  },
];

// The shelf under "Start from what you have" was pointing at a PDF, recipe
// cards and a binder, which are what you end up with, under a label that says
// what you import. The source pages are the ones that finish that sentence.
const SOURCE_GUIDES = SEO_LANDING_PAGES.filter(
  (page) => page.pickerGroup === "source",
);

export default function HowItWorksPage() {
  return (
    <LandingFrame headerActions={<LandingCta label="Go to printer" href="/" compact />}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      <LandingHero
        align="centered"
        h1="From recipe link to printed recipe card"
        lede="RecipePrinter turns recipes from websites, social links, screenshots, photos, and text into printable recipe cards, pages, and PDFs you can cook from and keep."
        above={<Breadcrumb trail={TRAIL} />}
        actions={<LandingCta href="/" label="Start printing for free" />}
      />

      <LandingSection id="points-heading" heading="What happens to a recipe">
        <FeatureCards items={POINTS} />
      </LandingSection>

      <LandingSection id="sources-heading" heading="Start from what you have">
        <OverviewGrid items={SOURCES} columns={4} />
        <PickerRow label="Guides by what you import" pages={SOURCE_GUIDES} />
      </LandingSection>

      <LandingSection id="faq-heading" heading="Questions about the import">
        <FaqCards items={FAQS} />
      </LandingSection>

      <LandingClose />
    </LandingFrame>
  );
}
