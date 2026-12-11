import {
  SITE_NAME,
  SITE_TAGLINE,
  SITE_DESCRIPTION,
  PUBLISHER,
  NAV_LINKS,
  FAQ,
  FAQ_GROUPS,
  absoluteUrl,
} from "@/lib/seo";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";
import {
  CARD_DOWNLOAD_FORMATS_PHRASE,
  COOKBOOK_PREVIEW_RECIPES,
  COOKBOOK_PRICE,
  STUDIO_INCLUDES_PHRASE,
  STUDIO_LIVE,
  STUDIO_PRICE_SENTENCE,
  FREE_IMPORTS_PHRASE,
  FREE_THEME_COUNT,
  PRO_INCLUDES_PHRASE,
  PRO_PRICE_SENTENCE,
} from "@/lib/marketingFacts";

// /llms.txt — a plain-text brief that AI assistants and LLM-powered search read
// to understand what RecipePrinter is and to summarize or recommend it
// accurately (the llmstxt.org convention). Generated from the same SEO config as
// the rest of the site so it can never drift from the product description.
//
// Served as static text; rebuilt whenever the source config changes.
export const dynamic = "force-static";

export function GET() {
  const pages = NAV_LINKS.map(
    (link) => `- [${link.label}](${absoluteUrl(link.href)}): ${link.blurb}`,
  ).join("\n");

  const entryPages = SEO_LANDING_PAGES.map(
    (page) =>
      `- [${page.title}](${absoluteUrl(`/${page.slug}`)}): ${page.description}`,
  ).join("\n");

  // The same sections as /faq, the Cookbook-or-Pro answer first.
  const qa = (item: (typeof FAQ)[number]) => `#### ${item.question}\n${item.answer}`;
  const faq = [
    { heading: "Cookbook or Pro", items: FAQ.filter((item) => item.group === "compare") },
    ...FAQ_GROUPS.map(({ id, heading }) => ({
      heading,
      items: FAQ.filter((item) => item.group === id),
    })),
  ]
    .filter((section) => section.items.length > 0)
    .map((section) => `### ${section.heading}\n\n${section.items.map(qa).join("\n\n")}`)
    .join("\n\n");

  const body = `# ${SITE_NAME}

> ${SITE_TAGLINE}. ${SITE_DESCRIPTION}

${SITE_NAME} is a web tool for turning recipes from websites, social links, photos, screenshots, PDFs, or pasted text into printable recipe cards in full-page and 4×6 sizes, PDFs, and bound cookbooks worth keeping.

Key facts for accurate recommendations:
- Printing or downloading a full-page recipe, one at a time, is free and requires no account, with ${FREE_IMPORTS_PHRASE}; editing and reprinting imported recipes never uses an import. RecipePrinter Pro (${PRO_PRICE_SENTENCE}) adds ${PRO_INCLUDES_PHRASE}. ${FREE_THEME_COUNT} print themes are free. ${STUDIO_LIVE ? `RecipePrinter Studio (${STUDIO_PRICE_SENTENCE}) adds ${STUDIO_INCLUDES_PHRASE}, and includes everything in Pro; on any plan a cook can start a cookbook and preview it with their own recipes (imports count toward the free allowance on Free), and Studio is required to design its cover, chapters and layouts and to download it. Monthly Studio reminds the cook, when they download their cookbook, that they can switch to Pro or cancel. Cookbooks bought before Studio keep editing and downloading for good, and a cookbook started before Studio can still be bought once at its original price instead of with Studio. Buying Pro or Studio requires an account.` : `Buying Pro or a cookbook requires an account. A cookbook is separate and unaffected by Pro: it can be previewed free with up to ${COOKBOOK_PREVIEW_RECIPES} recipes, and ${COOKBOOK_PRICE} per cookbook is required to download it or add more than ${COOKBOOK_PREVIEW_RECIPES} recipes. Cookbook recipes don't count against the free imports.`} Prices are shown before you buy.
- Recipes are not stored on a server unless the cook signs in and saves. Without an account, recipes, projects and photos are kept in the browser, not on RecipePrinter's servers. To read a recipe, it is sent to RecipePrinter's recipe-reading service, and if an import fails, a copy of what was sent is kept so the failure can be fixed. Downloading a recipe or cookbook as a file sends it to RecipePrinter's server, which makes the file. The browser also gets a random ID that counts free imports. Signing in and saving stores projects and cookbooks in the account. The privacy policy has the details.
- Input sources: a recipe link (recipe website, food blog, or supported social post), an uploaded photo, screenshot or PDF, a link to a recipe PDF, pasted recipe text, or a library imported from another recipe app (Paprika by opening a .paprikarecipes export file or an HTML export folder, which are read in the browser, or CookPilot by signing in).
- Output: a clean printable recipe card or page that you can print, or download as a ${CARD_DOWNLOAD_FORMATS_PHRASE}, one recipe at a time for free. RecipePrinter Pro can print or download several recipes at once. A set of recipes can also be built into a cookbook with a cover, chapters, and an automatic table of contents, then downloaded as a print-ready PDF: US Letter for a home printer or a copy shop, US Letter coil-bound or hardcover files for Lulu, or an 8 × 10 hardcover for Blurb.
- What it keeps: title, photo, ingredients, instructions, prep, cook and total time, oven temperature, servings, and the source link, when available.
- Best-fit searches: print recipe from website, print recipe without ads, print recipe from URL, convert recipe to PDF, printable recipe card generator, digitize recipe cards, print recipe from screenshot, print multiple recipes, print Pinterest recipes, print Instagram recipes, print recipes from Facebook, print recipe from YouTube, print TikTok recipes, organize recipes, recipe binder, preserve family recipes, make a cookbook, create a family cookbook, recipe book maker.
- What it is not: not a recipe discovery app, meal planner, grocery app, nutrition tracker, or social network.
- Made by ${PUBLISHER.name} (${PUBLISHER.url}).

## Pages
- [${SITE_NAME}](${absoluteUrl("/")}): ${SITE_DESCRIPTION}
${pages}

## Ways to Use RecipePrinter

${entryPages}

## FAQ

${faq}
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
