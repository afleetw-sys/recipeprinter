import type { ProLockReason } from "@/lib/recipePrinterPurchases";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { IMAGE_IMPORTS_PER_HOUR_FREE, IMAGE_IMPORTS_PER_HOUR_PRO } from "@/lib/imageImportQuota";
import {
  FREE_IMPORTS_PER_WINDOW,
  FREE_IMPORT_WINDOW_DAYS,
  formatImportReturnDate,
} from "@/lib/freeImports";

// Every one of these is a real, implemented gate (see computeProLocks in
// lib/recipePrinterPurchases.ts). A "20% off your first cookbook export"
// line used to sit here too, then got pulled because no checkout path
// anywhere actually applied the discount — a Pro subscriber was charged the
// same $19.99 as anyone else. That's fixed now (see
// lib/cookbookProduct.ts's isFirstCookbookDiscountEligible, threaded through
// lib/useCookbookPurchase.ts to lib/recipePrinterPurchases.ts's
// packageForCookbook, which resolves RevenueCat's real `cookbook_pro_first`
// package). Don't add a benefit back here without wiring the real thing
// behind it first.
//
const BENEFIT_BY_REASON: Record<ProLockReason, string> = {
  multi_recipe: "Print several recipes at once",
  card_size: "4×6 recipe cards",
  theme: "All premium themes",
  // Text size was this line until 2026-11; it's one of the Customize
  // settings now, and they're all Pro on a card.
  font_size: "Customize any theme",
};
const COOKBOOK_BENEFIT = "20% off your first cookbook";
// Not "no watermark": the free line is a quiet footer, not a watermark, and
// the wording shouldn't talk the free tier down. See `.recipe-print-page--pro`.
const NO_BRANDING_BENEFIT = "No RecipePrinter branding on your prints";
// Free accounts get a monthly allowance of imports (lib/freeImports.ts, enforced
// by CookPilot's import meter); Pro has none for links and text. Photo imports
// stay paced by the hour on every plan. The benefit line is the short
// "Unlimited imports" all the same (Amelia, 2026-11-16).
const UNLIMITED_IMPORTS_BENEFIT = "Unlimited imports";

// What Free (the free tier) actually includes. Shared by /account and
// /pricing, so the two cannot describe the free plan differently — and it's a lot, which the
// old "Classic & Pantry themes / Full Page printing / one recipe at a time"
// list undersold by leading with a limitation.
// "One recipe at a time" is real (see PrintSetupControls.tsx's "This
// recipe" title) but it's a constraint, not a benefit, so it doesn't belong
// on a list meant to make the case for staying on Free being a perfectly
// good deal. The first line is the import allowance, whose usage /account
// shows under it. The hourly photo pacing (lib/imageImportQuota.ts) is named
// only on the Pro line, which would otherwise overclaim. /account still shows
// this hour's photo usage, as usage rather than as a benefit.
export const FREE_IMPORTS_BENEFIT = `${FREE_IMPORTS_PER_WINDOW} free recipe imports every ${FREE_IMPORT_WINDOW_DAYS} days`;
export const BASIC_BENEFITS = [
  FREE_IMPORTS_BENEFIT,
  "Import from recipe sites, Instagram, TikTok, Pinterest & more",
  "Edit any recipe and add your own photos",
  "Full-page printing with two free themes",
];

// Exported so `AccountProStatus` can show the same list to a Free account —
// one list, so a change here doesn't quietly leave the two surfaces
// disagreeing about what Pro actually includes. The photo-import allowance is
// enforced by CookPilot per plan (see lib/imageImportQuota.ts), not by a lock
// here, so it has no `ProLockReason`.
//
// Ordered by how many people hit each one at the paywall (PostHog,
// paywall_viewed + pro_feature_encountered, distinct people, 30 days to
// 2026-11-17): several recipes 34, imports 21, 4×6 cards 18, themes 8,
// branding 5, Customize 3. The cookbook discount opens no paywall, so it ends
// the list.
/** Pro in four lines, for an upgrade dialog that shows the plans to pick
    from: easy to scan beside the plans (Amelia, 2026-12-10). Says nothing
    PRO_BENEFITS doesn't. */
export const PRO_DIALOG_BENEFITS = [
  "4×6 cards and several recipes at once",
  "Every premium theme, yours to customize",
  "Unlimited imports",
  "No RecipePrinter branding on your prints",
];

/** Pro's one list, wherever Pro is described: the upgrade dialog, Add more
    recipes, Settings, /pricing and the FAQ (Amelia, 2026-12-10). */
