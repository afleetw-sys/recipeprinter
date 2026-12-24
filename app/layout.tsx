import type { Metadata, Viewport } from "next";
import { SaleBanner } from "@/components/SaleBanner";
import { saleInlineScript } from "@/lib/blackFriday";
import { GiftBanner } from "@/components/GiftBanner";
import { ConnectionBlockedNotice } from "@/components/ConnectionBlockedNotice";
import { giftBannerInlineScript } from "@/lib/giftBanner";
import { holidayGiftPanelInlineScript } from "@/lib/holidayGiftPanel";
import localFont from "next/font/local";
import "./globals.css";
import "./fonts/more-letters.css";
import "@/components/gift/gift-card.css";
import { NoFocusZoom } from "@/components/NoFocusZoom";
import { TranslatedPageGuard } from "@/components/TranslatedPageGuard";
import { KeyboardInsetWatcher } from "@/components/KeyboardInsetWatcher";
import { AnalyticsProvider } from "@/components/AnalyticsProvider";
import { ProWelcomeHost } from "@/components/ProWelcomeHost";
import { ProCancelReasonHost } from "@/components/ProCancelReasonHost";
import { adTagsInlineScript } from "@/lib/adTags";
import { ActionTitles } from "@/components/ActionTitles";
import {
  SITE_URL,
  SITE_NAME,
  SITE_DESCRIPTION,
} from "@/lib/seo";

// Each face below holds the basic Latin letters. The rest (ł, ř, ğ, Cyrillic,
// Greek, ⅓) are in app/fonts/more-letters.css, fetched only when a page uses
// one: it defines `--font-<name>` as those letters over the `--font-<name>-base`
// declared here. See app/fonts/README.md before adding or changing a face.
//
// Every face is served from app/fonts (each with its OFL licence),
// not fetched from Google Fonts at build time. That fetch was 14 families of
// network on every build, and one hiccup failed a Vercel deploy outright
// (2026-10-01) or quietly built with fallback faces, which the layout sweep
// then measured. The files are Fontsource's packaging of the same Google
// fonts. To add a face, copy its latin woff2 and licence from
// @fontsource/<name> (or @fontsource-variable/<name>) into app/fonts/<name>.
//
// Manrope. No longer the UI face — Karla is (see below) — but still the face
// of every printed recipe card, which `.recipe-card-set` in print.css pins
// itself to. A card's typography belongs to its template, not to the app
// around it, so the two can move independently from here on.
const manrope = localFont({
  src: "./fonts/manrope/manrope-latin-wght-normal.woff2",
  weight: "200 800",
  variable: "--font-manrope-base",
  display: "swap",
});

