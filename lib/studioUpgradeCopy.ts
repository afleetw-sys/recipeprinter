/**
 * What the upgrade dialog says when it sells Studio (lib/studioProduct.ts):
 * opened by a book tool, a large book or a cookbook download once Studio is
 * live. The Pro dialog's words stay in lib/proUpgradeCopy.ts.
 *
 * DRAFT COPY, for Amelia's review before launch (the consolidated plan's copy
 * review): titles, benefit lines and the picture.
 */
import type { ProUpgradeCopy } from "@/lib/proUpgradeCopy";
import {
  PLAN_ADDS_HEADING,
  STUDIO_BENEFITS,
  STUDIO_DESIGN_TOOLS_BENEFIT,
  STUDIO_DESIGNER_BENEFIT,
  STUDIO_DOWNLOAD_BENEFIT,
} from "@/lib/planBenefits";

/** What opened a Studio dialog. The page passes these as the upgrade trigger,
    so `paywall_viewed` names them like every other trigger. */
export const STUDIO_TRIGGERS = {
  cover: "studio_cover",
  chapters: "studio_chapters",
  layout: "studio_layout",
  download: "studio_download",
  largeBook: "studio_large_book",
  collect: "studio_collect",
  /** A Studio upgrade with no one tool behind it (Settings, the header). */
  general: "studio_general",
} as const;

export type StudioTrigger = (typeof STUDIO_TRIGGERS)[keyof typeof STUDIO_TRIGGERS];

const STUDIO_TRIGGER_SET = new Set<string>(Object.values(STUDIO_TRIGGERS));

export function isStudioTrigger(trigger: string): trigger is StudioTrigger {
  return STUDIO_TRIGGER_SET.has(trigger);
}

/** The plan a dialog opened by `trigger` sells: Studio for Studio's
    triggers, Pro for every other. */
export function planForTrigger(trigger: string): "pro" | "studio" {
  return isStudioTrigger(trigger) ? "studio" : "pro";
}

/** Each Studio paywall's title, and the lines of Studio's list (lib/planBenefits)
    the title already says, which its list then leaves out. */
const DESIGN_LEAD = [STUDIO_DESIGNER_BENEFIT, STUDIO_DESIGN_TOOLS_BENEFIT];
/** The button says what happens next, for what opened it (Amelia, 2026-12-11). */
const LEAD_BY_TRIGGER: Record<StudioTrigger, { title: string; lead: string[]; cta: string }> = {
  studio_cover: { title: "Design your cover with Studio", lead: DESIGN_LEAD, cta: "Get Studio and design your cover" },
  studio_chapters: { title: "Organize your book into chapters with Studio", lead: DESIGN_LEAD, cta: "Get Studio and add chapters" },
  studio_layout: { title: "Lay out your pages your way with Studio", lead: DESIGN_LEAD, cta: "Get Studio and change the layout" },
  studio_download: { title: "Download your cookbook with Studio", lead: [STUDIO_DOWNLOAD_BENEFIT], cta: "Get Studio and download" },
  studio_large_book: { title: "Make your cookbook as big as you like with Studio", lead: [], cta: "Get Studio and add recipes" },
  studio_collect: { title: "Collect recipes from anyone with Studio", lead: [], cta: "Get Studio and collect recipes" },
  studio_general: { title: "Make cookbooks with Studio", lead: [], cta: "Get Studio" },
};

const STUDIO_IMAGE = {
  // The holiday banner's photo, the whole book in view (Amelia, 2026-12-11:
  // the close crop was too zoomed in).
  src: "/images/cookbook.jpeg",
  alt: "A printed RecipePrinter cookbook with its own cover",
  width: 1600,
  height: 2400,
};

/**
 * A paying Pro Annual member's Studio dialog (lib/studioAddon.ts; Amelia,
 * 2026-12-18): two cards. Studio added to their Pro by the month, their year
 * left as it is, or their year switched to Studio Annual in the customer
 * portal. The add-on's price comes from lib/visitorCurrency.
 */
export const STUDIO_ADDON_CARDS = {
  // Pro's own heading ("Print your recipes faster…") never sells Studio: a
  // Pro member already has it (Amelia, 2026-12-18).
  title: "Get unlimited cookbooks and designs with Studio",
  // When this book can still be bought once, the dialog introduces Studio as
  // what replaces buying books one at a time (Amelia, 2026-12-19).
  bookTitle: "Introducing RecipePrinter Studio",
  bookBody: "Instead of purchasing each cookbook individually, you can now create and download unlimited cookbooks with Studio.",
  addon: {
    name: "Studio monthly add-on",
    body: "Unlimited cookbooks with your existing Pro plan.",
    cta: "Add Studio",
    note: "Cancel your add-on anytime in Settings. It ends when your Pro plan ends.",
  },
  year: {
    name: "Studio annual plan",
    body: "Unlimited cookbooks and all Pro benefits. Credit for unused Pro time.",
    cta: "Switch to Studio Annual",
  },
  book: {
    name: "Buy this cookbook",
    body: "One-time payment. Edit and download it forever.",
    cta: "Buy this cookbook",
    until: (date: string) => `Available through ${date}.`,
  },
} as const;

/** The add-on dialog's heading: the title of the Studio tool that opened it
    ("Design your cover…"), else the add-on's own. Settings and the header
    open it with Pro's default title. */
export function studioAddonTitle(title: string): string {
  const feature = Object.values(LEAD_BY_TRIGGER).find(
    (lead) => lead.title === title && lead !== LEAD_BY_TRIGGER.studio_general,
  );
  return feature ? title : STUDIO_ADDON_CARDS.title;
}

