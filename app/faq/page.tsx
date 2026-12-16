import type { Metadata } from "next";
import {
  LandingCta,
  LandingFrame,
  LandingHero,
  SectionHeading,
} from "@/components/seo/LandingFrame";
import { LandingClose } from "@/components/seo/LandingClose";
import { Breadcrumb } from "@/components/seo/Breadcrumb";
import { GuidePicker } from "@/components/seo/GuidePicker";
import { FaqCards } from "@/components/seo/FaqCards";
import { FaqAskBar } from "@/components/seo/FaqAskBar";
import {
  FAQ,
  FAQ_GROUPS,
  absoluteUrl,
  breadcrumbNode,
  faqJsonLd,
  pageMetadata,
  type FaqItem,
} from "@/lib/seo";
import { SEO_LANDING_PAGE_MAP } from "@/lib/seoLandingPages";

export const metadata: Metadata = pageMetadata({
  title: "Recipe Printer FAQ",
  description:
    "Answers about printing recipes from websites, URLs, Pinterest, Instagram, TikTok, PDFs, recipe cards, binders, and privacy.",
  path: "/faq",
});

const TRAIL = [
  { name: "Home", href: "/" },
  { name: "FAQ", href: "/faq" },
];

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    // One FAQPage over every question, whatever heading it sits under. The
    // grouping is for the reader; a crawler wants the whole set in one node.
    { ...faqJsonLd(FAQ), "@id": `${absoluteUrl("/faq")}#faq` },
    breadcrumbNode(
      TRAIL.map((crumb) => ({ name: crumb.name, url: absoluteUrl(crumb.href) })),
    ),
  ],
};

/** Resolve an answer's `guides` slugs, dropping any that no longer exist. */
function guidePagesFor(slugs: string[] | undefined) {
  return (slugs ?? [])
    .map((slug) => SEO_LANDING_PAGE_MAP.get(slug))
    .filter((page): page is NonNullable<typeof page> => Boolean(page));
}

function Answers({ items }: { items: FaqItem[] }) {
  return (
    <FaqCards
      items={items.map(({ question, answer, guides }) => {
        const guidePages = guidePagesFor(guides);
        return {
          question,
          answer,
          footer:
            guidePages.length > 0 ? (
              // The same chips the guide shelves use, rather than bold words
              // in a wrapped row. As text they read as part of the answer and
              // nothing marked them as somewhere to go; five of them under
              // the social question read as a sentence that had lost its
              // punctuation. As controls they are plainly clickable, and they
              // carry the short label, so "Pinterest" rather than "Print
              // Pinterest recipes" inside an answer that just said Pinterest.
              <div className="mt-cp-4 border-t border-line pt-cp-4">
                <p className="mb-cp-3 text-cp-label font-bold uppercase tracking-[0.08em] text-ink-soft">
                  Read more
                </p>
                <GuidePicker pages={guidePages} labelBy="anchor" />
              </div>
            ) : undefined,
        };
      })}
    />
  );
}

/** Clears the sticky site header when a jump link lands on a heading. */
const ANCHOR_OFFSET = "scroll-mt-[96px]";

const JUMP_LINKS = FAQ_GROUPS.map(({ id, nav }) => ({ href: `#faq-${id}`, label: nav }));

/**
 * Where each section starts. A sticky column beside the questions on a wide
 * screen, so it is there wherever the reader has scrolled to; a wrapped row of
 * chips above them on a phone, where there is no room beside.
 */
function JumpList() {
  return (
    <nav aria-label="FAQ sections" className="lg:sticky lg:top-[96px] lg:self-start">
      <p className="mb-cp-3 text-cp-label font-bold uppercase tracking-[0.08em] text-ink-soft">
        Jump to
      </p>
      <ul className="flex flex-wrap gap-cp-2 lg:flex-col lg:gap-cp-1">
        {JUMP_LINKS.map((link) => (
          <li key={link.href}>
            <a
              href={link.href}
              className="btn btn-secondary btn-compact lg:w-full lg:justify-start"
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function FaqPage() {
  return (
    <LandingFrame headerActions={<LandingCta label="Go to printer" href="/" compact />}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />

      <LandingHero
        align="centered"
        compactOnPhone
        h1="Frequently asked questions"
        lede="Answers about importing recipes, printing cards and PDFs, making cookbooks, and what RecipePrinter Pro adds."
        above={<Breadcrumb trail={TRAIL} />}
        actions={<LandingCta href="/" label="Start printing for free" />}
      />

      <div className="flex flex-col gap-cp-7 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-[56px]">
        <JumpList />
        <div className="flex flex-col gap-[64px] lg:gap-[84px]">
          {FAQ_GROUPS.map(({ id, heading }) => {
            const items = FAQ.filter((item) => item.group === id);
            if (items.length === 0) return null;
            return (
              <section key={id} aria-labelledby={`faq-${id}`}>
                <div id={`faq-${id}`} className={ANCHOR_OFFSET}>
                  <SectionHeading compactOnPhone>{heading}</SectionHeading>
                </div>
                <div className="mt-cp-6">
                  <Answers items={items} />
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <LandingClose />
      <FaqAskBar />
    </LandingFrame>
  );
}