export const PRO_BENEFITS = [
  BENEFIT_BY_REASON.multi_recipe,
  UNLIMITED_IMPORTS_BENEFIT,
  BENEFIT_BY_REASON.card_size,
  BENEFIT_BY_REASON.theme,
  NO_BRANDING_BENEFIT,
  BENEFIT_BY_REASON.font_size,
  // The first-cookbook discount goes with the single-book sale once Studio
  // is live (decision D3); cookbooks are Studio then.
  ...(STUDIO_LIVE ? [] : [COOKBOOK_BENEFIT]),
];

/**
 * The dialog's list: what opened it first, then every other benefit in
 * PRO_BENEFITS order. The whole list shows, with no "And more" (Amelia,
 * 2026-11-17). A benefit the title or body already says is left out, rather
 * than said twice.
 */
// The cookbook discount is still Pro's (PRO_BENEFITS, /account, /pricing),
// but the dialog doesn't list it: it was the one line in Pro's pitch about
// books, and people building a book read the dialog as the way to one. Pro
// members find it on the book's own price instead (Amelia, 2026-12-03).
const NOT_IN_DIALOG = new Set([COOKBOOK_BENEFIT]);

function splitBenefits(lead: string[], alreadySaid?: string): Pick<ProUpgradeCopy, "highlights"> {
  const highlights = lead.filter((benefit) => benefit !== alreadySaid && !NOT_IN_DIALOG.has(benefit));
  for (const benefit of PRO_BENEFITS) {
    if (benefit !== alreadySaid && !NOT_IN_DIALOG.has(benefit) && !highlights.includes(benefit)) highlights.push(benefit);
  }
  return { highlights };
}

/** Opened from a photo import that hit the free hourly limit. */
export const IMAGE_IMPORT_LIMIT_TRIGGER = "image_import_limit";
/** Opened from an import that didn't start because the free allowance is used up. */
export const IMPORT_LIMIT_TRIGGER = "import_limit";
/** Opened by a link or photo import that found more recipes than the free plan adds. */
export const MULTI_RECIPE_FOUND_TRIGGER = "multi_recipe_found";

/** Opened by clicking the "Printed with RecipePrinter" line on a card. */
export const REMOVE_BRANDING_TRIGGER = "remove_branding";

/**
 * What a lock was about, so the dialog can name it rather than pitch Pro in
 * general. Read by the page from the same settings `computeProLocks` reads.
 */
export interface ProLockDetail {
  /** What Customize theme has changed, by name and in the panel's order
      ("accent color", "text size"). */
  customized?: string[];
  /** The dialog can put these choices back itself (Print or download hit a
      lock that changing them clears): the body leaves out "or change it
      back" and the dialog offers it as its free way on instead. */
  revertable?: boolean;
  /** Add more can be answered with Change recipe instead: the deck keeps one
      recipe, a different one (`swapRecipe`). */
  swappable?: boolean;
  /** Print or download stopped on more than one recipe, and the recipe on
      screen can go to a job of its own while this one stays saved in
      Projects (`printOneOnItsOwn`). Only when this job is saved: otherwise
      leaving it would put the other recipes out of reach. */
  soloable?: boolean;
  /** The hourly photo limit stopped a photo import that "Try another way"
      can bring in as a link or pasted text instead (`tryAnotherImportWay`). */
  anotherWay?: boolean;
}

/**
 * The way to carry on without Pro that a paywall offers as an action, not
 * just a sentence (Amelia, 2026-12-10: every paywall offers a meaningful free
 * way on where one exists). The page owns what each kind does.
 *
 * - revert: put the Pro choices back to free ones (`revertProChoices`).
 * - swap: change the recipe on screen for another (`swapRecipe`).
 * - solo: print the recipe on screen on its own (`printOneOnItsOwn`).
 * - another_way: bring a photo the hourly limit stopped in as a link or
 *   pasted text (`tryAnotherImportWay`), which no hourly limit paces.
 * - buy_book: buy a book started before Studio once, at its original price,
 *   instead of Studio (`buyBookAndDownload`; lib/access/plans downloadOffer).
 *
 * Nothing is lost either way: revert has Undo, swap only removes the old
 * recipe once the new one lands, and solo leaves the saved job as it was.
 */
export type ProFreeWayKind = "revert" | "swap" | "solo" | "another_way" | "buy_book";
export interface ProFreeWay {
  kind: ProFreeWayKind;
  label: string;
}

