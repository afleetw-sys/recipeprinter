import type { Metadata } from "next";
import { pageMetadata, SITE_NAME } from "@/lib/seo";
import type { ImportTab } from "@/types/recipe";
import { COOKBOOK_PRICE_FALLBACK } from "@/lib/cookbookProduct";
import { PAPRIKA_EXPORT_GROUPS, PAPRIKA_EXPORT_SENTENCE } from "@/lib/paprikaExportSteps";
import { FREE_COOKBOOK_RECIPES, FREE_IMPORTS_PER_WINDOW, FREE_IMPORT_WINDOW_DAYS } from "@/lib/freeImports";
import {
  CARD_DOWNLOAD_FORMATS_PHRASE,
  CARD_DOWNLOAD_STEP,
  CARD_DOWNLOAD_STEP_SENTENCE,
  CARD_IMAGE_FORMATS_PHRASE,
  FREE_IMPORTS_PHRASE,
  FREE_THEMES_PHRASE,
  PRO_ANNUAL_PRICE,
  PRO_INCLUDES_PHRASE,
  PRO_PRICE_SENTENCE,
  PRO_SHORT_PHRASE,
  SEASONAL_THEMES_PHRASE,
  GIFT_COOKBOOK_PRICE,
  STUDIO_LIVE,
  STUDIO_ANY_SIZE_SENTENCE,
  STUDIO_MONTHLY_PRICE,
  STUDIO_MONTHLY_PROMISE,
  STUDIO_PRICE_SENTENCE,
} from "@/lib/marketingFacts";

/**
 * A sentence as it reads today, then once Studio is live (lib/marketingFacts.ts
 * `STUDIO_LIVE`), so every page switches with the product and goes back if the
 * flag is turned off. Each page keeps its own words; monthly Studio's promise
 * is said once per page, in the answer about what it costs.
 */
const whenStudio = (before: string, after: string) => (STUDIO_LIVE ? after : before);

/** Icon slugs a value-prop chip can use, resolved to real icons in the template. */
export type SeoIconKey =
  | "link"
  | "image"
  | "text"
  | "print"
  | "pdf"
  | "book"
  | "clock"
  | "check"
  | "users"
  | "crown";

/** Which claim-specific proof visual a feature row draws (placeholder for now). */
export type SeoProofKind =
  | "before-after"
  | "pdf"
  | "card"
  | "social"
  | "photo"
  | "binder"
  | "book"
  | "steps";

/**
 * One cell of a comparison row.
 *
 * `true` is a plain tick, `false` a dash, and a string is a tick plus the terms
 * it comes on ("Free, no account"). Tick-and-dash is the convention every
 * comparison table uses because it needs no decoding; an earlier three-state
 * scale of filled, half-filled and empty dots was more precise and had to be
 * explained by a legend before it could be read at all.
 *
 * Where a row is not a plain yes on either side, both cells take a string, and
 * the two strings answer the same question: "Free, no account" against "Paid
 * plan", not against a bare tick.
 */
export type ComparisonValue = boolean | string;

/** The glyphs a cookbook guide card can wear. */
export type CookbookGuideIcon = "book" | "users" | "pencil" | "apps" | "print";

export type SeoLandingPage = {
  slug: string;
  /**
   * The date this page's content was last read end to end and signed off
   * (YYYY-MM-DD). Not rendered — it marks which pages have had a real pass and
   * feeds the sitemap's <lastmod>, so "we reviewed this" and "we told Google it
   * changed" can never drift apart. Leave unset until a page is actually done.
   */
  copyReviewed?: string;
  /**
   * The date this page's images were checked against the claims they sit
   * beside (YYYY-MM-DD). Leave unset until every image on the page has had a
   * deliberate relevance, crop, and alt-text review.
   */
  imagesReviewed?: string;
  /**
   * The day this page's rendered content last changed (YYYY-MM-DD), and what
   * <lastmod> is built from.
   *
   * Separate from `copyReviewed` because the two are different facts and were
   * drifting apart the moment anything was edited: `copyReviewed` means a human
   * read the page end to end and signed it off, so bumping it to refresh a
   * sitemap date would claim a sign-off that never happened, and leaving it
   * alone told Google a page rewritten today was last touched in July. Edit
   * copy, set this. Read the page through and approve it, set the other.
   */
  contentUpdated?: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  intent: "Utility SEO" | "Organization SEO" | "Preservation and Gift SEO";
  /**
   * Where the shared SEO page asks the visitor to begin. Utility intent puts
   * capture in the hero; guide intent introduces the broader workflow first
   * and moves capture below the explanatory sections. This changes sequence,
   * not the site's visual language.
   */
  layout?: "capture-first" | "guide-first";
  /**
   * The page's call to action is one button that opens a new, empty cookbook
   * (CookbookStartButton) instead of an import box. For cookbook pages: a book
   * is a project, not one recipe, and nobody arrives on them holding the single
   * link the box asked for. `importSubmitLabel` is the button's label; the
   * other import fields do not apply.
   */
  startsCookbook?: boolean;
  /**
   * The page's call to action is a link elsewhere (header, hero and capture
   * block), in place of an import box or a new cookbook. For a page that
   * sells something other than importing: "Gift RecipePrinter" to /gift.
   */
  cta?: { label: string; href: string };
  /**
   * The hero shows RecipePrinter's own gift card (components/gift), the real
   * product rather than a photo, filled in for `to`.
   */
  heroGiftCard?: { to: string; design: "classic" | "heirloom" | "winter" | "christmas" };
  statusNote?: string;
  initialImportMode?: ImportTab;
  /** The capture opens on this app's export as a drop zone, with the other
      sources as quiet text buttons under it (see ImportPanel's own
      `primarySource`). Set `initialImportMode: "apps"` with it. */
  importPrimarySource?: "paprika";
  importSubmitLabel?: string;
  /**
   * What the capture field is called on this page, overriding the generic name
   * of the input the page opens on ("Recipe link", "Recipe text", "Recipe photos").
   *
   * Worth setting wherever the page is about ONE source. A page that opens on
   * "Print TikTok recipes" and then labels its only box "Recipe link" makes the
   * visitor do the matching themselves, and the ones who do it wrong decide a
   * TikTok URL is not what this box wants and leave. "TikTok link" is the same
   * field saying yes.
   */
  importFieldLabel?: string;
  /** Placeholder text inside the capture field, for the same reason as
      `importFieldLabel`. Defaults to the generic per-mode copy. */
  importPlaceholder?: string;
  /** Resting title inside a single-image upload dropzone. */
  importUploadTitle?: string;
  /** A FEATURE_IMAGES key for the hero photo, when the page's subject is not
      one of the printed cards. Without it every utility page opens on the same
      card. */
  heroImage?: string;
  /** Page-specific alt text for a named hero image. */
  heroImageAlt?: string;
  heroCardKey?: string;
  /** `document` swaps the light photo-frame for a dark, padded canvas with
      a shadow — for a `heroImage` that IS a document (a saved PDF) rather
      than a photographed card, so it reads as something being viewed
      instead of a flat rectangle. `none` drops the frame entirely — for a
      `heroImage` that already carries its own (a window screenshot,
      say), where a second frame around it would be redundant. Defaults
      to the usual `card` frame. */
  heroFrame?: "card" | "document" | "none";
  /** Heading over the guide-first capture block. Hardcoded to "Start your
      family cookbook" until four guide pages that are not about cookbooks
      inherited it. */
  captureHeading?: string;
  /** Reassurance below capture. Off by default — set it only where there's
      something worth clarifying: a recipe-card page's Pro-gated 4×6
      printing, a Pro-only capability the page argues for. Most utility
      pages have no pricing wrinkle to explain and just went quiet. */
  captureReassurance?: string;
  /** Short hint shown under the capture block when the preselected mode needs a caveat. */
  importHint?: string;
  title: string;
  description: string;
  h1: string;
  /** Shorter label for the breadcrumb when the page heading is descriptive. */
  breadcrumbLabel?: string;
  /**
   * Link text other pages use when they point here. Anchor text is one of the
   * signals Google reads to decide what a page is about, so a link that says
   * "Free Printable Recipe Card Maker" spends its whole budget on "Free" and
   * "Maker" and never says "printer" — the word people actually search.
   *
   * Defaults to `h1`, which is already written as the natural phrase for the
   * page's job. Set this only when the h1 is too long to read as a link, or
   * when it misses the term the page is trying to win.
   */
  anchor?: string;
  /**
   * What this page is, in the fewest words a reader needs to pick it out of a
   * list: "Pinterest", "A PDF", "A binder".
   *
   * A picker of ten links all reading "Print a recipe from…" is a wall of page
   * titles, and the reader has to parse every one to find the difference. The
   * card leads with this and keeps `anchor` underneath, so the link still says
   * the searchable phrase without making the reader wade through it.
   */
  shortLabel?: string;
  /**
   * Which picker this page belongs in. `intent` cannot answer this: it drives
   * the page's own layout, and it filed the Just the Recipe comparison under
   * "Utility SEO", which put a competitor page in the list of ways you might
   * have found a recipe.
   */
  pickerGroup?: "source" | "output" | "comparison";
  /**
   * The narrower pages this one sits above, shown as a picker straight after
   * the hero. For a hub like /print-social-media-recipes, whose visitor often
   * already knows which app the recipe is in and wants that page's specifics.
   */
  hub?: { label: string; slugs: string[] };
  /** Where the hub row sits. `top` (default) is straight after the hero, for
      a visitor who already knows which narrower page they want. `bottom` is
      just before the FAQ, for a page whose own pitch should come first: on
      /cookbook-maker a box of nine guide chips under the hero read as heavy
      on a phone and pushed the reasons to make a cookbook out of sight. */
  hubPlacement?: "top" | "bottom";
  lede: string;
  /** Words of `lede`, exactly as written there, that start a new cookbook
      when clicked (CookbookStartButton as a link): for a page whose recipes
      could all go in one book. */
  ledeCookbookLink?: string;
  /** Phrases in `lede`, exactly as written there, that link to other pages:
      for the one sentence near the top that points a visitor who wanted the
      sibling page (single recipes vs a whole cookbook) to it. */
  ledeLinks?: { phrase: string; href: string }[];
  /** A second, shorter paragraph straight under `lede`. */
  ledeAfter?: string;
  /** Added to /print by every "start a cookbook" button on a `startsCookbook`
      page, e.g. `?add=paprika` to open the new book's Add recipes on the
      Paprika export (see app/print/page.tsx). */
  cookbookStartQuery?: string;
  /** Replaces the first of the three "Why RecipePrinter" reasons on a
      cookbook page (components/seo/CookbookProof), for a page whose visitor
      arrives with a different starting point than links and photos. */
  proofFirstReason?: { title: string; text: string };
  /** One-sentence subtitle under the how-to section's heading. Renders only
      alongside `howTo` — nothing on its own if that's unset. */
  intro?: string;
  /**
   * Render the shared cookbook section (components/seo/CookbookPitch).
   *
   * On for the pages that print a stack of recipes and stopped there: from a
   * website, onto cards, into a binder, organized into collections. Those are
   * the pages where a bound book is the natural next step, and they were the
   * ones never mentioning it. Leave it off where the page already argues the
   * cookbook itself, or the same claim lands twice.
   */
  cookbookPitch?: boolean;
  /** Overrides the shared section's heading ("When the stack becomes a
      book"), for a page whose own subject wants a different frame on the
      same pitch (a PDF page becoming "When one recipe becomes a
      collection", say). */
  cookbookPitchHeading?: string;
  /** Overrides the shared section's body paragraph, for a page that wants
      the cookbook mentioned more lightly than the default pitch argues it —
      own recipe-card or one-off intent shouldn't read as a cookbook page.
      The feature image and the link to family-recipe-book stay the shared
      ones. */
  cookbookPitchBody?: string;
  /** A phrase in `cookbookPitchBody` to link, in place of the shared
      trailing link to /family-recipe-book. */
  cookbookPitchLink?: { phrase: string; href: string };
  /** "How to …" steps, renders the section and the HowTo JSON-LD. `links`
      links phrases in `text` on the page; the JSON-LD keeps the plain text. */
  howTo?: { name: string; text: string; links?: { phrase: string; href: string }[] }[];
  /** Heading over the how-to section. Defaults to "How it works". */
  howToHeading?: string;
  /** One line straight after the how-to steps, with phrases linked like
      `howTo`'s: the gift pages offer the gift there (Round 1, R1-07). */
  howToAfter?: { text: string; links?: { phrase: string; href: string }[] };
  /**
   * "Other ways to …" section: the ways to get the same result without
   * RecipePrinter. Sits after the feature rows and before the FAQ. Neutral
   * and accurate, never a dig at the other route: a visitor who searched the
   * how-to question deserves the whole answer.
   */
  otherWays?: { heading: string; intro: string; items: string[] };
  /** A question answered straight after the hero: a heading, a line, a short
      list of options (each led by a bold label) and an optional closing line.
      For the search the page exists to answer, ahead of everything else. */
  answerList?: {
    heading: string;
    intro: string;
    items: { lead: string; text: string }[];
    outro?: string;
    /** Phrases in `outro` to link. */
    links?: { phrase: string; href: string }[];
  };
  /**
   * Numbered steps split by device or version, as cards straight after the
   * hero: "How to export your recipes from Paprika" on iPhone, Mac and so on.
   * For when getting the input is its own job, before the how-to can start.
   */
  guideSteps?: {
    /** An anchor on the section, for a link from the hero's steps. */
    id?: string;
    heading: string;
    intro?: string;
    groups: { title: string; steps: string[] }[];
  };
  /** Short text-only sections with no image, after the feature rows and
      before "Other ways" and the FAQ: context that is not a feature claim,
      such as what changed in another app. */
  plainSections?: {
    heading: string;
    paragraphs: string[];
    links?: { phrase: string; href: string }[];
    /** Ends the section with the page's own start button (cookbook pages). */
    cta?: boolean;
  }[];
  /** 2–3 deep-dive sections, each targeting a secondary keyword, with a proof
      visual. `caption` labels that row's visual; omit it when the image already
      labels itself, rather than captioning it with something generic. */
  featureSections?: {
    heading: string;
    body: string;
    /** Paragraphs after `body`, each styled the same. A list for the rare row
        whose claim needs more than two short paragraphs to state plainly. */
    afterBody?: string | string[];
    proof?: SeoProofKind;
    caption?: string;
    /** Names a specific visual, overriding the one `proof` would pick. Use when
        two rows would otherwise land on the same image. */
    image?: string;
    /** Page-specific alt text when the shared image is evidence for a more
        specific claim on this page. */
    imageAlt?: string;
    /** Phrases in `body` or `afterBody` to link, first occurrence of each.
        One or two at most: a paragraph of links reads as navigation. */
    links?: { phrase: string; href: string }[];
    /** Ends the row with the page's own start button (cookbook pages). */
    cta?: boolean;
  }[];
  /**
   * Head-to-head feature table for a competitor page. Only worth adding when
   * we can state the other tool's behaviour accurately, including the rows it
   * wins: a table where one column is all ticks reads as a pitch, and a
   * visitor who already uses the competitor knows which claims are wrong.
   */
  comparison?: {
    competitor: string;
    /** When the competitor's site and pricing were last read. Rendered under
        the table beside `sources`. It records who the claims were checked
        against and when, the same way `copyReviewed` records a content pass,
        so a stale table is greppable rather than invisible. */
    checked: string;
    /** The competitor's own pages the "them" column was read from, linked
        under the table so a reader, or an assistant deciding whether to quote
        the table, can check a claim at its origin. Their pages only: a
        third-party review is somebody else's reading of the same facts.
        `label` finishes the sentence "checked against …". */
    sources: { href: string; label: string }[];
    /** Labelled groups, not a flat list: a run of ten unbroken rows is the
        thing readers skim past. Order them by what a visitor is deciding, not
        by where we look best. */
    groups: {
      title: string;
      /** `plain`: the row's values are facts, not answers to a yes-or-no
          question ("Nothing, any browser"), so they show without a tick. */
      rows: { feature: string; us: ComparisonValue; them: ComparisonValue; plain?: boolean }[];
    }[];
  };
  /** Real printed-card photo keys (PRINTED_CARDS) for the examples gallery. */
  examples?: string[];
  /** Subtitle under the examples gallery's heading. Defaults to "Actual
      recipe cards printed with RecipePrinter, no mockups." */
  examplesSubtitle?: string;
  /**
   * Heading over the FAQ section. Required, and named for the page's topic in
   * one of two shapes: "[Topic] questions" ("Recipe binder questions") or
   * "Questions about [topic]" ("Questions about organizing recipes"). There
   * used to be a generic "Questions people ask" fallback, and ten pages
   * quietly took it.
   */
  faqHeading: string;
  /** `links` hangs outbound chips under an answer, for the questions whose
      real answer is somewhere else. The JSON-LD keeps `answer` alone: the
      structured data is the answer, not the chrome around it. */
  faqs: {
    question: string;
    answer: string;
    answerEmphasis?: string;
    links?: { href: string; label: string; note?: string }[];
  }[];
  /** "Cookbook guides": the cookbook pages most worth reading next, each named with its
      `COOKBOOK_LINK_TEXT` and one line on what it covers. Just before the FAQ.
      Only /cookbook-maker, the hub for the cookbook pages, has one. */
  cookbookGuides?: {
    heading: string;
    /** `icon` names the glyph on the guide's card (see GUIDE_ICONS in
        app/[slug]/page.tsx). */
    items: { slug: CookbookSlug; description: string; icon?: CookbookGuideIcon }[];
  };
  links: { href: string; label: string }[];
};

/**
 * The words every other page uses when it links to a cookbook page
 * (docs/seo-page-jobs.md). Each search topic belongs to one page, and the link
 * text is how the other pages say so: "Create a family recipe book" on one page
 * and "Family recipe book ideas" on the next told Google two different things.
 */
export const COOKBOOK_LINK_TEXT = {
  "cookbook-maker": "Online cookbook maker",
  "make-your-own-cookbook": "How to make your own cookbook",
  "family-recipe-book": "How to make a family cookbook",
  "how-to-print-a-cookbook": "How to print a cookbook",
  "printable-cookbook-pdf": "Printable cookbook PDF",
  "paprika-to-cookbook": "Make a cookbook from Paprika",
  "handwritten-recipes-to-cookbook": "Turn handwritten recipes into a cookbook",
  "digitize-recipe-cards": "Digitize recipe cards",
  "preserve-family-recipes": "Preserve family recipes",
  "homemade-cookbook-gift": "Make a homemade cookbook gift",
  "recipe-book-gift": "Recipe book gift ideas",
  "christmas-recipe-book": "Make a Christmas recipe book",
  "bridal-shower-recipe-book": "Bridal shower recipe book",
  "createmycookbook-alternative": "CreateMyCookbook alternative",
  "canva-cookbook-alternative": "Canva cookbook alternative",
} as const;

export type CookbookSlug = keyof typeof COOKBOOK_LINK_TEXT;

/** "More ways" links to cookbook pages, in their own link text. */
function cookbookLinks(...slugs: CookbookSlug[]): { href: string; label: string }[] {
  return slugs.map((slug) => ({ href: `/${slug}`, label: COOKBOOK_LINK_TEXT[slug] }));
}

