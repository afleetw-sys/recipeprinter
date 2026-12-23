import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PrinterWorkspace } from "@/components/PrinterWorkspace";
import { HomeHeadline, HomeHighlights, HomeKindHeaderTabs, HomeKindPhoneTabs, HomeKindProvider, HomeKindTabs, HomeSubhead } from "@/components/HomeKind";
import { HomeSnow, HomeSnowToggle } from "@/components/HomeSnow";
import { homeJsonLd } from "@/lib/seo";

// The homepage is a focused utility: understand what RecipePrinter does and
// start printing without scrolling past marketing. Deeper explanations and the
// FAQ live on their own pages (How it works, Features, FAQ, About), linked from
// the footer. Server-rendered, so the hero and copy ship as crawlable HTML.
export default function Home() {
  return (
    <div className="min-h-screen flex flex-col">
      {/* Structured data describing the product itself. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd()) }}
      />

      {/* Seasonal, this page only; stops by itself (lib/homeSnow.ts). */}
      <HomeSnow />

      <a
        href="#rp-main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-3 focus:left-3 focus:rounded-lg focus:border focus:border-line-strong focus:bg-card focus:px-cp-4 focus:py-cp-2"
      >
        Skip to the recipe printer
      </a>

      {/* The same bar as /print, less Print: Upgrade beside the wordmark (on
          a phone, on the right with the account, where /print's mobile bar
          has it). */}
      {/* The tab under the hero changes the whole page, not just the box
          under it: the subhead and the photo strip follow it too, and the
          header carries a small copy of the tabs once they scroll away. */}
      <HomeKindProvider>
      <SiteHeader sticky chrome="page" actions={<HomeSnowToggle />} center={<HomeKindHeaderTabs />} phoneCenter={<HomeKindPhoneTabs />} />

      <main id="rp-main" className="flex-1 px-cp-6">
        {/* One measure for every section (Amelia, 2026-12-14): the front door,
            the cookbook offer and the photo cards below all share max-w-home,
            the importer's width, so their edges line up down the page. 1000px
            was tried and read as too wide. */}
        <div className="max-w-home mx-auto flex flex-col pt-cp-6 sm:pt-cp-7">
          {/* The front door proper: one thing to read and one thing to do. It
              starts at a fixed offset below the top bar and is otherwise as
              tall as its contents. See `.rp-home-frontdoor` for why it is
              neither centred nor holding a reserved height. */}
          <div className="rp-home-frontdoor flex flex-col gap-cp-7">
          {/* Hero: what it does and why it's useful, in two sentences.
              Centred over the card rather than ranged left against it. Both
              lines are shorter than the column, so left-ranging left a lot of
              empty space to the right of each one and the block read as
              unfinished beside the full-width card underneath. */}
          <div className="rp-landing-hero w-full text-center">
            {/* What kind of project this starts, first on the page (Amelia,
                2026-12-04): it changes the headline's subhead, the panel and
                the photos below, so it is chosen before any of them is read.
                On a phone they sit in the top bar instead (Amelia,
                2026-12-16), so these hide where the bar shows its own. */}
            <div className="mb-cp-5 max-[820px]:hidden">
              <HomeKindTabs />
            </div>
            {/* No max-width of its own: the column above is the measure, so a
                headline long enough to wrap does it on the same edges the card
                below ends on. */}
            <h1 className="text-cp-hero font-extrabold tracking-[-0.04em] leading-[1.05]">
              <HomeHeadline />
            </h1>
            {/* Its own measure, narrower than the headline's: centred text is
                read by finding the start of each line, and the full 860px
                column is a long way to track back across.
                46rem: the sentence wants about 640px at 16px and 700px at the
                desktop's larger body size, and 38rem left "seconds." alone on
                a line of its own. The cap is here to keep a LONGER subhead
                readable, not to break this one. */}
            <p className="mt-cp-3 mx-auto max-w-[46rem] text-ink-soft text-cp-body-lg leading-relaxed">
              <HomeSubhead />
            </p>
          </div>

          {/* The tool itself (interactive, client). It no longer finishes
              imports started on an SEO landing page: those hand off straight to
              /print now, where the printed card is. */}
          <PrinterWorkspace />
          </div>
        </div>

        {/* Three photo cards for the tab's thing, below the tool, never above
            it: an argument for staying, not the reason a visitor came. Above
            them, the same
            space the cookbook offer has above it at every width (Amelia,
            2026-12-14): the workspace's gap-cp-6 plus the offer's mt-cp-6,
            so 24 + 24px. Change one and change the other. */}
        <div className="max-w-home mx-auto mt-cp-6 flex flex-col gap-cp-7 pt-cp-6 pb-cp-7">
          <HomeHighlights />
        </div>
      </main>
      </HomeKindProvider>

      <SiteFooter isHome />
    </div>
  );
}