/** "a", "a and b", "a, b and c". */
function listOf(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A lock's dialog says it's a lock. The title keeps the invitation's warmth,
 * each opening its own way (no two alike: a cook who meets several in one
 * session read a repeated "Ready to …?" as mockery, Amelia 2026-11-18), and
 * the line under it says what in this job is Pro and the free way on. An
 * invitation alone ("Make any theme your own") read as an ad that had popped
 * up, not the reason Print stopped, and never said which change it was about
 * (Amelia, 2026-11-19). No theme names: the theme picker shows none.
 */
function lockTitle(reason: ProLockReason, trigger: string, detail: ProLockDetail): string {
  switch (reason) {
    case "theme":
      return "This one's a Pro theme";
    case "card_size":
      return `Upgrade to ${lockVerb(trigger)} 4×6 recipe cards`;
    // What's locked and that upgrading is the way through (Amelia,
    // 2026-12-10, after "Upgrade to print 4×6 recipe cards"). The theme's
    // own title already says both.
    case "multi_recipe":
      return trigger === "add_more_recipes"
        ? "Upgrade to add more recipes"
        : `Upgrade to ${lockVerb(trigger)} several recipes at once`;
    case "font_size": {
      const changed = detail.customized ?? [];
      return changed.length && changed.length <= 2
        ? `Upgrade to ${lockVerb(trigger)} your new ${listOf(changed)}`
        : `Upgrade to ${lockVerb(trigger)} your custom look`;
    }
  }
}

/** What the cook was doing when the lock stopped it, as a verb. */
function lockVerb(trigger: string): string {
  return trigger === "download_button" ? "download" : "print";
}

function lockBody(reason: ProLockReason, trigger: string, detail: ProLockDetail): string {
  const verb = lockVerb(trigger);
  const back = !detail.revertable;
  switch (reason) {
    case "theme":
      return back
        ? `Get Pro to ${verb} with it, or pick a theme without a crown to ${verb} free.`
        : `Get Pro to ${verb} with it.`;
    case "card_size":
      return back
        ? `4×6 cards come with Pro. Get Pro to ${verb} them, or switch to Full page to ${verb} free.`
        : `4×6 cards come with Pro. Get Pro to ${verb} them.`;
    case "multi_recipe":
      if (trigger === "add_more_recipes")
        return detail.swappable
          ? "The free plan holds one recipe at a time. Get Pro to add more."
          : "The free plan holds one recipe at a time. Get Pro to add more, or use Change recipe to print a different one.";
      return `The free plan prints one recipe at a time. Get Pro to ${verb} them all together.`;
    case "font_size": {
      // Not "in Customize theme" or "reset the theme": a size can come from
      // the text bar, which Reset to theme defaults leaves alone.
      const changed = detail.customized ?? [];
      if (!changed.length)
        return back
          ? `Customize theme is part of Pro. Get Pro to ${verb} it as you set it up, or reset Customize theme to ${verb} free.`
          : `Customize theme is part of Pro. Get Pro to ${verb} it as you set it up.`;
      const them = changed.length > 1 ? "them" : "it";
      const what =
        changed.length <= 2
          ? `${capitalized(listOf(changed))} ${them === "them" ? "are" : "is"} part of Pro.`
          : `Customize theme is part of Pro, and you changed the ${listOf(changed)}.`;
      return back ? `${what} Get Pro to ${verb} it that way, or change ${them} back to ${verb} free.` : `${what} Get Pro to ${verb} it that way.`;
    }
  }
}

/**
 * The link at the end of a lock's body that carries on without Pro (Amelia,
 * 2026-12-07: blocked, with no idea how to get unblocked; 2026-12-10: every
 * paywall offers its free way on as an action). Names what will change. It
 * doesn't print on its own: Print has to run inside the cook's own press on
 * an iPhone, so the dialog closes on a deck that's ready.
 *
 * More than one recipe can't be "changed back" (the only fix in place would
 * be deleting recipes), so it gets Change recipe from Add more, and "print
 * just this one" from Print once the job is saved.
 */
function lockFreeWay(reasons: ProLockReason[], trigger: string, detail: ProLockDetail): ProFreeWay | undefined {
  if (reasons.length === 0) return undefined;
  if (reasons.includes("multi_recipe")) {
    if (trigger === "add_more_recipes") return detail.swappable ? { kind: "swap", label: "Or change this recipe instead" } : undefined;
    return detail.soloable ? { kind: "solo", label: `Or ${lockVerb(trigger)} just this recipe on its own` } : undefined;
  }
  if (!detail.revertable) return undefined;
  const revert = (label: string): ProFreeWay => ({ kind: "revert", label });
  if (reasons.length > 1) return revert("Or change those back to free ones");
  switch (reasons[0]) {
    case "theme":
      return revert("Or switch to the free Document theme");
    case "card_size":
      // The outcome, free (Amelia, 2026-12-10). Not "Print a full page":
      // it doesn't print by itself (see revertProChoices).
      return revert("Or switch to a full page for free");
    case "font_size": {
      const changed = detail.customized ?? [];
      if (changed.length === 0 || changed.length > 2) return revert("Or reset Customize theme");
      return revert(`Or change ${changed.length > 1 ? "them" : "it"} back`);
    }
    default:
      return undefined;
  }
}

/** Each Customize theme change as a part of a print ("a custom text size"). */
const CUSTOMIZED_PART: Record<string, string> = {
  "accent color": "a custom accent color",
  "band color": "one band color",
  utensil: "one utensil",
  layout: "the stacked layout",
  "text size": "a custom text size",
  "photo size": "a custom photo size",
};

/** One lock's parts of a print that uses several, as phrases: one each, so
    the list reads "a, b and c" rather than nesting an "and" inside it. */
function lockParts(reason: ProLockReason, detail: ProLockDetail): string[] {
  switch (reason) {
    case "theme":
      return ["a Pro theme"];
    case "card_size":
      return ["4×6 cards"];
    case "multi_recipe":
      return ["more than one recipe"];
    case "font_size":
      return detail.customized?.length
        ? detail.customized.map((setting) => CUSTOMIZED_PART[setting] ?? setting)
        : ["Customize theme"];
  }
}

/** Over the benefit list when the title already names the feature that
    opened the dialog, so the list is the rest of Pro. */
const ALSO_GET = "You'll also get";
/** Over the list when nothing narrower opened the dialog. */
const PRO_INCLUDES = "Pro includes";

/** A product picture beside the dialog's pitch: what the cook gets on paper,
    not a copy of the screen behind the dialog. */
export interface ProDialogImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** A mockup on a flat colour is shown whole on that colour, since cropping
      it to the panel cuts off half of what it shows; a photo fills. */
  backdrop?: string;
}