export const SEO_LANDING_PAGES: SeoLandingPage[] = [
  {
    slug: "print-recipe-from-website",
    contentUpdated: "2026-10-06",
    copyReviewed: "2026-09-02",
    primaryKeyword: "print recipe from website",
    secondaryKeywords: [
      "print recipe from food blog",
      "print recipe from recipe site",
      "print recipe website without clutter",
      "website to print recipes",
      // Absorbed from the retired /print-recipe-from-url page. Pasting a link
      // and pasting a URL are the same job, and two pages split the signal for
      // it; this one had the depth, so it took the phrasing too.
      "print recipe from URL",
      "recipe URL printer",
      "print recipe link",
      "printable recipe from link",
    ],
    cookbookPitch: true,
    shortLabel: "A website or blog",
    pickerGroup: "source",
    intent: "Utility SEO",
    // The page's whole promise in one picture: the 26-page browser printout
    // beside the one card. Row 1 then shows that card up close.
    heroImage: "before-after",
    // Composed with its own dark canvas and captions; the 4:3 card crop cut
    // the "26 pages" caption off its left edge.
    heroFrame: "none",
    initialImportMode: "url",
    title: "Print Just the Recipe From Any Website, Free",
    description:
      "Skip the ads, pop-ups and life story. Paste the link and get a clean page with only the ingredients and steps. It's free, with nothing to install.",
    h1: "Print a recipe from a website",
    lede:
      "Paste a link from a food blog or recipe site. RecipePrinter pulls out the recipe and sets it as a clean printable card, full page, or PDF.",
    howTo: [
      {
        name: "Copy the recipe link",
        text: "On the food blog, copy the page's link from your browser, or tap Share and choose Copy link.",
      },
      {
        name: "Paste it in",
        text: "Paste the link above. RecipePrinter reads the page and rebuilds the recipe as a clean, printable layout.",
      },
      {
        name: "Choose how it prints",
        text: "Choose a full page, or a 4×6 card with Pro, keep or drop the photo, and make any edits you want before you print.",
      },
      {
        name: "Print or download a PDF",
        text: `Send it to your printer, or ${CARD_DOWNLOAD_STEP} to keep a copy on your phone or computer.`,
      },
    ],
    featureSections: [
      {
        heading: "It keeps the recipe and drops everything else",
        image: "caprese-card",
        body:
          "Print this caprese pasta salad straight from the food blog and it takes 26 sheets of paper. RecipePrinter reads the same page and keeps only what you cook from: the ingredients with amounts, the numbered steps, the prep and cook times, and the servings.",
        afterBody: [
          "The blogger's story, the autoplay video, the comments, and the ads stay behind.",
          "The original link prints on the card too, so the page is easy to find again.",
        ],
      },
      {
        heading: "A card for the recipe box or a page for the binder",
        proof: "card",
        body:
          "Pick the format that fits how you cook. A 4×6 card, with RecipePrinter Pro, drops straight into a recipe box or an index-card binder. A full page suits long bakes and doubled batches, with room in the margin for your own notes. Keep the finished-dish photo or leave it off to save ink, and the type stays large enough to read from across the counter.",
      },
      {
        heading: "When a recipe link won't import",
        image: "paste-in-app",
        body:
          "Some recipes hide behind a login or sit on a site that blocks importers. When a link won't import cleanly, paste the recipe text or upload a screenshot, and RecipePrinter structures it into the same clean printout.",
      },
    ],
    faqHeading: "Questions about printing from a website",
    faqs: [
      {
        question: "How does it know which part of the page is the recipe?",
        answer:
          "Most recipe sites keep a tidy copy of the recipe for search engines to read. RecipePrinter takes that copy, so the amounts and the steps arrive the way the site wrote them rather than being picked out of the words on the page.",
      },
      {
        question: "Can I save the recipe as a PDF instead of printing?",
        answer:
          `Yes. ${CARD_DOWNLOAD_STEP_SENTENCE} to download a clean copy to your phone or computer and print it whenever you want. It downloads as a ${CARD_IMAGE_FORMATS_PHRASE} picture too.`,
      },
      {
        question: "Can I do this from my phone?",
        answer:
          `Yes. Paste the link in a phone browser and set the recipe up there, then print to a wireless printer, or ${CARD_DOWNLOAD_STEP} and print it from a computer later.`,
      },
      {
        question: "Can I print several recipes in one go?",
        answer:
          "Yes, with RecipePrinter Pro. Add as many recipes as you want and print them all in one job, instead of printing each recipe separately. That's handy when you're printing a week of dinners. A single recipe prints free, no account needed.",
        links: [{ href: "/print-meal-plan-recipes", label: "Print a week of dinners" }],
      },
      {
        question: "What happens if the original page disappears?",
        answer:
          "Your printed copy stays as it is. Recipe pages sometimes move behind a paywall, get rewritten, or go offline, but the card in your kitchen doesn't change. Save it as a PDF too if you'd like a digital copy.",
      },
    ],
    links: [
      { href: "/recipe-card-printer", label: "Make printable recipe cards" },
      { href: "/print-recipe-without-ads", label: "Print recipes without ads" },
      { href: "/just-the-recipe-alternative", label: "Just the Recipe alternative" },
      { href: "/convert-recipe-to-pdf", label: "Convert a recipe to PDF" },
    ],
  },
  {
    slug: "print-recipe-without-ads",
    contentUpdated: "2026-10-05",
    imagesReviewed: "2026-10-05",
    copyReviewed: "2026-09-02",
    primaryKeyword: "print recipe without ads",
    secondaryKeywords: [
      "print recipe without pictures",
      "print recipe from website without ads",
      "clean printable recipe",
      "print recipe without clutter",
    ],
    shortLabel: "Pages without ads",
    pickerGroup: "output",
    intent: "Utility SEO",
    // The 26-page browser printout beside the one card: what "without ads"
    // means, in one picture. Uncropped so its captions survive.
    heroImage: "before-after",
    heroFrame: "none",
    initialImportMode: "url",
    title: "Print Recipes Without Ads",
    description:
      "Turn cluttered recipe pages into clean printable recipes without ads, pop-ups, comments, or wasted pages. Free, and no account needed to print.",
    h1: "Print a recipe without ads",
    lede:
      "Paste a recipe link and RecipePrinter prints just the recipe: no ads, no pop-ups, no comments. One clean page you can cook from.",
    howTo: [
      {
        name: "Copy the recipe link",
        text: "On the food blog, copy the page's link from your browser, or tap Share and choose Copy link.",
      },
      {
        name: "Paste it above",
        text: "RecipePrinter pulls out the ingredients and steps, and leaves the ads, pop-ups, and comments behind.",
      },
      {
        name: "Make any changes",
        text: "Fix an amount or reword a step right on the page. Choose a full page or a 4×6 card (with Pro), pick a theme, and keep or drop the photo.",
      },
      {
        name: "Print it or download a PDF",
        text: `Send it to your printer, or ${CARD_DOWNLOAD_STEP} to keep a clean copy.`,
      },
    ],
    featureSections: [
      {
        heading: "One sheet instead of twenty-six",
        image: "souvlaki",
        imageAlt:
          "One printed page holding the whole Chicken Tzatziki Bowls recipe, beside the finished bowl.",
        body:
          "Your browser's print button prints the whole page as it is, including the story, the ad spaces, and the comments. RecipePrinter takes just the recipe from the page and sets it out on its own: the ingredients, the steps, and the times.",
      },
      {
        heading: "With or without the photo",
        image: "show-photo",
        body:
          "Keep the finished-dish photo, or turn it off with one switch to save color ink and give the recipe more room.",
        afterBody: "The ingredients, the steps, and the times stay exactly as they were.",
      },
    ],
    faqHeading: "Questions about printing without ads",
    faqs: [
      {
        question: "Is this an ad blocker?",
        answer:
          "No. An ad blocker hides ads on the page you're looking at. RecipePrinter makes a new page with just the recipe, so there are no ads to hide.",
      },
      {
        question: "Can I see it before I print?",
        answer:
          "Yes. The preview shows exactly what will print, so you can check the recipe and make changes before anything reaches your printer.",
      },
      {
        question: "What about pop-ups and cookie banners?",
        answer:
          "They never reach the printer. Pop-ups and cookie banners belong to the website, and RecipePrinter reads the recipe without opening that page in your browser, so there's nothing to close.",
      },
      {
        question: "How much paper does one recipe take?",
        answer:
          "Usually one sheet. A long recipe can run onto the back of the card or a second page, but not the 26 pages a busy food blog can take when you print it straight from the browser.",
      },
      {
        question: "What if a recipe won't import?",
        answer:
          "Some recipes sit behind a login or on a site that blocks importers. Copy the recipe text and paste it in, or upload a screenshot, and you get the same clean printout.",
        links: [{ href: "/print-recipe-from-screenshot", label: "Print a recipe from a screenshot" }],
      },
      {
        question: "Is it free?",
        answer: `Yes. Printing a full-page recipe is free, with no account, and you get ${FREE_IMPORTS_PHRASE}. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}.`,
      },
    ],
    links: [
      { href: "/print-recipe-from-website", label: "Print from a website" },
      { href: "/just-the-recipe-alternative", label: "Just the Recipe alternative" },
      { href: "/convert-recipe-to-pdf", label: "Save recipe as PDF" },
      { href: "/screen-free-cooking", label: "Cook without your phone" },
    ],
  },
  {
    slug: "convert-recipe-to-pdf",
    contentUpdated: "2026-10-10",
    imagesReviewed: "2026-10-05",
    copyReviewed: "2026-09-02",
    primaryKeyword: "convert recipe to PDF",
    secondaryKeywords: [
      "recipe PDF generator",
      "save recipe as PDF",
      "recipe to PDF",
      "printable recipe PDF",
      "save online recipe as PDF",
    ],
    cookbookPitch: true,
    shortLabel: "A PDF",
    pickerGroup: "output",
    intent: "Utility SEO",
    initialImportMode: "url",
    // Overrides the default printed-card hero photo — this page's subject is
    // the PDF itself, and showing one of the same recipe-card photos every
    // other utility page opens on would answer a different question than
    // the one someone searching "convert recipe to PDF" asked.
    heroImage: "convert-to-pdf",
    heroFrame: "none",
    title: "Convert a Recipe to PDF | RecipePrinter",
    description:
      "Turn an online recipe, screenshot, photo, or pasted text into a clean recipe PDF you can save, print, or keep for later.",
    h1: "Convert a recipe to PDF",
    lede:
      "Turn a recipe from a website, photo, screenshot, or pasted text into a clean PDF you can save, share, or print.",
    howTo: [
      {
        name: "Add the recipe",
        text: "Paste a recipe link, upload a photo or screenshot, or paste the text. RecipePrinter pulls out the ingredients and steps.",
      },
      {
        name: "Choose the page format",
        text: "Use a full page for a traditional recipe PDF, or a 4×6 card with RecipePrinter Pro.",
      },
      {
        name: "Download the PDF",
        text: `${CARD_DOWNLOAD_STEP_SENTENCE}. No plugin, nothing to install.`,
      },
      {
        name: "Keep, share, or print it",
        text: "Save the PDF on your phone or computer, send it to someone, or print it whenever you need it.",
      },
    ],
    featureSections: [
      {
        heading: "Save the recipe, not the whole webpage",
        proof: "before-after",
        body:
          "Saving a recipe directly from a website can turn the entire article, ads and all, into a long PDF. RecipePrinter pulls out the recipe first, so the PDF contains the ingredients and instructions you wanted to keep.",
      },
      {
        heading: "A PDF you can search, not just a picture",
        image: "pdf-search",
        body:
          "A screenshot is just a picture. A RecipePrinter PDF contains real text, so you can search for an ingredient, copy an amount, zoom in without losing clarity, and print it cleanly later.",
      },
    ],
    cookbookPitchHeading: "Gather your favorites into a cookbook",
    cookbookPitchBody:
      whenStudio(`If you want to combine many recipes into something more permanent, you can also put them in a cookbook: sort them into chapters and choose a cover, and RecipePrinter builds the table of contents. Preview up to ${FREE_COOKBOOK_RECIPES} recipes free, then buying that cookbook lets you download it and add more recipes.`, `If you want to combine many recipes into something more permanent, you can also put them in a cookbook: sort them into chapters and choose a cover, and RecipePrinter builds the table of contents. RecipePrinter Studio, the full cookbook designer, lets you finish it and download it ready to print.`),
    faqHeading: "Recipe PDF questions",
    faqs: [
      {
        question: "Where is the PDF download button?",
        answer:
          `${CARD_DOWNLOAD_STEP_SENTENCE}. The file downloads to your phone or computer. ${CARD_IMAGE_FORMATS_PHRASE} are there too if you'd rather have a picture.`,
      },
      {
        question: "Can I save several recipes in one PDF?",
        answer:
          `Yes, with RecipePrinter Pro. Add several recipes and download them together as one PDF. A single full-page recipe downloads free.`,
      },
      {
        question: "Can I make a PDF from a photo or screenshot?",
        answer:
          "Yes. Upload a screenshot, cookbook page, handwritten recipe, or photo of an old recipe card. RecipePrinter reads the recipe from the image and turns it into editable text before you save it as a PDF.",
      },
      {
        question: "Can I use the recipe PDF offline?",
        answer:
          "Yes. Once you save the PDF, it lives on your device like any other file and can be opened without an internet connection.",
      },
    ],
    links: [
      { href: "/print-recipe-from-website", label: "Print from a website" },
      { href: "/print-recipe-without-ads", label: "Print without ads" },
      { href: "/recipe-card-printer", label: "Make recipe cards" },
      { href: "/canva-recipe-card-alternative", label: "Canva alternative for recipe cards" },
      { href: "/just-the-recipe-alternative", label: "Just the Recipe alternative" },
    ],
  },
  {
    slug: "recipe-card-printer",
    captureReassurance: "4×6 cards come with Pro. Full pages print free.",
    contentUpdated: "2026-10-05",
    copyReviewed: "2026-09-09",
    primaryKeyword: "printable recipe card generator",
    secondaryKeywords: [
      "recipe card maker",
      "recipe card builder",
      "recipe card creator",
      "recipe card template",
      "printable recipe cards",
      "make recipe cards",
      "recipe card printer",
      "printable recipe cards 4x6",
      "print recipes on index cards",
    ],
    cookbookPitch: true,
    shortLabel: "Recipe cards",
    pickerGroup: "output",
    intent: "Utility SEO",
    // A 4×6 card on its own, already 4:3, so the hero shows it uncropped.
    heroImage: "caprese-card-board",
    initialImportMode: "url",
    importSubmitLabel: "Make recipe card",
    title: "Recipe Card Printer | Make & Print 4×6 Recipe Cards",
    description:
      "Turn recipes from websites, photos, screenshots, and text into printable 4×6 recipe cards. Preview your card free, choose a design, and print it at home with RecipePrinter Pro.",
    h1: "Recipe Card Printer",
    anchor: "Recipe card printer",
    lede:
      "Turn recipes from websites, photos, screenshots, or text into clean 4×6 recipe cards ready to print and keep.",
    cookbookPitchBody:
      "When your recipe card collection grows into something bigger, RecipePrinter can turn it into a cookbook. Organize recipes into chapters, create a cover and table of contents, rearrange pages, then download it to print at home or have it printed professionally.",
    examplesSubtitle: "Real 4×6 recipe cards printed with RecipePrinter. No mockups.",
    faqHeading: "Recipe card printing questions",
    howToHeading: "How to print recipe cards",
    howTo: [
      {
        name: "Add your recipe",
        text: "Paste a recipe link, upload a photo, or paste the text. RecipePrinter pulls the ingredients and steps into a clean format.",
      },
      {
        name: "Choose 4×6 recipe cards",
        text: "Switch from a full page to the 4×6 card size. Preview the finished card for free, and print it with RecipePrinter Pro.",
      },
      {
        name: "Pick a design",
        text: "Choose a theme for the type, borders, and photo layout. Pro includes every premium theme.",
      },
      {
        name: "Print and keep it",
        text: "Print directly on 4×6 card stock or use cut lines to trim a letter-size sheet, then add the finished card to your recipe box.",
      },
    ],
    featureSections: [
      {
        heading: "Perfectly sized for your recipe box",
        image: "card-in-box",
        body:
          `A 4×6 card is the size a standard recipe box takes, so what comes off your printer drops straight into the box or an index-card binder. Cut lines give you a trim guide when you print on card stock, and the type stays large enough to read from across the counter. Card printing comes with RecipePrinter Pro (${PRO_PRICE_SENTENCE}); full-page printing stays free.`,
      },
      {
        heading: "Change the look, keep the recipe",
        image: "multi-themes",
        body:
          `A theme changes a card's type, its border, and how the photo sits, without touching the recipe underneath. Switch themes and every card you've added follows, so a stack printed at once still looks like a set. ${FREE_THEMES_PHRASE} are free; the rest come with Pro.`,
      },
    ],
    // Three 4×6 cards in three different themes, all real prints.
    examples: ["hot-honey", "quilt-noodles", "pb-blossoms"],
    faqs: [
      {
        question: "Can I turn an online recipe into a recipe card?",
        answer:
          "Yes. Paste the recipe link and RecipePrinter pulls out the ingredients and instructions, removes the surrounding page clutter, and formats it as a printable recipe card.",
      },
      {
        question: "What should I print recipe cards on?",
        answer:
          "Card stock works best, since it holds up well in the kitchen. If your printer takes 4×6 cards, you can print on them directly. Otherwise, print on a letter sheet and trim the card out; turning on cut lines adds a dashed guide to follow.",
      },
      {
        question: "What happens when a recipe is too long for one card?",
        answer:
          "The rest prints on the back of the same card instead of being cut short. Two-sided is on by default, so set your printer to print both sides flipped on the long edge and the front and back will line up.",
      },
      {
        question: "Can I fix a recipe before it prints?",
        answer:
          "Yes. The title, the ingredients, and the steps are editable right on the card, so you can correct an amount, drop a step you don't need, or reword a line before anything reaches the printer.",
      },
      {
        question: "Can I print a whole stack at once?",
        answer:
          "Yes, with RecipePrinter Pro. Add as many recipes as you like and print them in one job. The card size and the theme apply to every recipe waiting to print, so what comes out of the printer matches.",
      },
    ],
    links: [
      { href: "/print-recipe-from-website", label: "Print from a website" },
      { href: "/print-recipe-without-ads", label: "Print without ads" },
      { href: "/recipe-binder", label: "Make a recipe binder" },
      { href: "/canva-recipe-card-alternative", label: "Canva alternative for recipe cards" },
    ],
  },
  {
    slug: "print-multiple-recipes",
    captureReassurance: "Printing several recipes at once comes with Pro. Printing one at a time is free.",
    contentUpdated: "2026-10-10",
    copyReviewed: "2026-10-05",
    primaryKeyword: "print multiple recipes",
    secondaryKeywords: [
      "print multiple recipes at once",
      "how to print multiple recipes",
      "bulk print recipes",
    ],
    shortLabel: "Several recipes at once",
    pickerGroup: "output",
    intent: "Utility SEO",
    initialImportMode: "url",
    importSubmitLabel: "Make it printable",
    heroImage: "card",
    cookbookPitch: true,
    title: "Print Multiple Recipes at Once | RecipePrinter",
    description:
      "Print multiple recipes at once with RecipePrinter. Combine recipes from websites, screenshots, photos, text, and recipe apps into one matching set.",
    h1: "Print multiple recipes at once",
    lede:
      "Add recipes from websites, screenshots, photos, recipe apps, and text in one place. Choose a full-page or 4×6 card layout, then print several recipes at once with RecipePrinter Pro.",
    howToHeading: "How to print multiple recipes",
    howTo: [
      {
        name: "Make it printable",
        text: "Paste the link to a recipe. You can also upload a screenshot or photo of it, bring it in from a recipe app, or paste in the text. Look it over, then add the next one.",
      },
      {
        name: "Add the rest of your recipes",
        text: `Keep adding recipes, from any source. You'll need RecipePrinter Pro (${PRO_PRICE_SENTENCE}) to add a second recipe.`,
      },
      {
        name: "Choose how they print",
        text: "Choose full pages or 4×6 recipe cards, then pick a theme. The same size and style apply to every recipe you've added.",
      },
      {
        name: "Print or download them all",
        text: "Print them all together, or download them as one PDF to keep or print later.",
      },
    ],
    featureSections: [
      {
        heading: "One trip to the printer for the whole set",
        image: "multi-recipes",
        body:
          "Collect a week of dinners, a stack of recipe cards, or the family favorites you've been meaning to put on paper. Add and check each recipe, then print them all at once instead of one by one.",
        links: [{ phrase: "a week of dinners", href: "/print-meal-plan-recipes" }],
      },
      {
        heading: "Bring recipes from different places",
        image: "sources",
        body:
          "Your recipes don't have to come from the same website. Mix recipe links, screenshots, photos of handwritten cards, pasted text, and recipes from Paprika or CookPilot in one set. Pick one size and one theme, and every recipe follows it, so what comes out of the printer still looks like a set.",
      },
    ],
    faqHeading: "Multiple recipe printing questions",
    faqs: [
      {
        question: "Can I print multiple recipes at once for free?",
        answer:
          `You can print recipes one at a time for free, as often as you like, with ${FREE_IMPORTS_PHRASE}. Printing several together is part of RecipePrinter Pro (${PRO_PRICE_SENTENCE}), which also includes unlimited imports.`,
      },
      {
        question: "Can I print recipes from different websites, screenshots, and recipe apps together?",
        answer:
          "Yes. Recipes in the same set can come from different websites, screenshots, photos, pasted text, Paprika, or CookPilot. RecipePrinter reformats them so they print together. Check each one before printing so the ingredients and steps are right.",
      },
      {
        question: "Will every recipe use the same size and theme, including 4×6 cards?",
        answer:
          "Yes. Choose full pages or 4×6 recipe cards and a theme, and RecipePrinter applies them to every recipe you've added, so the finished pages or cards match. If you want different sizes or themes, make a separate project for each set.",
      },
      {
        question: "Can I download them as one PDF?",
        answer:
          `Yes. Once the recipes are ready, ${CARD_DOWNLOAD_STEP} to get them all in one file to keep or print later.`,
      },
      {
        question: "Do I need to add all the recipes at once?",
        answer:
          "No. Start with one recipe and keep adding more. When it is ready, review the recipes, choose your layout, and print the entire set together.",
      },
    ],
    links: [
      { href: "/recipe-card-printer", label: "Make recipe cards" },
      { href: "/print-recipe-from-website", label: "Print a recipe from a website" },
      { href: "/family-recipe-book", label: "Build a family recipe book" },
      { href: "/recipe-binder", label: "Build a recipe binder" },
      { href: "/print-meal-plan-recipes", label: "Print a week of dinners" },
      { href: "/canva-recipe-card-alternative", label: "Canva alternative for recipe cards" },
    ],
  },
  {
    slug: "print-recipe-from-photo",
    contentUpdated: "2026-10-10",
    copyReviewed: "2026-10-02",
    primaryKeyword: "print a recipe from a photo",
    secondaryKeywords: [
      "print recipe from photo",
      "recipe photo to text",
      "convert recipe photo to text",
      "handwritten recipe to text",
      "digitize handwritten recipes",
      "recipe card from photo",
      "cookbook page to editable recipe",
    ],
    shortLabel: "A photo or screenshot",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "image",
    importSubmitLabel: "Read the photo",
    importPlaceholder: "Upload a recipe card, cookbook page, screenshot, or other recipe photo",
    // The template's default hero is a card captioned "Printed from a recipe
    // link", which is the one thing this page is not about.
    heroImage: "photo-recipe-card",
    heroImageAlt:
      "A printed Peanut Butter Blossoms recipe card lying on a vintage yellow spice chart.",
    cookbookPitch: true,
    cookbookPitchHeading: "Turn family recipe cards into a cookbook",
    cookbookPitchBody:
      "Once you’ve digitized the family recipes worth keeping, you can bring them together in a cookbook. Organize recipes into chapters, add a cover and table of contents, then download it as a PDF to print at home or at a print shop.",
    title: "Print a Recipe From a Photo | RecipePrinter",
    description:
      "Upload a photo, screenshot, handwritten recipe card, or cookbook page. RecipePrinter turns it into editable text you can print as a full page, or as a 4×6 card with Pro.",
    h1: "Print a recipe from a photo",
    anchor: "Print a recipe from a photo",
    lede:
      "Take a photo of a handwritten card or a cookbook page, or upload a screenshot, and RecipePrinter types the recipe up for you. No retyping, just a clean recipe ready to print as a full page, or as a 4×6 card with Pro.",
    howTo: [
      {
        name: "Photograph the recipe",
        text: "Take a clear photo of a handwritten recipe card, cookbook page, or printed recipe. A phone camera works well, so there’s no need to scan it first.",
      },
      {
        name: "Upload it",
        text: "Upload up to four photos for one recipe. Use multiple images when a recipe is written on both sides of a card or spans more than one cookbook page.",
      },
      {
        name: "Check the recipe",
        text: "RecipePrinter types the recipe up for you. Give it a quick read and change anything you like, from a measurement to a note of your own.",
      },
      {
        name: "Print or save it",
        text: "Print the finished recipe as a full page, or as a 4×6 recipe card with RecipePrinter Pro, or save it as a PDF to keep for later.",
      },
    ],
    featureSections: [
      {
        heading: "Keep the card, cook from a copy",
        body:
          "A handwritten recipe card holds more than the recipe: the handwriting, the notes in the margin, the marks from every time it was made. Digitize it from a photo and you get a typed copy to cook from, print again, and share with family, while the original stays safe in the recipe box.",
        afterBody: "Have a whole box of them? You can turn a box of handwritten cards into a cookbook.",
        links: [{ phrase: "turn a box of handwritten cards into a cookbook", href: "/handwritten-recipes-to-cookbook" }],
        image: "handwritten-to-printed",
      },
      {
        heading: "Make it yours before it prints",
        image: "inline-editing",
        body:
          "Once your recipe photo is typed up, every word is yours to change. Add the tip that was always said out loud but never written down, note how your family makes it, or double the batch, then print it as a full page, a 4×6 card with Pro, or a PDF.",
      },
    ],
    faqHeading: "Recipe photo questions",
    faqs: [
      {
        question: "Does it read handwritten recipes?",
        answer:
          "Yes. RecipePrinter reads handwritten recipe cards as well as printed recipes. A well-lit photo works best, and you can look the recipe over and change anything before printing.",
      },
      {
        question: "What if the recipe runs onto the back of the card?",
        answer:
          "Photograph both sides and upload them together. You can add up to four photos to one recipe, which also works for cookbook recipes that span multiple pages.",
      },
      {
        question: "Do I need to scan the recipe?",
        answer:
          "No. A clear photo from your phone is enough. Place the recipe flat, use good lighting, and make sure the handwriting or printed text is easy to see.",
      },
      {
        question: "Can I turn a photo into a printable recipe card?",
        answer:
          "Yes. Upload a photo of the recipe, check the ingredients and instructions, then print it as a full page, or as a 4×6 recipe card with RecipePrinter Pro.",
      },
      {
        question: "Can I turn a screenshot of a recipe into a printable recipe?",
        answer:
          "Yes. Upload a recipe screenshot just like a photo, and RecipePrinter types up the recipe so you can print it.",
        links: [{ href: "/print-recipe-from-screenshot", label: "Print a recipe from a screenshot" }],
      },
    ],
    links: [
      { href: "/handwritten-recipes-to-cookbook", label: "Turn scanned recipes into a cookbook" },
      { href: "/recipe-card-printer", label: "Recipe card printer" },
      { href: "/family-recipe-book", label: "Build a family recipe book" },
      { href: "/recipe-binder", label: "Build a recipe binder" },
      { href: "/digitize-recipe-cards", label: "Digitize recipe cards" },
      { href: "/reciscan-alternative", label: "ReciScan alternative" },
    ],
  },
  {
    slug: "print-recipe-from-screenshot",
    contentUpdated: "2026-10-06",
    copyReviewed: "2026-10-02",
    primaryKeyword: "print recipe from screenshot",
    secondaryKeywords: [
      "recipe screenshot to text",
      "convert recipe screenshot to text",
      "turn screenshot into recipe",
      "printable recipe from screenshot",
      "recipe screenshot printer",
      "turn recipe screenshot into recipe card",
      "save recipe screenshot as PDF",
    ],
    shortLabel: "A recipe screenshot",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "image",
    importFieldLabel: "Recipe screenshots",
    importUploadTitle: "Choose or drop screenshots",
    importPlaceholder: "Upload one or more screenshots that show the recipe ingredients and instructions",
    importSubmitLabel: "Read the screenshot",
    heroImage: "screenshot-to-card",
    title: "Print a Recipe From a Screenshot | RecipePrinter",
    description:
      "Finally cook from that recipe you screenshotted. Upload it and print it as a clean full page, or as a 4×6 recipe card with Pro, or save it as a PDF.",
    h1: "Print a recipe from a screenshot",
    lede:
      "That recipe you screenshotted deserves better than your camera roll. Upload it from a post, message, app, or website and print it as a clean recipe you can cook from.",
    howTo: [
      {
        name: "Screenshot the recipe",
        text: "Grab a screenshot of the ingredients and steps. If the recipe runs across a few screens, take one of each part.",
      },
      {
        name: "Upload your screenshots",
        text: "Add them to RecipePrinter, up to four screenshots for one recipe.",
      },
      {
        name: "Look it over",
        text: "RecipePrinter types the recipe up for you. Give it a quick read and change anything you like, from a measurement to a note of your own.",
      },
      {
        name: "Print or save it",
        text: "Print it on a full page, or as a 4×6 recipe card with RecipePrinter Pro. You can also save it as a PDF.",
      },
    ],
    featureSections: [
      {
        heading: "Turn saved screenshots into printable recipes",
        image: "counter-card",
        body:
          "Recipe screenshots pile up and get lost between photos of everything else. Print the ones you make and keep them right where you cook, so there's no unlocking your phone with flour on your hands.",
      },
      {
        heading: "Keep the recipes that never had a link",
        image: "steps",
        body:
          "The recipe a friend texted you, the one posted in a private group, the one buried in an app: they are easy to lose and hard to find again. A screenshot is all it takes to give them a permanent place in your recipe box or binder.",
      },
    ],
    faqHeading: "Recipe screenshot questions",
    faqs: [
      {
        question: "What if the recipe takes more than one screenshot?",
        answer:
          "No problem. Upload all of them together, up to four, and RecipePrinter puts them back together as one recipe.",
      },
      {
        question: "Can I print a recipe from a private post or message?",
        answer:
          "Yes. If you can screenshot it, you can print it. RecipePrinter works from the screenshot itself, so a private group, a text from a friend, or a recipe inside an app all work.",
      },
      {
        question: "Can I change the recipe before I print it?",
        answer:
          "Yes. The title, ingredients, amounts, and instructions are all editable, so you can make it read the way you cook it before you print or save it.",
      },
      {
        question: "Can I print a recipe screenshot from my phone?",
        answer:
          "Yes. Open RecipePrinter in your phone browser, upload the recipe screenshot, review the ingredients and instructions, then print it or save it as a PDF.",
      },
      {
        question: "Can I turn a recipe screenshot into a recipe card?",
        answer:
          "Yes. Upload the screenshot, review the recipe, then choose a 4×6 recipe card layout with RecipePrinter Pro.",
      },
    ],
    links: [
      { href: "/handwritten-recipes-to-cookbook", label: "Turn handwritten recipes into a cookbook" },
      { href: "/print-recipe-from-photo", label: "Print a recipe from a photo" },
      { href: "/recipe-card-printer", label: "Make a 4×6 recipe card" },
      { href: "/print-instagram-recipes", label: "Print Instagram recipes" },
      { href: "/print-tiktok-recipes", label: "Print TikTok recipes" },
      { href: "/print-facebook-recipes", label: "Print Facebook recipes" },
    ],
  },
  {
    slug: "print-pinterest-recipes",
    importFieldLabel: "Pinterest link",
    importPlaceholder: "Paste Pinterest link",
    contentUpdated: "2026-10-06",
    copyReviewed: "2026-09-07",
    primaryKeyword: "print Pinterest recipes",
    secondaryKeywords: [
      "print recipe from Pinterest",
      "Pinterest recipe printer",
      "organize recipes from Pinterest",
      "save Pinterest recipes",
      "how to print Pinterest recipes from iPhone",
      "print Pinterest recipes without ads",
    ],
    cookbookPitch: true,
    shortLabel: "Pinterest",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "url",
    importHint:
      "If a pin won't import, paste the recipe text or upload a screenshot instead.",
    title: "Free Pinterest Recipe Printer",
    description:
      "Turn Pinterest recipe links, screenshots, or saved recipe text into clean printable recipe pages and PDFs.",
    h1: "Print Pinterest recipes",
    lede:
      "RecipePrinter moves the recipes you want to make off the board and onto a printable card you can cook from.",
    howTo: [
      {
        name: "Copy the pin's link",
        text: "Open the pin, tap Share, and choose Copy link. That's the pin's own link, and it's the only one you need.",
      },
      {
        name: "Paste it in",
        text: "Paste the link into the box above. When the pin links out to a recipe, RecipePrinter follows it and reads the recipe from there.",
      },
      {
        name: "Pick a card or a page",
        text: "A full page for long bakes, or a 4×6 card for the recipe box with Pro. Edit any line, and keep or drop the photo.",
      },
      {
        name: "Print it or save it as a PDF",
        text: `Send it to your printer, or ${CARD_DOWNLOAD_STEP} to keep a copy on your phone.`,
      },
    ],
    featureSections: [
      {
        heading: "Skip the blog, print the recipe",
        proof: "before-after",
        body:
          "A recipe post is made to be scrolled: the photo, the story behind the dish, the notes, the comments, and the recipe itself somewhere down the page. None of that is a problem until you hit print. One of those pages, sent straight to the printer, ran to 26 sheets. RecipePrinter reads the page and keeps the part you cook from: the ingredients with their amounts, the numbered steps, the times, and the servings.",
      },
      {
        heading: "Works even when the pin has no link",
        image: "steps",
        body:
          "Plenty of pins never link out to a recipe at all. Some have it typed into the description, and some have it only in the image. Paste the pin's link either way. RecipePrinter follows the link when there's one, reads the description when there isn't, and reads the pin's own image when that's all there is.",
      },
      {
        heading: "Bring your Pinterest recipes into the kitchen",
        image: "counter-card",
        body:
          "A board is a good place to collect recipes and an awkward place to cook from. The screen sleeps, your hands are wet, and you lose your place scrolling back up to the ingredients. A printed card sits on the counter and stays where you left it. Afterwards it goes in a recipe box, a binder, a folder by the stove, or later a bound cookbook.",
      },
    ],
    faqHeading: "Pinterest recipe printing questions",
    faqs: [
      {
        question: "How do I print Pinterest recipes from an iPhone?",
        answer:
          `Open the pin in the Pinterest app, tap Share, and choose Copy link. Paste that into RecipePrinter in your phone browser and set the card up there, then print to a wireless printer, or ${CARD_DOWNLOAD_STEP} and print it from a computer later.`,
      },
      {
        question: "Do I have to connect my Pinterest account?",
        answer:
          "No. RecipePrinter never asks for access to your account or your boards. It works from a link you paste, a screenshot you upload, or text you copy across, so nothing is connected and nothing is synced.",
      },
      {
        // Deliberately not "what if the pin has no link", which is the feature
        // row above word for word. The durable-copy argument is the different
        // point, and dead pins are the version of it Pinterest visitors have
        // already run into.
        question: "Why are so many of my older pins dead links?",
        answer:
          "Blogs move, close, or get reorganized, and the pin keeps its photograph long after the recipe behind it is gone. A printed card doesn't depend on any of that. Once it's in the box, it stays whatever happens to the site it came from.",
      },
      {
        question: "Can I print a whole board at once?",
        answer:
          "You add the pins one at a time, and then print them together as a single job with RecipePrinter Pro. So it's not one paste, but it is one trip to the printer instead of fifteen, and the card size and theme apply to every recipe waiting to print.",
      },
      {
        question: "Will the printed card still show where the recipe came from?",
        answer:
          "Yes. The original link prints on the card, so the recipe stays credited to the person who made it and is easy to find again. It's the recipe page's link when the pin leads to one, and the pin's own when it doesn't.",
      },
    ],
    links: [
      { href: "/print-instagram-recipes", label: "Print Instagram recipes" },
      { href: "/print-facebook-recipes", label: "Print Facebook recipes" },
      { href: "/print-tiktok-recipes", label: "Print TikTok recipes" },
      { href: "/print-social-media-recipes", label: "Print recipes from social media" },
    ],
  },
  {
    slug: "print-instagram-recipes",
    importFieldLabel: "Instagram link",
    importPlaceholder: "Paste Instagram link",
    contentUpdated: "2026-10-06",
    copyReviewed: "2026-09-09",
    primaryKeyword: "print Instagram recipes",
    secondaryKeywords: [
      "print recipe from Instagram",
      "Instagram recipe printer",
      "save Instagram recipes",
      "print recipe from social media",
      "print recipe from Instagram Reels",
      "how to print recipes from Instagram Reels",
    ],
    shortLabel: "Instagram",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "url",
    title: "Free Instagram Recipe Printer",
    description:
      "Paste an Instagram post or Reel link and turn the recipe in the caption into a clean printable page or PDF. Free, and no account needed.",
    h1: "Print Instagram recipes",
    lede:
      "Instagram recipes are quick to save and hard to cook from. Paste the post's link and RecipePrinter turns it into a card you can put on the counter.",
    howTo: [
      {
        name: "Copy the post's link",
        text: "Open the post or the Reel, tap Share, and choose Copy link. It works the same for a single photo, a carousel, or a Reel.",
      },
      {
        name: "Paste it in",
        text: "Paste the link into the box above. RecipePrinter opens the post and reads the recipe out of the caption.",
      },
      {
        name: "Choose a card or a page",
        text: "A full page if the caption runs long, or a 4×6 card for the recipe box with Pro. Edit any line before it prints.",
      },
      {
        name: "Print it or save it as a PDF",
        text: `Send it to a printer, or ${CARD_DOWNLOAD_STEP} so it's on your phone the next time you make it.`,
      },
    ],
    featureSections: [
      {
        heading: "From Instagram Reels to printable recipes",
        image: "instagram",
        body:
          "Thirty seconds of a Reel tells you whether you want to eat it, which is what it's there for. Cooking is a different job: the caption folds behind a more link, and you lose your place every time you put the phone down. RecipePrinter reads that caption and sets it out as ingredients with their amounts and numbered steps, on one sheet that stays where you left it.",
      },
      {
        heading: "Print the saved recipes you make most",
        image: "card-in-box",
        body:
          "Forty saved posts look much the same at a glance: a grid of good-looking dinners with nothing to say which one you loved. Printing makes you choose, and that is the useful part. What comes off the printer is the short list, and it goes where you cook, in a recipe box, a binder, or a folder by the stove.",
      },
      {
        heading: "The card outlasts the post",
        image: "counter-card",
        body:
          "Accounts go private, posts come down, and creators clear out old work, and none of that comes with any warning. A card that's already off the printer doesn't depend on the post it came from, or on you being able to find it again.",
      },
    ],
    faqHeading: "Instagram recipe printing questions",
    faqs: [
      {
        question: "Can I print a recipe from an Instagram Reel?",
        answer:
          "Yes. Copy the Reel's link and paste it in, and RecipePrinter reads the recipe out of the caption.",
      },
      {
        question: "Do I have to connect my Instagram account?",
        answer:
          "No. RecipePrinter never asks for access to your account, your saved posts, or who you follow. It works from a link you paste, so nothing is connected and nothing is synced.",
      },
      {
        question: "Will the card credit the creator?",
        answer:
          "Yes. The post's link prints on the card, so the person whose recipe it is stays attached to it and the Reel is easy to find again.",
      },
      {
        question: "Can I print several Instagram recipes at once?",
        answer:
          "Yes, with RecipePrinter Pro. Add them one at a time, then print them together as a single job. The card size and the theme apply to every recipe waiting to print, so a week of dinners comes out matching.",
      },
      {
        question: "Can I still get the recipe if the post is gone?",
        answer:
          "Not from the link. Once a post is down there's nothing left for RecipePrinter to read, so it's worth printing while it's there. If you'd rather not print straight away, save the PDF and the recipe is yours either way.",
      },
    ],
    links: [
      { href: "/print-pinterest-recipes", label: "Print Pinterest recipes" },
      { href: "/print-facebook-recipes", label: "Print Facebook recipes" },
      { href: "/print-tiktok-recipes", label: "Print TikTok recipes" },
      { href: "/print-social-media-recipes", label: "Print recipes from social media" },
    ],
  },
  {
    slug: "print-facebook-recipes",
    importFieldLabel: "Facebook link",
    importPlaceholder: "Paste Facebook link",
    heroImage: "buffalo-chicken",
    contentUpdated: "2026-11-30",
    copyReviewed: "2026-09-16",
    primaryKeyword: "print recipe from Facebook",
    secondaryKeywords: [
      "print recipes from Facebook",
      "how to print recipes from Facebook Reels",
      "print Facebook recipe on iPhone",
      "can you print recipes from Facebook",
    ],
    shortLabel: "Facebook",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "url",
    title: "How to Print a Facebook Recipe Without the Comments",
    description:
      "Facebook prints the whole feed, comments and all. Paste the post or Reel link instead and you get just the recipe on a clean page, free.",
    h1: "How to print a recipe from Facebook",
    // Other pages link here as "Print Facebook recipes" (their own `links`),
    // so the long h1 does not become anchor text by default.
    anchor: "Print recipes from Facebook",
    lede:
      "Paste a Facebook post or Reel link and RecipePrinter turns the recipe into a clean page, or a 4×6 card with Pro. It can read from the post, a linked recipe, or the image itself.",
    // Not the h1 again: the page title already asks the question.
    howToHeading: "From Facebook post to printed page",
    howTo: [
      {
        name: "Copy the post or Reel link",
        text: "Open the post or Reel, tap Share, then Copy link.",
      },
      {
        name: "Paste it into RecipePrinter",
        text: "Paste the Facebook link into RecipePrinter. It looks in the post and any recipe link attached to it.",
      },
      {
        name: "Check the recipe",
        text: "It pulls out the ingredients and steps, even from a photo. Fix anything you want before you print.",
      },
      {
        name: "Print it your way",
        text: "Print a full page free or save it as a PDF. RecipePrinter Pro adds 4×6 cards and printing several at once.",
      },
    ],
    featureSections: [
      {
        heading: "The recipe isn’t always in the same place",
        image: "steps",
        body:
          "Some Facebook recipes are typed into the caption. Others link to a recipe site, and some put the ingredients and directions right in the photo. Whether the recipe is in the caption, behind a link, or written into the image, RecipePrinter pulls it into the same clean format.",
      },
      {
        heading: "Keep the good ones from getting lost in the feed",
        image: "counter-card",
        body:
          "A good recipe shared in a group can be hard to find again a few weeks later. Once you print it or save it as a PDF, you no longer have to remember who posted it or how far back in the group it lives. It goes in a recipe box, a binder, or one day a family cookbook.",
      },
      {
        heading: "Private post? You still have options",
        image: "paste-in-app",
        body:
          "RecipePrinter may not be able to open a Facebook post that only group members can see. In that case, copy and paste the recipe text instead, or upload a screenshot of the recipe. You still end up with the same clean printable format.",
      },
    ],
    otherWays: {
      heading: "Other ways to print a Facebook recipe",
      intro: "Depending on where the recipe is in the post, one of these may work for you too.",
      items: [
        "If the post links to a recipe site, open it and use that site’s print button.",
        "If the recipe is in the caption, open the post on its own page (click the timestamp) and print that.",
        "If it’s in a photo, save the image and print it.",
      ],
    },
    faqHeading: "Facebook recipe printing questions",
    faqs: [
      {
        question: "Can I print recipes from Facebook Reels?",
        answer:
          "Yes. Paste the Reel link into RecipePrinter. It reads the recipe from the caption, the creator's own comment, a recipe site the post links to, or text in the post's photo.",
      },
      {
        question: "What if the recipe is only shown in a photo?",
        answer:
          "RecipePrinter can fall back to reading the recipe from the image when the ingredients or directions are not available as normal post text.",
      },
      {
        question: "What about recipes posted in private Facebook groups?",
        answer:
          "Private posts may not be accessible from the link alone. Copy and paste the recipe text or upload a screenshot instead.",
      },
      {
        question: "Do I need to connect my Facebook account?",
        answer:
          "No. RecipePrinter does not need access to your Facebook account, groups, or saved posts. You provide the post link, text, or image you want to use.",
      },
      {
        question: "Can I print a Facebook recipe from my phone?",
        answer:
          "Yes. Copy the Facebook post link, open RecipePrinter in your browser, paste it in, and then print or save the finished recipe as a PDF.",
      },
    ],
    links: [
      { href: "/print-instagram-recipes", label: "Print Instagram recipes" },
      { href: "/print-tiktok-recipes", label: "Print TikTok recipes" },
      { href: "/print-youtube-recipes", label: "Print YouTube recipes" },
      { href: "/print-social-media-recipes", label: "Print recipes from social media" },
    ],
  },
  {
    slug: "print-tiktok-recipes",
    importFieldLabel: "TikTok link",
    importPlaceholder: "Paste TikTok link",
    heroImage: "crunchwrap",
    heroImageAlt:
      "A printed Crunchwrap Supreme recipe card beside the finished crunchwrap.",
    contentUpdated: "2026-10-05",
    copyReviewed: "2026-10-02",
    primaryKeyword: "print TikTok recipes",
    secondaryKeywords: [
      "print recipe from TikTok",
      "TikTok recipe printer",
      "TikTok recipe to text",
      "TikTok recipe to printable recipe",
      "TikTok recipe to PDF",
      "TikTok recipe card",
      "recipe from TikTok video",
      "save TikTok recipes",
    ],
    shortLabel: "TikTok",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "url",
    title: "Print TikTok Recipes | RecipePrinter",
    description:
      "Paste a TikTok recipe link and turn the caption, what the creator says, or text added on screen in TikTok into an editable recipe you can print or save.",
    h1: "Print TikTok recipes",
    lede:
      "Paste a TikTok recipe link and RecipePrinter looks for the recipe in the caption, in what the creator says, and in text added on screen in TikTok. Review the ingredients and instructions, then print it as a full page, or as a 4×6 recipe card with Pro, or save it as a PDF.",
    howToHeading: "How to print a recipe from TikTok",
    howTo: [
      {
        name: "Copy the TikTok link",
        text: "Open the TikTok recipe, tap Share, then choose Copy link. That link is all you need to get started.",
      },
      {
        name: "Paste it into RecipePrinter",
        text: "Paste the TikTok link into RecipePrinter. It checks the caption first, then what the creator says and any text added on screen in TikTok.",
      },
      {
        name: "Review the recipe",
        text: "RecipePrinter lays out the ingredients and instructions it finds. Check them over and change or add anything you want. Every word is editable.",
      },
      {
        name: "Print it your way",
        text: "Print it on a full page, or as a 4×6 recipe card with RecipePrinter Pro. You can also save it as a PDF.",
      },
    ],
    featureSections: [
      {
        heading: "Turn a TikTok recipe into something easier to cook from",
        image: "counter-card",
        imageAlt:
          "A printed Buffalo Chicken Bake recipe card on a kitchen counter beside its ingredients.",
        body:
          "TikTok is great for seeing how a recipe comes together, but replaying a video every time you need an ingredient amount or step gets old quickly. RecipePrinter turns the recipe it can read from the video into an editable version you can keep in front of you while you cook.",
      },
      {
        heading: "Find the recipe beyond the TikTok caption",
        image: "tiktok-import",
        imageAlt:
          "A TikTok recipe imported into RecipePrinter with editable ingredients and instructions.",
        body:
          "Some creators put the full recipe in the caption, while others explain it aloud or show ingredients and amounts on screen. RecipePrinter reads the caption first, then what the creator says and any text added on screen in TikTok.",
      },
      {
        heading: "Keep TikTok recipes from getting lost in your saved videos",
        image: "card-in-box",
        imageAlt: "A printed Basil Pesto recipe card filed in a tabbed recipe box.",
        body:
          "Saving a TikTok recipe takes one tap. Finding the exact video again months later can be much harder. Print the recipes you want to keep so they have a permanent place in your recipe box, binder, or cookbook.",
      },
      {
        heading: "What RecipePrinter can find varies by video",
        image: "inline-editing",
        imageAlt: "An imported recipe open for editing before it is printed.",
        body:
          "RecipePrinter reads the caption, what the creator says, and text added on screen in TikTok, and pulls whatever the video has into one recipe. Look it over before you print and add anything the creator left out.",
      },
    ],
    faqHeading: "TikTok recipe printing questions",
    faqs: [
      {
        question: "Can I print a recipe from a TikTok video?",
        answer:
          "Yes. Paste the TikTok link and RecipePrinter looks for the recipe in the caption, what the creator says, and text added on screen in TikTok. Review the ingredients and instructions before printing.",
      },
      {
        question: "Can RecipePrinter read ingredients spoken in a TikTok video?",
        answer:
          "Yes, when the video has captions. RecipePrinter reads what the creator says and turns it into ingredients and steps you can check before you print.",
      },
      {
        question: "Can RecipePrinter read recipe text shown on the TikTok video?",
        answer:
          "Yes, when it's added with TikTok's own text tool, it comes in with the rest of the recipe. If a line is missing, a screenshot of that moment fills the gap.",
      },
      {
        question: "What happens if the TikTok recipe is deleted later?",
        answer:
          "Once you have printed the recipe or saved it as a PDF, your copy no longer depends on the original TikTok video staying online.",
      },
      {
        question: "Can I save a TikTok recipe as a PDF?",
        answer:
          `Yes. Once the recipe is ready, ${CARD_DOWNLOAD_STEP}.`,
        answerEmphasis: "choose PDF",
      },
      {
        question: "Do I need a TikTok account to use RecipePrinter?",
        answer:
          "No. RecipePrinter works from the TikTok link you provide. You do not need to connect or sign in to a TikTok account.",
      },
      {
        question: "Can I turn a TikTok recipe into a 4×6 recipe card?",
        answer:
          "Yes. Paste the TikTok link, review the recipe, then choose a 4×6 recipe card layout with RecipePrinter Pro.",
      },
    ],
    links: [
      { href: "/recipe-card-printer", label: "Make a 4×6 recipe card" },
      { href: "/recipe-binder", label: "Build a recipe binder" },
      { href: "/family-recipe-book", label: "Build a family recipe book" },
      { href: "/print-instagram-recipes", label: "Print Instagram recipes" },
      { href: "/print-youtube-recipes", label: "Print YouTube recipes" },
      { href: "/print-pinterest-recipes", label: "Print Pinterest recipes" },
      { href: "/print-social-media-recipes", label: "Print recipes from social media" },
    ],
  },
  {
    slug: "print-paprika-recipes",
    contentUpdated: "2026-11-30",
    copyReviewed: "2026-10-02",

    primaryKeyword: "print Paprika recipes",
    secondaryKeywords: [
      "print recipe from Paprika",
      "Paprika recipe printer",
      "print Paprika recipe cards",
      "print entire Paprika library",
      "Paprika recipe export",
      ".paprikarecipes file",
      "export Paprika recipes",
      "Paprika recipes to PDF",
    ],
    shortLabel: "Paprika",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "apps",
    importPrimarySource: "paprika",
    importSubmitLabel: "Open a Paprika file",
    // Says only what the "Does my Paprika library get uploaded?" answer says.
    importHint: "Your Paprika file is read in your browser on your device, so it doesn't need to be uploaded to a server.",
    // A printed page, not the import screen: the live importer sits right
    // beside it, and a picture of the same box said nothing new.
    heroImage: "souvlaki",
    title: "Print Recipes From Paprika | RecipePrinter",
    description:
      "Open your Paprika export in RecipePrinter and print recipes one at a time as free full pages, or as 4×6 cards and several at once with Pro.",
    h1: "Print recipes from Paprika",
    anchor: "Print Paprika recipes",
    lede:
      "Open your Paprika export and print any recipe free as a clean, ready-to-cook page. Want your whole library in one book? Make a cookbook from your Paprika recipes.",
    ledeLinks: [{ phrase: "Make a cookbook from your Paprika recipes", href: "/paprika-to-cookbook" }],
    howToHeading: "How to print recipes from Paprika",
    howTo: [
      {
        name: "Export from Paprika",
        text: PAPRIKA_EXPORT_SENTENCE,
      },
      {
        name: "Open the export in RecipePrinter",
        text: "Drop the .paprikarecipes file, or the folder an HTML export makes, into RecipePrinter. It's read in your browser, never uploaded.",
      },
      {
        name: "Choose recipes",
        text: "Browse the recipes in the export and pick the ones you want. You don't have to print the whole library.",
      },
      {
        name: "Print pages or cards",
        text: "Print each recipe free as a full page or PDF. 4×6 cards and printing several at once are part of RecipePrinter Pro.",
      },
    ],
    featureSections: [
      {
        heading: "Keep the recipe details from your Paprika export",
        image: "paste-in-app",
        body:
          "Your Paprika export includes more than just the recipe name. RecipePrinter brings over the recipe details it can read from the export, including the photo, ingredients, instructions, times, servings, source, categories, and notes, so you don't have to rebuild each recipe by hand.",
      },
      {
        heading: "Print your whole Paprika library or just a few recipes",
        image: "bound-cookbook",
        body:
          "You don't have to print your whole Paprika library. Open it in RecipePrinter, then pick the few recipes you come back to most, or use RecipePrinter Pro to print several at once for a recipe box or binder.",
        afterBody: "Want them all in one cookbook? Make a cookbook from your Paprika recipes.",
        links: [{ phrase: "Make a cookbook from your Paprika recipes", href: "/paprika-to-cookbook" }],
      },
    ],
    faqHeading: "Questions about printing recipes from Paprika",
    faqs: [
      {
        question: "What file does Paprika export?",
        answer:
          "Paprika exports in two formats: a .paprikarecipes file, or HTML, which saves a folder with a page for each recipe. RecipePrinter opens either one, so you can browse and print the recipes inside.",
      },
      {
        question: "Does my Paprika library get uploaded?",
        answer:
          "No. RecipePrinter reads the Paprika export in your browser on your device, so the file doesn't need to be uploaded to a server.",
      },
      {
        question: "Can I print my entire Paprika recipe library?",
        answer:
          "Yes. You can open a Paprika library export and work with all of the recipes it contains. RecipePrinter Pro lets you print several recipes at once, or you can choose only the recipes you want.",
      },
      {
        question: "What recipe details come over from Paprika?",
        answer:
          "Everything you cook from: the title, photo, ingredients, instructions, prep, cook and total time, servings, source, categories, and your notes. Ratings, difficulty and nutrition stay in Paprika.",
      },
      {
        question: "Can I print Paprika recipes as 4×6 recipe cards?",
        answer:
          "Yes. Open your Paprika export, choose the recipe you want, then use RecipePrinter Pro to print it as a 4×6 recipe card.",
      },
      {
        question: "Can I save Paprika recipes as PDFs?",
        answer:
          `Yes. Open the recipe in RecipePrinter, then ${CARD_DOWNLOAD_STEP}.`,
      },
    ],
    links: [
      { href: "/organize-recipes", label: "Organize recipes" },
      { href: "/recipe-card-printer", label: "Make printable recipe cards" },
      { href: "/recipe-binder", label: "Make a recipe binder" },
      { href: "/paprika-to-cookbook", label: "Make a cookbook from Paprika recipes" },
      { href: "/family-recipe-book", label: "Build a family cookbook" },
    ],
  },
  {
    slug: "print-youtube-recipes",
    importFieldLabel: "YouTube link",
    importPlaceholder: "Paste YouTube link",
    heroImage: "souvlaki",
    contentUpdated: "2026-10-05",
    copyReviewed: "2026-10-02",
    primaryKeyword: "print recipe from YouTube",
    secondaryKeywords: [
      "print YouTube recipes",
      "YouTube recipe printer",
      "YouTube recipe to text",
      "YouTube recipe to printable recipe",
      "print recipe from YouTube video",
      "recipe from YouTube transcript",
      "print recipe from YouTube Short",
      "YouTube recipe to PDF",
      "YouTube recipe card",
    ],
    shortLabel: "YouTube",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "url",
    title: "Print a Recipe From YouTube | RecipePrinter",
    description:
      "Paste a YouTube recipe link and turn the description, linked recipe, or available video captions into an editable recipe you can print or save.",
    h1: "Print a recipe from YouTube",
    lede:
      "Paste a YouTube recipe link and RecipePrinter looks for the recipe in the video description, a linked recipe page, or available captions. Review the ingredients and instructions, then print it as a full page, or as a 4×6 recipe card with Pro, or save it as a PDF.",
    howToHeading: "How to print a recipe from YouTube",
    howTo: [
      {
        name: "Copy the YouTube video link",
        text: "Open the YouTube recipe video, tap Share, and copy the link. You can also copy the video URL directly from your browser.",
      },
      {
        name: "Paste it into RecipePrinter",
        text: "Paste the YouTube link into RecipePrinter. It checks the video description and any recipe page it links to, then what the creator says in the video if more is needed.",
      },
      {
        name: "Review the recipe",
        text: "RecipePrinter lays out the ingredients and instructions it finds. Check them over and change or add anything you want. Every word is editable.",
      },
      {
        name: "Print it your way",
        text: "Print it on a full page, or as a 4×6 recipe card with RecipePrinter Pro. You can also save it as a PDF.",
      },
    ],
    featureSections: [
      {
        heading: "Print the recipe from a YouTube video",
        image: "youtube-import",
        body:
          "YouTube cooking videos are useful for seeing how a recipe is made, but the actual recipe may be spread across the description, a linked website, or only in what the creator says. RecipePrinter brings the ingredients and instructions into one editable recipe you can print.",
      },
      {
        heading: "Cook from a printed recipe instead of replaying the video",
        image: "counter-card",
        body:
          "Cooking videos are great for watching a technique, but less convenient when you need to check an ingredient amount or step while cooking. A printed recipe keeps the ingredients and instructions in front of you without replaying or scrubbing through the video.",
      },
      {
        heading: "Keep the YouTube video linked to the recipe",
        image: "pdf-search",
        body:
          "RecipePrinter keeps the original YouTube URL as the recipe source, so you can cook from the written recipe and return to the video whenever you want to watch a technique again.",
      },
      {
        heading: "The recipe may be in the description, website, or captions",
        image: "before-after",
        body:
          "Some creators write the full recipe in the YouTube description. Others link to a recipe on their website or explain the recipe in the video. RecipePrinter checks the description and the linked page first, then what's said in the video when needed.",
      },
    ],
    faqHeading: "YouTube recipe printing questions",
    faqs: [
      {
        question: "Can I print a recipe from a YouTube cooking video?",
        answer:
          "Yes. Paste the YouTube link and RecipePrinter looks for recipe information in the video description, a linked recipe page, and available captions. Review the recipe before printing.",
      },
      {
        question: "Can RecipePrinter use a recipe that is only explained in the video?",
        answer:
          "Yes, when the video has captions. RecipePrinter reads what the creator says and turns it into ingredients and steps you can check before you print.",
      },
      {
        question: "Can I print a recipe from a YouTube Short?",
        answer:
          "Yes. Paste the YouTube Short link the same way you would another video. RecipePrinter reads what's said in the Short when its description doesn't hold the whole recipe.",
      },
      {
        question: "Can RecipePrinter use a recipe linked in the YouTube description?",
        answer:
          "Yes. If the description links to a recipe page, RecipePrinter can use that written recipe to build the printable version.",
      },
      {
        question: "Can I save a YouTube recipe as a PDF?",
        answer:
          `Yes. Once the recipe is ready, ${CARD_DOWNLOAD_STEP}.`,
        answerEmphasis: "choose PDF",
      },
      {
        question: "Will the printed recipe link back to the YouTube video?",
        answer:
          "RecipePrinter keeps the original YouTube URL as the recipe source, so you can return to the video later when you want to watch a technique again.",
      },
      {
        question: "Can I turn a YouTube recipe into a 4×6 recipe card?",
        answer:
          "Yes. Paste the YouTube link, review the recipe, then choose a 4×6 recipe card layout with RecipePrinter Pro.",
      },
    ],
    links: [
      { href: "/print-tiktok-recipes", label: "Print TikTok recipes" },
      { href: "/print-facebook-recipes", label: "Print Facebook recipes" },
      { href: "/convert-recipe-to-pdf", label: "Convert recipe to PDF" },
      { href: "/recipe-card-printer", label: "Make a 4×6 recipe card" },
      { href: "/recipe-binder", label: "Build a recipe binder" },
      { href: "/print-social-media-recipes", label: "Print recipes from social media" },
    ],
  },
  {
    slug: "print-social-media-recipes",
    contentUpdated: "2026-11-30",
    primaryKeyword: "print recipes from social media",
    // Not the per-app phrases ("print TikTok recipes" and so on): each is
    // another page's primary, and this page links to all five instead.
    secondaryKeywords: [
      "print social media recipes",
      "save recipes from social media",
      "social media recipe printer",
      "print recipe from a reel",
      "keep recipes from social media",
    ],
    shortLabel: "Social media",
    pickerGroup: "source",
    intent: "Utility SEO",
    heroImage: "instagram",
    initialImportMode: "url",
    // The full import box, not a lone link field: a recipe on social media is
    // as often a screenshot or a copied caption as it is a link that imports.
    title: "Print Recipes from Social Media | Instagram, TikTok & More",
    description:
      "Print recipes from Instagram, TikTok, Pinterest, Facebook, and YouTube. Paste a social media link and turn it into a clean recipe you can print or save.",
    h1: "Print recipes from social media",
    anchor: "Print recipes from social media",
    lede:
      "Found a recipe on Instagram, TikTok, Pinterest, Facebook, or YouTube? Paste the post or video link and RecipePrinter turns it into a clean recipe with ingredients and instructions, ready to print or save.",
    hub: {
      label: "Guides for each app",
      slugs: [
        "print-instagram-recipes",
        "print-tiktok-recipes",
        "print-pinterest-recipes",
        "print-facebook-recipes",
        "print-youtube-recipes",
      ],
    },
    howToHeading: "How to print a recipe from social media",
    howTo: [
      {
        name: "Copy the post's link",
        text: "On Instagram, TikTok, Pinterest, Facebook, or YouTube, tap Share and copy the link to the post, Pin, Reel, or video.",
      },
      {
        name: "Paste it into RecipePrinter",
        text: "RecipePrinter looks for the recipe in the caption, description, linked page, and when available, the video's narration or on-screen text.",
      },
      {
        name: "Check the recipe",
        text: "Review the ingredients and instructions, then make any edits you want before printing.",
      },
      {
        name: "Print or save it",
        text: "Print it on a full page, or as a 4×6 recipe card with RecipePrinter Pro. You can also save it as a PDF.",
      },
    ],
    featureSections: [
      {
        heading: "One recipe box for every app",
        image: "tiktok-import",
        body:
          "Recipes are posted differently on every app. Instagram may put the recipe in a caption, TikTok might explain it in the video, and Pinterest may link to a blog.",
        afterBody: [
          "You don't need to figure out where the recipe is first. Paste the link and RecipePrinter checks the places it could be.",
          "Each app also has its own guide for what's different about it: how to print a recipe from Instagram posts and Reels, print a TikTok recipe, print a recipe from Pinterest, print a recipe from Facebook, and print a recipe from a YouTube video.",
        ],
        links: [
          { phrase: "print a recipe from Instagram", href: "/print-instagram-recipes" },
          { phrase: "print a TikTok recipe", href: "/print-tiktok-recipes" },
          { phrase: "print a recipe from Pinterest", href: "/print-pinterest-recipes" },
          { phrase: "print a recipe from Facebook", href: "/print-facebook-recipes" },
          { phrase: "print a recipe from a YouTube video", href: "/print-youtube-recipes" },
        ],
      },
      {
        heading: "Keep your favorite recipes close at hand",
        image: "card-in-box",
        body:
          "Saved posts are easy to lose in a folder full of hundreds of other recipes. A printed recipe is easier to find, cook from, and come back to.",
        afterBody: "Put it in a recipe box or binder and it's there when you need it.",
      },
      {
        heading: "Cook from paper, not from a paused video",
        image: "counter-card",
        body:
          "Videos are great for discovering recipes, but awkward to cook from. You end up pausing, rewinding, and touching your phone with messy hands.",
        afterBody:
          "RecipePrinter turns the recipe into ingredients and instructions you can keep on the counter while you cook. The original link stays with the recipe if you want to go back and watch the video.",
      },
    ],
    cookbookPitch: true,
    cookbookPitchBody:
      "Once you've saved enough recipes, you can turn them into a cookbook. Organize recipes into chapters, rearrange them, and build the whole book in RecipePrinter. Then download the finished PDF to print at home or have it printed anywhere.",
    cookbookPitchLink: { phrase: "turn them into a cookbook", href: "/cookbook-maker" },
    faqHeading: "Social media recipe questions",
    faqs: [
      {
        question: "Which apps does it work with?",
        answer:
          "Instagram, TikTok, Pinterest, Facebook, and YouTube. Copy the link to the post, Pin, Reel, or video and paste it into the same box. Links to recipe websites work too.",
        links: [
          { href: "/print-instagram-recipes", label: "Print Instagram recipes" },
          { href: "/print-tiktok-recipes", label: "Print TikTok recipes" },
          { href: "/print-pinterest-recipes", label: "Print Pinterest recipes" },
          { href: "/print-facebook-recipes", label: "Print Facebook recipes" },
          { href: "/print-youtube-recipes", label: "Print YouTube recipes" },
        ],
      },
      {
        question: "What if the recipe is only in the video?",
        answer:
          "RecipePrinter checks the caption or description first. For TikTok and YouTube, it can also read what the creator says when the video has captions, and on TikTok, text added on screen in TikTok. Not every video has these, so check the amounts before you print and add anything that's missing.",
      },
      {
        question: "Do I need to connect my accounts?",
        answer:
          "No. You never sign in to Instagram, TikTok, or any other app through RecipePrinter, and it never sees your saved posts or boards. It only works from the link, screenshot, or text you give it.",
      },
      {
        question: "What if a link won't open?",
        answer:
          "Posts from private accounts and members-only Facebook groups usually can't be read from a link. Copy the recipe text and paste it in, or upload a screenshot and RecipePrinter reads the recipe from the image.",
        links: [{ href: "/print-recipe-from-screenshot", label: "Print a recipe from a screenshot" }],
      },
      {
        question: "Can I print several saved recipes at once?",
        answer:
          "Yes, with RecipePrinter Pro. Add recipes one at a time from any app, then print them together in one job, with the same card size and theme on all of them. On the free plan, you print one recipe at a time.",
        links: [{ href: "/print-multiple-recipes", label: "Print multiple recipes at once" }],
      },
      {
        question: "Is it free?",
        answer:
          `Yes, printing full pages is free, and you get ${FREE_IMPORTS_PHRASE}. Pro (${PRO_PRICE_SENTENCE}) gives unlimited link and text imports, 4×6 cards and printing several recipes at once.`,
      },
    ],
    links: [
      { href: "/print-instagram-recipes", label: "Print Instagram recipes" },
      { href: "/print-tiktok-recipes", label: "Print TikTok recipes" },
      { href: "/print-pinterest-recipes", label: "Print Pinterest recipes" },
      { href: "/recipe-card-printer", label: "Make printable recipe cards" },
    ],
  },
  {
    slug: "screen-free-cooking",
    contentUpdated: "2026-10-10",
    primaryKeyword: "screen-free cooking",
    secondaryKeywords: [
      "cook without your phone",
      "cooking without a phone",
      "print recipes instead of using your phone",
      "printed recipes",
      "screen-free kitchen",
    ],
    shortLabel: "Cooking without a screen",
    intent: "Organization SEO",
    layout: "capture-first",
    heroImage: "counter-card",
    initialImportMode: "url",
    importSubmitLabel: "Put it on paper",
    // The Link field already lists the apps and recipe sites under itself
    // (ImportPanel), so this names only what that line leaves out.
    importHint: "Screenshots, photos, and pasted recipe text work too.",
    title: "Screen-Free Cooking | Cook Without Your Phone",
    description:
      "Turn recipes from websites, social media, screenshots, and photos into printed recipes. Cook without keeping your phone open on the counter.",
    h1: "Cook without your phone",
    anchor: "Cook without your phone",
    lede:
      "Your phone is where recipes are found. It doesn't have to be where they're cooked. Turn recipes from websites, social media, screenshots, or photos into something you can print and keep in the kitchen.",
    howToHeading: "How to take your recipes off the screen",
    howTo: [
      {
        name: "Choose the recipes you cook",
        text: "Start with the recipes you come back to. Instead of keeping hundreds of saved posts and screenshots, put the ones you use on paper.",
      },
      {
        name: "Bring them in from wherever they are",
        text: "Paste a recipe link, upload a screenshot or photo, or paste the recipe text. RecipePrinter turns it into ingredients and instructions you can review.",
      },
      {
        name: "Print them",
        text: "Print it on a full page for a binder, or as a 4×6 recipe card with RecipePrinter Pro. You can also save it as a PDF.",
      },
      {
        name: "Leave the phone in the other room",
        text: "Put the printed recipe where you cook. No notifications, no dimmed screen, and no unlocking your phone with messy hands.",
      },
    ],
    featureSections: [
      {
        heading: "Open the recipe and nothing else",
        image: "before-after",
        body:
          "Looking up a recipe on your phone also means opening notifications, messages, ads, and everything else fighting for your attention.",
        afterBody:
          "A printed recipe does one job. The ingredients and instructions stay open on the counter until you're done.",
      },
      {
        heading: "Paper doesn't sleep, ring, or need charging",
        image: "photo-recipe-card",
        body:
          "A screen dims halfway through a recipe. A phone rings. A clean finger turns into a messy one.",
        afterBody:
          "Paper stays open on the counter, takes a splash, and is still on the right step when you come back.",
      },
      {
        heading: "A recipe box instead of a camera roll",
        image: "card-in-box",
        body:
          "Saved recipes pile up out of sight. Screenshots disappear into your camera roll, and saved posts get buried under hundreds of others.",
        afterBody: [
          "Printed recipes give the ones you cook a place to live. Keep them in a recipe box or a recipe binder, and add to the collection over time.",
          "When the collection gets bigger, you can turn it into a cookbook.",
        ],
        links: [
          { phrase: "recipe binder", href: "/recipe-binder" },
          { phrase: "turn it into a cookbook", href: "/make-your-own-cookbook" },
        ],
      },
    ],
    faqHeading: "Questions about cooking without a screen",
    faqs: [
      {
        question: "Don't I need a phone to get the recipes onto paper?",
        answer:
          "Screen-free cooking doesn't mean never using a screen. You may use your phone or computer to bring the recipe into RecipePrinter, but once it's printed, the recipe lives on paper. Print the ones you cook most and build up a collection.",
      },
      {
        question: "What's the best way to keep printed recipes?",
        answer:
          "For full-page recipes, a binder with sheet protectors works well, and the sleeves keep the pages clean. For 4×6 recipe cards, use a recipe box or a card file.",
        links: [
          { href: "/recipe-binder", label: "Build a recipe binder" },
          { href: "/recipe-card-printer", label: "Make 4×6 recipe cards" },
        ],
      },
      {
        question: "Can I print recipes I've saved on Instagram or TikTok?",
        answer:
          "Yes. Paste the post's link into RecipePrinter. On Instagram, it reads the recipe from the caption, the creator's own comment, a recipe site the post links to, or text in the post's photo. On TikTok, it checks the caption and, when the video has them, its spoken captions and on-screen text. Some posts don't include the full recipe, so check it before you print.",
        links: [
          { href: "/print-instagram-recipes", label: "Print Instagram recipes" },
          { href: "/print-tiktok-recipes", label: "Print TikTok recipes" },
        ],
      },
      {
        question: "Can I print a recipe from a screenshot?",
        answer:
          "Yes. Upload a screenshot and RecipePrinter turns the recipe in the image into an editable recipe before you print it. Photos of handwritten recipe cards work the same way.",
        links: [{ href: "/print-recipe-from-screenshot", label: "Print a recipe from a screenshot" }],
      },
      {
        question: "Does it cost anything?",
        answer: `The basics are free with no account: ${FREE_IMPORTS_PER_WINDOW} recipe imports every ${FREE_IMPORT_WINDOW_DAYS} days, editing them, and printing or saving full-page recipes. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}.`,
      },
    ],
    links: [
      { href: "/print-recipe-without-ads", label: "Print recipes without ads" },
      { href: "/recipe-binder", label: "Build a recipe binder" },
      { href: "/recipe-card-printer", label: "Make printable recipe cards" },
      { href: "/print-social-media-recipes", label: "Print recipes from social media" },
      { href: "/print-meal-plan-recipes", label: "Print a week of dinners" },
    ],
  },
  {
    slug: "print-meal-plan-recipes",
    contentUpdated: "2026-10-05",
    primaryKeyword: "print meal plan recipes",
    // The step AFTER planning: RecipePrinter is not a meal planner or grocery
    // app (lib/seo.ts FAQ, llms.txt), so no "meal planner" terms here. And not
    // "print multiple recipes": /print-multiple-recipes owns the general
    // feature; this page owns this week's recipes, printed together.
    secondaryKeywords: [
      "print recipes for the week",
      "weekly meal plan recipes",
      "printable meal plan recipes",
      "weekly dinner recipes",
      "print recipes for meal prep",
    ],
    shortLabel: "A week of dinners",
    pickerGroup: "output",
    intent: "Organization SEO",
    layout: "capture-first",
    heroImage: "counter-card",
    initialImportMode: "url",
    importSubmitLabel: "Add the first recipe",
    title: "Print Meal Plan Recipes for the Week | RecipePrinter",
    description:
      "Already planned your dinners? Add recipes from websites, social media, screenshots, or text and print the whole week's recipes together.",
    h1: "Print a week of dinners in one go",
    anchor: "Print a week of dinners",
    lede:
      "Plan the week however you like. Then add each recipe to RecipePrinter and print the whole week's dinners together, so the recipes are already on the counter when you need them.",
    howToHeading: "How to print your meal plan recipes",
    howTo: [
      {
        name: "Pick the week's recipes",
        text: "Choose the dinners wherever you normally plan them: a meal-planning app, a notebook, saved posts, recipe sites, or your own recipes.",
      },
      {
        name: "Add each one",
        text: "Paste a recipe link, upload a screenshot or photo, or paste the recipe text. Review the ingredients and instructions, then add the next recipe.",
      },
      {
        name: "Print them together",
        text: "With RecipePrinter Pro, print the week's recipes at once instead of opening and printing each one separately.",
      },
      {
        name: "Keep them where you cook",
        text: "Clip them to the fridge, leave them on the counter, or file them in a binder. When it's time to cook, the recipe is already there.",
      },
    ],
    featureSections: [
      {
        heading: "One print job, not five",
        image: "card",
        imageAlt:
          "Five printed recipe cards in different designs fanned across a counter, enough for a week of dinners.",
        body:
          "Opening five recipe pages, scrolling past the ads, and printing each one separately is the part that's easy to put off.",
        afterBody: [
          "With RecipePrinter Pro, you add the recipes for the week and print them all at once.",
          "Full-page recipes can still be printed one at a time for free.",
        ],
      },
      {
        heading: "Every night's recipe, already printed",
        image: "photo-recipe-card",
        body:
          "When dinner is already printed, nobody has to find the right tab, unlock a phone, or scroll past the story to reach the ingredients.",
        afterBody: "The week's recipes can stay somewhere everyone in the house can see them.",
      },
      {
        heading: "Keep your weekly favorites handy",
        image: "card-in-box",
        body:
          "Most weeks repeat at least a few favorite dinners. Keep the recipes you use most in a binder or recipe box, and next time they're on the meal plan you won't have to find them again.",
        links: [{ phrase: "binder", href: "/recipe-binder" }],
      },
    ],
    faqHeading: "Meal plan printing questions",
    faqs: [
      {
        question: "Does RecipePrinter plan my meals or make a grocery list?",
        answer:
          "No. RecipePrinter doesn't choose your meals or build a grocery list. Plan the week in whatever app, notebook, or calendar you already use, then bring the recipes into RecipePrinter to print.",
      },
      {
        question: "Can I print the whole week at once?",
        answer:
          "Yes. RecipePrinter Pro lets you print several recipes at once: add each of the week's recipes, then print them together, with the same size and theme on all of them.",
        links: [{ href: "/print-multiple-recipes", label: "Print multiple recipes at once" }],
      },
      {
        question: "Can I mix recipes from websites, social media, and screenshots?",
        answer:
          "Yes. The recipes you print together can come from different places. Paste links from recipe sites or social posts, upload screenshots or photos, or add recipe text, and they all print in the same layout.",
        links: [{ href: "/print-social-media-recipes", label: "Print recipes from social media" }],
      },
      {
        question: "Should I print full pages or recipe cards?",
        answer:
          "Full-page recipes are easier to read from across the kitchen and work well in a binder. 4×6 cards suit recipes you make often and want to keep in a recipe box; they need RecipePrinter Pro.",
        links: [
          { href: "/recipe-card-printer", label: "Make printable recipe cards" },
          { href: "/recipe-binder", label: "Build a recipe binder" },
        ],
      },
      {
        question: "Is it free?",
        answer: `Printing a full-page recipe is free, one recipe at a time, with no account, and you get ${FREE_IMPORTS_PHRASE}. Printing several recipes at once, 4×6 cards, and premium themes are RecipePrinter Pro, ${PRO_PRICE_SENTENCE}.`,
      },
    ],
    links: [
      { href: "/print-multiple-recipes", label: "Print multiple recipes at once" },
      { href: "/screen-free-cooking", label: "Cook without your phone" },
      { href: "/recipe-binder", label: "Build a recipe binder" },
      { href: "/print-social-media-recipes", label: "Print recipes from social media" },
    ],
  },
  {
    slug: "organize-recipes",
    contentUpdated: "2026-10-06",
    copyReviewed: "2026-10-02",
    captureHeading: "Start with one recipe",
    importSubmitLabel: "Make it printable",
    initialImportMode: "url",
    layout: "capture-first",
    primaryKeyword: "organize recipes",
    secondaryKeywords: [
      "how to organize recipes",
      "organize recipes from different places",
      "organize online recipes",
      "organize printed recipes",
      "recipe organization ideas",
      "recipe binder",
      "recipe box",
      "organize recipes digitally and on paper",
      "print saved recipes",
      "organize family recipes",
    ],
    cookbookPitch: true,
    shortLabel: "An organized collection",
    pickerGroup: "output",
    intent: "Organization SEO",
    title: "How to Organize Recipes | RecipePrinter",
    description:
      "Organize recipes from websites, social media, screenshots, photos, apps, and handwritten cards into a consistent format for printing.",
    h1: "Organize your recipes",
    lede:
      "Bring recipes from websites, social media, screenshots, photos, apps, and handwritten cards into one place. Then print matching recipe pages or cards for a binder, recipe box, or cookbook.",
    howToHeading: "How to organize recipes from different places",
    howTo: [
      {
        name: "Bring your recipes into one place",
        text: "Paste a recipe link, upload a screenshot or photo, import from a recipe app, or add recipe text. They all end up side by side, in the same layout.",
      },
      {
        name: "Choose the recipes worth keeping",
        text: "Pick the recipes you come back to and turn them into clean printable copies instead of leaving them scattered across bookmarks, apps, and saved posts.",
      },
      {
        name: "Choose a consistent recipe format",
        text: "Use 4×6 recipe cards with RecipePrinter Pro for a recipe box, or print full pages for a binder. Keeping one format makes the collection easier to browse and add to over time.",
      },
      {
        name: "Give every printed recipe a permanent place",
        text: "Store printed recipes in a recipe box, binder, or cookbook as soon as you print them so the collection stays organized instead of turning into another stack of paper.",
      },
    ],
    featureSections: [
      {
        heading: "Organize recipes saved across websites, apps, and social media",
        image: "cookpilot-export",
        body:
          "Recipes tend to end up everywhere: browser bookmarks, Pinterest boards, saved social posts, recipe apps, screenshots, photos, and handwritten cards. RecipePrinter brings them into one place, so you can turn the recipes you want to keep into a consistent printed collection.",
        afterBody: "If your recipes are in Paprika, you can print them or make a cookbook from your export.",
        links: [
          { phrase: "print them", href: "/print-paprika-recipes" },
          { phrase: "make a cookbook from your export", href: "/paprika-to-cookbook" },
        ],
      },
      {
        heading: "Organize printed recipes in a recipe box or binder",
        image: "card-in-box",
        body:
          "4×6 recipe cards from RecipePrinter Pro work well in a recipe box with dividers, while full pages fit naturally into a three-ring binder. Choose the format that matches how you cook, then keep new recipes in the same format so the collection stays easy to browse.",
      },
      {
        heading: "Keep digital copies of your printed recipes too",
        image: "pdf-search",
        body:
          "Paper and digital recipes do not have to be an either-or choice. Save a PDF copy of a recipe alongside the printed version so you can search or share it later while still keeping a paper copy in the kitchen.",
      },
    ],
    cookbookPitchHeading: "Turn an organized recipe collection into a cookbook",
    cookbookPitchBody:
      "Once you have a collection of recipes worth keeping, you can bring them together in a cookbook. Organize recipes into chapters, add a cover and table of contents, then download the finished cookbook as a PDF to print at home or at a print shop.",
    faqHeading: "Questions about organizing recipes",
    faqs: [
      {
        question: "What is the easiest way to organize online recipes?",
        answer:
          "Bring the recipes you want to keep into one consistent system instead of trying to organize every saved link. RecipePrinter can turn recipe links, screenshots, photos, app imports, and pasted text into printable recipes for a binder, recipe box, or cookbook.",
      },
      {
        question: "What categories should I use for a recipe binder?",
        answer:
          "Start with broad categories that match how you cook, such as breakfast, mains, sides, baking, desserts, and drinks. Add more sections only when a category becomes large enough to need them.",
        links: [
          { href: "/recipe-binder", label: "Recipe binder ideas" },
        ],
      },
      {
        question: "Is it better to keep recipes digitally or on paper?",
        answer:
          "Both can work well together. A digital or PDF copy is easier to search and share, while a printed recipe is often easier to use in the kitchen. Keeping both gives you a backup without forcing you to cook from a screen.",
      },
      {
        question: "How do I organize recipes in a binder?",
        answer:
          "Print recipes in a consistent full-page format, group them into broad sections, and use dividers to make recipes easy to find. RecipePrinter can format recipes as printable pages so new recipes can be added to the same collection over time.",
        links: [
          { href: "/recipe-binder", label: "Recipe binder ideas" },
          { href: "/recipe-card-printer", label: "Printable recipe cards" },
        ],
      },
      {
        question: "How should I store printed recipes?",
        answer:
          "Use a recipe box for 4×6 cards or a three-ring binder with sheet protectors for full-page recipes. Keeping each recipe in a permanent place also makes it easier to maintain the collection over time.",
      },
      {
        question: "Do I need an account to keep a collection together?",
        answer:
          "Not to get started. RecipePrinter keeps your work in this browser, and signing in saves your projects and cookbooks to your account so you can open them on any device.",
      },
    ],
    links: [
      { href: "/recipe-binder", label: "Recipe binder ideas" },
      { href: "/print-paprika-recipes", label: "Print Paprika recipes" },
      { href: "/print-pinterest-recipes", label: "Print Pinterest recipes" },
      { href: "/recipe-card-printer", label: "Printable recipe cards" },
      { href: "/family-recipe-book", label: "Build a family cookbook" },
      { href: "/print-meal-plan-recipes", label: "Print a week of dinners" },
    ],
  },
  {
    slug: "recipe-binder",
    contentUpdated: "2026-11-11",
    copyReviewed: "2026-11-11",
    importSubmitLabel: "Start a recipe binder",
    startsCookbook: true,
    layout: "capture-first",
    primaryKeyword: "how to make a recipe binder",
    secondaryKeywords: [
      "recipe binder",
      "recipe binder ideas",
      "how to organize recipes in a binder",
      "organize recipes in a binder",
      "recipe binder organization",
      "recipe binder categories",
      "printable recipe binder",
      "recipe binder pages",
      "recipe binder printables",
      "recipe binder with table of contents",
      "family recipe binder",
      "recipe binder from online recipes",
    ],
    shortLabel: "A binder",
    pickerGroup: "output",
    intent: "Organization SEO",
    heroImage: "binder-cover",
    title: "Make a Printable Recipe Binder | RecipePrinter",
    description:
      "Turn recipes from websites, apps, photos, and handwritten cards into a printable recipe binder with section pages and a table of contents. No retyping.",
    h1: "Make a printable recipe binder",
    breadcrumbLabel: "Recipe binder",
    anchor: "Make a recipe binder",
    lede:
      "Bring in recipes from anywhere and sort them into sections. RecipePrinter lays them out as matching US Letter pages, with a cover, a table of contents, and page numbers, ready to print at home and put in a 3-ring binder.",
    howToHeading: "How to make a recipe binder",
    howTo: [
      {
        name: "Add your recipes",
        text: "Paste a recipe link, pick recipes from a recipe app, upload a photo or screenshot, or type the recipe in, and each one becomes a page you can edit.",
      },
      {
        name: "Sort them into sections",
        text: "Group the recipes the way you cook, such as breakfast, mains, and baking, and each section opens on its own page, like a tab divider.",
      },
      {
        name: "Choose 3-ring when you download",
        text: "Pick \"Spiral, comb or 3-ring\" and you get one US Letter PDF to send to your own printer.",
      },
      {
        name: "Slide the pages into sheet protectors",
        text: "Sheet protectors keep splatters off the pages and mean you never need a hole punch. Prefer bare pages? Punch the stack instead.",
      },
    ],
    featureSections: [
      {
        heading: "No template to fill in",
        body:
          "Printable binder kits give you blank pages to write on or retype into. Here you bring the recipe in from its link, app, photo, or card, and the page is laid out for you, ingredients and steps already in place.",
        afterBody: [
          "A food blog, a recipe app, a screenshot from a group chat, a handwritten card: every recipe binder page comes out in the same layout and the same type, so the binder reads as one collection instead of a stack of printouts.",
          "If your recipes are in Paprika, you can print them or make a cookbook from your export.",
        ],
        links: [
          { phrase: "print them", href: "/print-paprika-recipes" },
          { phrase: "make a cookbook from your export", href: "/paprika-to-cookbook" },
        ],
        image: "addrecipes-cookbook",
        imageAlt:
          "The Add recipes dialog with its four sources: a recipe link, a recipe app, an image, or pasted text.",
      },
      {
        heading: "Section pages that work like tab dividers",
        body:
          "Sort recipes by meal, by season, or by the person they came from. Each section opens on its own page with the recipes it holds, the table of contents lists them all, and every page is numbered, so a recipe is easy to find and easy to put back.",
        image: "binder-section-page",
      },
      {
        heading: "Print it at home, no hole punch needed",
        body:
          "When the binder is ready, choose \"Spiral, comb or 3-ring\" when you download it. You get one US Letter PDF for a home printer, with the cover first and every page in order, so nothing needs sorting when it comes off the printer. Slide the pages into sheet protectors, back to back. They wipe clean and go straight onto the binder rings, and each photo faces its recipe the way it would in a cookbook.",
        image: "binder-recipe",
      },
      {
        heading: "A family recipe binder from handwritten cards",
        body:
          "Gather the cards from everyone in the family, snap a photo of each, and the handwriting becomes a typed recipe you can fix up. Give each cook their own section, add a photo of the original card beside the recipe if you like, and print a binder for everyone.",
        image: "handwritten-to-printed",
      },
      {
        heading: "Just want the recipe pages?",
        body:
          "If you don't need a cover, a table of contents, or section pages, skip the cookbook. On the homepage, pick Recipe cards, leave the size on Full page, and print each recipe free as you find it, no account needed. Printing several recipes in one go comes with RecipePrinter Pro.",
        image: "souvlaki",
        imageAlt: "One printed full page holding the whole Chicken Tzatziki Bowls recipe, beside the finished bowl.",
        links: [{ phrase: "Printing several recipes in one go", href: "/print-multiple-recipes" }],
      },
    ],
    faqHeading: "Recipe binder questions",
    faqs: [
      {
        question: "How do I make a recipe binder with RecipePrinter?",
        answer:
          "Start a recipe binder, add your recipes, and sort them into sections. RecipePrinter adds the cover, section pages, table of contents, and page numbers. When you download, choose \"Spiral, comb or 3-ring\" for a US Letter PDF you can print at home.",
      },
      {
        question: "How much does a recipe binder cost?",
        answer:
          whenStudio(`Previewing is free with up to ${FREE_COOKBOOK_RECIPES} recipes. ${COOKBOOK_PRICE_FALLBACK} for that binder lets you download it and add more than ${FREE_COOKBOOK_RECIPES} recipes. After that, add recipes and download updated copies anytime at no extra cost. You don't need RecipePrinter Pro.`, `RecipePrinter Studio designs the whole binder, with its cover and section pages, and downloads it ready to print, for ${STUDIO_MONTHLY_PRICE} a month. ${STUDIO_ANY_SIZE_SENTENCE} You can see your own recipes as binder pages before you subscribe. ${STUDIO_MONTHLY_PROMISE}`),
      },
      {
        question: "Can I make a recipe binder for free?",
        answer:
          whenStudio(`Yes. Print each recipe as a full page, free and with no account, and file them yourself. The cover, section pages, table of contents, and page numbers come with a binder made as a cookbook, for ${COOKBOOK_PRICE_FALLBACK}.`, `Yes. Print each recipe as a full page, free and with no account, and file them yourself. The cover, section pages, table of contents, and page numbers come with a binder made as a cookbook on RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month.`),
      },
      {
        question: "Can I make a family recipe binder from handwritten cards?",
        answer:
          "Yes. Upload a photo of each card and RecipePrinter types out the recipe for you to check. Sort the recipes into a section for each cook, and keep a photo of the original card beside its recipe if you want the handwriting in the binder too.",
      },
      {
        question: "Do I have to include a cover and table of contents?",
        answer:
          "If you only want the recipe pages, pick Recipe cards on the homepage and leave the size on Full page. Each recipe prints on its own page, free and one at a time, and you put the binder together yourself.",
      },
      {
        question: "How do I add new recipes to my binder later?",
        answer:
          "Open the same binder, add the new recipes to the sections they belong in, and download an updated copy. The page numbers and table of contents update for you, so reprint from the first new recipe onward and the binder stays in order.",
      },
      {
        question: "Should a recipe binder use cards or full pages?",
        answer:
          "Full pages are usually the simplest choice for a binder, because they fit standard sheet protectors and give longer recipes more room. 4×6 cards suit a recipe box, though binder sleeves made for that size work too. 4×6 recipe cards are available with RecipePrinter Pro.",
      },
      {
        question: "Do I need a hole punch for a recipe binder?",
        answer:
          "No. Slide the pages into sheet protectors and the protectors go on the binder rings, so the pages stay whole and splatters wipe off. You can still hole-punch the pages if you'd rather file them bare.",
      },
      {
        question: "What size binder is best for recipes?",
        answer:
          "A standard US Letter three-ring binder. RecipePrinter's binder pages are US Letter, so they fit common sheet protectors and tab dividers.",
      },
      {
        question: "How should I organize recipes in a binder?",
        answer:
          "Start with broad sections you already use when deciding what to cook, such as breakfast, main dishes, sides, baking, and desserts. Add or split sections later as your collection grows.",
        links: [
          { href: "/organize-recipes", label: "More recipe organization ideas" },
        ],
      },
    ],
    links: [
      { href: "/organize-recipes", label: "Organize recipes" },
      { href: "/make-your-own-cookbook", label: "Make your own cookbook" },
      { href: "/print-multiple-recipes", label: "Print multiple recipes" },
      { href: "/recipe-card-printer", label: "Printable recipe cards" },
      { href: "/family-recipe-book", label: "How to make a family cookbook" },
    ],
  },
  {
    slug: "digitize-recipe-cards",
    contentUpdated: "2026-10-10",
    copyReviewed: "2026-10-02",
    primaryKeyword: "digitize recipe cards",
    secondaryKeywords: [
      "scan recipe cards",
      "scan handwritten recipes",
      "recipe card scanner",
      "digitize handwritten recipes",
      "convert handwritten recipe to text",
      "handwritten recipe to text",
      "preserve handwritten recipes",
      "preserve family recipes",
      "old recipe cards",
      "turn handwritten recipe into printable recipe",
    ],
    shortLabel: "Handwritten recipe cards",
    pickerGroup: "source",
    intent: "Utility SEO",
    initialImportMode: "image",
    importFieldLabel: "Recipe card images",
    importUploadTitle: "Choose or drop photos",
    importPlaceholder:
      "Upload a photo or scan of your recipe card. Add the front and back together if the recipe continues onto both sides.",
    importSubmitLabel: "Digitize the card",
    heroImage: "handwritten-card",
    title: "Digitize Recipe Cards & Handwritten Recipes | RecipePrinter",
    description:
      "Upload a photo or scan of a handwritten recipe card and turn it into editable recipe text you can print, save as a PDF, or keep for your family collection.",
    h1: "Digitize recipe cards",
    lede:
      "Turn handwritten recipe cards into clean, editable recipe text you can review, print, save as a PDF, or keep for your family collection. No retyping required.",
    howToHeading: "How to digitize a recipe card",
    howTo: [
      {
        name: "Photograph or scan the card",
        text: "Take a clear photo or scan of the entire recipe card. Keep the card flat, use good lighting, and make sure the handwriting is easy to see.",
      },
      {
        name: "Upload the recipe card images",
        text: "Upload the photo or scan to RecipePrinter. If the recipe continues onto the back or another card, add those images together as one recipe.",
      },
      {
        name: "Review the recipe",
        text: "RecipePrinter reads the handwriting and types it up as ingredients and instructions. Read them against the card and change anything you want different.",
      },
      {
        name: "Print or save it",
        text: "Print it on a full page, or as a 4×6 recipe card with RecipePrinter Pro. You can also save it as a PDF.",
      },
    ],
    featureSections: [
      {
        heading: "Turn handwriting into an editable recipe",
        body:
          "A photo preserves what the original recipe card looks like, but editable text is easier to use. RecipePrinter reads the handwriting and rebuilds the recipe as editable ingredients and instructions so you can correct faded words, fix amounts, and clean up the recipe before printing.",
        afterBody:
          "Instead of giving you one long block of text, RecipePrinter turns the card into a structured recipe that is easier to review, edit, print, and save.",
        image: "handwritten-to-printed",
      },
      {
        heading: "Digitize both sides of a handwritten recipe card",
        body:
          "Older recipe cards often continue onto the back. Upload photos or scans of both sides together and RecipePrinter can treat them as one recipe instead of two separate cards.",
      },
      {
        heading: "Cook from a copy and keep the original card safe",
        image: "card-in-box",
        body:
          "Keep the handwritten recipe card somewhere safe and use the clean RecipePrinter version for everyday cooking. You can print a fresh copy for a recipe box or binder while preserving the original handwriting, notes, stains, and history.",
        afterBody: "Have a whole box of them? You can turn a box of handwritten cards into a cookbook.",
        links: [{ phrase: "turn a box of handwritten cards into a cookbook", href: "/handwritten-recipes-to-cookbook" }],
      },
    ],
    cookbookPitch: true,
    cookbookPitchHeading: "Turn handwritten family recipes into a cookbook",
    cookbookPitchBody:
      whenStudio(`Once you have digitized the recipes worth keeping, you can bring them together into a family cookbook. Organize them into chapters, add a cover and table of contents, and preview up to ${FREE_COOKBOOK_RECIPES} recipes free. Buying that cookbook lets you download it and add more recipes.`, `Once you have digitized the recipes worth keeping, you can bring them together into a family cookbook. Organize them into chapters, add a cover and table of contents, and download it ready to print with RecipePrinter Studio, the full cookbook designer.`),
    faqHeading: "Recipe card digitizing questions",
    faqs: [
      {
        question: "Do I need a scanner to digitize recipe cards?",
        answer:
          "No. A clear phone photo works well. Lay the card flat, avoid shadows, and make sure the handwriting is easy to see.",
      },
      {
        question: "Can RecipePrinter read handwritten recipes?",
        answer:
          "Yes. RecipePrinter reads handwritten recipe cards, including older and faded ones. Check the typed recipe against the card before printing or saving it; every word is editable.",
      },
      {
        question: "What if the recipe is written on both sides?",
        answer:
          "Upload photos or scans of the front and back together. RecipePrinter can use multiple images for one recipe so both sides are treated as the same recipe.",
      },
      {
        question: "Can I save a digitized recipe card as a PDF?",
        answer:
          `Yes. Once the recipe is ready, ${CARD_DOWNLOAD_STEP}.`,
      },
      {
        question: "Can I digitize old or faded recipe cards?",
        answer:
          "Yes. A clear photo is often enough, even when a card is faded or worn. Difficult handwriting or very faint text may need a little cleanup after the recipe is read.",
      },
      {
        question: "Can I convert a handwritten recipe to text?",
        answer:
          "Yes. RecipePrinter reads the handwritten recipe and turns the ingredients and instructions into editable text you can review, correct, print, or save.",
      },
      {
        question: "Can I digitize an entire recipe box?",
        answer:
          "Yes, a few cards at a time. Digitize each recipe as you work through the box, then print each recipe free as you go, or use RecipePrinter Pro to print several at once.",
      },
    ],
    links: [
      ...cookbookLinks("handwritten-recipes-to-cookbook", "preserve-family-recipes", "family-recipe-book", "cookbook-maker"),
      { href: "/print-recipe-from-photo", label: "Print a recipe from a photo" },
    ],
  },
  {
    slug: "preserve-family-recipes",
    importPlaceholder: "Photograph a handwritten card, or drop a scan",
    contentUpdated: "2026-10-10",
    // Signed off on the writing. One image is still owed: "Keep the original,
    // cook from the copy" wants a photograph of the printed copy lying beside
    // the handwritten card it came from, which is the whole claim in one frame
    // and does not exist yet. It borrows `counter-card` until then, because the
    // hero already carries `handwritten-card` and a page should not show the
    // same photograph twice. Shoot that pair, register it in LandingVisuals,
    // and swap the key below.
    copyReviewed: "2026-09-03",
    captureHeading: "Start with one card",
    primaryKeyword: "preserve family recipes",
    secondaryKeywords: [
      "handwritten recipe preservation",
      "recipe keepsake",
      "family recipe book ideas",
      "recipe memory book",
    ],
    shortLabel: "Preserved family recipes",
    pickerGroup: "output",
    intent: "Preservation and Gift SEO",
    // Preservation by intent, but the thing someone wants here is to photograph
    // the card in their hand, so capture stays in the hero.
    layout: "capture-first",
    heroImage: "handwritten-card",
    initialImportMode: "image",
    importSubmitLabel: "Make a printable copy",
    title: "How to Preserve Family Recipes | RecipePrinter",
    description:
      "Preserve handwritten family recipes by turning old cards and photos into editable recipes you can print, save, and pass down.",
    h1: "Preserve family recipes",
    lede:
      "Photograph the card and RecipePrinter turns the handwriting into a clean printable recipe. One copy in a drawer becomes one for the kitchen, and one for everyone who asks for it.",
    howTo: [
      {
        name: "Photograph the card",
        text: "Lay it flat, get all four corners in frame, and upload the photo. Screenshots and typed-out recipes work the same way.",
      },
      {
        name: "Look it over",
        text: "Read it against the original and change anything you want different. Every line is editable.",
      },
      {
        name: "Print the working copy",
        text: "A full page for the binder, or a 4×6 card for the box with Pro. The copy goes in the kitchen, and the original stays where it is.",
      },
      {
        name: "Gather them when you're ready",
        text: "Once there are enough, they can become a bound cookbook with a cover, chapters and a table of contents.",
      },
    ],
    featureSections: [
      {
        heading: "Keep the original, cook from the copy",
        body:
          "A printed copy does the kitchen work: the counter, the splashes, the binder, the fridge door. The handwritten card stays wherever you keep it, exactly as it is, and it's still the family recipe every time you cook from the copy.",
        image: "handwritten-to-printed",
      },
      {
        heading: "Keep their handwriting with the recipe",
        body:
          "Keep the photo of the card on the recipe, beside the typed version. The measurements end up in type you can read from across a kitchen, and the hand they were written in is still on the page, which is usually the part that matters most.",
        image: "handwritten-card-in-book",
      },
    ],
    faqHeading: "Questions about preserving family recipes",
    faqs: [
      {
        question: "Will it read my grandmother's handwriting?",
        answer:
          "Usually. Faded pencil and cursive are the hard ones, and it won't always catch every word. Whatever it does read arrives as an editable recipe, so you're tidying a line here and there rather than typing the card out from scratch.",
      },
      {
        question: "What if the card is too faded to read?",
        answer:
          "You can type it in, and nothing changes from there. The recipe gets the same clean page, the same full-page or 4×6 layout, and the same place in a book later.",
      },
      {
        question: "Can I keep who it came from?",
        answer:
          "Yes. A recipe carries a note of its own, and that is where the name goes, or the year, or the thing they always said about it.",
      },
      {
        question: "Do these have to become a cookbook?",
        answer:
          whenStudio(`No. Printing one card and stopping there is enough. If you make a bound cookbook with a cover and chapters, you can preview up to ${FREE_COOKBOOK_RECIPES} recipes free; ${COOKBOOK_PRICE_FALLBACK} unlocks downloads and unlimited recipes for that cookbook.`, `No. Printing one card and stopping there is enough. When you want a bound cookbook with a cover and chapters, RecipePrinter Studio (${STUDIO_MONTHLY_PRICE} a month) is the full cookbook designer. ${STUDIO_MONTHLY_PROMISE}`),
      },
    ],
    links: [
      ...cookbookLinks("digitize-recipe-cards", "handwritten-recipes-to-cookbook", "family-recipe-book", "cookbook-maker"),
      { href: "/print-recipe-from-photo", label: "Print a recipe from a photo" },
    ],
  },
  {
    slug: "family-recipe-book",
    contentUpdated: "2026-12-01",
    copyReviewed: "2026-10-07",
    imagesReviewed: "2026-10-07",
    // Guide intent, but the input belongs at the top like everywhere else: a
    // book starts with one recipe, and asking for it below three sections of
    // explanation buried the only thing there is to do.
    startsCookbook: true,
    layout: "capture-first",
    heroImage: "handwritten-to-printed-hero",
    primaryKeyword: "family recipe book",
    secondaryKeywords: [
      "create a family cookbook",
      "recipe memory book",
      "custom cookbook",
    ],
    shortLabel: "A family cookbook",
    pickerGroup: "output",
    intent: "Preservation and Gift SEO",
    title: "Family Recipe Book: How to Make a Family Cookbook | RecipePrinter",
    description:
      "Turn handwritten cards, recipes sent by text, and favorites saved online into a family cookbook with chapters, a cover, and a printable PDF.",
    h1: "How to make a family recipe book",
    lede:
      "Turn Grandma's handwritten cards, recipes sent by text, and favorites you've saved online into one family cookbook you can print and give to everyone. RecipePrinter puts every recipe on a clean, matching page and builds the table of contents.",
    importSubmitLabel: "Start a cookbook",
    howTo: [
      {
        name: "Gather the recipes",
        text: "Bring together the recipes you want to keep: paste links, photograph old handwritten cards, upload screenshots, or type in the ones that only live in someone's head.",
      },
      {
        name: "Let every page match",
        text: "RecipePrinter sets every recipe on a clear, consistent page, so a faded card and a link from a group chat end up looking like they belong in the same cookbook.",
      },
      {
        name: "Add chapters and a cover",
        text: "Chapters if you want them, breakfasts and mains or grouped by who they came from. A cover and a dedication go on the front.",
      },
      {
        name: "Print at home or send to a printer",
        text: "Print it at home, or send the PDF to a print shop for a bound copy.",
      },
    ],
    featureSections: [
      {
        heading: "Every recipe looks like it belongs",
        image: "addrecipes-cookbook",
        body:
          "Family recipes arrive in every format: a stained index card, a screenshot from a group chat, a link a cousin sent, a method that only lives in someone's head. RecipePrinter reads each one and sets it on a clean, consistent page, so a card from 1975 and a text from last week look like they belong in the same book.",
      },
      {
        heading: "Keep the details that make it yours",
        image: "handwritten-card-on-page",
        body:
          "A good family cookbook is as much about the people as the food. Keep a note about who a recipe came from, the substitution that makes it work, and the holiday it belongs to. Place a photo of the dish, the cook, or the original handwritten card next to the clean typed version, so the story and the exact wording survive alongside the measurements.",
      },
      {
        heading: "Print one at home, or a bound copy for everyone",
        body:
          "Print copies on your own printer, or send the PDF to a print shop for a bound book for everyone in the family.",
        links: [{ phrase: "a print shop", href: "/how-to-print-a-cookbook" }],
        image: "spiral-and-binder",
      },
    ],
    plainSections: [
      {
        heading: "Start with the recipes you already have",
        paragraphs: [
          "You don't need to retype anything to begin. Take a photo of a handwritten card or a scanned page, or paste the text from a Word doc, and each recipe comes out on the same clean page. Then print the PDF as many times as the whole family needs.",
        ],
      },
    ],
    faqHeading: "Family recipe book questions",
    faqs: [
      {
        question: "How do I get copies for everyone in the family?",
        answer:
          "Download the PDF and print it at home or take it to a print shop as many times as you need.",
      },
      {
        question: "Can other people in the family add theirs?",
        answer:
          "Yes, through you. Everyone sends their recipes however they have them, a photo of a card, a screenshot, or a text message, and you add each one to the book. Nobody else needs an account or a new app, so even the relatives who never download anything can be in it.",
      },
      {
        question: "How do I get it printed and bound?",
        answer:
          "Print it at home on letter paper, or send the PDF to a print shop or an online printer to have it bound. RecipePrinter makes the files; it doesn't print or ship books itself.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      {
        question: "What does a cookbook cost?",
        answer:
          whenStudio(`You can preview a cookbook with up to ${FREE_COOKBOOK_RECIPES} recipes free. ${COOKBOOK_PRICE_FALLBACK} per cookbook lets you download it and add more than ${FREE_COOKBOOK_RECIPES} recipes. Editing is free before and after. Paper, ink, professional printing, and binding cost extra.`, `A cookbook is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month: the full cookbook designer, with print-ready downloads. ${STUDIO_ANY_SIZE_SENTENCE} You can start one and preview your own pages before you subscribe. ${STUDIO_MONTHLY_PROMISE} Paper, ink, professional printing, and binding cost extra.`),
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
    ],
    links: cookbookLinks("cookbook-maker", "make-your-own-cookbook", "handwritten-recipes-to-cookbook", "preserve-family-recipes", "christmas-recipe-book", "how-to-print-a-cookbook"),
  },
  {
    slug: "make-your-own-cookbook",
    contentUpdated: "2026-11-12",
    copyReviewed: "2026-10-06",
    imagesReviewed: "2026-10-06",
    primaryKeyword: "make your own cookbook",
    // The how-to guide. Tool searches ("create your own cookbook", "make a
    // cookbook online") belong to /cookbook-maker, which this page links to
    // in its copy. Google was showing this page for "cookbook maker" at
    // position 53 while /cookbook-maker sat at 17 (Search Console,
    // 2026-11-18), so the two pages split those searches.
    secondaryKeywords: [
      "how to make a cookbook",
      "how to make your own cookbook",
      "how to make a family cookbook",
      "how to organize a cookbook",
      "how many recipes in a cookbook",
      "what to put in a cookbook",
    ],
    shortLabel: "Your own cookbook",
    intent: "Organization SEO",
    startsCookbook: true,
    // A how-to search: the guide comes before the button.
    layout: "guide-first",
    heroImage: "printed-cookbook",
    heroImageAlt: "A homemade cookbook open to a recipe page beside a full-page photo of the finished dish.",
    importSubmitLabel: "Start a cookbook",
    title: "How to Make Your Own Cookbook, Step by Step | RecipePrinter",
    description:
      "A step-by-step guide to making your own cookbook: choosing the recipes, organizing chapters, adding a dedication and family stories, and getting it printed.",
    h1: "How to make your own cookbook",
    lede:
      "A little planning makes a cookbook much easier to finish. This guide walks through choosing your recipes, organizing them into chapters, adding the personal touches, and getting the book printed. RecipePrinter takes care of the layout along the way.",
    howToHeading: "Make your cookbook in four steps",
    howTo: [
      {
        name: "Choose your recipes",
        text: "Pick the recipes you make and want to keep, and gather them from wherever they live: websites, screenshots, handwritten cards, or recipe apps.",
      },
      {
        name: "Plan your chapters",
        text: "Group the recipes in a way that suits the book, by course, season, holiday, or the person each recipe came from.",
      },
      {
        name: "Add the personal touches",
        text: "Write a dedication, add a note to the recipes that have a story, and choose a cover photo that sets the tone.",
      },
      {
        name: "Get it printed",
        text: "Download the PDF when it's ready, then make copies at home or have a print shop bind it into a book.",
      },
    ],
    featureSections: [
      {
        heading: "How many recipes should a cookbook have?",
        image: "addrecipes-cookbook",
        body:
          "There's no right number. A small gift book can feel complete with 20 or 30 recipes, and a full family collection can run past 100. Start with the recipes you'd be sorry to lose, then add the ones people always ask you for.",
        afterBody:
          "In RecipePrinter's online cookbook maker you can keep adding recipes after you start, so the first version doesn't have to be the final one.",
        links: [{ phrase: "online cookbook maker", href: "/cookbook-maker" }],
      },
      {
        heading: "Ways to organize your cookbook",
        image: "organize-cookbook",
        body:
          "Most cookbooks follow the meal: breakfast, mains, sides, desserts. A family cookbook often works better by person, and a holiday book by occasion. Choose the order you'd reach for in the kitchen.",
        afterBody:
          "Chapters can be renamed and recipes moved at any time, and the table of contents and page numbers follow along.",
      },
      {
        heading: "Make it more than a list of recipes",
        image: "dedication-page",
        body:
          "The details are what make a cookbook worth keeping: a dedication at the front, a line about who made each dish, a photo of the food the way your family serves it.",
        afterBody:
          "Each chapter can open with its own photo and a few words about what's inside.",
      },
      {
        heading: "Getting your cookbook printed",
        body:
          whenStudio(`Print at home on US Letter paper, send the PDF to a print shop for spiral binding, or order a hardcover from Lulu or Blurb. Preview your cookbook free with up to ${FREE_COOKBOOK_RECIPES} recipes. Pay ${COOKBOOK_PRICE_FALLBACK} to download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes, and download updated copies anytime at no extra cost.`, `Print at home on US Letter paper, send the PDF to a print shop for spiral binding, or order a hardcover from Lulu or Blurb. RecipePrinter Studio lets you download your cookbook as often as you like.`),
        image: "spiral-and-binder",
      },
    ],
    faqHeading: "Questions about making your own cookbook",
    faqs: [
      {
        question: "How do I make my own cookbook?",
        answer:
          "Choose your recipes, plan the chapters, add a dedication and any notes, then print the finished PDF at home or through a print shop. RecipePrinter handles the layout, contents page, and page numbers.",
      },
      {
        question: "What should go at the front of a cookbook?",
        answer:
          "A dedication, a short introduction about where the recipes came from, or both. RecipePrinter has an opening page for either.",
      },
      {
        question: "Can I make a cookbook from recipes I already have?",
        answer:
          "Yes. Recipes can come from any website, photos and screenshots, handwritten recipe cards, pasted text, or Paprika and CookPilot, and you can edit each one once it's in your cookbook.",
        links: [{ href: "/paprika-to-cookbook", label: "Make a cookbook from Paprika recipes" }],
      },
      {
        question: "Can I print the cookbook at home?",
        answer:
          "Yes. Download the US Letter version and print it on your own printer, or send the PDF to a print shop for binding.",
      },
      {
        question: "How much does it cost?",
        answer:
          whenStudio(`Previewing is free with up to ${FREE_COOKBOOK_RECIPES} recipes. You pay ${COOKBOOK_PRICE_FALLBACK} per cookbook to download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes. Printing and binding at a print shop are separate.`, `Downloading the PDF is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month, and you can preview your own pages before you subscribe. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE} Printing and binding at a print shop are separate.`),
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
    ],
    links: cookbookLinks("cookbook-maker", "family-recipe-book", "handwritten-recipes-to-cookbook", "homemade-cookbook-gift", "how-to-print-a-cookbook", "printable-cookbook-pdf"),
  },
  {
    slug: "cookbook-maker",
    contentUpdated: "2026-12-06",
    copyReviewed: "2026-10-06",
    imagesReviewed: "2026-10-06",
    primaryKeyword: "cookbook maker",
    // The tool page: every "make/create a cookbook" search that wants to start
    // one. /make-your-own-cookbook keeps the how-to searches.
    secondaryKeywords: [
      "online cookbook maker",
      "online cookbook creator",
      "create a cookbook online",
      "make a cookbook online",
      "create your own cookbook",
      "cookbook making website",
      "recipe book creator",
      "recipe book maker",
      "cookbook creator",
      "custom cookbook maker",
      "cookbook template",
      "cookbook software",
      // Same tool, different word: a separate "designer" page would be a
      // duplicate of this one. The design row below carries it.
      "cookbook designer",
      "recipe book designer",
      "cookbook design software",
    ],
    shortLabel: "Cookbook maker",
    intent: "Organization SEO",
    startsCookbook: true,
    layout: "capture-first",
    heroImage: "bound-cookbook",
    importSubmitLabel: "Start a cookbook",
    // Round 1, R1-05: what the button does, said under it.
    importHint: "Opens the cookbook builder. Add your first recipe from a link, photo or screenshot.",
    title: "Online Cookbook Maker That Skips the Retyping",
    description:
      whenStudio(`Paste links, screenshots or photos of handwritten cards and they're laid out as your own cookbook. Try it free; ${COOKBOOK_PRICE_FALLBACK} covers every recipe, copy and edit.`, `Paste links, screenshots or photos of handwritten cards and they're laid out as your own cookbook. Design it and download it with RecipePrinter Studio.`),
    h1: "Online cookbook maker",
    lede:
      "Bring recipes in from websites, screenshots, apps, or handwritten cards without retyping them, organize them into chapters, design the cover, and download a print-ready PDF of your cookbook.",
    // The cookbook hub. /features links here once instead of showing every
    // cookbook page as an equal chip, and "Cookbook guides" hands the visitor
    // on to the page for the book they're making. Kept to the five guides a
    // visitor here most likely needs; the rest are a link away from these.
    cookbookGuides: {
      heading: "Cookbook guides",
      items: [
        { slug: "make-your-own-cookbook", description: "Pick the recipes, plan the chapters and finish the book, step by step.", icon: "book" },
        { slug: "family-recipe-book", description: "Gather recipes from relatives and keep their notes and handwriting with them.", icon: "users" },
        { slug: "handwritten-recipes-to-cookbook", description: "Photograph a stack of handwritten cards and make them into one book.", icon: "pencil" },
        { slug: "paprika-to-cookbook", description: "Open your Paprika export and sort those recipes into chapters.", icon: "apps" },
        { slug: "how-to-print-a-cookbook", description: "Print at home, at a copy shop, or with Lulu or Blurb.", icon: "print" },
        { slug: "printable-cookbook-pdf", description: "Download the finished book as a PDF and print it wherever you like.", icon: "book" },
      ],
    },
    howToHeading: "How the cookbook maker works",
    howTo: [
      {
        name: "Add recipes from anywhere",
        text: "Add recipe links, screenshots, handwritten cards, pasted text, or recipes from apps, and each one becomes an editable recipe, no retyping needed.",
      },
      {
        name: "Build chapters",
        text: "Create and name chapters, put them in order, and move recipes between them as your book takes shape.",
      },
      {
        name: "Edit every recipe and page",
        text: "Fix any recipe, add notes and photos, and rearrange as you go, while the table of contents and page numbers update on their own.",
      },
      {
        name: "Download a print-ready cookbook PDF",
        text: "Download the finished file, then make copies at home or have a shop bind it into a book.",
      },
    ],
    featureSections: [
      {
        heading: "Links, photos, and screenshots become recipes, without retyping",
        image: "addrecipes-cookbook",
        body:
          "Start with the recipes you have today and add the rest as you find them. Each link, photo, handwritten card, screenshot, or pasted recipe comes in with its ingredients and steps already filled in, ready to edit as the book comes together.",
        afterBody:
          "That makes it easy to bring recipes from completely different places together in one consistent book.",
      },
      {
        heading: "A cookbook designer where the layout is already done",
        image: "cookbook-cover-wide",
        body:
          `Choose from more than a dozen themes, from clean and modern to a cream-stock keepsake look, plus seasonal themes: ${SEASONAL_THEMES_PHRASE}. The theme carries through the cover, chapter openers, and every recipe page.`,
        afterBody: [
          whenStudio(
            "Then make it yours. Change the theme's colors and fonts, turn the paper tint on or off, and pick one text size for the whole book. All of it is included with the cookbook, no Pro needed.",
            "Then make it yours. Change the theme's colors and fonts, turn the paper tint on or off, and pick one text size for the whole book. RecipePrinter Studio includes all of it.",
          ),
          "Add your own cover photo and title, and give each chapter opener its own photo. On a computer, drag any photo to frame it. Switch themes at any point and every page rearranges to fit, with nothing to lay out by hand.",
        ],
      },
      {
        heading: whenStudio("Pay for the book once, print as many copies as you want", "Print as many copies as you want"),
        image: "print-cookbook",
        body:
          "You get the finished cookbook files, not one printed copy. Download US Letter for a home printer, a 3-ring binder or a copy shop's spiral binding. Or pick Lulu (coil-bound or hardcover, US Letter) or Blurb (8 × 10 hardcover), and the cover comes as its own file, the way those printers want it.",
      },
      {
        heading: whenStudio(`Preview it free, then pay ${COOKBOOK_PRICE_FALLBACK} to download or add more`, `Every recipe you want, one Studio price`),
        image: "printed-cookbook",
        imageAlt: "A finished spiral-bound cookbook open to a formatted recipe and food photograph.",
        body:
          whenStudio(`Preview your cookbook free with up to ${FREE_COOKBOOK_RECIPES} recipes. Pay ${COOKBOOK_PRICE_FALLBACK} to download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes, and download updated copies anytime at no extra cost.`, `Start a cookbook and see your recipes as real pages. RecipePrinter Studio is the same price whether your book holds 20 recipes or 500, and lets you design your cover, chapters and pages, download the PDF, and download updated copies whenever you like.`),
      },
    ],
    faqHeading: "Cookbook maker questions",
    faqs: [
      {
        question: "Can I create a cookbook online for free?",
        answer: whenStudio(`Building and previewing a cookbook is free, right in your browser, with up to ${FREE_COOKBOOK_RECIPES} recipes. When you're ready to download it, print it, or add more recipes, it's ${COOKBOOK_PRICE_FALLBACK} for that cookbook.`, `You can start a cookbook right in your browser and preview your own recipes as pages. Designing and downloading it is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month. ${STUDIO_MONTHLY_PROMISE}`),
      },
      {
        question: "What can I import into the cookbook maker?",
        answer:
          "Recipe links from any website, photos and screenshots, handwritten recipe cards, pasted text, and recipes saved in Paprika or CookPilot. Each one comes in as a recipe you can edit.",
      },
      {
        question: "Can I organize recipes into chapters?",
        answer:
          "Yes. Add and rename chapters, reorder them, and move recipes between sections as the cookbook changes.",
      },
      {
        question: "Does it create a table of contents and page numbers?",
        answer:
          "Yes. RecipePrinter builds the table of contents and page numbers from the cookbook's current recipe and chapter order.",
      },
      {
        question: "What sizes can I print?",
        answer:
          "US Letter for printing at home or at a copy shop, US Letter for a coil-bound or hardcover book from Lulu, and 8 × 10 for a Blurb hardcover.",
      },
      {
        question: "Does it make a cover for a print service?",
        answer:
          "Yes. Pick Lulu or Blurb when you download and the cover comes as its own file. A hardcover's cover is made to the size and spine width the printer gives you.",
      },
      {
        question: "Can I customize the cookbook cover?",
        answer:
          "Yes. You can edit the cover title and choose its design and image.",
      },
      {
        question: "Does RecipePrinter print and ship the book?",
        answer:
          "RecipePrinter doesn't print or ship books. It makes the print-ready files, and you choose who prints them: at home, at a copy shop, or with Lulu or Blurb, which print, bind and ship the book to you.",
      },
      {
        question: "Do I need RecipePrinter Pro?",
        answer:
          whenStudio(`No. Cookbook purchases and RecipePrinter Pro are separate. Pro is for printing recipes: ${PRO_SHORT_PHRASE}. It doesn't unlock a cookbook's download or recipes beyond the ${FREE_COOKBOOK_RECIPES}-recipe free preview.`, `Not for a cookbook: cookbooks are RecipePrinter Studio, which includes everything in Pro. Pro is for printing recipes: ${PRO_SHORT_PHRASE}.`),
      },
      {
        question: "How much does the cookbook maker cost?",
        answer:
          whenStudio(`${COOKBOOK_PRICE_FALLBACK} per cookbook lets you download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes. Editing is free before and after, and downloading an updated copy costs nothing extra.`, `RecipePrinter Studio is ${STUDIO_PRICE_SENTENCE}. It's the full cookbook designer: you design the cover, chapters and page layouts, and download the print-ready PDF as often as you like. ${STUDIO_ANY_SIZE_SENTENCE}`),
      },
      {
        question: whenStudio("Can I edit my cookbook after I buy it?", `Can I keep editing my cookbook?`),
        answer:
          whenStudio("Yes. After purchasing a cookbook, you can continue editing that cookbook and download updated versions later.", `Yes. Your cookbook stays saved in your account, and you can add and edit its recipes any time. Changing its cover, chapters or layout, or downloading an updated copy, takes Studio.`),
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
      {
        question: "Can I give someone a cookbook to make themselves?",
        answer:
          "Yes. A cookbook gift card lets them build a book from their own recipes whenever they're ready. You print the card or text it to them, and it never expires.",
        links: [{ href: "/gift-for-someone-who-loves-to-cook", label: "Gift for someone who loves to cook" }],
      },
    ],
    links: [
      { href: "/recipe-binder", label: "Build a recipe binder" },
      { href: "/organize-recipes", label: "Organize recipes" },
      { href: "/recipe-card-printer", label: "Make printable recipe cards" },
      { href: "/print-recipe-from-photo", label: "Print a recipe from a photo" },
    ],
  },
  {
    slug: "how-to-print-a-cookbook",
    contentUpdated: "2026-12-01",
    primaryKeyword: "how to print a cookbook",
    // Facts about each destination come from lib/printDestinations.ts and
    // lib/cookbookPresets.ts (what the export dialog builds) and are phrased
    // from RecipePrinter's side. No bleed or spine numbers, and no printer
    // prices: those are the printers' to set and would go stale here.
    secondaryKeywords: [
      "print your own cookbook",
      "print a recipe book",
      "print cookbook PDF",
    ],
    shortLabel: "A printed cookbook",
    intent: "Organization SEO",
    startsCookbook: true,
    layout: "guide-first",
    heroImage: "bound-cookbook",
    importSubmitLabel: "Start a cookbook",
    captureHeading: "Start your cookbook",
    title: "How to Print a Cookbook | At Home, Copy Shop, Lulu or Blurb",
    description:
      "Learn how to print your cookbook at home, at a copy shop, or with an online book printer like Lulu or Blurb. Download the print-ready files from RecipePrinter.",
    h1: "How to print a cookbook",
    anchor: "How to print a cookbook",
    lede:
      "Once your cookbook is finished, you can print it at home, take the PDF to a copy shop, or upload it to an online book printer like Lulu or Blurb. RecipePrinter gives you the files for each option; it doesn't print or ship books itself.",
    answerList: {
      heading: "Three ways to print it",
      intro: "Once you've downloaded the PDF, print one copy or twenty.",
      items: [
        {
          lead: "Home printer and a binder.",
          text: "The cheapest option: just paper and ink. Good for a kitchen copy you'll keep adding to.",
        },
        {
          lead: "Spiral or coil binding at a copy shop.",
          text: "Lies flat on the counter while you cook, so it stays open to the page you need.",
        },
        {
          lead: "An online book printer like Lulu or Blurb.",
          // Not "hardcover or paperback": the export makes Lulu coil and
          // hardcover files and a Blurb hardcover (lib/printDestinations.ts).
          text: "A hardcover or coil-bound book, printed and shipped to you.",
        },
      ],
    },
    howToHeading: "From finished cookbook to printed book",
    howTo: [
      {
        name: "Finish the cookbook",
        text: "Put your recipes in chapters, add a cover, and check every page in the preview before you download. RecipePrinter builds the table of contents for you.",
      },
      {
        name: "Choose where it will be printed",
        text: "Print it yourself, take the file to a copy shop, or use an online book printer such as Lulu or Blurb. The right choice depends on the binding and finish you want.",
      },
      {
        name: "Download the files",
        text: "RecipePrinter prepares a print-ready PDF for the option you choose. Home and copy-shop printing use one file; Lulu and Blurb also take a separate cover file.",
      },
      {
        name: "Print, or upload and order",
        text: "Print the PDF at home, send it to a local printer, or upload the files to the printing service and order your copies.",
      },
    ],
    featureSections: [
      {
        heading: "On your own printer",
        image: "binder-cover",
        body:
          "Printing at home is the simplest way to print your own cookbook as a binder or loose pages. Choose \"Spiral, comb or 3-ring\" when you download, and you get one US Letter PDF, with the cover as its first page.",
        afterBody:
          "Put the pages in a three-ring binder or sheet protectors, or take the stack to a copy shop later if you decide you want it bound.",
        links: [{ phrase: "three-ring binder", href: "/recipe-binder" }],
      },
      {
        heading: "At a copy shop",
        image: "printed-cookbook",
        body:
          "A copy shop can print the same US Letter PDF and bind it for you. It's an easy way to get a spiral or coil-bound cookbook that lies flat on the counter.",
        afterBody:
          "At a copy shop such as Staples, upload the PDF through the shop's website or bring the file in, then choose the paper and binding. Copy shops bind documents, so ask about the bindings yours offers; hardcovers come from a book printer.",
      },
      {
        heading: "With Lulu or Blurb",
        image: "print-cookbook",
        body:
          "Lulu and Blurb print books to order and ship them to you. Lulu makes coil-bound and hardcover cookbooks, and Blurb makes an 8 × 10 hardcover. Pick the printer under \"Fill in for\" when you download, and RecipePrinter sizes the pages for the format you choose.",
        afterBody: [
          "Both take the cover as its own file. A Lulu coil cover is one fixed size and downloads right after the pages. For a hardcover, upload the pages first, copy the cover size and spine width the printer shows you into RecipePrinter, and download a cover made to those numbers. Then finish the order with the printer, which prints and ships it.",
        ],
      },
    ],
    faqHeading: "Questions about printing your cookbook",
    faqs: [
      {
        question: "Where should I print my cookbook?",
        answer:
          "Print at home if you want the book today, or plan to use a binder. Use a copy shop for an easy spiral or coil-bound book. Use an online book printer such as Lulu or Blurb for a hardcover or a professionally made book to give as a gift.",
      },
      {
        question: "What size will the cookbook be?",
        answer:
          "It depends on the printing option you choose when you download. Home, copy-shop, and Lulu books are US Letter (8.5 × 11 inches), in coil or hardcover with Lulu. The Blurb hardcover is 8 × 10 inches.",
      },
      {
        question: "Why is the cover a separate file for Lulu and Blurb?",
        answer:
          "A bound book's cover wraps around the front, the spine, and the back, and the spine's width depends on the number of pages. Book printers take the cover as its own file for that reason, and RecipePrinter makes it to the measurements the printer gives you.",
      },
      {
        question: "What does edge to edge mean for photos?",
        answer:
          "Edge to edge means a photo reaches all the way to the trimmed edge of the page instead of keeping a white border. Printers need the image to run slightly past the trim line so small cutting differences don't leave a white sliver. That extra image area is called bleed. Standard photos keep a border, so any printer can print all of them.",
      },
      {
        question: "Does RecipePrinter print and ship the book?",
        answer:
          "RecipePrinter doesn't print or ship books. It makes the print-ready files, and you choose who prints them: at home, at a copy shop, or with an online book printer that binds the book and ships it to you.",
      },
      {
        question: "How much does it cost?",
        answer: whenStudio(`There are two costs. Building and previewing your cookbook is free with up to ${FREE_COOKBOOK_RECIPES} recipes, and ${COOKBOOK_PRICE_FALLBACK} per cookbook unlocks the PDF download and more than ${FREE_COOKBOOK_RECIPES} recipes. Printing is separate and depends on where you print, the binding, page count, paper, and number of copies.`, `There are two costs. RecipePrinter Studio (${STUDIO_MONTHLY_PRICE} a month) lets you design and download your cookbook, and you can preview your own pages before you subscribe. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE} Printing is separate and depends on where you print, the binding, page count, paper, and number of copies.`),
      },
      {
        question: "Can I print more copies later, or fix something first?",
        answer:
          "Yes. You can go back to the cookbook, make changes, and download it again, so you can fix a typo or add a recipe before ordering another copy. Keep the files to print more copies whenever you like.",
      },
    ],
    links: cookbookLinks("printable-cookbook-pdf", "cookbook-maker", "make-your-own-cookbook", "family-recipe-book", "homemade-cookbook-gift"),
  },
  {
    slug: "printable-cookbook-pdf",
    contentUpdated: "2026-12-01",
    // Export facts come from lib/cookbookPresets.ts (what the download dialog
    // builds), the same source /how-to-print-a-cookbook is written from. No
    // print-shop prices: those are the shops' to set.
    primaryKeyword: "printable cookbook PDF",
    secondaryKeywords: [
      "cookbook PDF",
      "print a cookbook anywhere",
      "print a cookbook at a copy shop",
      "print a cookbook at home",
      "cookbook PDF to print",
    ],
    shortLabel: "A cookbook PDF",
    intent: "Organization SEO",
    startsCookbook: true,
    layout: "capture-first",
    heroImage: "printed-cookbook",
    importSubmitLabel: "Start a cookbook",
    title: "Printable Cookbook PDF: Make It Once, Print It Anywhere | RecipePrinter",
    description:
      whenStudio("Turn your recipes into a cookbook PDF you keep, and print it at home or at a print shop as often as you like. Build and preview it free.", "Turn your recipes into a cookbook PDF you keep, and print it at home or at a print shop as often as you like. Design it with RecipePrinter Studio."),
    h1: "A cookbook PDF you can print anywhere",
    anchor: "Make a printable cookbook PDF",
    lede:
      "Build a cookbook from your recipes in RecipePrinter and download it as a PDF. The file is yours to keep, so you can print it wherever you like, as often as you like.",
    howToHeading: "How to make a printable cookbook PDF",
    howTo: [
      {
        name: "Add your recipes",
        text: "Paste links, upload photos or screenshots, type them in, or bring them over from apps like Paprika.",
      },
      {
        name: "Arrange the cookbook",
        text: "Sort the recipes into chapters, pick a theme, and add a cover and a dedication if you like.",
      },
      {
        name: "Download the PDF",
        text: "Page through your cookbook in the preview, then download the finished book as one PDF.",
      },
      {
        name: "Print it",
        text: "Print it at home or take the file to any print shop, as many times as you like.",
      },
    ],
    featureSections: [
      {
        heading: "What you get",
        image: "print-cookbook",
        body:
          "A finished cookbook downloads as a PDF with a cover, a dedication if you add one, a table of contents, chapter openers, and a page for every recipe, with page numbers throughout. Your theme carries through every page.",
        afterBody: [
          "For printing at home or at a copy shop, it's one US Letter (8.5 × 11 in) PDF with the cover as its first page. For a print service like Lulu or Blurb, RecipePrinter sizes the pages for the book you pick and makes a separate cover file to fit its spine.",
          whenStudio("Change something later and download it again. Updated copies of a cookbook you've bought cost nothing extra.", `Change something later and download it again. With Studio, updated copies cost nothing extra.`),
        ],
      },
      {
        heading: "Where to print it",
        image: "spiral-and-binder",
        body:
          "Print it on your own printer, or take the PDF to an office or print store, a local print shop, or an online print service. Most shops let you upload the file on their website or bring it in.",
        afterBody:
          "Each shop sets its own paper, binding options and prices, so ask yours what they offer. There's more on each option in how to print a cookbook.",
        links: [{ phrase: "how to print a cookbook", href: "/how-to-print-a-cookbook" }],
      },
      {
        heading: "Binding options",
        image: "bound-cookbook",
        body:
          "A spiral or comb binding lets the book lie flat on the counter while you cook. A three-ring binder lets you add pages as the collection grows. A short book can simply be stapled.",
        afterBody:
          "When you download, choose Spiral, comb or 3-ring for a home or copy-shop print. Online print services can also bind a hardcover.",
      },
      {
        heading: "One PDF for every copy you print",
        image: "cookbook-cover-wide",
        body:
          "The PDF doesn't run out. Print one for every family member, keep one in the kitchen, and give one away. Extra copies cost only the printing.",
        afterBody: "When you add recipes, download the updated PDF and print a fresh copy.",
      },
      {
        heading: "No shipping wait",
        image: "binder-dedication",
        body:
          "Print it at home and you can have the book the same day. A local print shop may be just as quick, so ask when you drop off the file. That makes it a good fit for a last-minute gift.",
        links: [{ phrase: "last-minute gift", href: "/homemade-cookbook-gift" }],
      },
    ],
    faqHeading: "Questions about printable cookbook PDFs",
    faqs: [
      {
        question: "Can I print it at a copy shop?",
        answer:
          "Yes. Choose Spiral, comb or 3-ring when you download and you get one US Letter PDF with the cover as its first page, ready for a copy shop to print and bind. Ask the shop which bindings it offers.",
      },
      {
        question: "What size is it?",
        answer:
          "It depends on how you'll print it. Home, copy-shop and Lulu books are US Letter (8.5 × 11 inches). The Blurb hardcover is 8 × 10 inches.",
      },
      {
        question: "Can I print more copies later?",
        answer:
          "Yes. Keep the PDF and print it whenever you like, or download it again from your cookbook.",
      },
      {
        question: whenStudio("Can I add recipes after I buy?", `Can I keep changing my cookbook?`),
        answer: whenStudio(`Yes. Once you've bought a cookbook you can add more than the ${FREE_COOKBOOK_RECIPES} recipes in the free preview, make changes, and download the updated PDF at no extra cost.`, `Yes. It's always saved, and you can add recipes and fix mistakes whenever you like. Rearranging chapters, changing the design or downloading an updated PDF takes RecipePrinter Studio.`),
      },
      {
        question: "How much does it cost?",
        answer: whenStudio(`Building and previewing is free with up to ${FREE_COOKBOOK_RECIPES} recipes. You pay ${COOKBOOK_PRICE_FALLBACK} once per cookbook to download the PDF and add more than ${FREE_COOKBOOK_RECIPES} recipes. Printing is separate and set by whoever prints it.`, `Downloading the PDF is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE} Printing is separate and set by whoever prints it.`),
      },
    ],
    links: cookbookLinks("how-to-print-a-cookbook", "cookbook-maker", "make-your-own-cookbook", "paprika-to-cookbook", "family-recipe-book"),
  },
  {
    slug: "handwritten-recipes-to-cookbook",
    contentUpdated: "2026-10-12",
    copyReviewed: "2026-10-02",
    primaryKeyword: "turn handwritten recipes into a cookbook",
    secondaryKeywords: [
      "handwritten recipe cookbook",
      "family recipe cookbook",
      "digitize handwritten recipes for cookbook",
      "old recipe cards into cookbook",
      "make a cookbook from recipe cards",
      "preserve family recipes in a cookbook",
      "handwritten family recipe book",
      "recipe card cookbook",
      "family cookbook from handwritten recipes",
      "scan recipes into a cookbook",
      "make a cookbook from photos of recipes",
      "recipe scanner for cookbook",
    ],
    shortLabel: "Handwritten recipe cookbook",
    intent: "Preservation and Gift SEO",
    startsCookbook: true,
    layout: "capture-first",
    heroImage: "handwritten-card",
    heroImageAlt: "A handwritten family recipe card ready to be digitized.",
    importPlaceholder:
      "Upload a photo or scan of a handwritten recipe card. Add the front and back together if the recipe continues onto both sides.",
    importSubmitLabel: "Start a cookbook",
    title: "Scan Handwritten Recipes Into a Cookbook | RecipePrinter",
    description:
      "Digitize handwritten recipe cards, clean up the recipe text, and turn family recipes into a cookbook you can edit, print, or download as a PDF.",
    h1: "Turn handwritten recipes into a cookbook",
    lede:
      "Photograph or scan handwritten recipe cards, review the editable recipe text, and bring recipes from different generations together in one family cookbook. Magazine clippings, printouts, and pages from other cookbooks work the same way.",
    howToHeading: "How to turn handwritten recipes into a cookbook",
    howTo: [
      {
        name: "Photograph or scan the recipe cards",
        text: "Take a clear photo or scan of each handwritten recipe. Keep the card flat, use good lighting, and include both sides when the recipe continues onto the back.",
      },
      {
        name: "Review the recipe",
        text: "RecipePrinter types the handwriting up as ingredients and instructions. Read them against the card and change any words, amounts, or notes you want different.",
      },
      {
        name: "Bring the family recipes together",
        text: "Add recipes from different relatives, recipe boxes, websites, screenshots, or other sources. Every recipe gets the same clean layout, and the cook's name and notes stay with it.",
      },
      {
        name: "Organize and download the cookbook",
        text: "Arrange recipes into chapters, customize the cover and pages, then download the finished cookbook as a PDF. Print it at home or send the file to a professional printer.",
      },
    ],
    featureSections: [
      {
        heading: "Preserve the original recipe card and make a clean copy",
        body:
          "The original handwritten card is part of the family history, so you don't have to replace it. Keep the original safely stored while RecipePrinter creates an editable version you can correct, print, and cook from.",
        afterBody:
          "This is especially useful for faded measurements, hard-to-read handwriting, or cards that are becoming too fragile for everyday use.",
        image: "handwritten-to-printed",
      },
      {
        heading: "Combine recipes from different generations",
        image: "card-in-box",
        imageAlt: "Family recipe cards stored behind dividers in a recipe box.",
        body:
          "A family cookbook can include recipes from grandparents, parents, siblings, cousins, or anyone else whose recipes belong in the collection. Organize them by person, meal, holiday, family branch, or recipe type.",
        afterBody:
          "Recipes don't have to come from handwritten cards only. You can mix handwritten family recipes with recipes from websites, screenshots, photos, or pasted text.",
      },
      {
        heading: "Keep the handwriting without cooking from the fragile original",
        body:
          "For recipes with meaningful handwriting, notes, stains, or corrections, keep a photo of the original card beside the recipe. That way the cookbook can preserve the look and history of the recipe while still giving you readable ingredients and instructions.",
        image: "handwritten-card-in-book",
      },
      {
        heading: "Keep adding recipes over time",
        image: "bound-cookbook",
        imageAlt: "A finished family cookbook made from collected recipes.",
        body:
          whenStudio(`You can preview a cookbook with up to ${FREE_COOKBOOK_RECIPES} recipes free. ${COOKBOOK_PRICE_FALLBACK} per cookbook lets you download it and add more than ${FREE_COOKBOOK_RECIPES} recipes. Editing, correcting, rearranging, and downloading it again later are free.`, `RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month, lets you design and download your cookbook as often as you change it. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE}`),
      },
    ],
    faqHeading: "Handwritten recipe cookbook questions",
    faqs: [
      {
        question: "Can RecipePrinter read cursive handwriting?",
        answer:
          "Yes. RecipePrinter reads handwritten and cursive recipe cards. Check the ingredients and instructions against the card and change anything you want before printing.",
      },
      {
        question: "Should I scan the cards or photograph them?",
        answer:
          "Either works. A scanner can capture fine detail, while a clear phone photo is usually faster. Keep the card flat, avoid shadows, and make sure the writing is easy to see.",
      },
      {
        question: "Can I preserve the original handwritten recipe card?",
        answer:
          "Yes. Keep the original card safely stored and use the cleaned RecipePrinter version for everyday cooking. You can also keep the photo of the original card and add it to the recipe's page in the cookbook.",
      },
      {
        question: "Can I combine handwritten recipes with online recipes?",
        answer:
          "Yes. A cookbook can include handwritten recipe cards alongside recipes imported from websites, screenshots, photos, pasted text, Paprika, and CookPilot.",
      },
      {
        question: "Can I scan printed recipes too, like magazine clippings?",
        answer:
          "Yes. A clipping, a printout, or a page from another cookbook works the same way as a handwritten card: take a clear photo or scan, and RecipePrinter types it up as a recipe you can edit.",
      },
      {
        question: "How do I make a cookbook from handwritten recipe cards?",
        answer:
          "Digitize and review each recipe, add the finished recipes to a cookbook, organize them into chapters, customize the cover and pages, then download the completed cookbook as a PDF.",
      },
      {
        question: "How much does it cost to make the cookbook?",
        answer:
          whenStudio(`${COOKBOOK_PRICE_FALLBACK} per cookbook lets you download it and add more than ${FREE_COOKBOOK_RECIPES} recipes. You can preview it free with up to ${FREE_COOKBOOK_RECIPES} recipes first.`, `RecipePrinter Studio is ${STUDIO_PRICE_SENTENCE}. That's where you design the book, with its cover, chapters and page layouts, and download it ready to print. ${STUDIO_ANY_SIZE_SENTENCE}`),
      },
      {
        question: whenStudio("Can I keep editing the cookbook after I buy it?", `Can I keep editing the cookbook later?`),
        answer:
          whenStudio("Yes. The purchase belongs to that cookbook, so you can continue editing it and download updated versions later.", `Yes. It's saved in your account, so you can add and fix recipes any time. Changing its design or downloading an updated version takes Studio.`),
      },
      {
        question: "Does RecipePrinter print and ship the cookbook?",
        answer:
          "RecipePrinter doesn't print or ship books. It makes the print-ready files, and you choose who prints them: at home, or with a print service that binds the book and ships it to you. A copy for everyone in the family costs only the printing.",
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
    ],
    links: cookbookLinks("digitize-recipe-cards", "preserve-family-recipes", "family-recipe-book", "cookbook-maker", "make-your-own-cookbook", "bridal-shower-recipe-book"),
  },
  {
    // The book, not the page. /print-paprika-recipes owns printing one recipe
    // or a stack of cards from a Paprika export; this page owns the cookbook,
    // and the two link to each other instead of making the same argument.
    // Import facts (file type, Settings → Export Recipes, which fields come
    // over, read in the browser) come from that page and lib/paprikaImport.ts.
    // Photos: a Paprika photo is the cook's own, so a book shows it without
    // `websitePhotos` (lib/bookPhotos.ts).
    slug: "paprika-to-cookbook",
    contentUpdated: "2026-11-30",
    primaryKeyword: "make a cookbook from Paprika recipes",
    secondaryKeywords: [
      "Paprika cookbook",
      "Paprika recipes to cookbook",
      "print Paprika cookbook",
      "Paprika recipe book",
      "Paprika cookbook PDF",
      "turn Paprika recipes into a book",
      "family cookbook from Paprika",
    ],
    shortLabel: "From Paprika",
    intent: "Organization SEO",
    startsCookbook: true,
    // Someone who searched this already has the recipes and wants to start.
    layout: "capture-first",
    heroImage: "printed-cookbook",
    heroImageAlt:
      "A finished spiral-bound cookbook open to a recipe page beside a full-page photo of the dish.",
    importSubmitLabel: "Start a cookbook",
    // Every start button opens the new book's Add recipes on the Paprika
    // export, with no other app in it.
    cookbookStartQuery: "?add=paprika",
    proofFirstReason: {
      title: "No retyping.",
      text: "Your Paprika export comes in as finished recipes, and you can add links, screenshots, or handwritten cards alongside them.",
    },
    title: "Make a Cookbook From Your Paprika Recipes | RecipePrinter",
    description:
      whenStudio("Turn your Paprika recipes into a print-ready cookbook. Open your Paprika export, sort recipes into chapters, add a cover, preview free, and download the PDF.", "Turn your Paprika recipes into a print-ready cookbook. Open your Paprika export, sort recipes into chapters, add a cover, and download the PDF."),
    h1: "Make a cookbook from your Paprika recipes",
    anchor: "Make a cookbook from Paprika recipes",
    lede:
      "Your Paprika library already holds the recipes you cook. Open its export in RecipePrinter, sort the recipes into chapters, add a cover, and download a print-ready cookbook for your kitchen, your family, or a gift. Just want single recipes or 4×6 cards? Print Paprika recipes one at a time instead.",
    ledeLinks: [{ phrase: "Print Paprika recipes one at a time", href: "/print-paprika-recipes" }],
    ledeAfter: "Recipes you saved to Paprika from a dozen different websites end up looking like one book.",
    howToHeading: "How to turn Paprika recipes into a cookbook",
    // The in-app path (Add recipes → Recipe apps → Paprika) is also in the
    // first FAQ.
    howTo: [
      { name: "Export from Paprika", text: PAPRIKA_EXPORT_SENTENCE },
      // Not "upload": the file is read in the browser and never sent to a
      // server (see lib/paprikaImport.ts and /print-paprika-recipes' FAQ).
      {
        name: "Open the file in your cookbook",
        text: "Start a cookbook, choose Add recipes, then Apps and Paprika, and pick the .paprikarecipes file or the HTML export's folder. It's read in your browser.",
      },
      {
        name: "Build the chapters",
        text: "Tick the recipes you want, then name your chapters, put them in order, and move recipes between them.",
      },
      {
        name: "Add a cover and download the PDF",
        text: "Pick a theme, set the cover title and photo, look over every page, then download the cookbook.",
      },
    ],
    // The steps are shared with the app's own "How to export" help and the
    // both Paprika pages' how-to steps (lib/paprikaExportSteps.ts).
    guideSteps: {
      id: "export-from-paprika",
      heading: "How to export your recipes from Paprika",
      intro:
        "RecipePrinter opens your Paprika export in either format: the .paprikarecipes file, or the folder an HTML export makes. A single exported recipe (.paprikarecipe) or a zipped export works too.",
      groups: PAPRIKA_EXPORT_GROUPS.map((group) => ({ title: group.title, steps: [...group.steps] })),
    },
    featureSections: [
      {
        heading: "Your Paprika recipes come in ready to edit",
        image: "paprika-import",
        imageAlt:
          "A Paprika recipe export opened in RecipePrinter, with its recipes listed and ready to tick and add to a cookbook.",
        body:
          "RecipePrinter reads the title, ingredients, instructions, prep and cook time, servings, source, and notes from your Paprika export, so nothing gets retyped. A recipe with a photo in Paprika brings it along, and the photo appears in your cookbook.",
        afterBody:
          "Every recipe stays editable once it's in the book, so you can tidy a title or add a line about who made it before anything is printed.",
      },
      {
        heading: "Sort a big library into chapters",
        image: "organize-cookbook",
        body:
          "A Paprika library can hold hundreds of recipes, and a cookbook reads better with a shape. Make chapters by course, by season, or by the person each recipe came from, and move recipes between them whenever you like.",
        afterBody:
          "The table of contents and page numbers follow every change. You don't need the whole library either: pick the recipes worth keeping and leave the rest in Paprika.",
      },
      {
        heading: "A cover, a theme, and pages that match",
        image: "cookbook-cover-wide",
        body:
          "Give the book a title and a cover photo, choose from more than a dozen themes, and add a dedication at the front. The theme carries through the cover, the chapter openers, and every recipe page.",
      },
      {
        heading: "For a family cookbook, your own shelf, or a gift",
        image: "dedication-page",
        body:
          "Keep a printed copy of the recipes you've collected in Paprika in the kitchen, gather your family's favorites into one book, or give a cookbook to the person who's always asking for your recipes.",
        links: [
          { phrase: "family's favorites", href: "/family-recipe-book" },
          { phrase: "give a cookbook", href: "/homemade-cookbook-gift" },
        ],
      },
      {
        heading: whenStudio(`Build and preview free, pay ${COOKBOOK_PRICE_FALLBACK} to download`, `Design and download it with Studio`),
        image: "print-cookbook",
        body:
          whenStudio(`Building and previewing your cookbook is free with up to ${FREE_COOKBOOK_RECIPES} recipes. Pay ${COOKBOOK_PRICE_FALLBACK} for that cookbook to download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes, and download updated copies anytime at no extra cost.`, `Every recipe you bring in becomes a page you can see right away. RecipePrinter Studio lets you download the PDF and download updated copies whenever you like.`),
        afterBody: [
          "Download US Letter for a home printer or a copy shop, or files for a coil-bound or hardcover book from Lulu or Blurb, with the cover as its own file.",
          "RecipePrinter Pro isn't required.",
        ],
        links: [{ phrase: "print service", href: "/how-to-print-a-cookbook" }],
        cta: true,
      },
    ],
    plainSections: [
      {
        heading: "Turn your Paprika collection into a printed cookbook",
        paragraphs: [
          "Paprika is a great place to collect recipes and cook from them. A printed cookbook is the copy you keep on the shelf, hand to family, or pass down.",
          "RecipePrinter turns your Paprika export into a printable cookbook PDF, so the recipes you've gathered there have a home on paper too.",
        ],
        links: [{ phrase: "printable cookbook PDF", href: "/printable-cookbook-pdf" }],
        cta: true,
      },
    ],
    faqHeading: "Questions about making a cookbook from Paprika",
    faqs: [
      {
        question: "How do I make a cookbook from my Paprika recipes?",
        answer:
          "Export your recipes from Paprika, start a cookbook in RecipePrinter, and open the export from Add recipes → Apps → Paprika. Choose the recipes you want, sort them into chapters, add a cover, and download the PDF.",
      },
      {
        question: "What file do I need from Paprika?",
        answer:
          "Either export Paprika makes: the .paprikarecipes file, or the folder its HTML export saves. Both hold your recipes and their photos.",
      },
      {
        question: "Do my Paprika photos come with the recipes?",
        answer:
          "Yes. A recipe that has a photo in Paprika brings it along, and the photo shows in your cookbook. You can change or remove it in the book.",
      },
      {
        question: "Do I have to put my whole Paprika library in the book?",
        answer:
          "No. Choose only the recipes you want after you open the export. You can add more later, and the contents page and page numbers update as you go.",
      },
      {
        question: "How much does it cost?",
        answer:
          whenStudio(`Building and previewing is free with up to ${FREE_COOKBOOK_RECIPES} recipes. You pay ${COOKBOOK_PRICE_FALLBACK} per cookbook to download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes. Printing and binding are separate.`, `Downloading the PDF is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE} Printing and binding are separate.`),
      },
      {
        question: "Do I need RecipePrinter Pro?",
        answer:
          whenStudio(`No. A cookbook is its own purchase. Pro is for printing recipes (${PRO_SHORT_PHRASE}) and doesn't include cookbook downloads.`, `Not for a cookbook: cookbooks are RecipePrinter Studio, which includes everything in Pro. Pro is for printing recipes (${PRO_SHORT_PHRASE}).`),
      },
      {
        question: "Does RecipePrinter print and ship the book?",
        answer:
          "RecipePrinter doesn't print or ship books. It makes the print-ready files, and you choose who prints them: at home, or with a print service that binds it as a spiral or hardcover book and ships it to you.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      {
        question: "Can I print single Paprika recipes instead of a book?",
        answer:
          "Yes. Open the same export to print any recipe as a full page for free, one at a time. 4×6 cards and printing several at once come with Pro.",
        links: [{ href: "/print-paprika-recipes", label: "Print Paprika recipes" }],
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
    ],
    links: [
      { href: "/print-paprika-recipes", label: "Print Paprika recipes" },
      ...cookbookLinks("cookbook-maker", "make-your-own-cookbook", "printable-cookbook-pdf", "how-to-print-a-cookbook", "family-recipe-book"),
    ],
  },
  {
    slug: "homemade-cookbook-gift",
    contentUpdated: "2026-12-02",
    copyReviewed: "2026-10-06",
    imagesReviewed: "2026-10-06",
    primaryKeyword: "homemade cookbook gift",
    secondaryKeywords: [
      "DIY cookbook gift",
      "personalized cookbook gift",
      "make a cookbook as a gift",
      "recipe book gift",
    ],
    shortLabel: "A cookbook gift",
    intent: "Preservation and Gift SEO",
    startsCookbook: true,
    layout: "capture-first",
    // Not `bound-cookbook`, which opens /cookbook-maker: the cover, titled for
    // one family, is the gift.
    heroImage: "cookbook-cover-wide",
    heroImageAlt: "A printed homemade cookbook titled Our Family Cookbook, ready to give as a gift.",
    importSubmitLabel: "Start a cookbook",
    title: "Homemade Cookbook Gift | Make a Personalized Recipe Book",
    description:
      "Turn family recipes, handwritten cards, and favorite dishes into a personalized cookbook gift you can edit, print at home, or download as a PDF.",
    h1: "Make a homemade cookbook as a gift",
    lede:
      "Collect family recipes, handwritten cards, and favorite dishes, then turn them into a personalized cookbook gift you can edit, print at home, or send to a professional printer.",
    howToHeading: "How to make a personalized cookbook gift",
    howTo: [
      {
        name: "Start a cookbook",
        text: "Open a new cookbook. The cover, contents, and page numbers are set up for you.",
      },
      {
        name: "Add the family recipes",
        text: "Add handwritten recipe cards, links, screenshots, or pasted text. Each one becomes a recipe you can edit.",
      },
      {
        name: "Make it personal",
        text: "Sort recipes into chapters, then add a cover photo, a dedication, and notes for the person receiving it.",
      },
      {
        name: "Print the gift",
        text: "Download the PDF to print at home or send to a print shop for binding.",
      },
    ],
    howToAfter: {
      text: "Short on time? Give them the cookbook to make themselves, with a printable gift card.",
      links: [{ phrase: "Give them the cookbook to make themselves", href: "/gift" }],
    },
    featureSections: [
      {
        heading: "Make a cookbook gift from family recipes",
        image: "handwritten-card",
        body:
          "The most personal cookbook gifts are built from recipes that already mean something: a parent's favorite dinner, a grandparent's handwritten recipe, or the dish everyone asks for at holidays. Bringing those recipes together turns the gift into something useful as well as personal.",
      },
      {
        heading: "Combine handwritten recipes and online favorites",
        image: "addrecipes-cookbook",
        body:
          "Recipes don't need to begin in the same format. Photograph an index card, paste a recipe link, upload a screenshot, or add recipe text manually. RecipePrinter turns those different sources into editable recipes so the finished cookbook feels consistent.",
        afterBody:
          "Review difficult handwriting and imported measurements before adding each recipe to the book.",
      },
      {
        heading: "Ideas for making the cookbook feel personal",
        image: "dedication-page",
        body:
          "Organize chapters around the person receiving the gift instead of following a traditional cookbook. You might group recipes by family member, holidays, childhood favorites, weeknight dinners, or desserts everyone requests.",
        afterBody:
          "A dedication, family notes, photos, and recipe names can make the book feel more personal without turning it into a scrapbook.",
      },
      {
        heading: "Plan around the date",
        body:
          "Start a few weeks before you need it. Collecting recipes from relatives usually takes the longest, and a print shop needs time to print, bind, and ship the book, so check their turnaround before you set a deadline.",
        afterBody:
          "If time runs short, print a copy at home for the day and order the bound version after.",
      },
      {
        // Not `bound-cookbook`: the hero already shows that photo.
        heading: whenStudio("Preview it free, pay to download or add more", "Keep changing it, download a fresh copy"),
        image: "printed-cookbook",
        body:
          whenStudio(`Preview the cookbook free with up to ${FREE_COOKBOOK_RECIPES} recipes. Pay ${COOKBOOK_PRICE_FALLBACK} to download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes. After that every change to that cookbook is free: add recipes, fix mistakes, and rearrange chapters whenever you like, and download updated copies at no extra cost.`, `RecipePrinter Studio lets you download the PDF, and every change is saved: add recipes, fix mistakes, and rearrange chapters whenever you like, then download an updated copy.`),
      },
    ],
    faqHeading: "Homemade cookbook gift questions",
    faqs: [
      {
        question: "What recipes should go in a cookbook gift?",
        answer:
          "Choose recipes connected to the person receiving it: dishes they request, family favorites, meals tied to holidays or traditions, and recipes from people they care about. A smaller focused collection can feel more personal than a large generic cookbook.",
      },
      {
        question: "Can I use handwritten recipe cards?",
        answer:
          "Yes. Photograph or scan handwritten recipe cards, then check the ingredients and instructions RecipePrinter types up before adding the recipe to the cookbook.",
        links: [
          { href: "/handwritten-recipes-to-cookbook", label: "Turn handwritten recipes into a cookbook" },
        ],
      },
      {
        question: "Can I add a cover and dedication?",
        answer:
          "Yes. Cookbooks can include a customizable cover and opening dedication, along with chapter pages and recipe notes.",
      },
      {
        question: "Can I print the cookbook gift myself?",
        answer:
          "Yes. Print it at home, or send it to a print service that binds it and ships it to you. RecipePrinter makes the files; it doesn't print or ship books itself. A copy for each person on your list costs only the printing.",
      },
      {
        question: "When should I start making a cookbook gift?",
        answer:
          "A few weeks ahead is comfortable. Gathering recipes from family takes the most time, and a print shop needs time to print, bind, and ship, so check their turnaround before the date.",
      },
      {
        question: "How do I collect recipes from family?",
        answer:
          "Ask for photos of handwritten cards, screenshots, or links to the recipes they make most, and add them as they arrive. You don't need everything before you start.",
      },
      {
        question: "Can I keep editing before I give it?",
        answer:
          whenStudio(
            "Yes. Editing is always free, before and after you download, and downloading an updated copy costs nothing extra.",
            "Yes. It stays saved, so you can keep adding recipes until you're ready to give it, and download an updated copy with Studio as often as you like.",
          ),
      },
      {
        question: "How much does a homemade cookbook cost?",
        answer:
          whenStudio(`${COOKBOOK_PRICE_FALLBACK} per cookbook lets you download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes. Printing and binding at a print shop are separate.`, `Downloading the PDF is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE} Printing and binding at a print shop are separate.`),
      },
      {
        question: "Can I make the cookbook as a Christmas or holiday gift?",
        answer:
          "Yes. The finished cookbook downloads as a PDF, so you can print it at home or send it to a printer whenever you're ready.",
        links: [{ href: "/christmas-recipe-book", label: "Christmas recipe book ideas" }],
      },
      {
        question: "Can I make a cookbook gift for Mom or Grandma?",
        answer:
          "Yes. Family recipes, handwritten cards, and favorite dishes can all be combined into a cookbook built around one person or one side of the family.",
        links: [{ href: "/family-recipe-book", label: "Create a family recipe book" }],
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
    ],
    links: [...cookbookLinks("recipe-book-gift", "christmas-recipe-book", "bridal-shower-recipe-book", "family-recipe-book", "cookbook-maker", "how-to-print-a-cookbook"), { href: "/gift-for-someone-who-loves-to-cook", label: "Gift for someone who loves to cook" }],
  },
  {
    slug: "recipe-book-gift",
    contentUpdated: "2026-12-02",
    copyReviewed: "2026-10-02",
    primaryKeyword: "recipe book gift",
    secondaryKeywords: [
      "recipe book gift ideas",
      "personalized recipe book gift",
      "cookbook gift",
      "custom recipe book gift",
    ],
    shortLabel: "A recipe book gift",
    intent: "Preservation and Gift SEO",
    startsCookbook: true,
    layout: "capture-first",
    // Not `cookbook-cover` (/homemade-cookbook-gift) or `printed-cookbook`
    // (/make-your-own-cookbook): the dedication is what makes it a gift.
    heroImage: "dedication-page",
    heroImageAlt: "A printed recipe book open to its dedication page, made as a gift.",
    importSubmitLabel: "Start a cookbook",
    title: "Recipe Book Gift Ideas, and How to Make One Yourself",
    description:
      "What to put in a homemade recipe book, from Grandma's cards to the dish everyone asks for, and how to gather the recipes and print the finished book.",
    h1: "Recipe book gift ideas",
    anchor: "Personalized recipe book gift",
    lede:
      "A recipe book is a gift you make from what they already love to eat. Fill it with the dishes they love and the people behind them, write a dedication, and print it at home or send the PDF to a print shop.",
    howToHeading: "How to give a personalized recipe book",
    howTo: [
      {
        name: "Start with who it's for",
        text: "Think about the dishes they make, the ones they grew up with, and the people those recipes came from.",
      },
      {
        name: "Add the recipes",
        text: "Bring in recipes from family and friends however they send them: links, photos of handwritten cards, screenshots, or typed notes.",
      },
      {
        name: "Make it theirs",
        text: "Add their name to the cover, write a dedication, and give each recipe a note about who it came from.",
      },
      {
        name: "Print it or have it bound",
        text: "Print it at home to give today, or send the PDF to a print shop for a bound copy.",
      },
    ],
    featureSections: [
      {
        heading: "Recipe book gift ideas for different occasions",
        image: "bound-cookbook",
        body:
          "A personalized recipe book fits a wedding, a birthday, Mother's Day, an anniversary, a housewarming, or the holidays. Whatever the occasion, fill it with the recipes that make you think of them.",
        afterBody:
          "The strongest recipe book gifts are usually specific: family recipes, favorite meals, recipes from someone they love, or dishes tied to traditions they want to keep.",
      },
      {
        heading: "Give it a cover, chapters, and a dedication",
        image: "organize-cookbook",
        body:
          "Sort the recipes into chapters, put their name on the cover, and write a dedication up front. The table of contents and page numbers keep up as you add more.",
        afterBody:
          whenStudio(`Preview it free with up to ${FREE_COOKBOOK_RECIPES} recipes. You pay ${COOKBOOK_PRICE_FALLBACK} to download the finished PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes.`, `RecipePrinter Studio lets you design it and download the finished PDF.`),
      },
      {
        heading: "Collect recipes from family and friends",
        image: "handwritten-card",
        body:
          "Ask everyone to text or email you whatever they already have: a photo of a handwritten card, a recipe link, a screenshot, or a typed recipe. You bring each one into RecipePrinter, check it over, and add it to the book.",
        afterBody:
          "Nobody has to retype their recipe or sign up for anything.",
      },
      {
        // Text only: no existing photo shows the people this is about, and
        // the page already carries five.
        heading: "Who a recipe book is a good gift for",
        body:
          "A personalized recipe book can work for parents, grandparents, newlyweds, adult children, siblings, friends, or anyone who has recipes worth collecting in one place.",
        afterBody:
          "The book can focus on one person's recipes, one side of a family, a couple starting a household, or a group of relatives contributing together.",
      },
    ],
    faqHeading: "Recipe book gift questions",
    faqs: [
      {
        question: "What makes a good recipe book gift?",
        answer:
          "A good recipe book gift is built around the person receiving it. Include recipes they make often, dishes connected to family or traditions, and recipes from people they care about rather than filling the book with generic recipes.",
      },
      {
        question: "Who is a personalized recipe book a good gift for?",
        answer:
          "Recipe books can make meaningful gifts for parents, grandparents, newlyweds, siblings, friends, or anyone with family recipes or favorite dishes they want to keep.",
      },
      {
        question: "Can family members send me recipes for it?",
        answer:
          "Yes. They can send you links, screenshots, photos of handwritten cards, or typed recipes however they like, and you add each one to the book.",
        links: [{ href: "/family-recipe-book", label: "Create a family recipe book" }],
      },
      {
        question: "Does RecipePrinter print and ship the recipe book?",
        answer:
          "RecipePrinter doesn't print or ship books. It makes the print-ready files, and you choose who prints them: at home, or with a print service that binds the book and ships it to you.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      {
        question: "How much does a recipe book gift cost?",
        answer:
          whenStudio(`You can preview it free with up to ${FREE_COOKBOOK_RECIPES} recipes. You pay ${COOKBOOK_PRICE_FALLBACK} per recipe book to download the PDF or add more than ${FREE_COOKBOOK_RECIPES} recipes, and printing or binding at a print shop is separate.`, `Downloading the PDF is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE} Printing or binding at a print shop is separate.`),
      },
      {
        question: "Can I give it as a PDF instead of printing it?",
        answer:
          "Yes. Send the PDF by email or message for a gift that arrives right away, and print a copy later if they want one on the shelf.",
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
      {
        question: "What if they'd rather make the recipe book themselves?",
        answer:
          "Give them a cookbook gift card. They fill the book with their own recipes at their own pace, and the card is ready to print or text the moment you pay.",
        links: [{ href: "/gift-for-someone-who-loves-to-cook", label: "Gift for someone who loves to cook" }],
      },
    ],
    links: [...cookbookLinks("homemade-cookbook-gift", "christmas-recipe-book", "bridal-shower-recipe-book", "family-recipe-book", "cookbook-maker"), { href: "/gift-for-someone-who-loves-to-cook", label: "Gift for someone who loves to cook" }],
  },
  {
    slug: "christmas-recipe-book",
    contentUpdated: "2026-12-02",
    copyReviewed: "2026-10-02",
    primaryKeyword: "Christmas recipe book",
    secondaryKeywords: [
      "Christmas cookbook gift",
      "holiday cookbook",
      "cookbook Christmas gift",
      "recipe book for Christmas",
    ],
    shortLabel: "A Christmas recipe book",
    intent: "Preservation and Gift SEO",
    startsCookbook: true,
    layout: "capture-first",
    heroImage: "bound-cookbook",
    importSubmitLabel: "Start a cookbook",
    title: "Make a Christmas Recipe Book for Your Family | RecipePrinter",
    description:
      whenStudio("Make a Christmas recipe book from family favorites and holiday recipe cards. Preview it free, add a cover and chapters, and print it in time for Christmas.", "Make a Christmas recipe book from family favorites and holiday recipe cards. Add a cover and chapters, and print it in time for Christmas."),
    h1: "Make a Christmas recipe book",
    lede:
      "Gather family recipes, handwritten cards, and holiday favorites into a personalized Christmas recipe book you can edit, print at home, or send to a professional printer.",
    howToHeading: "How to make a Christmas recipe book",
    howTo: [
      {
        name: "Choose the family recipes to include",
        text: "Start with the dishes your family makes every year, then add everyday favorites, inherited recipes, and recipes connected to people or traditions that matter.",
      },
      {
        name: "Collect recipes from family",
        text: "Ask relatives for handwritten cards, recipe photos, screenshots, links, or typed recipes. Import each one into RecipePrinter and review the text before adding it to the book.",
      },
      {
        name: "Build the Christmas cookbook over time",
        text: "Organize recipes into chapters, add a cover and dedication, and keep adding recipes as family members send them in. Page numbers and the table of contents update as the book changes.",
      },
      {
        name: "Download and print the finished Christmas gift",
        text: "Print it at home, or send the PDF to a print service that binds and ships it.",
      },
    ],
    howToAfter: {
      text: "Short on time? Give them the cookbook to make themselves, with a printable gift card.",
      links: [{ phrase: "Give them the cookbook to make themselves", href: "/gift" }],
    },
    featureSections: [
      {
        // Seasonal, Round 1 (R1-06): revert this section on Dec 26 and change
        // nothing else on the page until January.
        heading: "Is there still time?",
        body:
          "Collecting recipes from relatives is usually the slow part. Once you have them, you can build the book and print a copy at home the same day. If you want a bound copy from a print service, check its holiday cutoff first, or print one at home for Christmas and order the bound one after. Buying the cookbook covers any changes and downloads after that.",
      },
      {
        heading: "Collect family recipes before Christmas",
        image: "handwritten-card",
        body:
          "Old recipe cards often raise questions: a missing oven temperature, a shorthand note, or an ingredient amount only one relative remembers. Ask about those, and check hard-to-read handwriting, before the recipe goes in the book.",
      },
      {
        heading: "Make the Christmas cookbook feel personal",
        image: "binder-dedication",
        body:
          "Organize the book around your own family instead of using a generic cookbook structure. Group recipes by holiday, family member, meal, tradition, or any categories that make sense for the person receiving the gift.",
        afterBody: [
          "Use a custom cover, dedication, family notes, photos, and recipe names to make the book feel like it belongs to your family.",
          "A book of Mom's or Grandma's recipes makes a gift for the whole family, with a photo of her handwritten card beside each recipe she wrote out.",
        ],
      },
      {
        // Not `bound-cookbook`: the hero already shows that photo.
        heading: "When to start so it's ready by Christmas",
        image: "spiral-and-binder",
        body:
          "Gathering recipes from relatives is usually the slowest part, so ask early. Once the book is done, you can print it at home the same day.",
        afterBody:
          "A book printer needs time to print, bind and ship, and sets its own holiday cutoff, so check your printer's deadline before you start.",
      },
      {
        heading: "What to put in a Christmas cookbook",
        image: "binder-section-page",
        body:
          "Include the recipes people expect at Christmas, but don't limit the book to holiday food. Everyday family favorites, handwritten recipes from relatives, birthday dishes, baking recipes, and meals connected to family memories can make the gift more useful all year.",
        afterBody:
          "A smaller collection of meaningful recipes can feel more personal than trying to fill the book with every recipe the family has ever made.",
      },
    ],
    faqHeading: "Christmas recipe book questions",
    faqs: [
      {
        question: "When should I start a Christmas recipe book?",
        answer:
          "Start as soon as you can, especially if several relatives are contributing or old recipe cards need interpretation. If a book printer is making your copies, check its holiday deadline first.",
      },
      {
        question: "Can relatives send me photos of their recipes?",
        answer:
          "Yes. Family members can send photos or scans of recipe cards, screenshots, links, or typed recipe text. You can import and review those recipes before adding them to the cookbook.",
      },
      {
        question: "Can I include handwritten family recipes?",
        answer:
          "Yes. Photograph or scan handwritten recipe cards and check the ingredients and instructions RecipePrinter types up before adding them to the cookbook.",
        links: [
          { href: "/handwritten-recipes-to-cookbook", label: "Turn handwritten recipes into a cookbook" },
        ],
      },
      {
        question: "Does RecipePrinter ship the finished cookbook?",
        answer:
          "No. RecipePrinter makes the print-ready files, and you choose who prints them: you at home, or a print service that binds the book and ships it to you.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      {
        question: "Can I update the book after Christmas?",
        answer:
          whenStudio("Yes. The cookbook purchase stays with that cookbook, so you can keep editing it, add newly found family recipes, and download updated PDFs later without buying it again.", `Yes. Your cookbook stays saved, so you can add newly found family recipes any time and download an updated PDF with Studio.`),
      },
      {
        question: "How much does a Christmas cookbook cost?",
        answer:
          whenStudio(`${COOKBOOK_PRICE_FALLBACK} per cookbook lets you download it and add more than ${FREE_COOKBOOK_RECIPES} recipes. You can preview it free with up to ${FREE_COOKBOOK_RECIPES} recipes first. Any outside printing or binding costs are additional.`, `Downloading it is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE} Any outside printing or binding costs are additional.`),
      },
      {
        question: "Can I make more than one copy as Christmas gifts?",
        answer:
          "Yes. Once you have the finished cookbook PDF, you can print it as many times as you want, yourself or through a printing service.",
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
      {
        question: "Can I give a cookbook for them to make themselves?",
        answer:
          "Yes. A RecipePrinter gift card gives them a cookbook to fill with their own recipes, and it's ready to print or text the moment you pay, even on Christmas Eve.",
        links: [{ href: "/gift-for-someone-who-loves-to-cook", label: "Gift for someone who loves to cook" }],
      },
    ],
    links: [...cookbookLinks("homemade-cookbook-gift", "recipe-book-gift", "family-recipe-book", "cookbook-maker", "how-to-print-a-cookbook"), { href: "/gift-for-someone-who-loves-to-cook", label: "Gift for someone who loves to cook" }],
  },
  {
    slug: "bridal-shower-recipe-book",
    contentUpdated: "2026-12-01",
    primaryKeyword: "bridal shower recipe book",
    // Not "turn handwritten recipes into a cookbook": that is
    // /handwritten-recipes-to-cookbook's primary, linked from here instead.
    secondaryKeywords: [
      "bridal shower recipe cards",
      "recipe card bridal shower",
      "recipe shower",
      "wedding recipe book",
      "recipe book gift for bride",
    ],
    shortLabel: "A bridal shower recipe book",
    intent: "Preservation and Gift SEO",
    layout: "capture-first",
    heroImage: "handwritten-card",
    heroImageAlt:
      "A handwritten recipe card in cursive beside an open recipe box, the kind of card guests fill in at a bridal shower.",
    initialImportMode: "image",
    importSubmitLabel: "Start a cookbook",
    // Several photos in one upload are read as ONE recipe (ImportPanel's
    // "drop multiple for one recipe"), so a host with a stack of cards has to
    // be told to do them one at a time.
    importHint:
      "Upload one card at a time. Photos uploaded together are read as one recipe, like the front and back of a card.",
    title: "Bridal Shower Recipe Book | Turn Recipe Cards Into a Cookbook",
    description:
      "Collect recipe cards from bridal shower guests, turn handwritten recipes into editable text, and create a finished recipe book for the couple.",
    h1: "Turn bridal shower recipe cards into a recipe book",
    anchor: "Bridal shower recipe book",
    lede:
      "Ask each guest to bring a favorite recipe to the bridal shower. Afterward, photograph the cards and turn them into a finished recipe book for the couple to keep.",
    howToHeading: "How to make a bridal shower recipe book",
    howTo: [
      {
        name: "Collect a recipe from every guest",
        text: "Ask guests to bring a favorite recipe on a card, printed sheet, or handwritten note. You can also have blank recipe cards ready at the shower.",
      },
      {
        name: "Photograph the cards",
        text: "Take a clear photo or scan of each recipe after the shower. RecipePrinter reads the handwriting and turns each card into ingredients and instructions you can review.",
      },
      {
        name: "Build the book",
        text: "Add each recipe to the cookbook, organize them into chapters, and make any edits you need. Add a cover with the couple's names, wedding date, or a short dedication.",
      },
      {
        name: "Print it and give it",
        text: whenStudio("Download the finished cookbook as a PDF and print it at home or with the printer of your choice. You can keep editing the cookbook if more recipes come in later.", "Download the finished cookbook as a PDF with Studio and print it at home or with the printer of your choice. If more recipes come in later, add them and download it again."),
      },
    ],
    featureSections: [
      {
        heading: "Handwriting becomes a typed recipe",
        body:
          "Every guest writes differently. RecipePrinter can turn handwritten recipes into clean, editable text, so you don't have to retype every ingredient and step yourself.",
        afterBody:
          "Read it through with the original card beside you, and change anything you want right on the page.",
        links: [{ phrase: "handwritten recipes", href: "/handwritten-recipes-to-cookbook" }],
        image: "handwritten-to-printed",
      },
      {
        heading: "A cookbook made for the two of them",
        image: "bound-cookbook",
        body:
          "Make the finished book feel like theirs. Add the couple's names and wedding date to the cover, include a note from the hosts, and organize recipes into chapters like breakfasts, dinners, desserts, or family favorites.",
        afterBody: [
          "If it fits the shower, give each side of the family its own section of the wedding recipe book.",
          whenStudio(`Preview up to ${FREE_COOKBOOK_RECIPES} recipes free. ${COOKBOOK_PRICE_FALLBACK} lets you download that cookbook and add more recipes. You can keep editing after you pay, so recipes that arrive late can still go in.`, `Add recipes as they arrive. RecipePrinter Studio lets you download it, and you can keep editing, so recipes that arrive late can still go in.`),
        ],
      },
      {
        heading: "Give the book, the cards, or both",
        image: "card-in-box",
        body:
          "The finished cookbook can be the main gift, while the original recipe cards stay with the couple for the kitchen.",
        afterBody: [
          "You can also print matching 4×6 recipe cards and give both: a cookbook for the shelf and cards for everyday cooking.",
          "4×6 recipe cards need RecipePrinter Pro.",
        ],
      },
    ],
    plainSections: [
      {
        heading: "Already have the recipe cards from a shower or wedding?",
        paragraphs: [
          "A box of recipe cards from a shower or wedding can still become a book, months or years later. Take a photo of each card and RecipePrinter turns it into a clean recipe you can check against the card. Sort them into chapters and put the couple's names on the cover, and the cards become a cookbook they can cook from.",
        ],
      },
    ],
    faqHeading: "Bridal shower recipe book questions",
    faqs: [
      {
        question: "How do I collect recipes from guests?",
        answer:
          "Ask guests to bring a favorite recipe on a recipe card, printed sheet, or handwritten note. You can also include a blank recipe card with the invitation or set cards out at the shower. Guests who can't come can send a photo, a link, or the recipe typed in a message.",
      },
      {
        question: "Can I make the book after the shower is over?",
        answer:
          "Yes. Collect the recipe cards at the shower, photograph them afterward, and build the cookbook whenever you're ready. You can also add recipes later if someone sends theirs after the shower.",
      },
      {
        question: "What if I can't read a guest's handwriting?",
        answer:
          "RecipePrinter reads handwritten recipes and types them up for you. Check each one against the card and change anything you want before adding it to the book. If a note leaves you wondering, ask the guest.",
        links: [
          { href: "/handwritten-recipes-to-cookbook", label: "Turn handwritten recipes into a cookbook" },
        ],
      },
      {
        question: "Does RecipePrinter print and ship the book?",
        answer:
          "RecipePrinter doesn't print or ship books. It makes the print-ready files, and you choose who prints them: at home, or with a print service that binds the book and ships it to you. A copy for the couple and one for each family costs only the printing.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      {
        question: "How much does it cost?",
        answer: whenStudio(`You can preview your cookbook free with up to ${FREE_COOKBOOK_RECIPES} recipes. ${COOKBOOK_PRICE_FALLBACK} per cookbook lets you download or print it or add more than ${FREE_COOKBOOK_RECIPES} recipes, and it doesn't need RecipePrinter Pro. Printing and binding are paid to your printer.`, `Designing and downloading your cookbook is RecipePrinter Studio, ${STUDIO_MONTHLY_PRICE} a month. ${STUDIO_ANY_SIZE_SENTENCE} ${STUDIO_MONTHLY_PROMISE} Printing and binding are paid to your printer.`),
      },
      {
        question: "Can I give everyone at the shower a copy?",
        answer:
          "Yes. Once you've downloaded the cookbook PDF, you can print it as many times as you like to give to family and friends.",
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
    ],
    links: cookbookLinks("recipe-book-gift", "homemade-cookbook-gift", "handwritten-recipes-to-cookbook", "digitize-recipe-cards", "cookbook-maker"),
  },
  {
    // Giving RecipePrinter itself (a gift card), not making a cookbook as a
    // gift (/homemade-cookbook-gift) or ideas for one (/recipe-book-gift).
    // The head searches ("gift for mom who loves to cook") belong to big
    // publishers' gift guides; this page wins on the angle none of them
    // has, the cook's own recipes, and on "cookbook gift card", which almost
    // nobody sells (Amelia, 2026-12-02).
    slug: "gift-for-someone-who-loves-to-cook",
    contentUpdated: "2026-12-03",
    primaryKeyword: "gift for someone who loves to cook",
    secondaryKeywords: [
      "gift for mom who loves to cook",
      "gift for grandma who loves to cook",
      "sentimental gift for someone who loves to cook",
      "cookbook gift card",
      "last minute gift for someone who loves to cook",
    ],
    shortLabel: "A gift for a cook",
    intent: "Preservation and Gift SEO",
    layout: "capture-first",
    cta: { label: "Gift RecipePrinter", href: "/gift" },
    heroGiftCard: { to: "Mom", design: "heirloom" },
    title: "Gift for Mom, Grandma or Anyone Who Loves to Cook | RecipePrinter",
    description:
      "Give the cook in your life a cookbook to fill with their own favorite recipes, or a year of 4×6 recipe cards. The gift card is ready to print or text the moment you pay.",
    h1: "A gift for someone who loves to cook",
    breadcrumbLabel: "Gift for a cook",
    lede:
      "Give them the cookbook they've always meant to make. A RecipePrinter gift card lets them gather their favorite recipes from wherever they keep them (recipe sites, apps, photos, handwritten cards) into a cookbook to print and keep, or into recipe cards for the box by the stove.",
    answerList: {
      heading: "Two gifts to choose from",
      intro: whenStudio(
        "Each costs the same as buying it for yourself.",
        "Each is paid once, with nothing to renew, and they redeem it without entering any payment details.",
      ),
      items: [
        {
          lead: whenStudio("A cookbook.", "Gift a Cookbook."),
          text: whenStudio(
            "They gather their recipes into a book with a cover, chapters and a dedication, and the gift unlocks the whole book and its print-ready PDF.",
            "Two months to make as many cookbooks as they like, each with its own cover, chapters and dedication, ready to print. One for the family, one for the holidays, one for a friend.",
          ),
        },
        {
          lead: whenStudio("A year of Pro.", "Gift a Year of Pro."),
          text: "4×6 recipe cards, every premium theme and unlimited recipe imports, so they can give each favorite a card of its own.",
        },
      ],
      outro: whenStudio(`The cookbook is ${COOKBOOK_PRICE_FALLBACK} and a year of Pro is ${PRO_ANNUAL_PRICE}. Gift cards never expire, so they can redeem theirs whenever they're ready.`, `Gift a Cookbook is ${GIFT_COOKBOOK_PRICE} and Gift a Year of Pro is ${PRO_ANNUAL_PRICE}. Gift cards never expire, so they can redeem theirs whenever they're ready.`),
    },
    howToHeading: "How giving RecipePrinter works",
    howTo: [
      {
        name: "Pick the gift and the card",
        text: whenStudio(
          "Choose a cookbook or a year of Pro, pick a card design and write their name on it.",
          "Choose Gift a Cookbook or Gift a Year of Pro, pick a card design and write their name on it.",
        ),
      },
      {
        name: "Get the card right away",
        text: "Pay, then print the gift card at home, or text them the picture or the link.",
      },
      {
        name: "They redeem it and start",
        text: "They scan the QR code or type the code at recipeprinter.com/redeem, then add their own recipes.",
      },
    ],
    featureSections: [
      {
        heading: "Their own recipes, not one more gadget",
        image: "handwritten-to-printed",
        imageAlt: "Mom's handwritten oatmeal cookie card lying on the printed cookbook page made from it.",
        body:
          "Most people who love to cook already own the good pans. What they rarely have is their recipes in one place: the stained index cards, the dinner everyone requests, the cake from a page torn out of a magazine. With RecipePrinter they can bring those together on clean printed pages, so the gift is built around the food they already love to make.",
        afterBody:
          "They take a photo of a handwritten card and get it back typed, with the card itself printed right beside it if they like.",
      },
      {
        heading: "For the cook who'd rather read a recipe on paper",
        image: "card-in-box",
        body:
          `Plenty of great cooks keep a recipe box and follow a card on the counter, not a phone that dims halfway through the gravy. ${"A year of Pro"} gives them 4×6 cards in themes that look at home in that box, printed on any home printer.`,
        links: [{ phrase: "a phone that dims halfway through the gravy", href: "/screen-free-cooking" }],
      },
      {
        heading: "A thoughtful last-minute gift",
        image: "print-cookbook",
        body:
          "There's nothing to ship and nothing to wait for. The card is yours the moment you pay, so it works for a birthday tomorrow, Mother's Day morning or Christmas Eve.",
      },
    ],
    faqHeading: "Questions about giving RecipePrinter",
    faqs: [
      {
        question: "What's a good gift for someone who loves to cook?",
        answer:
          "Something that's about them. Kitchen tools are easy to duplicate and easy to forget, while a cookbook or a set of cards made from a cook's own recipes is one of a kind.",
      },
      {
        question: "Is this a good gift for my mom or grandma?",
        answer:
          "Yes, especially if she keeps recipes on cards or in a binder. If she'd rather not set it up alone, sit down together: redeem it on her account, then photograph her favorite cards with your phone.",
      },
      {
        question: "Does RecipePrinter ship a printed book?",
        answer:
          "No. RecipePrinter makes the cookbook and its print-ready file but doesn't print or ship books. A copy shop can print and bind it, often within a day or two, or an online printer like Lulu can make a hardcover.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      STUDIO_LIVE
        ? {
            question: "What if they already pay for RecipePrinter?",
            answer:
              "The gift is added to their plan, so their next payment moves later. For anyone else, it starts the day they redeem it.",
          }
        : {
            question: "What if they already have Pro?",
            answer: "A gifted year adds a year to their plan. For anyone else, it starts the day they redeem it.",
          },
      ...(STUDIO_LIVE
        ? [
            {
              question: "Will the gift renew or charge them later?",
              answer:
                "No. Both gifts are paid once, with nothing to renew, and they never enter any payment details to redeem one. When it ends, they're back on the free plan unless they choose to subscribe.",
            },
            {
              question: "Can they make more than one cookbook?",
              answer:
                "Yes. Gift a Cookbook gives them two months to make and download as many cookbooks as they like.",
            },
          ]
        : []),
      {
        question: "What size is the printed gift card?",
        answer:
          "4.5 by 2.8 inches, a little bigger than a store gift card, on a letter-size page with a line to cut along.",
      },
      {
        question: "Can I give more than one?",
        answer: "Yes. Each gift card is its own purchase with its own code, so you can give one to everyone on your list.",
      },
    ],
    links: [
      { href: "/gift", label: "Gift RecipePrinter" },
      { href: "/redeem", label: "Redeem a gift card" },
      ...cookbookLinks("recipe-book-gift", "homemade-cookbook-gift", "family-recipe-book"),
    ],
  },
  {
    slug: "just-the-recipe-alternative",
    contentUpdated: "2026-10-10",
    copyReviewed: "2026-09-02",
    primaryKeyword: "Just the Recipe alternative",
    // Deliberately narrow. This page used to also claim "print recipe without
    // ads" and "print recipe from website", both of which are other pages'
    // primaries, so three pages were bidding for the same two queries and the
    // thinnest of them was this one. It competes on the brand query only.
    secondaryKeywords: [
      "Just the Recipe alternative",
      // The run-together spelling is how their domain reads and how a good
      // share of people type it, so it stays reachable as a query. It is a
      // keyword only: their name is never SET that way anywhere on the page.
      "justtherecipe alternative",
      "alternative to Just the Recipe",
      "Just the Recipe app alternative",
      "free recipe printing tool",
    ],
    shortLabel: "Just the Recipe",
    pickerGroup: "comparison",
    intent: "Utility SEO",
    initialImportMode: "url",
    title: "A Just the Recipe Alternative Built for Printing",
    description:
      "Both strip a recipe page down to the ingredients and steps. RecipePrinter is built for paper: print it free as a full page, from a link, photo or social post.",
    h1: "A Just the Recipe alternative built for printing",
    anchor: "Just the Recipe alternative",
    lede:
      "Paste a recipe link into either one and you get the ingredients and steps without the backstory. The difference comes next: Just the Recipe keeps it on your screen, RecipePrinter puts it on paper.",
    featureSections: [
      {
        heading: "Made for printing, not just reading",
        proof: "before-after",
        body:
          "Just the Recipe keeps the cleaned-up recipe on a screen, with serving adjustments and printing on its Premium plan. RecipePrinter is built for the paper end of it: a full page for the binder, printed free without an account, or a 4×6 card for the recipe box and several recipes at once with RecipePrinter Pro.",
      },
      {
        heading: "Recipes that never had a link",
        image: "handwritten-card",
        body:
          "Plenty of what you cook never had a URL: a handwritten card, a screenshot from a group chat, a paragraph someone texted you. RecipePrinter reads those the way it reads a link, so they end up on the same printed page as the ones that came off a website.",
      },
      {
        heading: "Full page or 4×6, cut lines, several at once",
        image: "card-in-box",
        body:
          "Choose a full page or a 4×6 card sized for a recipe box, pick a theme, turn on cut lines for card stock, and print several recipes in one job. Full-page printing is free and works without an account; the 4×6 size and premium themes are RecipePrinter Pro, and you can try them free before you buy. Printing several at once is Pro too.",
      },
    ],
    comparison: {
      competitor: "Just the Recipe",
      checked: "December 2026",
      sources: [
        { href: "https://www.justtherecipe.com/", label: "its website" },
        { href: "https://help.justtherecipe.com/article/4-what-is-premium", label: "its help pages" },
        { href: "https://apps.apple.com/us/app/id1598423213", label: "its App Store listing" },
      ],
      groups: [
        {
          title: "Getting recipes in",
          rows: [
            // Kept even though both sides tick it. Opening on the thing both
            // tools do says the table is a comparison rather than a pitch, and
            // it is the row a reader checks first.
            { feature: "From a recipe link", us: true, them: true },
            { feature: "Reading a recipe out of a photo", us: true, them: false },
            { feature: "From text you paste in", us: "Read and laid out for you", them: "Typed into a form yourself" },
            { feature: "An old handwritten card", us: "Take a photo of it", them: "Type it in yourself" },
          ],
        },
        {
          title: "Printing",
          rows: [
            { feature: "Printing a full-page recipe", us: "Free, no account", them: "Paid plan" },
            { feature: "4×6 cards and premium themes", us: "RecipePrinter Pro", them: false },
            { feature: "Cut lines for card stock", us: "RecipePrinter Pro", them: false },
            { feature: "Printing several recipes in one job", us: "RecipePrinter Pro", them: false },
          ],
        },
        {
          title: "Keeping them",
          rows: [
            { feature: "Saving recipes to come back to", us: "Unlimited with a free account", them: "20 free, then paid" },
            { feature: "Cookbook with a cover and chapters", us: whenStudio(`${FREE_COOKBOOK_RECIPES}-recipe preview free; ${COOKBOOK_PRICE_FALLBACK} to download or add more`, `With RecipePrinter Studio (${STUDIO_MONTHLY_PRICE}/mo)`), them: false },
          ],
        },
        {
          title: "In the kitchen",
          rows: [
            { feature: "Using it on a phone", us: "Any browser, no install", them: "Web, plus iOS and Android apps" },
          ],
        },
      ],
    },
    faqHeading: "Questions about RecipePrinter and Just the Recipe",
    faqs: [
      {
        question: "How do I choose between them?",
        answer:
          "By where the recipe ends up. If you cook from a screen, that's what Just the Recipe does. If it ends up on paper, in a card box or a binder, that is what RecipePrinter does.",
      },
      {
        question: "What does each one cost?",
        answer:
          whenStudio(`Just the Recipe is free to read recipes and to save up to 20; printing, unlimited saves and serving adjustments are on Premium. RecipePrinter is free to print full-page recipes, with no account and ${FREE_IMPORTS_PHRASE}. ${FREE_THEMES_PHRASE} are free themes. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}. Cookbooks are separate: preview up to ${FREE_COOKBOOK_RECIPES} recipes free, then pay ${COOKBOOK_PRICE_FALLBACK} per book to download it or add more recipes.`, `Just the Recipe is free to read recipes and to save up to 20; printing, unlimited saves and serving adjustments are on Premium. RecipePrinter is free to print full-page recipes, with no account and ${FREE_IMPORTS_PHRASE}. ${FREE_THEMES_PHRASE} are free themes. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}. RecipePrinter Studio (${STUDIO_PRICE_SENTENCE}) adds cookbooks.`),
      },
      {
        question: "Can I bring my saved Just the Recipe recipes over?",
        answer:
          "Not directly. There's no export from Just the Recipe that RecipePrinter can read, so the quickest route is pasting the original links in again. Paprika export files and CookPilot libraries do come straight across.",
      },
      {
        question: "Does RecipePrinter have an app?",
        answer:
          "No. It runs in any browser, on a phone or a computer, so there's nothing to install and nothing to sign into before you print.",
      },
    ],
    links: [
      { href: "/print-recipe-from-website", label: "Print a recipe from a website" },
      { href: "/print-recipe-without-ads", label: "Print without ads" },
      { href: "/recipe-card-printer", label: "Make printable recipe cards" },
      { href: "/canva-recipe-card-alternative", label: "Canva alternative for recipe cards" },
    ],
  },
  {
    slug: "reciscan-alternative",
    contentUpdated: "2026-10-10",
    copyReviewed: "2026-09-02",
    primaryKeyword: "ReciScan alternative",
    secondaryKeywords: [
      "recipe scanner alternative",
      "recipe card maker",
      "preserve family recipes",
      "family recipe book ideas",
    ],
    shortLabel: "ReciScan",
    pickerGroup: "comparison",
    intent: "Preservation and Gift SEO",
    // Preservation by intent, but someone searching a competitor's name wants
    // to try the thing now, so capture stays in the hero like the other
    // alternative page rather than waiting below an explanation.
    layout: "capture-first",
    initialImportMode: "image",
    title: "ReciScan Alternative for Printing Recipes | RecipePrinter",
    description:
      "Looking for a ReciScan alternative? Turn recipe photos and handwritten cards into editable recipes you can review and print right away.",
    h1: "A ReciScan alternative built for printing",
    anchor: "ReciScan alternative",
    lede:
      "Both read links, photos and pasted text. ReciScan turns them into a bound cookbook and ships it to you. RecipePrinter gives you the pages: print them now, keep the PDF, or take the file to a print shop.",
    featureSections: [
      {
        heading: "A card, a page, or the whole cookbook",
        proof: "card",
        body:
          "ReciScan is built around a bound 6 × 9 book that it prints and ships, with home-print PDFs for subscribers. RecipePrinter hands you the file: a 4×6 card for the box by the stove, a full page for a binder, or a cookbook with a cover and chapters, ready to print or have bound. Printing one card tonight doesn't rule out the cookbook.",
      },
      {
        heading: "Nothing to install",
        image: "mobile-vs-desktop",
        body:
          "RecipePrinter is a web page, so a link, a photo or a block of pasted text becomes a printable recipe in the same browser you're reading this in, without an install or an account.",
      },
    ],
    comparison: {
      competitor: "ReciScan",
      checked: "December 2026",
      sources: [
        { href: "https://reciscan.app/", label: "its website" },
        { href: "https://reciscan.app/faq", label: "its FAQ" },
        { href: "https://apps.apple.com/us/app/reciscan/id6478405196", label: "its App Store listing" },
      ],
      groups: [
        {
          title: "Getting recipes in",
          rows: [
            { feature: "Links, photos, pasted text, handwritten cards", us: true, them: true },
          ],
        },
        {
          title: "What you can print",
          rows: [
            { feature: "A 4×6 card for a recipe box, with cut lines", us: "RecipePrinter Pro", them: false },
            { feature: "A full page for a binder", us: true, them: false },
            { feature: "Printing it yourself", us: "Free for full page; Pro for 4×6", them: true },
          ],
        },
        {
          title: "Making a cookbook",
          rows: [
            { feature: "A cookbook you print or download yourself", us: whenStudio(`${FREE_COOKBOOK_RECIPES}-recipe preview free; ${COOKBOOK_PRICE_FALLBACK} to download or add more`, `With RecipePrinter Studio (${STUDIO_MONTHLY_PRICE}/mo)`), them: "PDF download for subscribers" },
            { feature: "Spiral or hardcover layout", us: "US Letter spiral or hardcover, 8 × 10 hardcover", them: "Coil, saddle stitch, perfect bound, hardcover, all 6 × 9" },
          ],
        },
        {
          title: "Getting started",
          rows: [
            { feature: "What you have to install", us: "Nothing, any browser", them: "Nothing on the web; iPhone and Android apps too", plain: true },
            { feature: "What it costs to start", us: "Free, no account", them: "Free to start, $\u20604.99 a month for extras", plain: true },
          ],
        },
      ],
    },
    faqHeading: "Questions about RecipePrinter and ReciScan",
    faqs: [
      {
        question: "How do I choose between them?",
        answer:
          "By what you want at the end. If it's one bound cookbook of the whole collection, ReciScan prints and ships that. If it's recipes on paper you can cook from this week, in a box or a binder, that's RecipePrinter.",
      },
      {
        question: "What does each one cost?",
        // ReciScan's $4.99 carries a word joiner so only ours is shown in the
        // visitor's currency (see localizePriceText).
        answer:
          whenStudio(`ReciScan is free to start, with a $\u20604.99 monthly subscription for covers and extras, and printed books priced by binding and page count. RecipePrinter is free to print full-page recipes, with no account. ${FREE_THEMES_PHRASE} are free themes. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}. A cookbook is separate: preview up to ${FREE_COOKBOOK_RECIPES} recipes free, then pay ${COOKBOOK_PRICE_FALLBACK} per cookbook to download it or add more recipes.`, `ReciScan is free to start, with a $\u20604.99 monthly subscription for covers and extras, and printed books priced by binding and page count. RecipePrinter is free to print full-page recipes, with no account. ${FREE_THEMES_PHRASE} are free themes. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}. RecipePrinter Studio (${STUDIO_PRICE_SENTENCE}) adds cookbooks you design and download yourself.`),
      },
      {
        question: "Can RecipePrinter send me a printed cookbook?",
        answer:
          "RecipePrinter doesn't print or mail cookbooks. It builds the finished cookbook as a print-ready file: run it on a home printer, keep the PDF, or take it to a print shop to have bound. A copy shop works from the same file if you would rather not print it yourself.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      {
        question: "What if I only want a few recipes, not a whole cookbook?",
        answer:
          "You can. There's no minimum and nothing to finish: print one card, print three, come back in a month. The cookbook is there when you want it, and not before.",
      },
    ],
    links: [
      { href: "/print-recipe-from-photo", label: "Print a recipe from a photo" },
      { href: "/preserve-family-recipes", label: "Preserve family recipes" },
      { href: "/recipe-binder", label: "Build a recipe binder" },
      { href: "/family-recipe-book", label: "How to make a family cookbook" },
      { href: "/createmycookbook-alternative", label: "CreateMyCookbook alternative" },
      { href: "/digitize-recipe-cards", label: "Digitize recipe cards" },
    ],
  },
  {
    slug: "canva-recipe-card-alternative",
    contentUpdated: "2026-10-10",
    primaryKeyword: "Canva recipe card alternative",
    // Not "recipe card maker" / "printable recipe card generator" or
    // "cookbook maker": those are /recipe-card-printer's and /cookbook-maker's,
    // and this page links to both.
    secondaryKeywords: [
      "Canva alternative for recipe cards",
      "recipe card template alternative",
      "Canva recipe template alternative",
      "make recipe cards without Canva",
    ],
    shortLabel: "Canva",
    pickerGroup: "comparison",
    intent: "Utility SEO",
    heroImage: "multi-themes",
    initialImportMode: "url",
    title: "Canva Alternative for Recipe Cards | RecipePrinter",
    description:
      "Looking for a Canva alternative for recipe cards? Paste a recipe link, upload a photo, or add the text, and RecipePrinter turns it into a printable recipe card.",
    h1: "A Canva alternative for recipe cards",
    anchor: "Canva alternative for recipe cards",
    lede:
      "Canva gives you a blank design and lets you build the recipe card yourself. RecipePrinter starts with the recipe. Paste a link, upload a photo, or add the text, and it turns the recipe into a card that's ready to review and print.",
    featureSections: [
      {
        heading: "No typing, no copying box by box",
        image: "steps",
        body:
          "In a design tool, a recipe card is a layout you fill in yourself: the title in one box, the ingredients in another, the instructions somewhere else.",
        afterBody:
          "RecipePrinter is a recipe card maker that starts with the recipe instead. Paste a website link, upload a photo of a handwritten card, or paste the text, and it becomes an editable recipe you can print.",
        links: [{ phrase: "recipe card maker", href: "/recipe-card-printer" }],
      },
      {
        heading: "Long recipes fit without fiddling",
        image: "show-photo",
        body:
          "Some recipes don't fit on one side of a 4×6 card. Instead of shrinking the type or rearranging everything by hand, RecipePrinter continues the recipe onto the back of the card.",
        afterBody:
          "Two-sided printing is on by default. Set your printer to flip on the long edge and the front and back line up.",
      },
      {
        heading: "Where Canva is the better choice",
        image: "card",
        body:
          "If you want full control over every element, Canva is the better tool. You can design from a blank canvas, move elements anywhere, use a huge template library, and make something that doesn't need to behave like a recipe.",
        afterBody:
          "RecipePrinter is narrower on purpose. It's built for recipes, so you give up some design freedom in exchange for less setup.",
      },
    ],
    comparison: {
      competitor: "Canva",
      checked: "October 2026",
      sources: [
        { href: "https://www.canva.com/pricing/", label: "its pricing page" },
        { href: "https://www.canva.com/print/", label: "its print page" },
      ],
      groups: [
        {
          title: "Getting recipes in",
          rows: [
            { feature: "From a recipe link", us: "Reads the recipe for you", them: "You add the recipe yourself" },
            { feature: "From a photo of a handwritten card", us: "Reads it into editable text", them: "You place the photo or the text in your layout" },
            { feature: "From text you paste in", us: "Formats the recipe for you", them: "Paste it into your layout" },
          ],
        },
        {
          title: "Designing",
          rows: [
            { feature: "Ready-made recipe card designs", us: "Recipe-specific themes", them: "Large template library" },
            { feature: "Free-form design with your own elements", us: false, them: "Full layout and design control" },
            { feature: "A long recipe that doesn't fit", us: "Continues on the back of the card", them: "Resize or rearrange the layout" },
          ],
        },
        {
          title: "Printing",
          rows: [
            { feature: "Printing at home", us: "Full pages free; 4×6 cards with Pro", them: true },
            { feature: "Printed and delivered to you", us: false, them: "Canva Print, where available" },
          ],
        },
        {
          title: "Cookbooks",
          rows: [
            { feature: "Cookbook with a cover, chapters, and contents", us: "Built from your recipes", them: "Create and arrange each page yourself" },
          ],
        },
      ],
    },
    faqHeading: "Questions about RecipePrinter and Canva",
    faqs: [
      {
        question: "How do I choose between them?",
        answer:
          "If you want to design every detail yourself, Canva gives you more freedom. If you already have the recipe and want a clean printable recipe card or cookbook without laying it out by hand, RecipePrinter is built for that.",
      },
      {
        question: "What does each one cost?",
        answer: whenStudio(`Canva has a free plan and paid Canva Pro plans; current pricing is on Canva's site. RecipePrinter prints full-page recipes free, with no account. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}. A cookbook is free to preview with up to ${FREE_COOKBOOK_RECIPES} recipes, then ${COOKBOOK_PRICE_FALLBACK} to download it.`, `Canva has a free plan and paid Canva Pro plans; current pricing is on Canva's site. RecipePrinter prints full-page recipes free, with no account. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}. RecipePrinter Studio (${STUDIO_PRICE_SENTENCE}) is the full cookbook designer.`),
      },
      {
        question: "Can I make a whole cookbook instead of single cards?",
        answer:
          "Yes. RecipePrinter turns your recipes into a cookbook with a cover, chapters, section pages, and a table of contents. Download the finished cookbook as a PDF to print at home or with a printing service.",
        links: [{ href: "/canva-cookbook-alternative", label: "Canva alternative for cookbooks" }],
      },
      {
        question: "Can I print several recipe cards at once?",
        answer:
          "Yes, with RecipePrinter Pro. Add the recipes you want, then print them in one job with the same card size and theme, so the stack matches.",
        links: [{ href: "/print-multiple-recipes", label: "Print multiple recipes at once" }],
      },
    ],
    links: [
      { href: "/recipe-card-printer", label: "Make printable recipe cards" },
      { href: "/print-multiple-recipes", label: "Print multiple recipes at once" },
      { href: "/canva-cookbook-alternative", label: "Canva cookbook alternative" },
      { href: "/cookbook-maker", label: "Online cookbook maker" },
      { href: "/handwritten-recipes-to-cookbook", label: "Turn handwritten recipes into a cookbook" },
      { href: "/just-the-recipe-alternative", label: "Just the Recipe alternative" },
    ],
  },
  {
    slug: "canva-cookbook-alternative",
    contentUpdated: "2026-11-18",
    primaryKeyword: "Canva cookbook alternative",
    // Its own page, not a tab on /canva-recipe-card-alternative: a cookbook
    // visitor wants "Start a cookbook" and the per-book price, a card visitor
    // wants to paste a link and print. The two pages link to each other.
    secondaryKeywords: [
      "Canva alternative for cookbooks",
      "Canva recipe book alternative",
      "make a cookbook without Canva",
      "Canva cookbook template alternative",
      "recipe book maker",
    ],
    shortLabel: "Canva cookbooks",
    pickerGroup: "comparison",
    intent: "Preservation and Gift SEO",
    startsCookbook: true,
    layout: "capture-first",
    heroImage: "cookbook-cover-wide",
    importSubmitLabel: "Start a cookbook",
    title: "Canva Cookbook Alternative | Make a Recipe Book Faster | RecipePrinter",
    description:
      "In Canva, every cookbook page is filled in by hand. RecipePrinter turns recipe links, screenshots, and handwritten cards into a finished, print-ready cookbook.",
    h1: "A Canva alternative for making a cookbook",
    anchor: "Canva cookbook alternative",
    lede:
      "In Canva, a cookbook is a template you fill in page by page. RecipePrinter starts with your recipes: add links, screenshots, or handwritten cards, and each one becomes a finished page in a book with chapters, a cover, and a table of contents.",
    featureSections: [
      {
        heading: "Automatically turn recipes into cookbook pages",
        image: "addrecipes-cookbook",
        body:
          "A Canva cookbook template gives you lovely pages, but every recipe goes in by hand: the title in one box, the ingredients in another, the steps in a third, then again for the next recipe. In RecipePrinter, you add a link, a screenshot, or a photo of the card, and the recipe lands on its own page, laid out to match the rest of the book.",
        afterBody:
          "One customer had spent 10 months on a cookbook in Canva and finished it in RecipePrinter in less than a week.",
      },
      {
        heading: "Move a recipe and the book keeps up",
        image: "organize-cookbook",
        body:
          "Move a recipe to another chapter or add a new one, and the page numbers and table of contents update on their own. Every page shares one theme, so recipes from a dozen different places still look like one book.",
      },
      {
        heading: whenStudio("Pay once for the files, then print as many copies as you like", `Make the files once, then print as many copies as you like`),
        image: "print-cookbook",
        body: whenStudio(`Canva's printed photo books are priced per copy and hold 20 to 98 inside pages. RecipePrinter is ${COOKBOOK_PRICE_FALLBACK} once per cookbook for the print-ready files, and you can reuse that PDF for as many copies as you like. You pay the printer for each copy.`, `Canva's printed photo books are priced per copy and hold 20 to 98 inside pages. With RecipePrinter Studio you download print-ready files and reuse that PDF for as many copies as you like. You pay the printer for each copy.`),
        afterBody:
          "Print at home, at a copy shop, or with Lulu or Blurb, which bind the book and ship it to you.",
        links: [{ phrase: "Lulu or Blurb", href: "/how-to-print-a-cookbook" }],
      },
      {
        heading: "Where Canva is the better choice",
        image: "spiral-and-binder",
        body:
          "If you want to design every page from scratch, with your own layouts, illustrations, and stickers, Canva gives you far more freedom. It can also print and ship a photo book for you, so there's no separate printer to choose.",
        afterBody:
          "RecipePrinter is built only for recipes. You give up some design freedom for a book that takes far less time to put together.",
      },
    ],
    comparison: {
      competitor: "Canva",
      checked: "November 2026",
      sources: [
        { href: "https://www.canva.com/templates/?query=cookbook", label: "its cookbook templates" },
        { href: "https://www.canva.com/photo-books/", label: "its photo books page" },
        { href: "https://www.canva.com/pricing/", label: "its pricing page" },
      ],
      groups: [
        {
          title: "Getting recipes in",
          rows: [
            { feature: "From a recipe link", us: "Reads the recipe for you", them: "You add the recipe yourself" },
            { feature: "From a photo of a handwritten card", us: "Reads it into editable text", them: "Place the photo, or type the recipe out" },
            { feature: "Laying out each recipe page", us: "Done for you, in your theme", them: "Fill in a template page by page" },
          ],
        },
        {
          title: "The book",
          rows: [
            { feature: "Ready-made cookbook designs", us: "Recipe themes, including seasonal ones", them: "Free cookbook templates" },
            { feature: "Free-form design with your own elements", us: false, them: "Full layout and design control" },
            { feature: "Table of contents and page numbers", us: "Update as recipes move", them: "Arranged in your design" },
          ],
        },
        {
          title: "Printing and price",
          rows: [
            { feature: "Printed and shipped to you", us: false, them: "Photo books, 20 to 98 inside pages" },
            ...(STUDIO_LIVE ? [{ feature: "Recipes per book", us: "As many as you like, same Studio price", them: "As many as fit in 20 to 98 inside pages" }] : []),
            { feature: "Print-ready PDF", us: "Included with the cookbook", them: true },
            { feature: "What you pay", us: whenStudio(`${COOKBOOK_PRICE_FALLBACK} per cookbook, plus your printer`, `Studio, ${STUDIO_MONTHLY_PRICE} a month, plus your printer`), them: "Free or Pro (US$144 a year); photo books from US$19.50 a copy" },
          ],
        },
      ],
    },
    faqHeading: "Questions about RecipePrinter and Canva cookbooks",
    faqs: [
      {
        question: "Can I make a cookbook in Canva?",
        answer:
          "Yes. Canva has free cookbook templates, and you fill in each recipe page yourself. RecipePrinter is the faster choice when you already have the recipes as links, screenshots, or handwritten cards.",
      },
      {
        question: "How do I choose between them?",
        answer:
          "Choose Canva if you want to design every page yourself, or want the printed book ordered from the same place. Choose RecipePrinter if you have a pile of recipes to get into a book and don't want to lay each one out by hand.",
      },
      {
        question: "What does each one cost?",
        answer: whenStudio(`Building and previewing a RecipePrinter cookbook is free with up to ${FREE_COOKBOOK_RECIPES} recipes, and ${COOKBOOK_PRICE_FALLBACK} once per cookbook lets you download it and add more. Canva has a free plan and Canva Pro at US$144 a year, and its printed photo books start at US$19.50 a copy. Check Canva's site for current prices.`, `RecipePrinter Studio (${STUDIO_MONTHLY_PRICE} a month) is the full cookbook designer, and you can preview your own pages before you subscribe. ${STUDIO_MONTHLY_PROMISE} Canva has a free plan and Canva Pro at US$144 a year, and its printed photo books start at US$19.50 a copy. Check Canva's site for current prices.`),
      },
      {
        question: "Does RecipePrinter print and ship the book?",
        answer:
          "RecipePrinter doesn't print or ship books. It makes the print-ready files, and you choose who prints them: at home, at a copy shop, or with Lulu or Blurb, which print, bind and ship the book to you.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      {
        question: "Do I need RecipePrinter Pro?",
        answer: whenStudio(`No. A cookbook is its own one-time purchase. Pro is for printing recipes: ${PRO_SHORT_PHRASE}.`, `Not for a cookbook: cookbooks are RecipePrinter Studio, which includes everything in Pro. Pro is for printing recipes: ${PRO_SHORT_PHRASE}.`),
      },
      {
        question: "Can I use a cover or chapter pages I made in Canva?",
        answer:
          "Yes. Download each design as an image, upload it as that page's photo in RecipePrinter, and delete the words on the page. Your design fills the whole page, with nothing printed over it, and RecipePrinter still builds the recipe pages, contents and page numbers around it.",
      },
    ],
    links: [
      ...cookbookLinks("createmycookbook-alternative", "cookbook-maker", "make-your-own-cookbook", "printable-cookbook-pdf"),
      { href: "/canva-recipe-card-alternative", label: "Canva alternative for recipe cards" },
    ],
  },
  {
    slug: "createmycookbook-alternative",
    contentUpdated: "2026-11-24",
    primaryKeyword: "CreateMyCookbook alternative",
    // Not "cookbook maker" or "family recipe book": those are other pages'
    // primaries, linked from here instead.
    secondaryKeywords: [
      "Create My Cookbook alternative",
      "alternative to CreateMyCookbook",
      "Heritage Cookbook alternative",
      "family cookbook maker",
      "cookbook from handwritten recipes",
    ],
    shortLabel: "CreateMyCookbook",
    pickerGroup: "comparison",
    intent: "Preservation and Gift SEO",
    // A competitor search wants to try the thing now, like the other
    // alternative pages.
    startsCookbook: true,
    layout: "capture-first",
    heroImage: "printed-cookbook",
    importSubmitLabel: "Start a cookbook",
    captureReassurance: whenStudio(`Try it with ${FREE_COOKBOOK_RECIPES} recipes free. ${COOKBOOK_PRICE_FALLBACK} once to download the finished book.`, `See your own recipes as cookbook pages, then design and download the book with Studio.`),
    title: "CreateMyCookbook Alternative for Family Cookbooks | RecipePrinter",
    description:
      whenStudio(`CreateMyCookbook charges for each printed copy. RecipePrinter is ${COOKBOOK_PRICE_FALLBACK} once per cookbook for a print-ready PDF you can print as often as you like, and nobody retypes a thing.`, `CreateMyCookbook charges for each printed copy. With RecipePrinter Studio you download a print-ready PDF you can print as often as you like, and nobody retypes a thing.`),
    h1: "A CreateMyCookbook alternative that does the typing for you",
    anchor: "CreateMyCookbook alternative",
    lede:
      whenStudio(`Paste a link from any recipe site, Instagram or TikTok, or snap a photo of a handwritten card, and RecipePrinter lays the recipe out on the page, ready to edit. Pick a theme and it builds the cover, chapters and contents. It's ${COOKBOOK_PRICE_FALLBACK} once per cookbook for a print-ready file you can print anywhere.`, `Paste a link from any recipe site, Instagram or TikTok, or snap a photo of a handwritten card, and RecipePrinter lays the recipe out on the page, ready to edit. Pick a theme and it builds the cover, chapters and contents. With RecipePrinter Studio you download a print-ready file you can print anywhere.`),
    featureSections: [
      {
        heading: "Recipes go in without anyone typing them",
        image: "handwritten-card",
        body:
          "Typing is the slow part of a family cookbook. With RecipePrinter, you snap a photo of a handwritten card and it reads it while you wait, at no extra cost. A recipe from a website, Instagram, TikTok or Pinterest comes straight in from its link.",
        afterBody: [
          "Check each one against the original and change anything you want before it goes in the book. Every word is editable.",
          "CreateMyCookbook's answer is WeTypeIt: its team types the recipes you photograph, usually within a few hours. The first 10 are free, then packs cost 60¢ to 79¢ a recipe.",
        ],
        links: [{ phrase: "handwritten card", href: "/handwritten-recipes-to-cookbook" }],
      },
      {
        heading: "A book that looks designed, not filled in",
        image: "bound-cookbook",
        body:
          "Pick a theme and every page follows it: the cover, a chapter opener for each section, and a contents page numbered for you. Give a recipe a full-page photo beside it, or use your own design for the cover.",
        afterBody:
          "Move a recipe or a whole chapter and the page numbers keep up. You can edit on your phone or your computer.",
      },
      {
        heading: "Print it anywhere, as often as you like",
        image: "convert-to-pdf",
        body:
          "Your download is a print-ready PDF sized for the binding you pick: a lay-flat spiral, a hardcover, or loose pages for a binder. Print a few copies at home, take it to a copy shop, or order bound copies from Lulu or Blurb.",
        afterBody:
          whenStudio("Keep editing after you buy and download a new version whenever you like, at no extra cost. Printing is paid to whoever prints it.", `Your cookbook stays saved, and you can download a new version with Studio as often as you like. Printing is paid to whoever prints it.`),
      },
    ],
    comparison: {
      competitor: "CreateMyCookbook",
      checked: "December 2026",
      sources: [
        { href: "https://www.createmycookbook.com/books/pricing", label: "its pricing page" },
        { href: "https://www.createmycookbook.com/wetypeit", label: "its WeTypeIt page" },
        { href: "https://www.createmycookbook.com/shipping_policy", label: "its shipping policy" },
      ],
      // Each row is a question a shopper is asking, and each cell answers it
      // the way they'd want it answered: yes, no, a price or a number. A
      // phrase like "Depends on format" answers nothing and still draws a tick.
      groups: [
        {
          title: "Getting recipes in",
          rows: [
            { feature: "Import from a recipe link", us: true, them: false },
            { feature: "Import from Instagram or TikTok", us: true, them: false },
            { feature: "Photo of a handwritten card", us: "Read while you wait, included", them: "Their team types it: 10 free, then 60¢ to 79¢ each" },
            { feature: "Relatives add their own recipes", us: false, them: true },
          ],
        },
        {
          title: "The book",
          rows: [
            { feature: "Cover, chapters, and contents", us: true, them: true },
            { feature: "Recipe photos", us: "Full-page, beside the recipe", them: "Photo pages priced as color" },
            { feature: "Binding", us: "Spiral, hardcover, or loose pages", them: "Softcover, spiral, hardcover, or binder" },
            { feature: "Page size", us: "8.5 × 11 or 8 × 10 in", them: "7.75 × 9.75 or 5.5 × 8.5 in" },
          ],
        },
        {
          title: "What you pay",
          rows: [
            { feature: "Price", us: whenStudio(`${COOKBOOK_PRICE_FALLBACK} once for the PDF; printing paid to your printer`, `Studio, ${STUDIO_MONTHLY_PRICE} a month, for the PDF; printing paid to your printer`), them: "From $19.95 per printed copy" },
            ...(STUDIO_LIVE ? [{ feature: "Recipes per book", us: "As many as you like, same Studio price", them: "Extra pages cost more on every copy" }] : []),
            { feature: "Shipping", us: "Set by your printer", them: "Extra, by weight" },
            { feature: "Book without the maker's logo", us: true, them: "25% extra" },
          ],
        },
        {
          title: "Printing and after",
          rows: [
            { feature: "A printed, bound book", us: "Order copies from Lulu or Blurb, or a copy shop", them: "They print and ship it" },
            { feature: "Print-ready PDF", us: whenStudio("Download it right after you buy", `Download it whenever you're ready`), them: "eCookbook for reading, $9.94" },
            { feature: "Time to a printed book", us: "Today on your own printer; Lulu or Blurb add their print time and shipping", them: "3 to 7 business days for most bindings, plus shipping" },
            { feature: whenStudio("Edit after you buy", `Edit any time`), us: true, them: true },
          ],
        },
      ],
    },
    faqHeading: "Questions about RecipePrinter and CreateMyCookbook",
    faqs: [
      {
        question: "How do I choose between them?",
        answer:
          "Choose CreateMyCookbook if you want one service to print and ship the books, or relatives to type their own recipes in. Choose RecipePrinter if your recipes are on websites, in photos, and on handwritten cards and you'd rather not type them, or you want the print-ready file to print where you like.",
      },
      {
        question: "What does each one cost?",
        answer: whenStudio(`RecipePrinter is ${COOKBOOK_PRICE_FALLBACK} once per cookbook, and you can try it with ${FREE_COOKBOOK_RECIPES} recipes before you pay. Printing is separate: paper and ink at home, or a print service's price for a bound copy. CreateMyCookbook's designer is free, and each printed copy starts at $19.95 for a softcover, $24.95 for spiral, and $39.95 for a hardcover, more with extra or color pages, plus shipping. It discounts orders of 20 or more.`, `RecipePrinter Studio is ${STUDIO_MONTHLY_PRICE} a month, and you can preview your own cookbook pages before you subscribe. ${STUDIO_MONTHLY_PROMISE} Printing is separate: paper and ink at home, or a print service's price for a bound copy. CreateMyCookbook's designer is free, and each printed copy starts at $19.95 for a softcover, $24.95 for spiral, and $39.95 for a hardcover, more with extra or color pages, plus shipping. It discounts orders of 20 or more.`),
      },
      {
        question: "Is it hard to get the book printed myself?",
        answer:
          "No. Choose where you'll print it, and RecipePrinter sizes the pages and cover for that printer. Lulu does coil-bound and hardcover books: you upload the file there, and they print, bind and ship it to you. For a simple copy, a home printer or a local copy shop works too.",
        links: [{ href: "/how-to-print-a-cookbook", label: "How to print a cookbook" }],
      },
      {
        question: "Does CreateMyCookbook give you a PDF?",
        answer:
          "It sells an eCookbook, a PDF for reading on a phone, tablet or computer, for $9.94. It's made for reading. RecipePrinter's download is a print-ready PDF, sized for the printer and binding you choose.",
      },
      {
        question: "Can I change the book after I've paid?",
        answer:
          whenStudio(
            "Yes, with both. RecipePrinter lets you keep editing the cookbook and download a new version whenever you like. CreateMyCookbook lets you edit the book and order more copies for 90 days after an order.",
            "Yes, with both. With RecipePrinter Studio you can change the book and download a new version whenever you like. CreateMyCookbook lets you edit the book and order more copies for 90 days after an order.",
          ),
      },
      {
        question: "What about Heritage Cookbook?",
        answer:
          "Heritage Cookbook is a separate company that works in a similar way: you build the book in its online designer, can invite contributors, and order printed copies. RecipePrinter is the better fit when your main job is bringing in recipes from links, photos, or handwritten cards before you build the cookbook.",
      },
      {
        question: "Can I use my own cover or chapter page designs?",
        answer:
          "Yes. If you've designed your own cover or chapter pages, save each one as an image, upload it as that page's photo, and delete the words on the page. Your design fills the whole page, with nothing printed over it.",
      },
    ],
    links: cookbookLinks("canva-cookbook-alternative", "cookbook-maker", "family-recipe-book", "handwritten-recipes-to-cookbook", "how-to-print-a-cookbook"),
  },
];

export const SEO_LANDING_PAGE_MAP = new Map(
  SEO_LANDING_PAGES.map((page) => [page.slug, page]),
);

/**
 * The words another page should use when linking here. Never render `title` as
 * link text: a title is written to win a click in a search result ("Free …"),
 * an anchor is written to tell Google and the reader what sits on the other
 * end of the link. See `SeoLandingPage.anchor`.
 */
export function anchorFor(page: SeoLandingPage): string {
  return page.anchor ?? page.h1;
}

/** The layout template a page renders with (explicit override, else by intent). */
export function layoutForPage(page: SeoLandingPage): "capture-first" | "guide-first" {
  return page.layout ?? (page.intent === "Utility SEO" ? "capture-first" : "guide-first");
}

export function seoLandingPageMetadata(page: SeoLandingPage): Metadata {
  const metadata = pageMetadata({
    title: page.title,
    description: page.description,
    path: `/${page.slug}`,
  });
  // A title that already names the site stands as written; the layout's
  // "· RecipePrinter" template would say it twice. Read off the title itself,
  // not a hand-kept slug list, which missed /christmas-recipe-book.
  if (page.title.includes(SITE_NAME)) {
    metadata.title = { absolute: page.title };
    metadata.openGraph = { ...metadata.openGraph, title: page.title };
    metadata.twitter = { ...metadata.twitter, title: page.title };
  }
  return metadata;
}

/** What a page hands its capture block (SeoCapture). */
export function seoCaptureProps(page: SeoLandingPage) {
  const initialMode = page.initialImportMode ?? "url";
  return {
    initialMode,
    // The capture shows every source, so its button label is on every tab.
    // A photo or Paprika page's label ("Read the photo", "Open a Paprika file")
    // names its own source and would be wrong under Link or Text; the Photo
    // tab says "Scan my photo" (or "Scan my PDF") whatever it is given.
    submitLabel:
      (initialMode === "url" || initialMode === "text" ? page.importSubmitLabel : undefined) ??
      "Make it printable",
    fieldLabel: page.importFieldLabel,
    placeholder: page.importPlaceholder,
    uploadTitle: page.importUploadTitle,
    primarySource: page.importPrimarySource,
  } as const;
}
