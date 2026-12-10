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

const DOWNLOAD_BENEFIT = "Download as many cookbooks as you like, ready to print";
const DESIGN_BENEFIT = "Design your cover, chapters and page layouts";
const SIZE_BENEFIT = "As many recipes in a book as you like";
const PRO_INCLUDED_BENEFIT = "Everything in Pro, for every recipe card you print";

export const STUDIO_BENEFITS = [DOWNLOAD_BENEFIT, DESIGN_BENEFIT, SIZE_BENEFIT, PRO_INCLUDED_BENEFIT];

const LEAD_BY_TRIGGER: Record<StudioTrigger, { title: string; lead: string | null }> = {
  studio_cover: { title: "Design your cover with RecipePrinter Studio", lead: DESIGN_BENEFIT },
  studio_chapters: { title: "Organize your book into chapters with Studio", lead: DESIGN_BENEFIT },
  studio_layout: { title: "Lay out your pages your way with Studio", lead: DESIGN_BENEFIT },
  studio_download: { title: "Download your cookbook with RecipePrinter Studio", lead: DOWNLOAD_BENEFIT },
  studio_large_book: { title: "Make your cookbook as big as you like with Studio", lead: SIZE_BENEFIT },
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
