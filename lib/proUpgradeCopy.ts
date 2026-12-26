import type { ProLockReason } from "@/lib/recipePrinterPurchases";
import {
  COOKBOOK_DISCOUNT_BENEFIT,
  NO_BRANDING_BENEFIT,
  PRO_BENEFIT_BY_REASON,
  PRO_BENEFITS,
  UNLIMITED_IMPORTS_BENEFIT,
  PRINT_TOGETHER_BENEFIT, proLedBenefit, proLedBenefits, studioBenefits,
} from "@/lib/planBenefits";
import { IMAGE_IMPORTS_PER_HOUR_FREE, IMAGE_IMPORTS_PER_HOUR_PRO } from "@/lib/imageImportQuota";
import {
  FREE_IMPORTS_PER_WINDOW,
  formatImportReturnDate,
} from "@/lib/freeImports";

// Each plan's benefit lines live in lib/planBenefits.ts, the one list every
// pricing and upgrade surface reads.
const BENEFIT_BY_REASON = PRO_BENEFIT_BY_REASON;
const COOKBOOK_BENEFIT = COOKBOOK_DISCOUNT_BENEFIT;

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

/** Opened from the settings panel's banner over changes that are Pro
    (components/print/ProChangeBanner.tsx). Reads as Print's lock does, and
    never prints on its own once bought. */
export const CUSTOMIZE_TRIGGER = "customize_banner";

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
  /** Out of imports, signed in: Your recipes holds what they've imported
      before, to add again without an import (`openYourRecipes`). */
  reusable?: boolean;
  /** Out of imports in a cookbook with nothing to reuse: the example cookbook. */
  exampleBook?: boolean;
  /** The branding was pressed while something else in the job is Pro's, so
      printing it as it stands isn't free. */
  otherLocks?: boolean;
  /** How a dialog that stops a print shows its plans: Pro first unless
      lib/cardPlansTest gave this browser both side by side. */
  cardPlans?: "both" | "pro";
  /** They're working on a cookbook, not printing: a design change's words are
      about the book (`bookDesignCopy`; Amelia, 2026-12-26). */
  inCookbook?: boolean;
  /** The recipes in this job, for the count in "Print all 3 recipes at once". */
  recipes?: StackRecipe[];
  /** How many different recipes this tab has printed or downloaded one at a
      time today (lib/soloPrintCount.ts), read when the dialog opened. From 2,
      Add more speaks to that ("Print the rest all at once"). */
  printedOneAtATime?: number;
}

/** One recipe in this job. */
export interface StackRecipe {
  title: string;
}

/** Add more names the cook's own run of one-at-a-time prints from this many
    (never for 0 or 1: one print is just a print). */
export const PRINTED_ONE_AT_A_TIME_FROM = 2;

