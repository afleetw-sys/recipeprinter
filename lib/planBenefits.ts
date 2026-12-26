/**
 * What each plan includes, in one place (Amelia, 2026-12-10): every full plan
 * comparison (the pricing page, the general upgrade dialog, Settings, the FAQ)
 * lists these words, in this order. A contextual paywall or a marketing
 * section may show fewer or lead with the one that matters there, but always
 * picks from these lists rather than writing its own.
 *
 * Every Pro line is a real, implemented gate (computeProLocks in
 * lib/recipePrinterPurchases.ts). Don't add one without wiring the real thing
 * behind it first.
 */
import type { ProLockReason } from "@/lib/recipePrinterPurchases";
import { FREE_IMPORTS_PER_WINDOW, FREE_IMPORT_WINDOW_DAYS } from "@/lib/freeImports";

// ── Free ────────────────────────────────────────────────────────────────────

/** The import allowance, which /account shows usage under. Photo imports are
    paced by the hour on every plan (lib/imageImportQuota.ts), so neither plan
    claims more than this. */
export const FREE_IMPORTS_BENEFIT = `${FREE_IMPORTS_PER_WINDOW} free recipe imports every ${FREE_IMPORT_WINDOW_DAYS} days`;

/** Free for printing recipes. What it gives, never what it lacks: "one recipe
    at a time" is real but a limit, not a benefit. */
export const BASIC_BENEFITS = [
  FREE_IMPORTS_BENEFIT,
  "Import from recipe sites, Instagram, TikTok, Pinterest & more",
  "Edit any recipe and add your own photos",
  "Full-page printing with two free themes",
];

/** Free once Studio is live: the printing basics, plus starting a cookbook
    and previewing it with your own recipes (COOKBOOK_COST_SENTENCE). Said
    plainly, never as the headline: how far a free book goes depends on the
    import allowance and saved recipes. */
export const FREE_BENEFITS = [...BASIC_BENEFITS, "Start a cookbook and preview it with your recipes"];

// ── Pro ─────────────────────────────────────────────────────────────────────

/** Pro's line for each lock, so a paywall can lead with the one it hit. */
export const PRO_BENEFIT_BY_REASON: Record<ProLockReason, string> = {
  // The outcome, not the count (Amelia, 2026-12-15).
  multi_recipe: "Print a whole stack of recipes at once",
  card_size: "4×6 recipe cards",
  theme: "All premium themes",
  // Text size was this line until 2026-11; it's one of the Customize
  // settings now, and they're all Pro on a card.
  font_size: "Customize any theme",
};
/** Pro's first-cookbook discount, while a cookbook is still a one-book sale. */
export const COOKBOOK_DISCOUNT_BENEFIT = "20% off your first cookbook";
// Not "no watermark": the free line is a quiet footer, not a watermark, and
// the wording shouldn't talk the free tier down.
export const NO_BRANDING_BENEFIT = "No RecipePrinter branding on your prints";
/** Links and text are unlimited on Pro; photos stay paced by the hour. */
export const UNLIMITED_IMPORTS_BENEFIT = "Unlimited imports";

/**
 * Pro's full list. Ordered by how many people hit each one at the paywall
 * (PostHog, distinct people, 30 days to 2026-11-17): several recipes,
 * imports, 4×6 cards, themes, branding, Customize. Cookbooks are Studio's
 * (decision D3), so Pro's cookbook discount isn't listed.
 */
export const PRO_BENEFITS = [
  PRO_BENEFIT_BY_REASON.multi_recipe,
  UNLIMITED_IMPORTS_BENEFIT,
  PRO_BENEFIT_BY_REASON.card_size,
  PRO_BENEFIT_BY_REASON.theme,
  NO_BRANDING_BENEFIT,
  PRO_BENEFIT_BY_REASON.font_size,
];

/** One of Pro's benefits in an upgrade dialog: its name and one line. */
export interface ProDialogBenefit {
  title: string;
  body: string;
}

/** Pro in four lines in every Pro-led upgrade dialog (Amelia, 2026-12-24):
    each says what they'll be able to do, so none needs a line under it. */
