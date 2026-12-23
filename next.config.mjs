import { createHash } from "node:crypto";
import { appEnvironmentFrom, assertEnvironment } from "./lib/environmentGuard.mjs";

// Which environment this build is (development, staging or production), from VERCEL_ENV, and the
// check that its backend belongs to it. A preview pointed at production data, or production holding
// a sandbox key, fails here: on every Vercel build and every `next dev` start. No switch turns it
// off. See lib/environmentGuard.mjs and docs/environments.md.
const appEnvironment = appEnvironmentFrom(process.env.VERCEL_ENV);
assertEnvironment(appEnvironment, process.env, (value) =>
  createHash("sha256").update(value).digest("hex").slice(0, 16),
);



// Remote recipe photos deliberately bypass next/image (raw <img>, since the
// optimizer can't run against unpredictable third-party hosts) — don't add a
// wildcard remotePatterns here, it'd turn the Image Optimization endpoint
// into an open proxy for any HTTPS URL the moment something does use <Image>.
// Firebase Auth's sign-in helper pages (`/__/auth/handler`, `/__/auth/iframe`),
// served from OUR origin.
//
// Firebase's default is to serve them from `<project>.firebaseapp.com`, which is a
// different site from ours. Safari 16.1+, Firefox 109+ and Chrome 115+ block the
// third-party storage that redirect sign-in reads its result back through, so for
// an app hosted outside Firebase Hosting a redirect sign-in returns the visitor
// signed out with no error. Serving these pages under our own domain makes that
// storage first-party. Firebase's own guidance for this setup (a reverse proxy
// that forwards transparently, not a redirect):
// https://firebase.google.com/docs/auth/web/redirect-best-practices
//
// This does nothing until `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` is set to the host
// people sign in on (www.recipeprinter.com) AND that host's
// `https://www.recipeprinter.com/__/auth/handler` is added as an authorized
// redirect URI for the Google and Apple sign-in providers, in that order.
const firebaseProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const firebaseAuthProxy = firebaseProjectId
  ? [
      {
        source: "/__/auth/:path*",
        destination: `https://${firebaseProjectId}.firebaseapp.com/__/auth/:path*`,
      },
    ]
  : [];

// Short links for social profile bios (e.g. recipeprinter.com/ig, or
// /cookbook-maker/tt and /gift-for-someone-who-loves-to-cook/tt for a page). A bio shows
// the URL, and a UTM string reads as spam there. Temporary (307), not
// permanent, so a destination can change without browsers having cached the
// old one. lib/attribution.ts reads the UTMs on the page they land on.
const SOCIAL_BIO_SOURCES = [
  { path: "ig", utmSource: "instagram" },
  { path: "tt", utmSource: "tiktok" },
  { path: "fb", utmSource: "facebook" },
  { path: "rd", utmSource: "reddit" },
];
const socialBioRedirects = SOCIAL_BIO_SOURCES.flatMap(({ path, utmSource }) => {
  const utm = (content) =>
    `utm_source=${utmSource}&utm_medium=organic_social&utm_campaign=bio&utm_content=${content}`;
  return [
    { source: `/${path}`, destination: `/?${utm("recipeprinter")}`, permanent: false },
    {
      source: `/cookbook-maker/${path}`,
      destination: `/cookbook-maker?${utm("cookbook")}`,
      permanent: false,
    },
    // The gift page you read about, not /gift where it's bought (2026-12-04).
    {
      source: `/gift-for-someone-who-loves-to-cook/${path}`,
      destination: `/gift-for-someone-who-loves-to-cook?${utm("gift")}`,
      permanent: false,
    },
  ];
});

const nextConfig = {
  // The browser's copy of the environment, read by lib/appEnvironment.ts.
  // NEXT_PUBLIC_BUILD_STAMP names this build, so layouts measured by one build
  // are never reused by another (lib/persistedFaces.ts).
  env: {
    NEXT_PUBLIC_APP_ENV: appEnvironment,
    NEXT_PUBLIC_BUILD_STAMP: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`,
  },

  // Allows an isolated build dir (e.g. when a second dev server is running
  // against this checkout) via NEXT_DIST_DIR. Defaults to .next, so prod and
  // normal local dev are unaffected.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),

  // PostHog's ingest endpoints proxied under our own origin. Requests to
  // *.posthog.com are on every ad blocker's list, which would silently drop a
  // slice of real traffic — and skew it, since the people running blockers
  // aren't a random sample. Paired with `api_host: "/ingest"` in lib/analytics.
  async rewrites() {
    return [
      ...firebaseAuthProxy,
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  // Retired SEO pages. A landing page that gets folded into a stronger one
  // keeps its URL working and passes its ranking on, rather than 404ing and
  // dropping whatever it had earned. Permanent, because these are not coming
  // back: the page was removed from SEO_LANDING_PAGES, so the route and the
  // sitemap entry are already gone.
  async redirects() {
    return [
      {
        // "Print recipe from a URL" and "print recipe from a website" are the
        // same job, and two pages split the signal for it. The website page
        // had the depth, so it absorbed the URL phrasing and this one folded
        // into it.
        source: "/print-recipe-from-url",
        destination: "/print-recipe-from-website",
        permanent: true,
      },
      {
        // Same page, renamed to the phrase it was already ranking for —
        // "recipe card printer" is what people search, and the old slug
        // ("printable recipe card generator") never appeared anywhere on
        // the page except in the URL itself once the title changed to match.
        source: "/printable-recipe-card-generator",
        destination: "/recipe-card-printer",
        permanent: true,
      },
      {
        // Two gift pages split the same searches ("personalized recipe book",
        // "personalized cookbook gift"), and Google ranked this one about ten
        // places lower on them. Its timing advice and keywords moved to the
        // gift ideas page (2026-12-19).
        source: "/homemade-cookbook-gift",
        destination: "/recipe-book-gift",
        permanent: true,
      },
      ...socialBioRedirects,
    ];
  },

  // Resized images are kept for 31 days rather than Next's 60 seconds. At 60s
  // most landing-page visits and crawls missed the cache and paid for a fresh
  // resize, which is slower to show and billed by Vercel.
  images: {
    minimumCacheTTL: 60 * 60 * 24 * 31,
    // Browser tests only (playwright.config.ts sets it): serve the files as
    // they are. Next 14's own resizer under `next start` hangs every later
    // request for an image once one browser dropped it mid-resize, so the
    // page never finishes loading and the test times out (PR 545, 2026-12-14).
    // Vercel resizes production images itself, so customers never hit it.
    ...(process.env.E2E_UNOPTIMIZED_IMAGES === "1" ? { unoptimized: true } : {}),
  },

  // Two headers that change nothing a browser already does with a correctly
  // typed response (roadmap S7, Wave 1): no MIME sniffing, and the browser's
  // own default referrer rule pinned rather than left to each browser.
  // `frame-ancestors` waits: PostHog's heatmap view frames the site.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      // A browser keeps the logo, theme art and other site images for a day. Files in public/
      // are otherwise rechecked on every page load, and each recheck is a metered request. Only a
      // day, because art is sometimes replaced under the same name: rename a file whose old copy
      // must not be seen again (theme art that moved, say).
      {
        source: "/images/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
      // Staging and every preview stay out of search results, whatever robots.txt a crawler saw.
      ...(appEnvironment === "production"
        ? []
        : [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }]),
    ];
  },

  // PostHog's API is trailing-slash sensitive; Next's default redirect breaks it.
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
