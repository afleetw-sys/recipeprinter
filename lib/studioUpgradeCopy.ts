/**
 * What the upgrade dialog says when it sells Studio (lib/studioProduct.ts):
 * opened by a book tool, a large book or a cookbook download once Studio is
 * live. The Pro dialog's words stay in lib/proUpgradeCopy.ts.
 *
 * DRAFT COPY, for Amelia's review before launch (the consolidated plan's copy
 * review): titles, benefit lines and the picture.
 */
import type { ProUpgradeCopy } from "@/lib/proUpgradeCopy";
import { STUDIO_LIVE } from "@/lib/studioProduct";

/** What opened a Studio dialog. The page passes these as the upgrade trigger,
    so `paywall_viewed` names them like every other trigger. */
export const STUDIO_TRIGGERS = {
  cover: "studio_cover",
  chapters: "studio_chapters",
  layout: "studio_layout",
  download: "studio_download",
  largeBook: "studio_large_book",
  /** A Studio upgrade with no one tool behind it (Settings, the header). */
  general: "studio_general",
} as const;

export type StudioTrigger = (typeof STUDIO_TRIGGERS)[keyof typeof STUDIO_TRIGGERS];

const STUDIO_TRIGGER_SET = new Set<string>(Object.values(STUDIO_TRIGGERS));

export function isStudioTrigger(trigger: string): trigger is StudioTrigger {
  return STUDIO_TRIGGER_SET.has(trigger);
}

/** The plan a dialog opened by `trigger` sells. Only ever Studio once Studio
    is on sale; until then every trigger sells Pro, as today. */
export function planForTrigger(trigger: string, studioLive = STUDIO_LIVE): "pro" | "studio" {
  return studioLive && isStudioTrigger(trigger) ? "studio" : "pro";
}

/**
 * Studio's one list, wherever Studio is described: the upgrade dialog, Add
 * more recipes, Settings, /pricing and the FAQ (Amelia, 2026-12-10: every
 * list for a plan says the same thing). Everything in Pro first, as the plans
 * build on one another.
 */
const PRO_INCLUDED_BENEFIT = "Everything in Pro";
// Amelia, 2026-12-10: the designer, then what you can make and keep.
const DESIGN_BENEFIT = "Full cookbook designer";
const BOOKS_BENEFIT = "Create as many cookbooks as you like";
const DOWNLOAD_BENEFIT = "Download print-ready PDFs that are yours to keep";

export const STUDIO_BENEFITS = [PRO_INCLUDED_BENEFIT, DESIGN_BENEFIT, BOOKS_BENEFIT, DOWNLOAD_BENEFIT];

const LEAD_BY_TRIGGER: Record<StudioTrigger, { title: string; lead: string | null }> = {
  // "Upgrade to" and what's locked, like the Pro locks (Amelia, 2026-12-10).
  studio_cover: { title: "Upgrade to design your cover", lead: DESIGN_BENEFIT },
  studio_chapters: { title: "Upgrade to add chapters", lead: DESIGN_BENEFIT },
  studio_layout: { title: "Upgrade to choose your page layouts", lead: DESIGN_BENEFIT },
  studio_download: { title: "Upgrade to download your cookbook", lead: DOWNLOAD_BENEFIT },
  studio_large_book: { title: "Upgrade to add more recipes to your cookbook", lead: null },
  studio_general: { title: "Make cookbooks with RecipePrinter Studio", lead: null },
};

const STUDIO_IMAGE = {
  src: "/images/cookbook-printed-cover.jpg",
  alt: "A printed RecipePrinter cookbook with its own cover",
  width: 900,
  height: 1161,
};

export function studioUpgradeCopy(trigger: StudioTrigger): ProUpgradeCopy {
  const { title, lead } = LEAD_BY_TRIGGER[trigger];
  return {
    title,
    benefits: STUDIO_BENEFITS,
    // The title already says the one that opened it.
    highlights: lead ? STUDIO_BENEFITS.filter((benefit) => benefit !== lead) : STUDIO_BENEFITS,
    ctaLabel: "Get Studio and continue",
    listHeading: lead ? "You'll also get" : "Studio includes",
    images: [STUDIO_IMAGE],
  };
}

/** What Studio adds to Pro, for a dialog that opened on Pro and then had
    Studio chosen (lib/upgradeOffer.ts): Studio's own list after its first
    line, under "Everything in Pro, plus". */
export const STUDIO_ADDS = STUDIO_BENEFITS.filter((benefit) => benefit !== PRO_INCLUDED_BENEFIT);
export const STUDIO_ADDS_HEADING = "Everything in Pro, plus";
export const STUDIO_PICTURE = STUDIO_IMAGE;

/** The words for a door with no one feature behind it, once Studio is live:
    the title and line say both plans, and that one builds on the other. */
export const GENERAL_UPGRADE_COPY = {
  title: "Upgrade RecipePrinter",
  body: "Pick the plan for what you're making. You can switch or cancel any time.",
};

/** What each plan is for, under its name on a plan card. */
export const PLAN_TAGLINE = {
  pro: "For everyday recipe printing",
  // What it's for, not what it adds: "Everything in Pro" heads its list.
  studio: "Pro + cookbook designer",
} as const;

/** Monthly Studio's promise (lib/studioProduct.ts STUDIO_MONTHLY_PROMISE),
    short enough for a card. Kept by lib/studioDoneReminder.ts. */
export const STUDIO_CARD_REMINDER = "When you download it, we'll remind you that you can switch to Pro or cancel.";
