import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { BookIcon, GlobeIcon, PrintIcon, StorefrontIcon } from "@/components/icons";
import { OverviewGrid } from "@/components/seo/OverviewGrid";
import { Fragment, type ReactNode } from "react";
import {
  LandingCta,
  LandingFrame,
  LandingHero,
  SectionHeading,
} from "@/components/seo/LandingFrame";
import { SeoCapture } from "@/components/seo/SeoCapture";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { StudioCookbookPrice } from "@/components/StudioCookbookPrice";
import { GiftLinkTracker } from "@/components/seo/GiftLinkTracker";
import { GiftCardDesign } from "@/components/gift/GiftCardDesign";
import { giftCardFace, giftCardQrDataUrl } from "@/lib/giftCard";
import { CookbookProof } from "@/components/seo/CookbookProof";
import { ExampleCookbook } from "@/components/seo/ExampleCookbook";
import { Breadcrumb, type Crumb } from "@/components/seo/Breadcrumb";
import { cookbookPitchFeature } from "@/components/seo/CookbookPitch";
import { RecipeBinderSections } from "@/components/seo/RecipeBinderSections";
import { heroCardKey } from "@/lib/seoImages";
import {
  ComparisonTable,
  FeatureRows,
  HeroProductPhoto,
  HowItWorks,
  PhotoGallery,
} from "@/components/seo/LandingVisuals";
import { FaqCards } from "@/components/seo/FaqCards";
import { PickerRow } from "@/components/seo/PickerRow";
import { PriceText } from "@/components/PriceText";
import {
  SEO_LANDING_PAGE_MAP,
  SEO_LANDING_PAGES,
  layoutForPage,
  seoCaptureProps,
  seoLandingPageMetadata,
  type IconCardIcon,
  type SeoLandingPage,
} from "@/lib/seoLandingPages";
import { absoluteUrl, breadcrumbNode, howToNode } from "@/lib/seo";
import { activePromoFor } from "@/lib/promos";
import { PromoBanner } from "@/components/seo/PromoBanner";
import { HeroImportTypes } from "@/components/seo/HeroImportTypes";
import { GiveCookbookWays } from "@/components/seo/GiveCookbookWays";
import { FeatureCards } from "@/components/seo/FeatureCards";

type PageProps = {
  params: Promise<{ slug: string }>;
};

// Hourly, so a promo (lib/promos.ts) leaves the HTML within an hour of its
// end date without a deploy.
export const revalidate = 3600;

export function generateStaticParams() {
  return SEO_LANDING_PAGES.map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const page = SEO_LANDING_PAGE_MAP.get((await params).slug);
  if (!page) return {};
  return seoLandingPageMetadata(page);
}

// Home › [Page] — a 2-level trail, like Canva's create pages.

const ICON_CARD_ICONS: Record<IconCardIcon, typeof BookIcon> = {
  print: PrintIcon,
  storefront: StorefrontIcon,
  globe: GlobeIcon,
};

function breadcrumbTrail(page: SeoLandingPage): Crumb[] {
  return [
    { name: "Home", href: "/" },
    { name: page.breadcrumbLabel ?? page.h1, href: `/${page.slug}` },
  ];
}

function pageJsonLd(page: SeoLandingPage) {
  const url = absoluteUrl(`/${page.slug}`);
  const trail = breadcrumbTrail(page);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: page.title,
        description: page.description,
        inLanguage: "en",
        about: page.primaryKeyword,
        keywords: [page.primaryKeyword, ...page.secondaryKeywords],
      },
      breadcrumbNode(trail.map((crumb) => ({ name: crumb.name, url: absoluteUrl(crumb.href ?? "/") }))),
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: page.faqs.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
      ...(page.howTo && page.howTo.length > 0 ? [howToNode(page.title, page.howTo)] : []),
    ],
  };
}

function CaptureBlock({ page }: { page: SeoLandingPage }) {
  return (
    <div id="rp-capture" className="scroll-mt-24">
      {page.cta ? (
        <Link href={page.cta.href} className="btn btn-primary">
          {page.cta.label}
        </Link>
      ) : page.startsCookbook ? (
        <CookbookStartButton label={page.importSubmitLabel} query={page.cookbookStartQuery} />
      ) : (
      <SeoCapture {...seoCaptureProps(page)} />
      )}
      {/* Off by default — see the field's own doc comment. Full-contrast,
          deliberately NOT the muted caption weight ImportPanel's own inline
          notes use (the "Works with Instagram…" line under the URL field,
          an error) — this is pricing/access context, not another usage
          tip, and reading as one more line in that same quiet grey stream
          buried it. The weight alone is enough to tell the two apart; it
          sits right under the component rather than needing extra distance
          from it too. */}
      {page.captureReassurance && (
        <p className="mt-cp-3 text-cp-small font-semibold text-ink"><PriceText>{page.captureReassurance}</PriceText></p>
      )}
      {page.importHint && (
        <p className={`${page.captureReassurance ? "mt-cp-2" : "mt-cp-3"} text-cp-small text-ink-soft`}>
          {page.importHint}
        </p>
      )}
    </div>
  );
}

