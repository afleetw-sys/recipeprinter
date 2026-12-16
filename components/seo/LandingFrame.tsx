import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { HeaderActionsFit } from "@/components/HeaderActionsFit";
import { HeroSplitRow } from "@/components/seo/HeroSplitRow";
import { ICON_SIZE, PrintIcon } from "@/components/icons";

// ─────────────────────────────────────────────────────────────────────────
// The shared shell behind every page that isn't the printer itself: the SEO
// landing pages under /[slug], and the overview pages (/features,
// /how-it-works) that explain the product rather than target one search.
//
// It used to live inside app/[slug]/page.tsx, which meant the overview pages
// had no way to reach it and rendered through PageShell instead: a 720px
// article column with no hero, no section ladder, and its own card styling.
// Two pages on the same site that plainly weren't. Everything visual now
// comes from here, so "looks like the rest of the site" is the default rather
// than something each page re-derives.
// ─────────────────────────────────────────────────────────────────────────

/** Anchor for the in-page capture block on pages that carry one. */
export const CAPTURE_HREF = "#rp-capture";

export function LandingCta({
  label = "Start printing recipes",
  href = CAPTURE_HREF,
  variant = "primary",
  compact = false,
}: {
  label?: string;
  /** Defaults to this page's capture block. Overview pages have no capture
      block of their own, so they send the reader to the printer instead. */
  href?: string;
  variant?: "primary" | "secondary";
  /** Sizes this down to `.btn-header`, `SiteHeader`'s own control size, so the
      header CTA matches the Save/account controls beside it — and the Print
      button on /print — instead of standing a size taller than everything
      else in the bar. */
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      /* In the header it leaves the bar entirely when it doesn't fit
         (HeaderActionsFit) rather than shrinking to a bare icon. */
      className={`btn ${variant === "primary" ? "btn-primary" : "btn-secondary"}${
        compact ? " btn-header" : ""
      }`}
    >
      <PrintIcon size={ICON_SIZE.md} />
      {label}
    </Link>
  );
}

/**
 * Section headings sat at `cp-h2-lg`, the same size and weight FeatureRows
 * gives each row's own heading, so "What it does" and "Keep the recipe, leave
 * the web page behind" were indistinguishable and the reader had no way to
 * tell a section from a row inside one. There was also nothing between the
 * page h1 at `hero-lg` and both of them.
 *
 * `hero-sm` fills that gap and puts a real step between the section and its
 * contents. It was labelled the article-page h1 size, which no page uses any
 * more now that the overview pages open on LandingHero.
 */
export function SectionHeading({ children, compactOnPhone = false }: { children: ReactNode; compactOnPhone?: boolean }) {
  // `compactOnPhone`: a reference page (FAQ, Pricing) on a phone, where a
  // two-line heading at hero size is most of the screen (2026-11-30).
  return (
    <h2
      className={`${compactOnPhone ? "text-cp-page-title max-sm:leading-[1.2]" : "text-cp-hero-sm"} font-extrabold tracking-[-0.03em]`}
    >
      {children}
    </h2>
  );
}

/**
 * A titled section on the ladder. Takes the id so the heading is what
 * `aria-labelledby` points at, which is the pattern the landing template
 * already used by hand at every call site.
 */
export function LandingSection({
  id,
  heading,
  lede,
  children,
  compactOnPhone = false,
}: {
  id: string;
  heading: ReactNode;
  lede?: string;
  children: ReactNode;
  /** See `SectionHeading`. */
  compactOnPhone?: boolean;
}) {
  return (
    <section aria-labelledby={id}>
      <div id={id}>
        <SectionHeading compactOnPhone={compactOnPhone}>{heading}</SectionHeading>
      </div>
      {lede && (
        <p className="mt-cp-2 text-ink-soft text-cp-body leading-relaxed">{lede}</p>
      )}
      <div className="mt-cp-6">{children}</div>
    </section>
  );
}

/**
 * The two-column opener: words on the left, the product photo on the right.
 * `actions` is whatever belongs under the lede, a capture block on a utility
 * page, buttons on a page that explains before it asks.
 */
