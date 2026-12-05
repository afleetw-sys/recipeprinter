# Search listing experiments

The running log of title and description tests. Every change to a page's `<title>` or meta
description is recorded here with its baseline and result, so we learn which messages bring
qualified clicks and cookbook starts, not just which wording wins once. The working copy with
the full audit is the Claude doc "RecipePrinter Search Listing Audit"; this file is the record.

## Rules

- One page, one change, one primary message per test. Change nothing else on the page while it runs.
- Baseline: the 28 days before the change, from Search Console (page filter, exact URL).
- After shipping, request indexing in URL Inspection and confirm Google shows the new title.
  A rewritten title voids the test.
- Readout: days 8 to 35 after the change. Under 1,000 impressions in that window, run 28 more days.
- Result = the page's CTR change minus the control pages' CTR change over the same windows.
- Position must stay within 1.0. If it moves more, read only queries whose position held, or call it inconclusive.
- Keep at +1.5 CTR points or better against controls; revert at -1.5 or worse; otherwise revert to the original.
- Also compare organic landers, cookbook starts and purchases for the page in PostHog (first visit from
  Google, no gclid). A message that wins clicks but loses starts is not a win.
- No cookbook-page test starts or reads out between Dec 20 and Jan 5.
- Claims: only what the product does every time. The cookbook is "your own cookbook, $19.99 once,
  unlimited recipes, as many copies as you like, free updated downloads", never "$19.99 for the PDF".
  Free printing has a 10-imports-per-30-days allowance, so never say "unlimited" about free printing.

## Messages

| Message | Promise |
| --- | --- |
| No retyping | Links, screenshots and photos of handwritten cards come in as finished recipes |
| No design experience | Themes lay out the cover, chapters, contents and pages |
| Fair one-time price | $19.99 per cookbook, unlimited recipes and copies, free updates |
| Preserve family recipes | The cook's handwriting kept beside the typed recipe |
| Scattered recipes in one place | Links, screenshots, cards and Paprika recipes in one book |
| Just the recipe | Ads, life stories and comments gone |
| Free, nothing to install | No account, no extension |
| Built for paper | Layouts made to print, not to scroll |

## Controls (round 1)

Unchanged during round 1: /print-pinterest-recipes, /print-recipe-without-ads, /convert-recipe-to-pdf,
/print-recipe-from-photo. Combined baseline (Nov 6 to Dec 3, 2026): 1,585 impressions, 80 clicks, 5.0% CTR.

## Log

Baselines are Nov 6 to Dec 3, 2026 (28 days). Started = the day the change went live.

| # | Page | Kind | Message | Started | Base impr. | Base clicks | Base CTR | Base pos. | Readout CTR | Starts per lander | vs controls | Decision |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | /print-recipe-from-website | Test | Just the recipe | | 1,389 | 71 | 5.1% | 5.5 | | | | |
| 2 | /features | Test | Scattered recipes in one place | | 914 | 40 | 4.4% | 6.5 | | | | |
| 3 | /print-facebook-recipes | Test | Just the recipe | | 966 | 31 | 3.2% | 4.8 | | | | |
| 4 | /just-the-recipe-alternative | Test | Built for paper | | 162 | 12 | 7.4% | 10.7 | | | | |
| 5 | /cookbook-maker | Ship | No retyping, fair one-time price | | 1,005 | 26 | 2.6% | 22.8 | | | | |
| 6 | /createmycookbook-alternative | Ship | Fair one-time price | | | | | | | | | |
| 7 | /recipe-book-gift | Ship | Preserve family recipes | | | | | | | | | |
| 8 | / (description only) | Ship | Scattered recipes in one place | | | | | | | | | |

## Changes

1. /print-recipe-from-website
   - Was: "Print a Recipe from Any Website" / "Paste a recipe website or food blog link and turn it into a clean printable recipe card, page, or PDF."
   - Now: "Print Just the Recipe From Any Website, Free" / "Skip the ads, pop-ups and life story. Paste the link and get a clean page with only the ingredients and steps. It's free, with nothing to install."
2. /features
   - Was: "Recipe Printing Tool for Recipes Worth Keeping" / "A recipe printing tool for turning links, photos, screenshots, and text into printable recipe cards, pages, PDFs, and collections."
   - Now: "Turn Any Recipe Into a Card, a Page or a Cookbook" / "Gather recipes from links, screenshots and Grandma's handwritten cards in one place. Print a page free, make 4×6 cards with Pro, or turn them into a cookbook."
3. /print-facebook-recipes
   - Was: "How to Print a Recipe from Facebook | RecipePrinter" / "Facebook has no print button for posts. Here's how to print just the recipe from a post or Reel, without the comments or the rest of your feed."
   - Now: "How to Print a Facebook Recipe Without the Comments" / "Facebook prints the whole feed, comments and all. Paste the post or Reel link instead and you get just the recipe on a clean page, free."
4. /just-the-recipe-alternative
   - Was: "Just the Recipe Alternative for Printing" / "Comparing RecipePrinter and Just the Recipe: both clean up a recipe page, and they differ on printing, what you can bring in, and what the free tier does."
   - Now: "A Just the Recipe Alternative Built for Printing" / "Both strip a recipe page down to the ingredients and steps. RecipePrinter is built for paper: print it free as a full page, from a link, photo or social post."
5. /cookbook-maker
   - Was: "Online Cookbook Maker | Turn Any Recipes Into a Book | RecipePrinter" / "Create a cookbook online from recipes you find anywhere: links, screenshots, apps, or handwritten cards. Organize chapters, add a cover, and export a print-ready PDF."
   - Now: "Online Cookbook Maker That Skips the Retyping" / "Paste links, screenshots or photos of handwritten cards and they're laid out as your own cookbook. Try it free; $19.99 covers every recipe, copy and edit."
6. /createmycookbook-alternative (description only)
   - Was: "Compare RecipePrinter with CreateMyCookbook: what each costs, how recipes get in, and who prints the book. RecipePrinter reads recipes from links and handwritten cards, so nobody retypes them."
   - Now: "CreateMyCookbook charges for each printed copy. RecipePrinter is $19.99 once per cookbook, with unlimited recipes and copies, and nobody retypes a thing."
7. /recipe-book-gift
   - Was: "Recipe Book Gift Ideas: What to Include and How to Make One | RecipePrinter" / "Ideas for a personalized recipe book gift: what to put in it, how to gather recipes from family, and how to print it or give it as a PDF."
   - Now: "Recipe Book Gift Ideas, and How to Make One Yourself" / "What to put in a homemade recipe book, from Grandma's cards to the dish everyone asks for, and how to gather the recipes and print the finished book."
8. / (site description)
   - Was: "Paste recipes from websites, social links, photos, or text and turn them into printable recipe cards, pages, PDFs, and bound cookbooks worth keeping."
   - Now: "Paste a recipe link, screenshot or photo and print a clean copy free, with no ads and no account. Or gather your favorites into a cookbook of your own."

## Queued

- /cookbook-maker title: no design experience, then fair one-time price, once it reaches page one.
- Homepage description: free printing against scattered recipes into a cookbook, after round 1.
- Round 2 candidates: /print-social-media-recipes, /print-recipe-from-screenshot, /convert-recipe-to-pdf.
- Not listing changes: link /features to /recipe-card-printer with "recipe card printer"; link the
  Instagram paragraph on /print-social-media-recipes to /print-instagram-recipes.