/** The subtitle with `phrase` (when given and found) as a link that starts a
    new cookbook: a button, since a book is made on the way to /print. Any
    `links` phrases in the rest of it link to their pages. */
function ledeWithCookbookLink(
  lede: string,
  phrase: string | undefined,
  links?: PhraseLink[],
): ReactNode {
  const at = phrase ? lede.indexOf(phrase) : -1;
  if (!phrase || at < 0) return withLinks(lede, links);
  return (
    <>
      {withLinks(lede.slice(0, at), links)}
      <CookbookStartButton variant="link" label={phrase} />
      {withLinks(lede.slice(at + phrase.length), links)}
    </>
  );
}

type PhraseLink = { phrase: string; href: string };

/** Every mention of the plan leads to what it costs and includes. */
const PRO_LINK: PhraseLink = { phrase: "RecipePrinter Pro", href: "/pricing" };

/** `text` with the first occurrence of each phrase linked. `wrap` dresses the
    plain runs between links. */
function withLinks(
  text: string,
  links: PhraseLink[] | undefined,
  // Every run goes through PriceText, so a price anywhere in the copy is
  // the visitor's, linked or not (a run beside a link is no longer a string
  // by the time a component downstream could localize it).
  wrap: (run: string) => ReactNode = (run) => <PriceText>{run}</PriceText>,
): ReactNode {
  const hits = (links ?? [])
    .map((link) => ({ ...link, at: text.indexOf(link.phrase) }))
    .filter((link) => link.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (hits.length === 0) return wrap(text);
  const parts: ReactNode[] = [];
  let from = 0;
  for (const hit of hits) {
    if (hit.at < from) continue;
    parts.push(<Fragment key={`run-${from}`}>{wrap(text.slice(from, hit.at))}</Fragment>);
    parts.push(
      // Another site (a printer's price calculator) opens in a new tab, the
      // way the comparison table's sources do.
      hit.href.startsWith("http") ? (
        <a key={hit.href} href={hit.href} target="_blank" rel="noopener noreferrer" className="font-bold text-ink hover:underline">
          {hit.phrase}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : (
        <Link key={hit.href} href={hit.href} className="font-bold text-ink hover:underline">
          {hit.phrase}
        </Link>
      ),
    );
    from = hit.at + hit.phrase.length;
  }
  parts.push(<Fragment key={`run-${from}`}>{wrap(text.slice(from))}</Fragment>);
  return <>{parts}</>;
}

export default async function SeoLandingPage({ params }: PageProps) {
  const page = SEO_LANDING_PAGE_MAP.get((await params).slug);
  if (!page) notFound();

  const isGuide = layoutForPage(page) === "guide-first";
  // The page's own start button, for a section that ends by offering it again.
  const startButton = page.startsCookbook ? (
    <CookbookStartButton label={page.importSubmitLabel} query={page.cookbookStartQuery} />
  ) : (
    <LandingCta label={page.importSubmitLabel ?? "Start a cookbook"} />
  );
  // Every page's hero is the same: an 11/9 split and a 4:3 photo. It used to
  // vary with how many import modes a page offered (and the PDF page had its
  // own), so the image changed size and the copy column changed width from
  // one page to the next. `center-once` (see HeroSplitRow) centres the photo
  // once after mount, so a mode switch that changes the capture block's
  // height does not move it.
  // The cookbook pitch is the last feature row, so it keeps the left/right
  // alternation going (see CookbookPitch).
  const features = [
    ...(page.featureSections ?? []).map((feature) => ({
      ...feature,
      body: withLinks(feature.body, [...(feature.links ?? []), PRO_LINK]),
      afterBody: [feature.afterBody ?? []].flat().map((p) => withLinks(p, [...(feature.links ?? []), PRO_LINK])),
      action: feature.cta ? startButton : undefined,
    })),
    ...(page.cookbookPitch
      ? [
          cookbookPitchFeature({
            heading: page.cookbookPitchHeading,
            body: page.cookbookPitchBody,
            link: page.cookbookPitchLink,
          }),
        ]
      : []),
  ];

  // The sell, before any explaining: finished books, why this and not
  // another cookbook maker, and a customer's words. After the table on a
  // comparison page, which is what that visitor came for; after the feature
  // rows where a page asks (`proofAfterFeatures`).
  const proof = (
    <CookbookProof
      slug={page.slug}
      firstReason={page.proofFirstReason}
      quoteOnly={page.proofQuoteOnly}
      usedImages={[page.heroImage, ...(page.featureSections ?? []).map((f) => f.image ?? f.proof)]}
    />
  );

  const guide = page.guideSteps && (
    <section id={page.guideSteps.id} className="scroll-mt-24" aria-labelledby="guide-steps-heading">
      <div id="guide-steps-heading">
        <SectionHeading>{page.guideSteps.heading}</SectionHeading>
      </div>
      {page.guideSteps.intro && (
        <p className="mt-cp-2 text-ink-soft text-cp-body leading-relaxed">
          {page.guideSteps.intro}
        </p>
      )}
      <div
        className={`mt-cp-5 grid gap-cp-4 ${page.guideSteps.groups.length > 1 ? "sm:grid-cols-2" : "max-w-[40rem]"}`}
      >
        {page.guideSteps.groups.map((group) => (
          <div key={group.title} className="rounded-2xl border border-line bg-card p-cp-5">
            <h3 className="text-cp-body font-extrabold">{group.title}</h3>
            <ol className="mt-cp-3 flex list-decimal flex-col gap-cp-1 pl-[1.25em] text-cp-body leading-relaxed marker:font-bold marker:text-ink-soft">
              {group.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );

  // A real cookbook as proof, on a page with no feature row to carry it.
  const exampleCard = page.exampleCookbookCard && (
    <ExampleCookbook
      variant="inline"
      heading={page.exampleCookbookCard.heading}
      body={page.exampleCookbookCard.body}
    />
  );

  const promo = activePromoFor(page.slug);

  const hubRow = page.hub && (
    <PickerRow
      label={page.hub.label}
      pages={page.hub.slugs.flatMap((slug) => SEO_LANDING_PAGE_MAP.get(slug) ?? [])}
    />
  );

  return (
    <GiftLinkTracker page={page.slug}>
    <LandingFrame
      hideUpgrade={page.startsCookbook}
      headerActions={
        // A cookbook page's way in is starting a book, in the header too.
        page.cta ? (
          <Link href={page.cta.href} className="btn btn-primary btn-header">
            {page.cta.label}
          </Link>
        ) : page.startsCookbook ? (
          <CookbookStartButton label={page.importSubmitLabel} query={page.cookbookStartQuery} compact />
        ) : (
          <LandingCta label="Go to printer" compact />
        )
      }
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(pageJsonLd(page)) }}
      />

      <LandingHero
        h1={page.h1}
        lede={ledeWithCookbookLink(page.lede, page.ledeCookbookLink, page.ledeLinks)}
        ledeAfter={page.ledeAfter}
        belowLede={page.heroImportTypes ? <HeroImportTypes /> : undefined}
        banner={promo && <PromoBanner promo={promo} />}
        above={<Breadcrumb trail={breadcrumbTrail(page)} />}
        note={page.statusNote}
        asideAlign="center-once"
        asideWidth="narrow"
        actions={
          isGuide ? (
            // No "See how it works" link beside it. On a guide-first page the
            // how-to section is the next thing on the screen, with nothing
            // between it and the hero, so the link scrolled you to something
            // you could already see.
            page.cta ? (
              <Link href={page.cta.href} className="btn btn-primary">
                {page.cta.label}
              </Link>
            ) : (
              startButton
            )
          ) : (
            <CaptureBlock page={page} />
          )
        }
        aside={
          page.heroGiftCard ? (
            // The product itself: the card the buyer gets, filled in.
            <GiftCardDesign
              className="rp-gift-preview"
              face={giftCardFace(
                {
                  kind: "cookbook",
                  code: null,
                  toName: page.heroGiftCard.to,
                  fromName: null,
                  design: page.heroGiftCard.design,
                },
                undefined,
                // A real code that scans, to the redeem page.
                await giftCardQrDataUrl("https://recipeprinter.com/redeem"),
              )}
            />
          ) : (
          <div>
            <HeroProductPhoto
              imageKey={page.heroImage}
              imageAlt={page.heroImageAlt}
              cardKey={heroCardKey(page)}
              priority
              crop
              frame={page.heroFrame}
            />
          </div>
          )
        }
      />

      {/* Short options side by side, each with a glyph (OverviewGrid, as on
          /how-it-works), straight after the hero. */}
      {page.iconCards && (
        <section aria-labelledby="icon-cards-heading">
          <div id="icon-cards-heading">
            <SectionHeading>{page.iconCards.heading}</SectionHeading>
          </div>
          <div className="mt-cp-5">
            <OverviewGrid
              columns={page.iconCards.items.length === 4 ? 4 : page.iconCards.items.length === 2 ? 2 : 3}
              items={page.iconCards.items.map((item) => ({ icon: ICON_CARD_ICONS[item.icon], title: item.title, body: item.body }))}
            />
          </div>
        </section>
      )}

      {page.answerList && (
        <section aria-labelledby="answer-list-heading">
          <div id="answer-list-heading">
            <SectionHeading>{page.answerList.heading}</SectionHeading>
          </div>
          <p className="mt-cp-2 max-w-[46rem] text-ink-soft text-cp-body leading-relaxed">{page.answerList.intro}</p>
          <ul className="mt-cp-4 flex max-w-[46rem] list-disc flex-col gap-cp-2 pl-[1.25em] text-cp-body leading-relaxed text-ink-soft marker:text-ink-soft">
            {page.answerList.items.map((item) => (
              <li key={item.lead}>
                <span className="font-bold text-ink">{item.lead}</span> {item.text}
              </li>
            ))}
          </ul>
          {page.answerList.outro && (
            <p className="mt-cp-4 max-w-[46rem] text-ink-soft text-cp-body leading-relaxed">
              {withLinks(page.answerList.outro, page.answerList.links)}
            </p>
          )}
        </section>
      )}

      {!page.guideStepsAfterFeatures && guide}

      {page.hub && page.hubPlacement !== "bottom" && hubRow}

      {/* Straight after the hero on a comparison page. Someone who searched
          for a competitor's name came to see the two side by side, so the
          table is the answer to their question, not a footnote below three
          feature sections arguing for one of the columns. */}
      {page.comparison && (
        <section aria-labelledby="comparison-heading">
          <div id="comparison-heading">
            <SectionHeading>
              {page.comparison.heading ?? `RecipePrinter and ${page.comparison.competitor}, side by side`}
            </SectionHeading>
          </div>
          <div className="mt-cp-6">
            <ComparisonTable
              competitor={page.comparison.competitor}
              groups={page.comparison.groups}
            />
          </div>
          {page.comparison.priceNote && (
            <div className="mt-cp-6 rounded-2xl border border-line bg-card p-cp-5 sm:p-cp-6">
              <p className="text-cp-offer-title font-extrabold tracking-[-0.02em] text-ink">
                <PriceText>{page.comparison.priceNote.title}</PriceText>
              </p>
              <p className="mt-cp-2 text-cp-body-lg text-ink">{page.comparison.priceNote.body}</p>
              {page.comparison.priceNote.note && (
                <p className="mt-cp-3 text-cp-body text-ink-soft">{page.comparison.priceNote.note}</p>
              )}
            </div>
          )}
          {page.comparison.priceLine && (
            <p className="mt-cp-4 text-cp-body text-ink-soft leading-relaxed">
              <PriceText>{page.comparison.priceLine}</PriceText>
            </p>
          )}
          {/* Where the other column came from. A table of claims about someone
              else's product is only as good as the reader's way of checking
              it, so the competitor's own pages are one click away. */}
          <p className="mt-cp-3 text-cp-small text-ink-soft">
            {page.comparison.competitor} details checked {page.comparison.checked} against{" "}
            {page.comparison.sources.map((source, index) => (
              <span key={source.href}>
                {index > 0 && " and "}
                <a
                  href={source.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-ink hover:underline"
                >
                  {source.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </span>
            ))}
            .
          </p>
        </section>
      )}

      {page.occasions && (
        <section aria-labelledby="occasions-heading">
          <div id="occasions-heading">
            <SectionHeading>{page.occasions.heading}</SectionHeading>
          </div>
          <div className="mt-cp-5">
            <FeatureCards
              items={page.occasions.items.map(({ links, ...item }) => ({ ...item, body: withLinks(item.body, links) }))}
              columns={2}
            />
          </div>
        </section>
      )}

      {page.startsCookbook && !page.noProof && !page.proofAfterFeatures && !page.proofAfterPlainSections && !page.proofAfterHowTo && proof}

      {page.howTo && page.howTo.length > 0 && (
        <section aria-labelledby="howto-heading">
          <div id="howto-heading">
            <SectionHeading>{page.howToHeading ?? "How it works"}</SectionHeading>
          </div>
          {page.intro && (
            <p className="mt-cp-2 text-ink-soft text-cp-body leading-relaxed">{page.intro}</p>
          )}
          <div className="mt-cp-6">
            <HowItWorks
              steps={page.howTo.map((step) =>
                step.links ? { name: step.name, text: withLinks(step.text, step.links) } : step,
              )}
            />
          </div>
          {page.howToAfter && (
            <p className="mt-cp-6 text-cp-body-lg text-ink-soft leading-relaxed">
              {withLinks(page.howToAfter.text, page.howToAfter.links)}
            </p>
          )}
        </section>
      )}

      {page.exampleCookbookCard && "afterHowTo" in page.exampleCookbookCard && exampleCard}

      {page.startsCookbook && !page.noProof && page.proofAfterHowTo && proof}

      {page.giveWays && <GiveCookbookWays images={page.giveWaysImages} />}

      {features.length > 0 && (
        <section aria-label="Features">
          <FeatureRows features={features} />
        </section>
      )}

      {page.startsCookbook && !page.noProof && page.proofAfterFeatures && proof}

      {page.guideStepsAfterFeatures && guide}

      {/* Not on a cookbook page: its start button is in the hero and the
          header already, and a band holding the same button again added
          nothing. */}
      {isGuide && !page.startsCookbook && (
        <section className="border-y border-line py-[64px]" aria-labelledby="guide-capture-heading">
          <div className="grid gap-cp-6 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] lg:items-center lg:gap-[88px]">
            <div>
              <h2 id="guide-capture-heading" className="text-cp-h2-lg font-extrabold tracking-[-0.03em]">
                {page.captureHeading ?? "Start here"}
              </h2>
            </div>
            <CaptureBlock page={page} />
          </div>
        </section>
      )}

      {page.slug === "recipe-binder" && <RecipeBinderSections />}

      {page.examples && page.examples.length > 0 && (
        <section aria-labelledby="examples-heading">
          <div id="examples-heading">
            <SectionHeading>Real cards, really printed</SectionHeading>
          </div>
          <p className="mt-cp-2 text-ink-soft text-cp-body leading-relaxed">
            {page.examplesSubtitle ?? "Actual recipe cards printed with RecipePrinter, no mockups."}
          </p>
          <div className="mt-cp-6">
            <PhotoGallery cardKeys={page.examples} />
          </div>
        </section>
      )}

      {page.slug === "digitize-recipe-cards" && (
        <section aria-label="Digitize a family recipe collection">
          <FeatureRows
            features={[
              {
                heading: "Digitize one recipe card or a whole family collection",
                image: "card",
                body:
                  "Start with a single favorite or work through an inherited recipe box a few cards at a time. Once the recipes are digitized, you can give them a consistent format even when the originals use different card sizes, handwriting styles, or layouts.",
                afterBody:
                  "You can print individual recipes as you go, or use RecipePrinter Pro when you want to print several recipes at once.",
              },
            ]}
          />
        </section>
      )}

      {page.plainSections?.map((section, index) => {
        // The page's start button, and under it what a cookbook costs.
        const action = section.cta && (
          <>
            {startButton}
            {section.price && (
              <p className="mt-cp-3 text-cp-small leading-relaxed text-ink-soft">
                <StudioCookbookPrice variant="line" />
              </p>
            )}
          </>
        );
        // With cards it is a centred pitch: heading and line, three photo
        // cards (FeatureCards), then the button and price, centred.
        if (section.cards) {
          return (
            <section key={section.heading} aria-labelledby={`plain-section-${index}`}>
              <div id={`plain-section-${index}`} className="mx-auto max-w-[52rem] text-center">
                <SectionHeading>{section.heading}</SectionHeading>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
                    {withLinks(paragraph, section.links)}
                  </p>
                ))}
              </div>
              <div className="mt-cp-6">
                <FeatureCards items={section.cards} columns={3} />
              </div>
              {action && <div className="mt-cp-7 flex flex-col items-center text-center">{action}</div>}
            </section>
          );
        }
        return (
          <section key={section.heading} aria-labelledby={`plain-section-${index}`}>
            <div id={`plain-section-${index}`}>
              <SectionHeading>{section.heading}</SectionHeading>
            </div>
            {section.paragraphs.length > 0 && (
              <div className="mt-cp-3 flex max-w-[46rem] flex-col gap-cp-3 text-cp-body leading-relaxed text-ink-soft">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{withLinks(paragraph, section.links)}</p>
                ))}
              </div>
            )}
            {/* Things to check, not steps: short titled cards with no
                numbers (OverviewGrid without glyphs). */}
            {section.items && (
              <div className="mt-cp-5">
                <OverviewGrid
                  columns={section.items.length === 4 ? 4 : section.items.length === 2 ? 2 : 3}
                  items={section.items}
                />
              </div>
            )}
            {action && <div className="mt-cp-5">{action}</div>}
          </section>
        );
      }).flatMap((node, index) =>
        page.exampleCookbookCard &&
        "afterPlainSection" in page.exampleCookbookCard &&
        page.plainSections?.[index]?.heading === page.exampleCookbookCard.afterPlainSection
          ? [node, <Fragment key="example-cookbook">{exampleCard}</Fragment>]
          : [node],
      )}

      {page.startsCookbook && !page.noProof && page.proofAfterPlainSections && proof}

      {page.otherWays && (
        <section aria-labelledby="other-ways-heading">
          <div id="other-ways-heading">
            <SectionHeading>{page.otherWays.heading}</SectionHeading>
          </div>
          <p className="mt-cp-2 text-ink-soft text-cp-body leading-relaxed">{page.otherWays.intro}</p>
          <ul className="mt-cp-4 flex max-w-[46rem] list-disc flex-col gap-cp-2 pl-[1.25em] text-cp-body leading-relaxed marker:text-ink-soft">
            {page.otherWays.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      )}

      {page.hubPlacement === "bottom" && hubRow}

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      <section aria-labelledby="faq-heading">
        <div id="faq-heading">
          <SectionHeading>{page.faqHeading}</SectionHeading>
        </div>
        <div className="mt-cp-5">
          <FaqCards
            items={page.faqs.map((item) => ({
              question: item.question,
              answer:
                item.answerEmphasis && item.answer.includes(item.answerEmphasis) ? (
                  <>
                    <PriceText>{item.answer.slice(0, item.answer.indexOf(item.answerEmphasis))}</PriceText>
                    <strong>
                      <PriceText>{item.answerEmphasis}</PriceText>
                    </strong>
                    <PriceText>
                      {item.answer.slice(item.answer.indexOf(item.answerEmphasis) + item.answerEmphasis.length)}
                    </PriceText>
                  </>
                ) : (
                  withLinks(item.answer, [PRO_LINK])
                ),
              links: item.links,
            }))}
          />
        </div>
      </section>

      {/* Under the FAQ, beside the related links: where to go next once the
          page's own questions are answered. Only /cookbook-maker has it.
          Plain grouped text links (Amelia, 2026-12-19): no cards, icons or
          descriptions, so the links keep their value without competing with
          the sections that sell RecipePrinter. */}
      {page.cookbookGuides && (
        <section aria-labelledby="cookbook-guides-heading">
          <div id="cookbook-guides-heading">
            <SectionHeading>{page.cookbookGuides.heading}</SectionHeading>
          </div>
          <div className="mt-cp-4 grid grid-cols-2 gap-x-cp-5 gap-y-cp-6 lg:grid-cols-4">
            {page.cookbookGuides.groups.map((group) => (
              <div key={group.title}>
                <h3 className="text-cp-body font-bold text-ink">{group.title}</h3>
                {/* On touch each link gets a 44px row of its own (design
                    system, tap areas); with a mouse they sit close. */}
                <ul className="mt-cp-2 flex flex-col gap-cp-2 touch:mt-cp-1 touch:gap-0">
                  {group.items.map((item) => (
                    <li key={item.slug}>
                      <Link href={`/${item.slug}`} className="text-cp-small leading-snug text-ink-soft hover:text-ink hover:underline touch:flex touch:min-h-11 touch:items-center">
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Related ───────────────────────────────────────────────────── */}
      <section aria-labelledby="related-heading">
        <div id="related-heading">
          <SectionHeading>More ways to use RecipePrinter</SectionHeading>
        </div>
        <div className="mt-cp-4 flex flex-wrap gap-cp-3">
          {page.links.map((link) => (
            <Link key={link.href} href={link.href} className="btn btn-secondary btn-compact">
              {link.label}
            </Link>
          ))}
        </div>
      </section>
    </LandingFrame>
    </GiftLinkTracker>
  );
}