export function LandingHero({
  h1,
  lede,
  ledeAfter,
  belowLede,
  actions,
  banner,
  note,
  aside,
  above,
  align = "split",
  asideAlign = "center",
  asideWidth = "even",
  verticalPadding = "default",
  compactOnPhone = false,
  panel = false,
}: {
  h1: string;
  lede: ReactNode;
  /** A second, shorter paragraph under `lede`, set the same. */
  ledeAfter?: ReactNode;
  /** A block of its own under the lede, before `actions`. */
  belowLede?: ReactNode;
  actions?: ReactNode;
  /** A one-line notice above the hero, under the breadcrumb, at the full
      content width (a promo banner). Inline, not pinned: it scrolls away
      with the page. */
  banner?: ReactNode;
  note?: string;
  /** The product photo. Optional: an overview page that opens on words alone
      is a legitimate hero, and forcing a picture into it only pushes the page
      down. */
  aside?: ReactNode;
  /** Breadcrumb, or anything else that sits above the heading. */
  above?: ReactNode;
  /**
   * `split` sets the words against the photo, two columns. It reads as a pitch
   * with its proof beside it, which is what a page answering one search is.
   *
   * `centered` runs the words down the middle and the photo full width beneath.
   * An overview page is not arguing a single claim, so pinning its heading to
   * the left of a photo gives the photo a rebuttal it was never making. The
   * image still opens the page; it just stops being the other half of an
   * argument.
   */
  align?: "split" | "centered";
  /** Cross-axis alignment of the two `split` columns. `center` (the default,
      unchanged everywhere else) balances a short text column against a
      taller photo with plain CSS — fine as long as nothing after the first
      paint changes that text column's height.
      `center-once` is for the page where something does: a capture block
      whose `actions` column changes height on its own (an import-mode
      switch, a validation error). Plain `center` would re-litigate the
      photo's position every time that height changed, because a Grid row's
      center is `max(left, aside)`, recomputed on every reflow — see
      `HeroSplitRow`, which this renders through instead. It measures the
      columns once after mount and freezes the result, so the photo still
      reads centered at rest but stops moving for reasons that have nothing
      to do with it. No effect on `centered`/solo layouts, which never had a
      second column to align against. */
  asideAlign?: "center" | "center-once" | "start";
  /** Column ratio of the two `split` columns. `even` (the default,
      unchanged everywhere else) is a plain 50/50 grid. `narrow` gives the
      text/actions column a little more of the row so the full import switch
      stays comfortable, without reducing its photo to a thumbnail. */
  asideWidth?: "even" | "narrow" | "small-aside";
  /** Adds extra breathing room above unusually compact heroes. */
  verticalPadding?: "default" | "roomy";
  /** A reference page (FAQ, Pricing): on a phone, a smaller h1 and lede and
      less room above, so the content starts on the first screen
      (2026-11-30). From 640px up it is the usual hero. */
  compactOnPhone?: boolean;
  /** The words, button and price in one quiet panel, no photo: a page that
      answers a how-to and only needs to offer the start (Amelia,
      2026-12-16). The heading steps down to fit the panel. */
  panel?: boolean;
}) {
  if (panel) {
    return (
      <div className="flex flex-col gap-cp-6">
        {above}
        {banner}
        <div className="pt-cp-4 lg:pt-cp-6">
          <section
            className="rounded-2xl bg-[var(--cp-surface-muted)] p-cp-5 sm:p-cp-6"
            aria-labelledby="landing-heading"
          >
            <h1 id="landing-heading" className="text-cp-h2-lg font-bold leading-[1.2] tracking-[-0.02em]">
              {h1}
            </h1>
            <p className="mt-cp-3 max-w-[48rem] text-cp-body-lg leading-relaxed text-ink">{lede}</p>
            {ledeAfter && (
              <p className="mt-cp-3 max-w-[48rem] text-cp-body-lg leading-relaxed text-ink">{ledeAfter}</p>
            )}
            {belowLede}
            {actions && <div className="mt-cp-5">{actions}</div>}
            {note && <p className="mt-cp-3 text-cp-small leading-relaxed text-ink-soft">{note}</p>}
          </section>
        </div>
      </div>
    );
  }
  const centered = align === "centered";
  // Top only. The bottom used to carry the same padding, stacked on top of
  // the page's own gap between sections (see LandingFrame), so the hero had
  // noticeably more air below it than any other section break did. No
  // bottom padding here means that gap alone sets the space below the hero,
  // same as everywhere else on the ladder — the extra room stays only where
  // it opens the page, above the hero.
  const heroPadding =
    verticalPadding === "roomy"
      ? "pt-cp-7 lg:pt-[88px]"
      : compactOnPhone
        ? "pt-cp-4 sm:pt-cp-6 lg:pt-[64px]"
        : "pt-cp-6 lg:pt-[64px]";
  // Without a photo there is no second column to balance, so the grid would
  // hold the words to half the page and leave the other half empty. A single
  // column instead, with the measure capped: an h1 running the full 1240 is a
  // banner, not a heading.
  const soloColumn = !centered && !aside;
  const copy = (
    <div
      className={
        centered
          ? "flex flex-col items-center text-center"
          : soloColumn
            ? "max-w-[46rem]"
            : undefined
      }
    >
      <h1
        id="landing-heading"
        // Centred, the heading had the full 1240 to run into and set as a
        // banner across the page. Capped, it breaks into a block the eye
        // takes in at once, which is the only reason to centre it.
        className={`${compactOnPhone ? "text-cp-landing-title" : "text-cp-hero-lg"} font-extrabold leading-[1.04] tracking-[-0.04em]${
          centered ? " max-w-[18ch]" : ""
        }`}
      >
        {h1}
      </h1>
      <p
        className={`${compactOnPhone ? "mt-cp-3 text-cp-body sm:mt-cp-4 sm:text-cp-body-lg" : "mt-cp-4 text-cp-body-lg"} max-w-[40rem] leading-relaxed text-ink-soft${
          centered ? " mx-auto" : ""
        }`}
      >
        {lede}
      </p>
      {ledeAfter && (
        <p
          className={`mt-cp-3 max-w-[40rem] text-cp-body-lg leading-relaxed text-ink-soft${
            centered ? " mx-auto" : ""
          }`}
        >
          {ledeAfter}
        </p>
      )}
      {belowLede}
      {/* Full width when centred, so an import box in it can be as wide as
          its own cap says (the features page's matches the homepage's); a
          button in it is still centred by the column's text-center. */}
      {actions && <div className={centered ? "mt-cp-5 w-full" : "mt-cp-5"}>{actions}</div>}
      {note && (
        <p
          className={`mt-cp-5 text-cp-small leading-relaxed text-ink-soft ${
            centered ? "max-w-[46rem]" : "max-w-[40rem]"
          }`}
        >
          {note}
        </p>
      )}
    </div>
  );
  const splitGridClassName = `grid gap-cp-7 ${
    asideWidth === "narrow"
      ? "lg:grid-cols-[11fr_9fr]"
      : asideWidth === "small-aside"
        ? "lg:grid-cols-[2fr_1fr]"
        : "lg:grid-cols-2"
  } lg:gap-[64px]`;
  return (
    <div className="flex flex-col gap-cp-6">
      {above}
      {banner}
      <section
        className={
          centered
            ? `flex flex-col gap-cp-7 ${heroPadding}`
            : soloColumn
              ? heroPadding
              : asideAlign === "center-once"
                ? heroPadding
                : `${splitGridClassName} ${asideAlign === "start" ? "items-start" : "items-center"} ${heroPadding}`
        }
        aria-labelledby="landing-heading"
      >
        {!centered && !soloColumn && asideAlign === "center-once" ? (
          <HeroSplitRow
            gridClassName={`${splitGridClassName} items-start`}
            left={copy}
            aside={aside}
          />
        ) : (
          <>
            {copy}
            {/* Split gives the photo half the row, which caps it on its own.
                Centred it has the full content width to grow into, and at
                860 the opening ran past the fold on a laptop and pushed the
                first section off the screen entirely. The image still opens
                the page; it just stops being the only thing on it. */}
            {aside &&
              (centered ? <div className="mx-auto w-full max-w-[640px]">{aside}</div> : aside)}
          </>
        )}
      </section>
    </div>
  );
}

