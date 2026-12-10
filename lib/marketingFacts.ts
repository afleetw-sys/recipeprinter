import { COOKBOOK_DISCOUNT_PRICE_FALLBACK, COOKBOOK_PRICE_FALLBACK } from "@/lib/cookbookProduct";
import { FREE_COOKBOOK_RECIPES, FREE_IMPORTS_PER_WINDOW, FREE_IMPORT_WINDOW_DAYS } from "@/lib/freeImports";
import { isPremiumTemplate } from "@/lib/premiumTemplates";
import { RECIPE_PRINT_TEMPLATE_OPTIONS } from "@/lib/printTemplates";
import { PRO_ANNUAL_PRICE_FALLBACK, PRO_MONTHLY_PRICE_FALLBACK } from "@/lib/proProduct";

/**
 * Product facts the marketing pages state, worded once and read from the
 * config that decides them, so a price, a limit or a plan change reaches the
 * SEO pages, the FAQ and llms.txt without anyone hunting for typed copies.
 *
 * Only facts that already appear in copy belong here. Anything a plan decides
 * (what is free, what needs Pro, what a cookbook unlocks) should be phrased
 * from these so a future plan change edits this file, not forty sentences.
 * See docs/marketing-accuracy.md.
 */

/** "$4.99" from "$4.99/mo": the fallbacks are display strings for pickers. */
const bare = (price: string) => price.replace(/\/(mo|yr)$/, "");

export const PRO_MONTHLY_PRICE = bare(PRO_MONTHLY_PRICE_FALLBACK);
export const PRO_ANNUAL_PRICE = bare(PRO_ANNUAL_PRICE_FALLBACK);
/** "$4.99 a month or $39.99 a year" */
export const PRO_PRICE_SENTENCE = `${PRO_MONTHLY_PRICE} a month or ${PRO_ANNUAL_PRICE} a year`;

export const COOKBOOK_PRICE = COOKBOOK_PRICE_FALLBACK;
export const COOKBOOK_PREVIEW_RECIPES = FREE_COOKBOOK_RECIPES;
/** The Pro first-cookbook discount, as a whole percent (20), from the two prices. */
const dollars = (price: string) => Number(price.replace(/[^0-9.]/g, ""));
export const COOKBOOK_PRO_DISCOUNT_PERCENT = Math.round(
  (1 - dollars(COOKBOOK_DISCOUNT_PRICE_FALLBACK) / dollars(COOKBOOK_PRICE_FALLBACK)) * 100,
);

/**
 * What RecipePrinter Pro adds over Free, for sentences that say "Pro adds …".
 * One list, so a plan change (Studio) edits it here and every FAQ follows.
 * Mirrors PRO_BENEFITS in lib/proUpgradeCopy.ts, the in-app list.
 */
export const PRO_INCLUDES_PHRASE =
  "unlimited imports, 4×6 recipe cards, premium themes, Customize theme, and printing several recipes at once";
/** The same, short, for "Pro is for printing recipes: …" beside a cookbook. */
export const PRO_SHORT_PHRASE = "4×6 cards, every theme, and several recipes at once";

/** "10 free imports every 30 days" */
export const FREE_IMPORTS_PHRASE = `${FREE_IMPORTS_PER_WINDOW} free imports every ${FREE_IMPORT_WINDOW_DAYS} days`;

/** The free themes, by name, in picker order ("Document and Pantry"). */
const FREE_THEME_LABELS = RECIPE_PRINT_TEMPLATE_OPTIONS.filter((theme) => !isPremiumTemplate(theme.id)).map(
  (theme) => theme.label,
);
export const FREE_THEME_COUNT = FREE_THEME_LABELS.length;
export const FREE_THEMES_PHRASE = listPhrase(FREE_THEME_LABELS);

/** The seasonal themes ("Fall, Halloween, Christmas and Winter"). */
export const SEASONAL_THEMES_PHRASE = listPhrase(
  RECIPE_PRINT_TEMPLATE_OPTIONS.filter((theme) => theme.featured).map((theme) => theme.label),
);

/**
 * The files a recipe card or page downloads as, from the arrow on Print
 * (components/print/PrintDownloadMenu.tsx `FORMATS`). Same Pro gate as
 * printing (lib/server/cardExport.ts), so one full-page recipe in a free
 * theme downloads free.
 */
export const CARD_DOWNLOAD_FORMATS_PHRASE = "PDF, PNG or JPG";
export const CARD_IMAGE_FORMATS_PHRASE = "PNG or JPG";
/** Where that download is, in words a cook can follow on a phone or a computer. */
export const CARD_DOWNLOAD_STEP = "tap the arrow next to Print and choose PDF";
export const CARD_DOWNLOAD_STEP_SENTENCE = "Tap the arrow next to Print and choose PDF";

function listPhrase(items: readonly string[], conjunction = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${conjunction} ${items[items.length - 1]}`;
}