/** The count Add more speaks to, or 0 when it shouldn't. */
export function printedOneAtATimeShown(detail: Pick<ProLockDetail, "printedOneAtATime">): number {
  const count = detail.printedOneAtATime ?? 0;
  return count >= PRINTED_ONE_AT_A_TIME_FROM ? count : 0;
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
 * - reuse: out of imports, add a recipe they already have from Your recipes
 *   (`openYourRecipes`), which is a copy, not an import.
 * - example: out of imports in a cookbook with nothing to reuse, the example
 *   cookbook (`openCookbookExample`), so the dialog isn't a dead end.
 * - add_one: a link held several recipes: back to the picker, with the recipe
 *   picked still picked, to add one (components/FoundRecipesDialog).
 * - keep_branding: the line was pressed: leave it on, which is free to print.
 * - buy_book: buy a book started before Studio once, at its original price,
 *   instead of Studio (`buyBookAndDownload`; lib/access/plans downloadOffer).
 *
 * Nothing is lost either way: revert has Undo, swap only removes the old
 * recipe once the new one lands, and solo leaves the saved job as it was.
 */
export type ProFreeWayKind = "revert" | "swap" | "solo" | "another_way" | "buy_book" | "reuse" | "example" | "add_one" | "keep_branding";
export interface ProFreeWay {
  kind: ProFreeWayKind;
  /** On its own, under the button of a cookbook's dialog. */
  label: string;
  /** The same as a whole sentence, for a Pro-led dialog, where it finishes
      the line under the title and is its link (Amelia, 2026-12-24). */
  sentence?: string;
  /** Going back to a free theme also shows the themes, to choose from. */
  pickTheme?: boolean;
}

/** "a", "a and b", "a, b and c". */
export function listOf(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A lock's title says what the cook gets to do now, in their words: the title
 * promises and the body explains (Amelia, 2026-12-15). Before that each title
 * named the lock ("Upgrade to print 4×6 recipe cards"), which read as the
 * wall they'd hit rather than the thing they wanted. The body still says
 * plainly what in this job is Pro and the free way on: an invitation alone
 * ("Make any theme your own") read as an ad that had popped up, not the
 * reason Print stopped (Amelia, 2026-11-19).
 *
 * No two titles open the same way (a cook who meets several in one session
 * read a repeated "Ready to …?" as mockery, Amelia 2026-11-18): most start
 * with the verb they pressed, so each turns a different way straight after
 * it. No theme names: the theme picker shows none.
 */
function lockTitle(reason: ProLockReason, trigger: string, detail: ProLockDetail): string {
  const verb = capitalized(lockVerb(trigger));
  switch (reason) {
    case "theme":
      return `${verb} with this theme`;
    case "card_size":
      return `${verb} this as a 4×6 recipe card`;
    case "multi_recipe": {
      if (trigger === "add_more_recipes")
        return printedOneAtATimeShown(detail) ? "Print the rest all at once" : "Print all your recipes at once";
      const count = detail.recipes?.length ?? 0;
      if (count === 2) return `${verb} both recipes at once`;
      return count > 1 ? `${verb} all ${count} recipes at once` : `${verb} all your recipes at once`;
    }
    case "font_size":
      // Never a list of what changed (Amelia, 2026-12-24).
      return `${verb} with your customizations`;
  }
}

/** What the cook was doing when the lock stopped it, as a verb. */
function lockVerb(trigger: string): string {
  return trigger === "download_button" ? "download" : "print";
}

/** Recipe apps' lock: this account already has its one free recipe. */
export const PRINT_ALL_TITLE = "Print all your recipes at once";
export const PRINT_ALL_CONTEXT = "Printing several recipes at once is included with Pro. One at a time is free.";

/**
 * A lock's line under its title: what in this job is Pro's, then what is still
 * free (Amelia, 2026-12-24). Someone stopped at Print has to be able to tell
 * that printing itself isn't what they'd be paying for. `freeNote` stands in
 * for the free way's own link (`ProFreeWay.sentence`) where there's none.
 */
function lockContext(reasons: ProLockReason[], trigger: string): Pick<ProUpgradeCopy, "context" | "freeNote"> {
  const verb = lockVerb(trigger);
  if (reasons.length > 1) {
    return {
      context: `${capitalized(listOf(reasons.map((reason) => LOCKED_PART[reason])))} are included with Pro.`,
      freeNote: `One full page in a free theme is free to ${verb}.`,
    };
  }
  switch (reasons[0]) {
    case "theme":
      return { context: "This theme is included with Pro.", freeNote: `Themes without a crown are free to ${verb}.` };
    case "card_size":
      return { context: "4×6 cards are included with Pro.", freeNote: `Full pages are free to ${verb}.` };
    case "multi_recipe":
      return trigger === "add_more_recipes"
        ? { context: "Adding more recipes is included with Pro and Studio.", freeNote: "Printing one at a time is free." }
        : { context: `${capitalized(verb)}ing several recipes at once is included with Pro.`, freeNote: "One at a time is free." };
    case "font_size":
      return { context: "Recipe customization is included with Pro.", freeNote: `The theme's own look is free to ${verb}.` };
  }
  return {};
}

/** Add more, and several recipes stopped at Print or Download, in a Pro-led
    dialog. Add more is someone deciding what to make, so both plans are there
    to pick from; at Print they're making recipe pages, so Pro leads. */
function severalRecipes(trigger: string, cardPlans: "both" | "pro"): Partial<ProUpgradeCopy> {
  if (trigger === "add_more_recipes") {
    return {
      proLedTitle: "Add more recipes",
      studioLed: studioBenefits(proLedBenefit("multi_recipe")),
      proLedPlans: "both",
    };
  }
  return {
    proLed: [PRINT_TOGETHER_BENEFIT, ...proLedBenefits("multi_recipe").slice(1)],
    studioLed: studioBenefits(PRINT_TOGETHER_BENEFIT),
    proLedPlans: cardPlans,
  };
}

/**
 * Customizing a cookbook, or a Pro theme in one, from the settings banner:
 * nobody pressed Print there, so nothing says it (Amelia, 2026-12-26). A
 * book has no card size to unlock.
 */
function bookDesignCopy(reasons: ProLockReason[], freeWay: ProFreeWay | undefined): Partial<ProUpgradeCopy> {
  const theme = reasons.includes("theme");
  const customized = reasons.includes("font_size");
  const parts = reasons.filter((reason) => reason === "theme" || reason === "font_size");
  const free = theme ? (customized ? "Use a free theme and its default settings" : "Choose a free theme") : "Use default settings";
  return {
    title: customized || !theme ? "Customize your cookbook" : "Use this theme in your cookbook",
    context: parts.length > 1 ? "This theme and recipe customization are included with Pro." : theme ? "This theme is included with Pro." : "Recipe customization is included with Pro.",
    freeNote: theme ? "Themes without a crown are free to use." : "The theme's own look is free to use.",
    ctaLabel: customized || !theme ? "Get Pro and customize" : "Get Pro and use this theme",
    ...(freeWay ? { freeWay: { ...freeWay, sentence: free } } : {}),
  };
}

const LOCKED_PART: Record<ProLockReason, string> = {
  theme: "this theme",
  card_size: "4×6 cards",
  multi_recipe: "several recipes at once",
  font_size: "recipe customization",
};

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
      if (trigger === "add_more_recipes") {
        // The free way is the swap link when there is one; otherwise the
        // body names Change recipe itself.
        const orSwap = detail.swappable ? "" : " Or use Change recipe to print a different one.";
        const printed = printedOneAtATimeShown(detail);
        return printed
          ? `You've printed ${printed} recipes one at a time today. With Pro, add the rest and print them together.${orSwap}`
          : `Add more recipes to your print instead of importing and printing each one separately.${orSwap}`;
      }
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
    if (trigger === "add_more_recipes") return detail.swappable ? { kind: "swap", label: "Or replace current recipe instead", sentence: "Replace this recipe for free" } : undefined;
    return detail.soloable ? { kind: "solo", label: `Or ${lockVerb(trigger)} just this recipe on its own`, sentence: reasons.length === 1 ? `${capitalized(lockVerb(trigger))} one recipe for free` : `${capitalized(lockVerb(trigger))} just this one.` } : undefined;
  }
  if (!detail.revertable) return undefined;
  const revert = (label: string, sentence: string): ProFreeWay => ({ kind: "revert", label, sentence });
  const verb = capitalized(lockVerb(trigger));
  if (reasons.length > 1) {
    // Everything Pro in the job goes back together, so the next press never
    // meets another paywall.
    const what = reasons.includes("card_size") ? "a full page " : "";
    const how = reasons.includes("theme") ? "a free theme" : "default settings";
    return revert("Or change those back to free ones", `${verb} ${what}with ${how}`);
  }
  switch (reasons[0]) {
    case "theme":
      return { ...revert("Or switch to the free Document theme", "Choose a free theme"), pickTheme: true };
    case "card_size":
      return revert("Or switch to a full page for free", `${verb} a full page for free`);
    case "font_size": {
      const changed = detail.customized ?? [];
      const label = changed.length === 0 || changed.length > 2 ? "Or reset Customize theme" : `Or change ${changed.length > 1 ? "them" : "it"} back`;
      return revert(label, "Use default settings");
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
  layout: "a custom layout",
  "text size": "a custom text size",
  "photo size": "a custom photo size",
  "art size": "a custom art size",
  scale: "a custom scale",
  "title font": "a custom title font",
  "body font": "a custom body font",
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

/** The hourly photo allowance either paid plan raises (CookPilot's own
    number, lib/imageImportQuota.ts). */
const MORE_PHOTOS_BENEFIT = `Import up to ${IMAGE_IMPORTS_PER_HOUR_PRO} recipe photos an hour`;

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
  /** How far the zoomed mockup sits down the phone's short band, when its
      top would otherwise crowd the band's edge (Amelia, 2026-12-18). */
  phoneShift?: string;
  /** Drawn running off its bottom edge, so it has to sit on the panel's. */
  runsOff?: boolean;
  /** A wide version for the phone's short band, drawn to fill it, so the
      band shows the whole idea rather than a zoomed slice of the tall
      picture (Amelia, 2026-12-19). */
  phoneSrc?: string;
}

/** The flat colour the dialog's mockups are drawn on: they show whole on
    a panel of it, never cropped to fit (Amelia, 2026-12-10). */
const DIALOG_BACKDROP = "#e2e8f4";

export const PRO_DIALOG_IMAGES = {
  cards: {
    src: "/images/dialog-4x6-card.jpg",
    phoneSrc: "/images/dialog-4x6-card-phone.jpg",
    backdrop: DIALOG_BACKDROP,
    alt: "A recipe card measured 6 inches by 4",
    width: 1600,
    height: 2400,
  },
  themes: {
    src: "/images/dialog-themes-flat.jpg",
    phoneSrc: "/images/dialog-themes-phone.jpg",
    alt: "One recipe printed as 4×6 cards in a grid of different themes",
    width: 1600,
    height: 2400,
  },
  several: {
    src: "/images/dialog-several-recipes-flat.jpg",
    backdrop: DIALOG_BACKDROP,
    // Room above the Add more button; the list runs off the bottom instead.
    phoneShift: "18px",
    runsOff: true,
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
    phoneSrc: "/images/dialog-photo-import-band.jpg",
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

export interface ProUpgradeCopy {
  title: string;
  /** Instead of `title` beside the plans, in a cookbook too. */
  proLedTitle?: string;
  /** Under the title of a Pro-led dialog: what here is Pro's, or which limit
      was reached (Amelia, 2026-12-24). None where no one thing opened it. */
  context?: string;
  /** What's still free, after `context`, when there's no free way to link. */
  freeNote?: string;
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
  /** All of Pro for a Pro-led dialog, what opened it first
      (lib/planBenefits `proLedBenefits`). */
  proLed?: readonly string[];
  /** Studio's list, what opened the dialog first (lib/planBenefits
      `studioBenefits`). */
  studioLed?: readonly string[];
  /** Which plans a Pro-led dialog puts forward (Amelia, 2026-12-24): "both"
      as equals to pick from, or "pro" with Studio at its foot. Either way one
      billing period covers both plans, and the free way is an accent text
      action. Unset, a dialog keeps Studio at its foot with a period of its
      own. */
  proLedPlans?: "both" | "pro";
  /** A book started before Studio, at its download: the dialog is two cards,
      buying this book once at `price` and Studio (lib/studioUpgradeCopy
      bookOrStudioCopy), with no picture. */
  bookOnce?: { price: string; until?: string };
}

export const GENERIC_COPY: ProUpgradeCopy = {
  // What Pro is for (PLAN_TAGLINE.pro, "faster, personalized printing"), as
  // what the cook gets to do (Amelia, 2026-12-15).
  title: "Print your recipes faster and make them your own",
  // Names recipe cards, the homepage's other tab from Cookbook: "your whole
  // recipe collection" read as a cookbook to people building one (Amelia,
  // 2026-12-03).
  body: "Add a whole stack and print once, as full pages or 4×6 cards in any theme.",
  benefits: PRO_BENEFITS,
  ...splitBenefits([]),
  ctaLabel: "Get Pro",
  listHeading: PRO_INCLUDES,
  // Pro in one picture: several recipes, printed together.
  images: [PRO_DIALOG_IMAGES.several],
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
  const cardPlans = detail.cardPlans ?? "pro";
  if (trigger === MULTI_RECIPE_FOUND_TRIGGER && found && found.count > 1) {
    const where = found.source === "image" ? "in that photo" : found.source === "text" ? "in that text" : "on that link";
    return {
      title: `We found ${found.count} recipes ${where}`,
      context: `Add all ${found.count} recipes together with Pro or Studio.`,
      freeNote: "One at a time is free.",
      proLed: proLedBenefits("multi_recipe"),
      studioLed: studioBenefits(proLedBenefit("multi_recipe")),
      proLedPlans: "both",
      freeWay: { kind: "add_one", label: "Or add one recipe for free", sentence: "Add one recipe for free" },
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
      title: "Import as many recipes as you like",
      // A Pro-led dialog asks what they came for (Amelia's layout, 2026-12-24).
      proLedTitle: "Need more imports?",
      // What happened, then when it comes back (Amelia, 2026-12-21).
      context: `You've used all ${importUsage?.limit ?? FREE_IMPORTS_PER_WINDOW} free imports.${
        importUsage?.nextFreeAt ? ` They reset ${formatImportReturnDate(importUsage.nextFreeAt)}.` : ""
      }`,
      proLed: proLedBenefits("imports"),
      studioLed: studioBenefits(proLedBenefit("imports")),
      proLedPlans: "both",
      // What happened and when it comes back, nothing more: "you can still
      // edit…" and "Pro lets you keep importing" read as filler beside a
      // title and a list that already say it (Amelia, 2026-11-18).
      body: `You've used your ${importUsage?.limit ?? FREE_IMPORTS_PER_WINDOW} free imports.${back}`,
      ...(detail.reusable
        ? { freeWay: { kind: "reuse", label: "Or add a recipe you've already imported", sentence: "Add a recipe you've already imported" } }
        : detail.exampleBook
          ? { freeWay: { kind: "example", label: "Or see an example cookbook", sentence: "See an example cookbook" } }
          : {}),
      benefits: PRO_BENEFITS,
      ...splitBenefits([], UNLIMITED_IMPORTS_BENEFIT),
      ctaLabel: "Get Pro",
      listHeading: ALSO_GET,
      images: [PRO_DIALOG_IMAGES.imports],
    };
  }
  if (trigger === IMAGE_IMPORT_LIMIT_TRIGGER) {
    return {
      // The title is what they get; the body says it's a limit that was
      // reached (Amelia, 2026-12-15).
      title: "Import more photos this hour",
      proLedTitle: "Import more recipe photos",
      context: `You've used your ${IMAGE_IMPORTS_PER_HOUR_FREE} free photos this hour. Pro and Studio include ${IMAGE_IMPORTS_PER_HOUR_PRO} an hour.`,
      proLed: [MORE_PHOTOS_BENEFIT, ...proLedBenefits("imports")],
      studioLed: studioBenefits(MORE_PHOTOS_BENEFIT, proLedBenefit("imports")),
      proLedPlans: "both",
      body: `The free plan imports ${IMAGE_IMPORTS_PER_HOUR_FREE} photos an hour, and this hour's are used. Pro imports up to ${IMAGE_IMPORTS_PER_HOUR_PRO} an hour.`,
      benefits: PRO_BENEFITS,
      ...splitBenefits([]),
      ctaLabel: "Get Pro",
      listHeading: ALSO_GET,
      images: [PRO_DIALOG_IMAGES.photo],
      ...(detail.anotherWay ? { freeWay: { kind: "another_way", label: "Or try a link or pasted text instead", sentence: "Import from a link or text" } } : {}),
    };
  }
  // Before the lock reasons: a locked card size can be selected at the same
  // moment, and it isn't what was clicked.
  if (trigger === REMOVE_BRANDING_TRIGGER) {
    return {
      title: detail.inCookbook ? "Remove RecipePrinter branding" : "Print without RecipePrinter branding",
      context: "Removing branding is included with Pro.",
      ...(detail.otherLocks
        ? {}
        : {
            freeWay: {
              kind: "keep_branding" as const,
              label: "Or print with branding for free",
              sentence: detail.inCookbook ? "Keep the branding" : "Print with branding for free",
            },
          }),
      proLed: proLedBenefits("branding"),
      studioLed: studioBenefits(proLedBenefit("branding")),
      proLedPlans: cardPlans,
      benefits: [NO_BRANDING_BENEFIT, ...PRO_BENEFITS.filter((b) => b !== NO_BRANDING_BENEFIT)],
      ...splitBenefits([], NO_BRANDING_BENEFIT),
      ctaLabel: "Get Pro and remove branding",
      listHeading: ALSO_GET,
      // No picture of an unbranded print yet: a finished card stands in.
      images: [PRO_DIALOG_IMAGES.cards],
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
  const ledBy = reasons.map((reason) => (reason === "font_size" ? "theme" : reason));
  const freeWay = lockFreeWay(reasons, trigger, detail);
  return {
    title: single ? lockTitle(single, trigger, detail) : `${capitalized(verb)} it exactly as you set it up`,
    ...lockContext(reasons, trigger),
    proLed: proLedBenefits(...ledBy),
    studioLed: studioBenefits(...ledBy.map(proLedBenefit)),
    proLedPlans: cardPlans,
    ...(single === "multi_recipe" ? severalRecipes(trigger, cardPlans) : {}),
    body: single
      ? lockBody(single, trigger, detail)
      : `It uses ${listOf(reasons.flatMap((reason) => lockParts(reason, detail)))}. Get Pro to ${verb} it just as you set it up${
          freeWay ? "." : `, or change those back to ${verb} free.`
        }`,
    freeWay,
    // Add more's line says what Pro saves them, not how to get it, so it
    // shows beside the plans (Amelia's mockup, 2026-12-18).
    bodyRestatesOffer: Boolean(single) && trigger !== "add_more_recipes",
    benefits,
    ...splitBenefits(benefits.filter((benefit) => triggered.has(benefit)), alreadySaid),
    ctaLabel:
      trigger === "add_more_recipes"
        ? "Get Pro and add recipes"
        : trigger === "print_button"
          ? "Get Pro and print"
          : trigger === "download_button"
            ? "Get Pro and download"
            : "Get Pro and continue",
    listHeading: single ? ALSO_GET : PRO_INCLUDES,
    images: reasons.map((reason) => IMAGE_BY_REASON[reason]).filter((image, i, all) => all.indexOf(image) === i),
    ...(trigger === CUSTOMIZE_TRIGGER && detail.inCookbook ? bookDesignCopy(reasons, freeWay) : {}),
  };
}