/** The flat colour the dialog's mockups are drawn on: they show whole on
    a panel of it, never cropped to fit (Amelia, 2026-12-10). */
const DIALOG_BACKDROP = "#e2e8f4";

export const PRO_DIALOG_IMAGES = {
  cards: {
    src: "/images/dialog-4x6-card.jpg",
    backdrop: DIALOG_BACKDROP,
    alt: "A recipe card measured 6 inches by 4",
    width: 1600,
    height: 2400,
  },
  themes: {
    src: "/images/dialog-themes-flat.jpg",
    alt: "One recipe printed as 4×6 cards in a grid of different themes",
    width: 1600,
    height: 2400,
  },
  several: {
    src: "/images/dialog-several-recipes-flat.jpg",
    backdrop: DIALOG_BACKDROP,
    alt: "A list of recipes in one print, each with its photo, under an Add more recipes button",
    width: 1600,
    height: 2400,
  },
  imports: {
    src: "/images/dialog-imports-flat.jpg",
    backdrop: DIALOG_BACKDROP,
    alt: "A recipe link pasted into RecipePrinter above the recipe it imported",
    width: 1600,
    height: 2400,
  },
  collection: {
    src: "/images/dialog-collection-library.jpg",
    backdrop: DIALOG_BACKDROP,
    alt: "A recipe collection of 48 recipes, each with its photo, from pumpkin bread to Nana's handwritten cookie card",
    width: 1600,
    height: 2400,
  },
  photo: {
    src: "/images/dialog-photo-import-arrow.jpg",
    backdrop: DIALOG_BACKDROP,
    alt: "A photo of a handwritten peanut butter cookie card and the recipe RecipePrinter read from it, 8 ingredients found",
    width: 1600,
    height: 2400,
  },
} satisfies Record<string, ProDialogImage>;

const IMAGE_BY_REASON: Record<ProLockReason, ProDialogImage> = {
  multi_recipe: PRO_DIALOG_IMAGES.several,
  card_size: PRO_DIALOG_IMAGES.cards,
  theme: PRO_DIALOG_IMAGES.themes,
  font_size: PRO_DIALOG_IMAGES.themes,
};

