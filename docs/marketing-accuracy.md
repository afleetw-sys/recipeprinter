# Marketing accuracy checklist

The marketing pages describe the product, so a product change is not done until they say the same
thing. In December 2026 an audit found the SEO pages still telling people there was no PDF download
button, weeks after one shipped, plus about twenty other claims that had drifted the same way.

## Where product facts are written

- `lib/marketingFacts.ts`: prices, free limits, free themes, seasonal themes, download formats and
  the "where's the download" step, all read from the config that decides them. Copy should use
  these rather than typing a number.
- `lib/seoLandingPages.ts`: every SEO landing page (`/print-recipe-from-website`, `/cookbook-maker`,
  the comparison pages and so on).
- `lib/seo.ts`: the FAQ (also feeds `/faq`, FAQ structured data and `llms.txt`), the site
  description and the JSON-LD offers.
- `lib/seoFeatureCards.ts`: the cards on `/features` and `/how-it-works`.
- `app/llms.txt/route.ts`: the "key facts" brief AI assistants read.
- `app/pricing`, `app/faq`, `app/how-it-works`, `app/features`, `app/about`,
  `components/seo/CookbookPitch.tsx`, `components/seo/RecipeBinderSections.tsx`.

## When you change the product

Search the files above for the feature's words and fix every sentence that changes meaning. In
particular, a change to any of these needs a copy pass in the same PR:

- **What's free or paid**: imports, themes, card sizes, several recipes at once, downloads,
  cookbook preview size. Change it in the config and in `lib/marketingFacts.ts`, then search the
  copy for any sentence that describes it in words ("free", "with Pro", "one at a time").
- **Prices**: never type one into copy. Use `lib/marketingFacts.ts`.
- **How you print or download**: button names, menus, file formats, where a control lives.
- **Imports**: a new source, a source dropped, which fields come across.
- **Cookbook output**: page sizes, bindings, printers in "Fill in for", cover files.
- **Accounts and privacy**: what needs sign-in, what leaves the browser.
- **Studio**: Studio is permanent, and every page states it as it is (Studio facts in
  `lib/marketingFacts.ts`). A new page or sentence must not sell a cookbook by the book (the
  per-book price or the 10-recipe preview): `components/studioMarketingAccuracy.test.tsx` fails
  otherwise. $19.99 stays legitimate for Gift a
  Cookbook and for sentences about what books cost before Studio. Monthly Studio's
  flexibility (`STUDIO_MONTHLY_NOTE`) is said once per page, in the cost answer. Never promise to
  remind someone to switch or cancel: that reminder was removed 2026-12-23.

## Accurate and persuasive, both

These are sales pages. A reader should finish one knowing why they want RecipePrinter, not holding
a list of its limits. Accuracy is the floor, not the goal: never say anything false or misleading,
and then write to persuade.

- **Lead with what they can do.** "Download a clean PDF of your recipe" beats "Downloads are limited
  to one recipe on the free plan". Say the benefit first and plainly; a true selling point doesn't
  need a qualifier on it everywhere it appears.
- **Put a limit where the decision is made.** The free import allowance belongs in "Is it free?" and
  the pricing page; the account requirement belongs in "Do I need an account?" and checkout; the
  cookbook price belongs in the cost FAQ. Don't repeat them in steps, headings, meta descriptions or
  every paragraph that mentions a feature.
- **A qualifier is needed only when leaving it out would mislead** someone about what they'll get or
  pay. "Print a recipe free" is true. "Print your recipes free" beside a list of several recipes
  isn't.
- **No implementation detail.** Readers don't need caption tracks, data payloads or which file goes
  to which server. Tell them what happens for them ("it reads what the creator says").
- **When something might not work, give them the next move**, not the failure ("a screenshot of that
  moment fills the gap"), and only on the page where it comes up.
- **Comparisons are honest and still make our case.** State the competitor accurately, then show
  where RecipePrinter wins. Keep the "where they're the better choice" row; it's why the rest is
  believed.
- Keep the voice warm and confident: kitchen words, short sentences, the reason someone prints a
  recipe at all. If a fix makes a sentence sound like documentation, rewrite it.

## Rules for the copy itself

- **Production is the source of truth.** Describe what is live on recipeprinter.com, not what's in a
  branch. A feature behind a flag doesn't exist yet for copy.
- **Say "free" only where it's free.** Where someone is deciding whether to pay, name the limit
  (10 imports every 30 days, one recipe at a time); elsewhere, "free" on its own is fine when it's true
  of what the sentence describes.
- **Name the control the way the app names it**, and say where it is ("tap the arrow next to Print
  and choose PDF"), not a feature-sounding phrase the reader has to decode.
- **Competitor claims need a primary source**: their site, pricing page, help centre or app-store
  listing. Update the table's `checked` month when you re-check. If a claim can't be confirmed,
  remove it rather than guess.
- Follow [voice.md](voice.md): no em dashes, "download" not "export", "print
  several recipes at once" not "batch" (a page's own keyword in its title, h1 and link text is
  the exception).
- Keep slugs, titles' search terms and internal links unless the change is the point.

## Before you ship copy

1. `npm run seo:dates` if a page's copy, links or images changed in a way a reader would notice, or
   `npm run seo:dates:minor` for a typo. It dates the changed pages in `lib/pageDates.json`, which is
   what the sitemap tells Google and what gets submitted to Bing. Run it last, after the final wording.
   Then `npm run verify`, which fails if a page changed and its date didn't.
2. Read the changed sentences on the page as a cook would: would they know what to tap?
3. If a page's FAQ changed, its FAQ structured data changes with it (it's generated from the same
   data, so check you didn't move an answer out of the FAQ list).
