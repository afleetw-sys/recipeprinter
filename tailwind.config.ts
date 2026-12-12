import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import layouts from "./lib/breakpoints.json";

// RecipePrinter mirrors CookPilot's real design system so the two read as siblings.
// Source of truth: the :root tokens in app/globals.css.
//
// These colours used to be literal hex, duplicating the tokens rather than
// reading them, so `bg-card` and `var(--cp-card)` were two independent copies
// of white and a palette change had to be made in two places to stick. Every
// colour below now resolves through its token.
//
// `token()` exists so Tailwind's slash-opacity syntax keeps working: with a
// bare `var(--x)` string, `bg-ink/30` silently drops the /30. Tailwind hands
// the function the requested alpha, and color-mix applies it to whatever the
// variable currently resolves to — including tokens like --cp-line that
// already carry alpha of their own, which multiply correctly.
//
// The cast is Tailwind's own type gap, not a workaround for a hack: the
// function-per-colour form is documented and supported at runtime, but
// `Config["theme"]["colors"]` types every leaf as `string`.
const token = (name: string) =>
  (({ opacityValue }: { opacityValue?: string }) =>
    opacityValue === undefined
      ? `var(${name})`
      : `color-mix(in srgb, var(${name}) calc(${opacityValue} * 100%), transparent)`) as unknown as string;

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Brand + neutrals, each reading its token (see :root in globals.css).
        ink: {
          DEFAULT: token("--cp-ink"),
          soft: token("--cp-ink-soft"),
        },
        brand: {
          // The cool accent: borders, fills, rings, accent bars. For
          // accent-coloured *text* prefer `brand.ink`, the darkened sibling.
          DEFAULT: token("--cp-accent"),
          // Was --cp-accent-ink, which no longer exists: the darkened siblings
          // were removed when the palette went back to its five values, and
          // this reference outlived them. An undefined var() fails silently —
          // the colour is simply not applied and the element inherits — so
          // `text-brand-ink` had quietly stopped doing anything at eight call
          // sites. Cornflower is the right answer anyway: every one of them is
          // accent text on plain paper, which is exactly where it belongs.
          ink: token("--cp-accent"),
          // Two tints of the accent, mixed against the card so they follow the
          // theme's paper as well as its accent. Were #eef9f8 / #d6f0ee.
          50: "color-mix(in srgb, var(--cp-accent) 8%, var(--cp-card))",
          100: "color-mix(in srgb, var(--cp-accent) 18%, var(--cp-card))",
        },
        page: token("--cp-page"),
        card: token("--cp-card"),
        // The workspace frame: top bar, page rail, settings panel.
        chrome: token("--cp-chrome-ground"),
        error: token("--cp-error"),
        // Hairline borders (--cp-line / --cp-line-strong)
        line: token("--cp-line"),
        "line-strong": token("--cp-line-strong"),
      },
      fontFamily: {
        // Karla, the UI face. Printed cards deliberately do NOT follow it —
        // `.recipe-card-set` in print.css pins itself to Manrope.
        sans: ["var(--font-karla)", "system-ui", "sans-serif"],
        // Reserved for printed recipe titles (cookbook identity).
        serif: ["var(--font-playfair)", "Georgia", "serif"],
      },
      fontSize: {
        // One shared type scale (see --cp-fs-* in globals.css :root) so
        // titles, buttons, and body copy stay consistent across the site
        // instead of every component picking its own nearby rem value.
        "cp-label": "var(--cp-fs-label)",
        "cp-caption": "var(--cp-fs-caption)",
        "cp-small": "var(--cp-fs-small)",
        "cp-body": "var(--cp-fs-body)",
        "cp-body-lg": "var(--cp-fs-body-lg)",
        "cp-prose": "var(--cp-fs-prose)",
        "cp-h2": "var(--cp-fs-h2)",
        "cp-dialog-title": "var(--cp-fs-dialog-title)",
        "cp-offer-title": "var(--cp-fs-offer-title)",
        "cp-h2-lg": "var(--cp-fs-h2-lg)",
        "cp-section-sm": "var(--cp-fs-section-sm)",
        "cp-panel-title": "var(--cp-fs-panel-title)",
        "cp-hero-sm": "var(--cp-fs-hero-sm)",
        "cp-hero": "var(--cp-fs-hero)",
        "cp-hero-lg": "var(--cp-fs-hero-lg)",
        "cp-page-title": "var(--cp-fs-page-title)",
        "cp-landing-title": "var(--cp-fs-landing-title)",
      },
      borderRadius: {
        // Radius scale (sm 8 / md 12 / lg 16 / xl 20 / 2xl 24, controls 10),
        // read from --cp-radius-* so the family moves together rather than one
        // rule at a time. `full` stays literal: a pill is a pill.
        none: "0",
        sm: "var(--cp-radius-sm)",
        DEFAULT: "var(--cp-radius-control)",
        md: "var(--cp-radius-md)",
        lg: "var(--cp-radius-lg)",
        xl: "var(--cp-radius-xl)",
        "2xl": "var(--cp-radius-2xl)",
        full: "9999px",
      },
      spacing: {
        // CookPilot's 4px scale (4 / 8 / 12 / 16 / 20 / 24 / 32), read from
        // --cp-space-* (globals.css :root) so CSS and utilities share it.
        "cp-1": "var(--cp-space-1)",
        "cp-2": "var(--cp-space-2)",
        "cp-3": "var(--cp-space-3)",
        "cp-4": "var(--cp-space-4)",
        "cp-5": "var(--cp-space-5)",
        "cp-6": "var(--cp-space-6)",
        "cp-7": "var(--cp-space-7)",
      },
      maxWidth: {
        panel: "560px",
        // The home page's one column. Everything on the front door shares it —
        // hero, importer, gallery — so they line up on both edges instead of
        // each finding its own width. Sized by the widest thing in it: the
        // library pickers laying recipes out three across.
        home: "860px",
        recipe: "720px",
        content: "1240px",
      },
      boxShadow: {
        // Exposes the --cp-shadow-* elevation scale (globals.css :root) as
        // utilities so JSX reaches for shadow-cp-* instead of Tailwind's default
        // shadow-sm, whose thinner/cooler tint reads as a different depth system.
        "cp-xs": "var(--cp-shadow-xs)",
        "cp-sm": "var(--cp-shadow-sm)",
        "cp-md": "var(--cp-shadow-md)",
        "cp-lg": "var(--cp-shadow-lg)",
        "cp-xl": "var(--cp-shadow-xl)",
        "cp-sheet": "var(--cp-shadow-sheet)",
        "cp-selected": "var(--cp-selected-ring)",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 220ms ease",
      },
    },
  },
  plugins: [
    // The app's layouts (lib/breakpoints.ts), as variants: `compact:` is the
    // phone layout, `expanded:` the desktop one, `touch:` any touch screen.
    // Use them for anything that follows the layout, such as a dialog that
    // becomes a sheet; `sm:` and `lg:` stay for content that reflows with the
    // width. Variants, not `screens`: a screen written as a raw query makes
    // Tailwind drop every `max-*` and `min-*` variant in the app.
    // Screen only, on every part of each query: app layout never reaches a
    // printed page (a phone printing still reports a coarse pointer).
    plugin(({ addVariant }) => {
      const screen = (query: string) => `@media ${query.split(", ").map((part) => `screen and ${part}`).join(", ")}`;
      addVariant("compact", screen(layouts.compact));
      addVariant("expanded", screen(layouts.expanded));
      addVariant("touch", screen(layouts.touch));
    }),
  ],
};

export default config;