// Playfair Display, reserved for printed recipe titles only, giving the
// printed page a cookbook identity without touching CookPilot's sans-serif UI.
//
// preload: false on the three fonts below (Playfair + the two decorative
// scripts). They're only ever painted inside recipe-card templates and the
// template-picker samples — never in the marketing shell (header, hero,
// landing copy, footer all use Manrope). Declaring them in the root layout
// makes next/font treat them as "used" on every route and inject a
// render-blocking <link rel="preload"> for each, so the homepage and every
// SEO landing page (which carry the organic traffic and never show a card on
// first paint) were downloading three extra font files in competition with
// LCP. With preload off they still resolve via `display: swap` the instant a
// card or sample first needs them; the marketing pages just stop paying for
// them up front.
const playfair = localFont({
  src: "./fonts/playfair-display/playfair-display-latin-wght-normal.woff2",
  weight: "400 900",
  variable: "--font-playfair-base",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

const birthstone = localFont({
  src: "./fonts/birthstone/birthstone-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-birthstone",
  display: "swap",
  preload: false,
});

const gochiHand = localFont({
  src: "./fonts/gochi-hand/gochi-hand-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-gochi-hand-base",
  display: "swap",
  preload: false,
});

// The Typewriter theme's face. Card-only, so preload: false for the same
// reason as the decorative faces above.
const courierPrime = localFont({
  src: [
    { path: "./fonts/courier-prime/courier-prime-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/courier-prime/courier-prime-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-courier-prime-base",
  display: "swap",
  preload: false,
});

// The Document theme's face. Times New Roman itself is Microsoft's and can't be
// bundled, and the PDF renderer has none, so every device uses TeX Gyre Termes:
// a free Times, with the same letters and the same widths, so the preview, Print
// and the download match and look like Times. (Tinos, before 2026-11-12, only
// had the widths.)
const termes = localFont({
  src: [
    { path: "./fonts/tex-gyre-termes/tex-gyre-termes-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/tex-gyre-termes/tex-gyre-termes-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-termes-base",
  display: "swap",
  preload: false,
});

// Garden's faces: a Garamond title over a soft rounded sans.
const cormorant = localFont({
  src: "./fonts/cormorant-garamond/cormorant-garamond-latin-700-normal.woff2",
  weight: "700",
  variable: "--font-cormorant-base",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

const nunitoSans = localFont({
  src: "./fonts/nunito-sans/nunito-sans-latin-wght-normal.woff2",
  weight: "200 1000",
  variable: "--font-nunito-sans-base",
  display: "swap",
  preload: false,
});

// Christmas's title face, a swash display serif.
const berkshireSwash = localFont({
  src: "./fonts/berkshire-swash/berkshire-swash-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-berkshire-swash-base",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

// Christmas's title face since 2026-12-01 (Amelia): Grand Hotel, an upright
// connecting script. SIL Open Font License (app/fonts/grand-hotel/LICENSE.txt):
// free to embed and print commercially; never sold on its own.
const grandHotel = localFont({
  src: "./fonts/grand-hotel/grand-hotel-regular.ttf",
  weight: "400",
  variable: "--font-grand-hotel-base",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

// Poster's title face, a tall condensed display sans.
const anton = localFont({
  src: "./fonts/anton/anton-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-anton-base",
  display: "swap",
  preload: false,
});

// Diner's title face, a soft, heavy retro display serif.
const caprasimo = localFont({
  src: "./fonts/caprasimo/caprasimo-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-caprasimo-base",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

// Market's faces: a chunky, friendly display serif over DM Sans.
const dmSerifDisplay = localFont({
  src: "./fonts/dm-serif-display/dm-serif-display-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-dm-serif-display-base",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

const dmSans = localFont({
  src: "./fonts/dm-sans/dm-sans-latin-wght-normal.woff2",
  weight: "100 1000",
  variable: "--font-dm-sans-base",
  display: "swap",
  preload: false,
});

// Fall's faces: Fraunces, a soft, chunky old-style serif (its SOFT axis
// rounds the corners to sit with the woodcut art), over Figtree, a friendly
// sans that stays legible at card sizes.
const fraunces = localFont({
  src: "./fonts/fraunces/fraunces-latin-soft-normal.woff2",
  weight: "100 900",
  variable: "--font-fraunces-base",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

const figtree = localFont({
  src: "./fonts/figtree/figtree-latin-wght-normal.woff2",
  weight: "300 900",
  variable: "--font-figtree-base",
  display: "swap",
  preload: false,
});

// Halloween's faces: Creepster, a dripping horror-poster display face, over
// Lora, a book serif with a tall x-height for small type.
const creepster = localFont({
  src: "./fonts/creepster/creepster-latin-400-normal.woff2",
  weight: "400",
  variable: "--font-creepster-base",
  display: "swap",
  preload: false,
});

const lora = localFont({
  src: "./fonts/lora/lora-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-lora-base",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

// Winter's faces: Shantell Sans, a hand-drawn marker face, for titles (it
// matches the artist's sketched snowman), and Nunito's rounded sans for the
// body. Card-only, so preload: false.
const shantellSans = localFont({
  src: "./fonts/shantell-sans/shantell-sans-latin-wght-normal.woff2",
  weight: "300 800",
  variable: "--font-shantell-sans-base",
  display: "swap",
  preload: false,
});

const nunito = localFont({
  src: "./fonts/nunito/nunito-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-nunito-base",
  display: "swap",
  preload: false,
});

// Quilt's face, title and body: Jost, a Futura-style geometric sans, for the
// tiles' mid-century look.
const jost = localFont({
  src: "./fonts/jost/jost-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-jost-base",
  display: "swap",
  preload: false,
});

// Karla, the UI typeface. A grotesque with enough warmth and enough of its own
// character to sit beside the clay/cornflower palette without reading as a
// default system font.
const karla = localFont({
  src: "./fonts/karla/karla-latin-wght-normal.woff2",
  weight: "200 800",
  variable: "--font-karla-base",
  display: "swap",
});

// resizes-content: on-screen keyboards shrink the layout viewport instead of
// overlaying it, so our `position: fixed; bottom: 0` bars land above the
// keyboard rather than getting hidden behind it. Supported in Chrome and
// Safari 17.4+; the VisualViewportInset watcher in the body covers the rest.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    // Homepage uses the full default; inner pages get "<page> · RecipePrinter".
    default: "Free Recipe Printer for Online Recipes",
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "food",
  // Safari turns any email it sees into a mailto link, the signed-in email at
  // the top of the account menu included. Amelia, 2026-12-03: it shouldn't be
  // a link. Our real mailto links are written out, so they're unaffected.
  formatDetection: { email: false },
  alternates: {
    canonical: "/",
  },
  // ?v= is not decoration. These are fixed, unhashed paths, and a favicon is
  // the single most aggressively cached asset a browser holds — it survives
  // ordinary reloads and often a hard refresh too. Without a version marker a
  // logo change reaches nobody who has already visited: they keep the old mark
  // in the tab indefinitely. Bump this whenever the mark itself changes.
  icons: {
    icon: [
      { url: "/favicon-16x16.png?v=5", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png?v=5", sizes: "32x32", type: "image/png" },
      { url: "/icon.png?v=5", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png?v=5", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: "Free Recipe Printer for Online Recipes",
    description: SITE_DESCRIPTION,
    url: "/",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Free Recipe Printer for Online Recipes",
    description: SITE_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  // Pinterest claims a website by fetching its root URL and looking for this
  // tag in the <head>. It lives in the root layout, so it ships on every route
  // rather than only the homepage: Pinterest re-checks the claim periodically,
  // and a tag that exists on just one page is one refactor away from silently
  // unclaiming the domain. The value is a public verification token, not a
  // secret; it identifies the Pinterest account allowed to claim the domain.
  // Claiming is what puts our logo on every Pin that links back here and turns
  // on Pin analytics, which matters because the social landing pages target
  // people arriving from Pinterest in the first place.
  verification: {
    other: {
      "p:domain_verify": "33f6eb038e85de3d538515850ef09569",
    },
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Empty once the sale is over, like the bar itself.
  const saleScript = saleInlineScript();
  const holidayGiftScript = holidayGiftPanelInlineScript();
  return (
    <html
      lang="en"
      // The sale script (below) marks <html> before React hydrates it.
      suppressHydrationWarning
      className={`${manrope.variable} ${playfair.variable} ${birthstone.variable} ${gochiHand.variable} ${courierPrime.variable} ${termes.variable} ${cormorant.variable} ${nunitoSans.variable} ${jost.variable} ${anton.variable} ${berkshireSwash.variable} ${grandHotel.variable} ${caprasimo.variable} ${dmSerifDisplay.variable} ${dmSans.variable} ${fraunces.variable} ${figtree.variable} ${creepster.variable} ${lora.variable} ${shantellSans.variable} ${nunito.variable} ${karla.variable}`}
    >
      <head>
        {/* The ad tags (Google Ads, Reddit Ads), in the HTML so the platforms
            can find them; their privacy checks run inside before they load
            anything (lib/adTags.ts). */}
        <script id="google-tag" dangerouslySetInnerHTML={{ __html: adTagsInlineScript() }} />
        {/* The sale (lib/blackFriday.ts): marks <html> before paint, so the
            banner and "Claim offer" never flash in or out. */}
        {saleScript && <script id="rp-sale" dangerouslySetInnerHTML={{ __html: saleScript }} />}
        {/* The gift strip (lib/giftBanner.ts): the same, so it never flashes. */}
        <script id="rp-gift-banner" dangerouslySetInnerHTML={{ __html: giftBannerInlineScript() }} />
        {/* The homepage's Christmas cookbook panel (lib/holidayGiftPanel.ts), the same way. */}
        {holidayGiftScript && <script id="rp-holiday-gift" dangerouslySetInnerHTML={{ __html: holidayGiftScript }} />}
      </head>
      <body>
        {/* The sale bar (lib/blackFriday.ts), on every page until dismissed; gone from the HTML once the sale ends. */}
        <SaleBanner />
        {/* The gift strip, for returning visitors until Christmas. */}
        <GiftBanner />
        <TranslatedPageGuard />
        <KeyboardInsetWatcher />
        <NoFocusZoom />
        <AnalyticsProvider />
        <ProWelcomeHost />
        <ProCancelReasonHost />
        <ActionTitles />
        {children}
        <ConnectionBlockedNotice />
      </body>
    </html>
  );
}