const PRO_LED_BENEFITS = {
  multi_recipe: "Print several recipes at once",
  card_size: "Make 4×6 recipe cards",
  theme: "Personalize your recipes with every theme",
  imports: "Unlimited recipe imports",
  branding: "Print without RecipePrinter branding",
} as const;
export type ProLedBenefit = keyof typeof PRO_LED_BENEFITS;

/** The whole list, with what opened the dialog first: it sells all of Pro,
    whichever one thing they came for. Branding is only there when it did. */
export function proLedBenefits(...first: ProLedBenefit[]): readonly string[] {
  const order = new Set<ProLedBenefit>([...first, "multi_recipe", "card_size", "theme", "imports"]);
  return [...order].map((key) => PRO_LED_BENEFITS[key]);
}

/** What prints together, said as what they get, leading where that is the
    whole job (Amelia, 2026-12-24). */
export const PRINT_TOGETHER_BENEFIT = "Print all your recipes together";

/** The first line of either plan's list, whatever they came for. */
export const proLedBenefit = (key: ProLedBenefit): string => PRO_LED_BENEFITS[key];

/** Pro in three benefits, each a name and one line, beside Studio's list in a
    cookbook's upgrade dialog (Amelia, 2026-12-19). Branding isn't listed
    here: it stays in PRO_BENEFITS and on /pricing. */
export const PRO_DIALOG_BENEFITS: readonly ProDialogBenefit[] = [
  { title: "Print everything together", body: "Less time preparing recipes, more time cooking." },
  { title: "Make your recipes your own", body: "Choose from every theme and personalize your designs." },
  { title: "Unlimited recipe imports", body: "Bring in recipes whenever you find them." },
]

/** At the import limit the problem leads (Amelia, 2026-12-21): the same
    three, unlimited imports first. */
export const IMPORTS_FIRST_PRO_DIALOG_BENEFITS: readonly ProDialogBenefit[] = [
  PRO_DIALOG_BENEFITS[2],
  PRO_DIALOG_BENEFITS[0],
  PRO_DIALOG_BENEFITS[1],
];

// ── Studio ──────────────────────────────────────────────────────────────────

export const STUDIO_INCLUDES_PRO_BENEFIT = "Everything included with Pro";
export const STUDIO_BOOKS_BENEFIT = "Create unlimited cookbooks";
export const STUDIO_DESIGN_BENEFIT = "Customize covers, chapters and page layouts";
export const STUDIO_DOWNLOAD_BENEFIT = "Download print-ready cookbook PDFs";

/** Studio's one list (Amelia, 2026-12-24): every upgrade dialog, plan card
    and account page that lists what Studio includes shows these lines. */
export const STUDIO_BENEFITS: readonly string[] = [
  STUDIO_INCLUDES_PRO_BENEFIT,
  STUDIO_BOOKS_BENEFIT,
  STUDIO_DESIGN_BENEFIT,
  STUDIO_DOWNLOAD_BENEFIT,
];

/** The same list with what opened the dialog first: one of its own lines
    moved up, or the Pro line that was wanted, said above it. */
export function studioBenefits(...first: string[]): readonly string[] {
  return [...new Set([...first, ...STUDIO_BENEFITS])];
}

/** What Studio adds to Pro, for a list headed "Everything in Pro, plus". */
export const STUDIO_ADDS = STUDIO_BENEFITS.filter((benefit) => benefit !== STUDIO_INCLUDES_PRO_BENEFIT);

/** Pro in three lines on the upgrade dialog's plan cards on a phone (Amelia,
    2026-12-18, from her mockup): paired so a line doesn't wrap. Wider screens
    keep the full list. Says nothing PRO_BENEFITS doesn't. */
export const PRO_PHONE_CARD_BENEFITS = [
  "Several recipes at once, unlimited imports",
  "4×6 recipe cards and all themes",
  "Full theme customization and no branding",
];

/** The heading over a paid plan's list when the plans build on one another. */
export const PLAN_ADDS_HEADING = {
  pro: "Everything in Free, plus",
  studio: "Everything in Pro, plus",
} as const;
