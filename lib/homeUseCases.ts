import type { FeatureCard } from "@/lib/seoAssets";

/**
 * What people make with RecipePrinter, three per homepage tab (Amelia,
 * 2026-12-11), drawn in the shared FeatureCards. Chosen from what customers
 * actually do, read off PostHog and the guide pages they arrive on, not from
 * what would sound nicest:
 *
 * Recipe cards: most imports are links (Facebook leads the guide traffic),
 * then pasted text and photos, many of them handwritten cards; nearly every
 * print is one recipe. So the feed-to-counter print, the handwritten card,
 * and a box of keepers built up one at a time. Weekly meal plans and cards
 * handed out at gatherings were candidates with nothing behind them yet: a
 * several-recipe print is rare, and the meal-plan guide barely gets visits.
 *
 * Cookbooks: family books from handwritten cards (the family recipe book and
 * handwritten guides), books given as gifts (the gift, Christmas and bridal
 * shower guides), and the rest, Paprika collections among them.
 *
 * No quotes and no customer names: these describe uses, they don't claim
 * anyone said them.
 */
export const HOME_USE_CASES: Record<"cards" | "cookbook", { heading: string; items: FeatureCard[] }> = {
  cards: {
    heading: "What people print",
    items: [
      {
        heading: "From your feed to the counter",
        body: "The recipe you saved on Facebook, Instagram, TikTok or a blog, printed so you can cook from paper instead of a phone.",
        image: "counter-card",
      },
      {
        heading: "Handwritten cards, readable again",
        body: "Snap a photo of a faded or stained card and print a clean copy you can actually cook from.",
        image: "handwritten-card",
      },
      {
        heading: "A box of keepers",
        body: "Print the recipes worth making again as they come along, and build a collection you reach for.",
        image: "card-in-box",
      },
    ],
  },
  cookbook: {
    heading: "What people make",
    items: [
      {
        heading: "A family cookbook",
        body: "Gather the handwritten cards and family favorites into one book everyone can cook from.",
        image: "handwritten-to-printed-hero",
      },
      {
        heading: "A cookbook to give",
        body: "For the holidays, a wedding or a bridal shower, with a dedication page in your own words.",
        image: "dedication-page",
      },
      {
        heading: "And so much more",
        body: "A Paprika collection made printable, a book for someone's first kitchen, or your own favorites in one place.",
        image: "spiral-and-binder",
      },
    ],
  },
};