/** The two cards of the before-Studio download dialog (Amelia, 2026-12-12). */
export const BOOK_OR_STUDIO_CARDS = {
  once: {
    name: "One-time purchase",
    body: "Keep editing and downloading this cookbook, with no subscription.",
    cta: "Buy cookbook",
  },
  studio: {
    benefits: ["Unlimited cookbooks and PDF downloads", "Full cookbook designer", "All Pro benefits, including unlimited imports"],
    note: "Cancel anytime. Access continues through your paid period.",
  },
} as const;

/** The book-or-Studio dialog's title, for what opened it. */
const BOOK_OR_STUDIO_TITLE: Record<BookOrStudioTrigger, string> = {
  studio_download: "Download your cookbook",
  studio_cover: "Design your cover",
  studio_chapters: "Add chapters to your cookbook",
  studio_layout: "Lay out your pages your way",
};

/** The Studio dialogs that can also sell the open book once. */
export type BookOrStudioTrigger = "studio_download" | "studio_cover" | "studio_chapters" | "studio_layout";

export function isBookOrStudioTrigger(trigger: string): trigger is BookOrStudioTrigger {
  return trigger in BOOK_OR_STUDIO_TITLE;
}

/**
 * A book that can still be bought once (lib/access/plans downloadOffer
 * "book_or_studio"), at its download or at a design tool: two cards side by
 * side in weight, buying this book once at its original price and Studio
 * monthly, with no picture (Amelia, 2026-12-12; first built 2026-12-10).
 * `startedThisBook`: this book was started before Studio; otherwise the cook
 * started another one before it and has until January 31 (Amelia,
 * 2026-12-18). `price` is the visitor's localized cookbook price; checkout
 * states the charged one.
 */
export function bookOrStudioCopy(
  price: string,
  { trigger = STUDIO_TRIGGERS.download, startedThisBook = true }: { trigger?: BookOrStudioTrigger; startedThisBook?: boolean } = {},
): ProUpgradeCopy {
  return {
    ...studioUpgradeCopy(trigger),
    title: BOOK_OR_STUDIO_TITLE[trigger],
    body: startedThisBook
      ? "You started this cookbook before Studio, so your original one-time purchase option is still available."
      : "You started a cookbook before Studio, so you can still buy this one once, through January 31.",
    freeWay: { kind: "buy_book", label: `Or buy this cookbook once for ${price}` },
    images: [],
    // Only the window ends; a book started before Studio keeps its option.
    bookOnce: startedThisBook ? { price } : { price, until: "January 31" },
  };
}

export function studioUpgradeCopy(trigger: StudioTrigger): ProUpgradeCopy {
  const { title, lead, cta } = LEAD_BY_TRIGGER[trigger];
  return {
    title,
    benefits: STUDIO_BENEFITS,
    // The title already says the one that opened it.
    highlights: STUDIO_BENEFITS.filter((benefit) => !lead.includes(benefit)),
    ctaLabel: cta,
    atDownload: trigger === STUDIO_TRIGGERS.download,
    listHeading: lead.length ? "You'll also get" : "Studio includes",
    images: [STUDIO_IMAGE],
  };
}

/** Over Studio's additions (lib/planBenefits STUDIO_ADDS) in a dialog that
    opened on Pro and then had Studio chosen (lib/upgradeOffer.ts). */
export const STUDIO_ADDS_HEADING = PLAN_ADDS_HEADING.studio;
export const STUDIO_PICTURE = STUDIO_IMAGE;

/** The words for a door with no one feature behind it, once Studio is live:
    the title and line say both plans, and that one builds on the other. */
export const GENERAL_UPGRADE_COPY = {
  title: "Upgrade RecipePrinter",
  body: "Pick the plan for what you're making. You can switch or cancel any time.",
};

export const FREE_TAGLINE = "For printing your favorite recipes";

/**
 * Under a paid plan's price, the same words for Pro and Studio (Amelia,
 * 2026-12-11): a different line under Studio read as Studio being the more
 * flexible subscription. `yearlyTotal` is the localized yearly price.
 */
export function billingNote(cycle: "monthly" | "annual", yearlyTotal: string): string {
  return cycle === "annual" ? `Billed yearly at ${yearlyTotal}` : "Billed monthly";
}

/** Said once under a plan comparison, for the period selected: the same
    for every plan. */
export const PLAN_CANCEL_NOTE = {
  monthly: "Cancel any time from Settings.",
  annual: "Cancel any time from Settings.",
} as const;

/** The fine print under an upgrade dialog's plan options (Amelia,
    2026-12-18, from her Add more mockup): one short line, either period. */
export const PLAN_PICK_CANCEL_NOTE = "Cancel anytime in Settings.";

/** Studio's one line inside its plan option, under Pro's list (Amelia,
    2026-12-18): what it adds over the Pro option above it. */
export const STUDIO_PICK_LINE = "Everything in Pro, plus the full cookbook designer.";

/** Monthly Studio's fine print where Studio is sold alone, at a cookbook
    tool (not its download): the promise in full. Kept out of plan
    comparisons, which use PLAN_CANCEL_NOTE. */
export const STUDIO_MONTHLY_DIALOG_NOTE =
  "Subscribe for as long as you need. After you download your cookbook, we'll remind you that you can switch to Pro or cancel.";

/** Studio's mark inside a book: the one we'd suggest, not the only way
    (Amelia, 2026-12-14). Pro keeps its own tagline beside it; telling a
    cook what Pro can't do read as pushy. */
export const STUDIO_BOOK_TAG = "Recommended";

/** What each plan is for, under its name on a plan card. */

export const PLAN_TAGLINE = {
  pro: "For faster, personalized printing",
  // What the cook gets: Pro's printing and cookbooks, as many as they like.
  // "Your own cookbook" read as one book (Amelia, 2026-12-18).
  studio: "Everything in Pro, plus cookbooks",
} as const;