/** Every picture, for an opening with no one feature to show: they take turns. */
const ALL_DIALOG_IMAGES: ProDialogImage[] = [
  PRO_DIALOG_IMAGES.cards,
  PRO_DIALOG_IMAGES.themes,
  PRO_DIALOG_IMAGES.several,
  PRO_DIALOG_IMAGES.collection,
  PRO_DIALOG_IMAGES.photo,
];

export interface ProUpgradeCopy {
  title: string;
  /** A sentence or two under the title, when the title alone would leave a
      question open (what happened, and what the cook still has). */
  body?: string;
  /** Every benefit, with whichever triggered the dialog first. */
  benefits: string[];
  /** What the dialog lists: every benefit the title doesn't already say. */
  highlights: string[];
  ctaLabel: string;
  /** Over the benefit list: "You'll also get" when the title names one feature. */
  listHeading: string;
  /** The picture beside the pitch; with several, the cook steps through them. */
  images: ProDialogImage[];
  /** The body only says how to get the feature (or how to skip it), which a
      dialog showing the plans and the free way already says: it's left out
      there (Amelia, 2026-12-10: lighter dialogs). */
  bodyRestatesOffer?: boolean;
  /** A small link after the body that carries on without Pro: puts a lock's
      Pro choices back, changes the recipe, or prints one on its own
      (`ProFreeWay`). */
  freeWay?: ProFreeWay;
}

export const GENERIC_COPY: ProUpgradeCopy = {
  title: "Upgrade to RecipePrinter Pro",
  // Names recipe cards, the homepage's other tab from Cookbook: "your whole
  // recipe collection" read as a cookbook to people building one (Amelia,
  // 2026-12-03).
  body: "Print a whole stack of recipe cards at once, in any theme or size.",
  benefits: PRO_BENEFITS,
  ...splitBenefits([]),
  ctaLabel: "Get Pro",
  listHeading: PRO_INCLUDES,
  images: ALL_DIALOG_IMAGES,
};

/**
 * Everything the upgrade dialog says that depends on what opened it, derived
 * from the same `reasons` (see `activeProLockReasons`) and trigger that already
 * drive analytics, so the copy can't name a different reason than the click.
 *
 * The header's Upgrade button (`topbar_button`) has no blocked action to
 * reference, so it always gets the generic pitch — even if a locked theme or
 * card size happens to be selected at that moment.
 */
