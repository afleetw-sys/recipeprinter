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
 *
 * Headings say what you do, in the words someone would search for ("Print a
 * recipe from Facebook"), never a slogan ("From your feed to the counter"),
 * which nobody understood at a glance (Amelia, 2026-12-11; docs/voice.md).
 */
export const HOME_USE_CASES: Record<"cards" | "cookbook", { heading: string; items: FeatureCard[] }> = {
  cards: {
    heading: "What people print",
    items: [
      {
        heading: "Print a recipe from Facebook or Instagram",
        body: "Paste the link to a recipe you saved, from TikTok or any blog too, and print just the recipe, without the ads.",
        image: "counter-card",
      },
      {
        heading: "Copy a handwritten recipe card",
        body: "Take a photo of an old or stained card and print a clean copy that's easy to read.",
        image: "handwritten-card",
      },
      {
        heading: "Fill a recipe box",
        body: "Print the recipes you make again on 4×6 cards that fit a recipe box.",
        image: "card-in-box",
      },
    ],
  },
  cookbook: {
    heading: "What people make",
    items: [
      {
        heading: "Turn family recipes into a cookbook",
        body: "Put handwritten cards, saved links and family favorites into one printed book.",
        image: "handwritten-to-printed-hero",
      },
      {
        heading: "Make a cookbook as a gift",
        body: "For Christmas, a wedding or a bridal shower, with a dedication page in your own words.",
        image: "dedication-page",
      },
      {
        heading: "Print your Paprika recipes as a book",
        body: "Bring in your Paprika collection and print it as a cookbook, sorted into chapters.",
        image: "spiral-and-binder",
      },
    ],
  },
};