/**
 * Page chrome plus the section ladder.
 *
 * The vertical rhythm is a three-step ladder, and each rung has to clear the
 * one below it or the grouping stops being readable: 32px between a feature
 * row's copy and its own image, 56px between one feature row and the next
 * (see FeatureRows), and 112px here between whole sections. At the old 72px a
 * section break was only 16px more than a row break, so "new section" and
 * "next row in this section" looked nearly alike. Mobile steps the whole
 * ladder down to 20 / 40 / 84. The hero gets its own, larger padding on top
 * only (see `verticalPadding` on `LandingHero`) — it opens the page, so the
 * space above it earns more air than a section break lower down does. Below
 * the hero, this same gap is the only space there is, same as everywhere
 * else on the ladder.
 */
export function LandingFrame({
  headerActions,
  hideUpgrade = false,
  children,
}: {
  headerActions?: ReactNode;
  /** Drop the header's "Upgrade to Pro". A cookbook page sells a cookbook,
      which never needs Pro, so the offer is only a distraction there. */
  hideUpgrade?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col">
      {/* Sticky, so the CTA in it survives the scroll.
          These pages are long, and the CTA was in the header already — it just
          left with the header in the first screenful, so the rest of the page
          had no way to act on what it had just argued. It points at the
          capture block on this page (`CAPTURE_HREF`) rather than at /, which
          matters because each landing page configures its own field label,
          placeholder and submit wording; sending someone to the home page
          would throw all of that away and land them somewhere they did not
          ask for. */}
      {/* On a phone the CTA steps out of the bar when it would run into the
          logo and the label beside it; the page's own capture block is
          still right there. See HeaderActionsFit. */}
      <SiteHeader
        actions={headerActions ? <HeaderActionsFit>{headerActions}</HeaderActionsFit> : undefined}
        sticky
        chrome="page"
        lead={hideUpgrade ? null : undefined}
      />
      <main className="flex-1 px-cp-6 sm:px-cp-7 lg:px-[40px]">
        <div className="max-w-content mx-auto flex flex-col gap-[84px] lg:gap-[112px] pt-cp-5 pb-[80px]">
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