export function proUpgradeCopy(
  reasons: ProLockReason[],
  trigger: string,
  /** For `IMPORT_LIMIT_TRIGGER`: the allowance and when it resets. */
  importUsage?: { limit: number; nextFreeAt: number | null } | null,
  /** For `MULTI_RECIPE_FOUND_TRIGGER`: how many recipes the import found, and in what. */
  found?: { count: number; source: "url" | "image" | "text" } | null,
  /** For a lock: which theme, and what Customize theme changed. */
  detail: ProLockDetail = {},
): ProUpgradeCopy {
  if (trigger === MULTI_RECIPE_FOUND_TRIGGER && found && found.count > 1) {
    const where = found.source === "image" ? "in that photo" : found.source === "text" ? "in that text" : "on that link";
    return {
      title: `We found ${found.count} recipes ${where}`,
      // Opened from the picker's "Get all with Pro" (components/
      // FoundRecipesDialog). The recipes are held for this session, so
      // upgrading adds them without importing again; closing this goes back
      // to the picker.
      body: `Pro adds as many recipes at once as you like. Upgrade and we'll add all ${found.count}.`,
      benefits: [...PRO_BENEFITS].sort(
        (a, b) => Number(b === BENEFIT_BY_REASON.multi_recipe) - Number(a === BENEFIT_BY_REASON.multi_recipe),
      ),
      ...splitBenefits([], BENEFIT_BY_REASON.multi_recipe),
      ctaLabel: `Get Pro and add all ${found.count}`,
      listHeading: ALSO_GET,
      images: [PRO_DIALOG_IMAGES.several],
    };
  }
  if (trigger === IMPORT_LIMIT_TRIGGER) {
    const back = importUsage?.nextFreeAt
      ? ` They reset ${formatImportReturnDate(importUsage.nextFreeAt)}.`
      : "";
    return {
      // An invitation, not "that's a lot": nobody should feel told off for
      // using the app (Amelia, 2026-11-16).
      title: "Upgrade for unlimited imports",
      // What happened and when it comes back, nothing more: "you can still
      // edit…" and "Pro lets you keep importing" read as filler beside a
      // title and a list that already say it (Amelia, 2026-11-18).
      body: `You've used your ${importUsage?.limit ?? FREE_IMPORTS_PER_WINDOW} free imports.${back}`,
      benefits: PRO_BENEFITS,
      ...splitBenefits([], UNLIMITED_IMPORTS_BENEFIT),
      ctaLabel: "Get Pro",
      listHeading: ALSO_GET,
      images: [PRO_DIALOG_IMAGES.imports],
    };
  }
  if (trigger === IMAGE_IMPORT_LIMIT_TRIGGER) {
    return {
      // Says it's a limit that was reached, not only what Pro offers.
      title: "Upgrade to import more photos",
      body: `The free plan imports ${IMAGE_IMPORTS_PER_HOUR_FREE} photos an hour, and this hour's are used. Pro imports up to ${IMAGE_IMPORTS_PER_HOUR_PRO} an hour.`,
      benefits: PRO_BENEFITS,
      ...splitBenefits([]),
      ctaLabel: "Get Pro",
      listHeading: ALSO_GET,
      images: [PRO_DIALOG_IMAGES.photo],
      ...(detail.anotherWay ? { freeWay: { kind: "another_way", label: "Or try a link or pasted text instead" } } : {}),
    };
  }
  // Before the lock reasons: a locked card size can be selected at the same
  // moment, and it isn't what was clicked.
  if (trigger === REMOVE_BRANDING_TRIGGER) {
    return {
      title: "Upgrade to print without our branding",
      benefits: [NO_BRANDING_BENEFIT, ...PRO_BENEFITS.filter((b) => b !== NO_BRANDING_BENEFIT)],
      ...splitBenefits([], NO_BRANDING_BENEFIT),
      ctaLabel: "Get Pro and continue",
      listHeading: ALSO_GET,
      // No picture of an unbranded print yet: every picture takes a turn.
      images: ALL_DIALOG_IMAGES,
    };
  }
  if (trigger === "topbar_button" || reasons.length === 0) return GENERIC_COPY;
  const triggered = new Set(reasons.map((reason) => BENEFIT_BY_REASON[reason]));
  // Stable sort: triggered benefits first, everything else keeps its place.
  const benefits = [...PRO_BENEFITS].sort((a, b) => Number(triggered.has(b)) - Number(triggered.has(a)));
  // A single lock's title names its benefit, so the list leaves it out and
  // reads as the rest of Pro.
  const single = reasons.length === 1 ? reasons[0] : null;
  const alreadySaid = single ? BENEFIT_BY_REASON[single] : undefined;
  const verb = lockVerb(trigger);
  const freeWay = lockFreeWay(reasons, trigger, detail);
  return {
    title: single ? lockTitle(single, trigger, detail) : "A few Pro touches in this print",
    body: single
      ? lockBody(single, trigger, detail)
      : `It uses ${listOf(reasons.flatMap((reason) => lockParts(reason, detail)))}. Get Pro to ${verb} it just as you set it up${
          freeWay ? "." : `, or change those back to ${verb} free.`
        }`,
    freeWay,
    bodyRestatesOffer: Boolean(single),
    benefits,
    ...splitBenefits(benefits.filter((benefit) => triggered.has(benefit)), alreadySaid),
    ctaLabel: trigger === "print_button" ? "Get Pro and print" : "Get Pro and continue",
    listHeading: single ? ALSO_GET : PRO_INCLUDES,
    images: reasons.map((reason) => IMAGE_BY_REASON[reason]).filter((image, i, all) => all.indexOf(image) === i),
  };
}

/**
 * A Pro dialog's heading and reason, said for both plans, for a dialog that
 * offers Pro and Studio side by side (lib/upgradeOffer.ts "choice"). Its
 * heading stays the same whichever plan is picked (Amelia, 2026-12-10), so
 * it can't say "with Pro" while Studio is selected.
 */
export function forBothPlans(text: string): string;
export function forBothPlans(text: string | undefined): string | undefined;
export function forBothPlans(text: string | undefined): string | undefined {
  if (!text) return text;
  return text
    .replace(/ with Pro$/, "")
    .replace(/\bGet Pro to /g, "Upgrade to ")
    .replace(/\bGet Pro\b/g, "Upgrade")
    .replace(/\bcome with Pro\b/g, "come with Pro and Studio")
    .replace(/\bpart of Pro\b/g, "part of Pro and Studio")
    .replace(/\bPro adds\b/g, "Pro and Studio add")
    .replace(/\bPro imports\b/g, "Pro and Studio import");
}
