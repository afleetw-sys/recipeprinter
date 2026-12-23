import type { PostHog } from "posthog-js";
import { isProductionRuntime } from "@/lib/appEnvironment";
import { currentBrowserApp, type BrowserApp } from "@/lib/browserApp";
import type { PrintAttemptEnd } from "@/lib/printAttempt";
import type { PrintLoadState } from "@/lib/printLoadState";
import { sessionStore } from "@/lib/storage";
import {
  type Attribution,
  type AttributionInput,
  categoryOf,
  isAiTraffic,
  isExternalSource,
  resolveAttribution,
} from "@/lib/attribution";
import type {
  BotWallVendor,
  CookbookPresetId,
  ImportFailureCode,
  ImportMethod,
  PrintCardSize,
  RecipePrintTemplate,
} from "@/types/recipe";
import type { FeedbackSource, FeedbackType } from "@/lib/feedback";
import type { MeterStage, MeterStageTimes } from "@/lib/importMeter";
import type { ImportFileKind, ImportTiming } from "@/lib/importTiming";
import type { ReplaceRoute } from "@/lib/replaceIntent";

/**
 * Where an import's time went (audit F1, 2026-11-12): the meter's stages, the
 * parse itself (`parseMs`, every source), and for a link the route's breakdown
 * of it. Durations in whole ms, one warm/cold flag and a count, nothing else.
 * A field is absent, never 0, when that step didn't run. On the import's own
 * event only, not on a roundup's `extra` ones.
 */
type ImportTimingProps = MeterStageTimes &
  ImportTiming & {
    parseMs?: number;
    /** 1 for the first import this page load began, 2 for the next (lib/importTiming). */
    importIndex?: number;
  };
import type { CookbookExportFailureStage } from "@/lib/cookbookPdfExport";

/** Answers to the upgrade dialog's one-tap "Not upgrading today?" question. */
export type ProDeclineReason =
  | "too_expensive"
  | "no_more_subscriptions"
  | "free_is_enough"
  | "not_used_enough"
  // No longer offered (removed 2026-11-07); kept so past events still read.
  | "just_looking"
  | "other";

/** Answers to "Why did you cancel?" (components/ProCancelReasonHost.tsx). */
export type ProCancelReason =
  | "printed_what_i_needed"
  | "not_used_enough"
  | "too_expensive"
  | "something_didnt_work"
  | "other";

/** What product a paywall or purchase refers to. "premium_template" is kept
 *  for historical event compatibility — new template purchases no longer
 *  happen (see lib/premiumTemplates.ts), but old PostHog data stays readable
 *  under that value. New purchases are "pro" or "cookbook". A gift bought for
 *  someone else is the product it gives, flagged `gift` (lib/giftProduct.ts). */
type PurchasedProduct = "premium_template" | "cookbook" | "pro" | "studio" | "studio_addon" | "import_pack";

/** What every purchase event may add to say where the sale came from
 *  (docs/import-packs.md, "Measuring it"). */
interface PurchaseDoor {
  /** The upgrade door it was bought from, as `paywall_viewed`'s trigger
   *  ("import_limit" for the import limit dialog). Pro, Studio and import
   *  packs; not sent before 2026-12-20. */
  trigger?: string;
  /** Import packs: how many this browser knows the account bought before this
   *  one (0 = a first pack, as far as it knows). */
  packsBefore?: number;
}

/** The Pro-only capability a Free user ran into. Named narrowly enough to be
 *  useful in a funnel ("which feature drives upgrades") without carrying any
 *  recipe content. */
type ProFeature =
  | "theme"
  | "card_size"
  | "font_size"
  | "photo"
  | "batch_print"
  | "advanced_layout"
  | "image_imports"
  | "imports"
  | "no_branding";

/**
 * Why an import failed, as a small closed vocabulary rather than a free-text
 * message. The raw message still rides along as `reason` for a human reading a
 * single event, but only these buckets are groupable — so "how often does the
 * photo parser find nothing" is a chart instead of a session-replay hunt.
 *   - blocked / not_found: the source site refused us or 404'd (URL only).
 *   - no_recipe: we reached the parser and it found no recipe in the input.
 *   - search_page: the link was a page of results, not a recipe page. Answered
 *     from the URL alone, so the parser was never asked.
 *   - rate_limited: the caller's hourly parse quota was reached (waiting fixes
 *     it) — kept distinct from no_recipe so a quota wall isn't miscounted as
 *     "the parser found nothing".
 *   - no_files: the import was submitted with nothing usable selected — the
 *     "Choose at least one photo" dead-end, tracked so that class of bug is a
 *     number instead of a session replay.
 *   - decode_failed: the browser couldn't even read the chosen image.
 *   - too_large: the image was still over budget after resizing.
 *   - backend_unavailable: auth / App Check / Functions config failure, or the
 *     function itself crashed. `errorDetail` carries the raw error.
 *   - security_check: refused because this browser can't get an App Check
 *     token (reCAPTCHA failing behind a VPN or blocker).
 *   - network: the request never got an answer (the connection dropped).
 *   - timeout: the parser ran past its deadline.
 *   - unknown: anything we didn't classify.
 */
/**
 * Which door an import came through.
 *
 * `home` is the front door's importer, `capture` an SEO landing page's block —
 * both of which hand the payload to the print page rather than parsing it.
 * `rail` is the paste field at the end of the print page's page list, and
 * `dialog` its Add-recipe dialog. The pair that matters is rail against home:
 * one is adding in place, the other is the round trip this work exists to end.
 */
/** `welcome`: the new cookbook welcome's old recipe step, until 2026-12-22; its last step is the Add dialog now, so `dialog`. */
export type ImportSurface = "home" | "capture" | "rail" | "dialog" | "welcome";

/**
 * Which kind of project an import fills, on the import events. Both products
 * share one import path, so without this a cookbook's recipes and a recipe
 * card's were indistinguishable. `cookbookId` is the book's project id (a
 * random id, nothing personal), so imports can be counted per book and set
 * against that book's `cookbook_export_ready`. Absent on imports that start
 * before any project exists (the homepage and landing-page hand-offs count
 * their attempt there, and the parse that follows on /print carries it).
 */
export interface ImportContextProps {
  context: "cookbook" | "recipe_cards";
  cookbookId?: string;
}

/**
 * Declared in types/recipe, where `QueueItem.errorCode` and `ParseError.failure`
 * are typed on it too — it is domain vocabulary that this file happens to bucket
 * events by, not an analytics invention. It lived here until 2026-09-12, which
 * is what made types/recipe.ts import from lib/analytics: the bottom layer
 * reaching up for a type it owns. Re-exported so the call sites that take it
 * alongside `track` are unaffected.
 */
export type { ImportFailureCode } from "@/types/recipe";

/**
 * Every event RecipePrinter sends, with its required properties.
 *
 * Keeping this a closed map is the point: `track()` won't compile for an
 * event name or property that isn't declared here, so the dashboard can't
 * silently fill up with `print_done`, `printCompleted` and `print-complete`
 * as three separate things measuring the same moment. The property types are
 * borrowed from the real domain types rather than restated as strings, so a
 * new card size or import method can't drift out of sync with what we record.
 */
export type ChangeRecipeSource = "toolbar" | "tip" | "after_print_toast" | "add_more_choice";

type EventProps = {
  // ---- Device actions --------------------------------------------------
  /**
   * Best-effort only: browsers do not expose completed OS screenshots. This
   * records a screenshot keyboard shortcut when the OS lets the page see it.
   * PostHog's automatic event properties provide browser, OS and device type.
   */
  screenshot_shortcut_detected: {
    shortcut: "macos_full_screen" | "macos_selection" | "macos_screenshot_app" | "print_screen" | "windows_snipping_tool";
  };

  // ---- Import ----------------------------------------------------------
  // Fired as a trio so failures are visible. Recording only successes makes
  // a broken parser look identical to a visitor who wandered off: a pageview,
  // no print, no explanation. `hostname` is what tells us which recipe sites we
  // choke on, and it stays the dimension all three are grouped by.
  //
  // The full URL rides on `recipe_import_started` and nowhere else. That is a
  // deliberate narrowing of the rule this comment used to state — hostname only,
  // "never the full URL, that's what someone is cooking" — and it is worth being
  // honest about the trade. The failure it was costing us is the one a hostname
  // cannot describe: a parse that returns SUCCESS and hands back a mangled
  // recipe. Nothing in the event stream distinguishes that from a good import,
  // the replay cannot be read for it either (`maskAllInputs` masks the box the
  // link was typed into, by design), and "some page on allrecipes.com" is not a
  // page anyone can open and reproduce. One exact URL is.
  //
  // What that means in practice: a recipe URL a cook pasted is now readable in
  // PostHog by anyone who can read PostHog. That was already true of the failed
  // ones — `lib/failedImportCapture.ts` has stored them in `debugInbox` for the
  // same reason for as long as it has existed — so what changes is the
  // successful ones join them, in a system with the same readers.
  /**
   * A cook handed an import over, and which door they came through.
   *
   * Every import finishes on the print page now — the home page and the SEO
   * capture blocks stash the payload and navigate rather than parsing anything
   * themselves — so `$current_url` reads "/print" on all three events below
   * whatever surface the cook actually used. This is the only thing that can
   * tell "pasted at the end of the page rail" apart from "walked back to the
   * home page for the second recipe", which is the question the launcher change
   * turns on: adding in place only beats the Back button if people find it.
   *
   * Fires at the point of handoff, so it counts intent rather than success, and
   * `recipe_import_started` remains the parse-side denominator.
   */
  recipe_import_submitted: { surface: ImportSurface; source: ImportMethod };
  /**
   * An import was accepted and parsing began. The denominator.
   *
   * Fired immediately before the parser is called, so it is on record whatever
   * the parse then does — including returning a "successful" recipe that is
   * wrong, which is the case this event's `url` exists to make reproducible.
   */
  recipe_import_started: {
    source: ImportMethod;
    /** What the import is filling. See `ImportContextProps`. */
    context?: ImportContextProps["context"];
    cookbookId?: string;
    hostname?: string;
    /**
     * The queue item's id (`lib/ids.ts` `uid()`), not a new identifier minted
     * for analytics. It is the same id the deck row, the retry and the failure
     * capture already use for this import, so an event here and a row on screen
     * are the same thing rather than two things that have to be matched up by
     * timestamp.
     *
     * Absent on the two imports that never reach `runParse` and so never become
     * a queue item: a Paprika export the reader could not open, and an image
     * selection rejected before anything was decoded (see
     * `components/import/PaprikaImportSource.tsx` and
     * `components/ImportPanel.tsx`). Both report a started/failed pair so the
     * funnel keeps its denominator, and neither has an id to give — minting one
     * there would produce an identifier that joins nothing.
     */
    importId?: string;
    /**
     * The exact URL submitted — query string included — for a URL import. Absent
     * for every other source, which has no URL to record.
     *
     * Deliberately NOT `canonicalUrl()` (lib/queue.ts), which drops utm/fbclid/
     * gclid before comparing two links for sameness. That is the right rule for
     * dedupe and the wrong one here: a page that serves different markup to a
     * campaign visitor is exactly the sort of thing that produces a recipe we
     * parse wrongly, and stripping the parameter deletes the evidence. This is
     * the URL as submitted, which is the only version that reproduces.
     */
    url?: string;
    /** Image imports: a photo or a PDF (not yet read), and how many photos.
        The outcome events say which kind of PDF it was (lib/importTiming). */
    fileKind?: ImportFileKind;
    pageCount?: number;
  };
  /**
   * Parsing produced a recipe, or an already-parsed one (Paprika, a CookPilot
   * library) was added. One event per recipe, so a roundup fires several.
   */
  recipe_imported: {
    source: ImportMethod;
    hostname?: string;
    /**
     * The queue item id the parse ran on, the same `importId` as on
     * `recipe_import_started`, so one import's events join without timestamps.
     * Absent for library recipes, which never become a parse.
     */
    importId?: string;
    /**
     * True on the second and later recipes a roundup link or multi-recipe photo
     * bloomed into. They share the first recipe's `importId`. Counting
     * non-extra events counts import actions, which is what an import
     * allowance would count (docs/import-meter-plan.md, section 3.1).
     */
    extra?: boolean;
    /** The recipe landed in a cookbook rather than a card project. */
    cookbook?: boolean;
    /**
     * Cookbook imports only: how many recipes the book holds after this
     * import, and whether that book is bought. Together they show how big
     * unbought books get, which is what a cookbook free size would cap.
     */
    bookRecipes?: number;
    bookBought?: boolean;
    /**
     * How long the import meter's reservation held this import up, in ms.
     * Absent when the meter wasn't asked (cookbook, known Pro, or not
     * deployed). Not on `recipe_import_started`, which fires before the
     * reservation so it keeps counting every import a cook began.
     */
    meterMs?: number;
    /**
     * On free card-mode imports the meter answered: how many of the free
     * allowance were already used when this one began, and out of how many.
     */
    meter_used?: number;
    meter_limit?: number;
    /**
     * The recipe's language as a BCP 47 tag ("de", "pt-BR"), when CookPilot
     * was sure of it. Absent means unknown, not English: photos and captions
     * read without the model never report one.
     */
    language?: string;
  } & Partial<ImportContextProps> &
    ImportTimingProps;
  /**
   * An import that succeeded but was then substantially rewritten by hand: the
   * parser read it wrong. Counts only, never text; the text goes to
   * `debugInbox` (see lib/importCorrections).
   */
  recipe_import_corrected: {
    source: ImportMethod;
    changedLines: number;
    readLines: number;
    minutes: number;
    /** Which part was rewritten, each counted on its own (a line moved
        from the ingredients to the steps counts in both). */
    changedIngredients: number;
    changedSteps: number;
    /** As on `recipe_import_started`, so a correction joins its import. */
    importId?: string;
    /** Image imports: what was read (lib/importTiming). */
    fileKind?: ImportFileKind;
  };
  /**
   * Stashing a failed import for debugging was itself refused: the photo upload
   * to Storage (`upload`) or the `debugInbox` row (`inbox`). `errorCode` is the
   * Firebase code, e.g. `storage/unauthorized` when App Check or rules said no.
   * Without this a refused capture looks exactly like no failure at all.
   */
  failed_import_capture_failed: {
    stage: "upload" | "inbox";
    source: string;
    category: string;
    errorCode: string;
  };
  /**
   * Every step of choosing a Paprika export, one event per step, joined by
   * `attempt`: the window opening, what came back from it (a pick, a cancel,
   * or nothing at all), a drop, and what reading it gave. Built so a failed
   * import can be read from these alone, without asking the cook anything
   * (Kurt, Mac Safari, 2026-12-08: the file window opened five times and no
   * pick ever arrived). See lib/paprikaPickerLog.ts.
   */
  paprika_picker: {
    step: "opened" | "picked" | "cancelled" | "closed_without_pick" | "dropped" | "read";
    attempt: string;
    /** The file window or the folder window. */
    kind: "file" | "folder";
    /** The Add dialog's Paprika card, the Paprika page's drop zone, or
        "Choose another file" inside an open library. */
    surface: "card" | "dropzone" | "library";
    /** opened: whether the hidden input was there to click, and still in the
        page. */
    inputFound?: boolean;
    inputConnected?: boolean;
    /** How long the window was open, for everything after "opened". */
    openMs?: number;
    /** closed_without_pick: what showed the window had closed. */
    closedBy?: "focus" | "pointer" | "key" | "reopened" | "pagehide";
    /** picked / dropped: what came back. Names are the export's file name
        or folder name only, never a recipe page's. */
    fileCount?: number;
    name?: string;
    extension?: string;
    mimeType?: string;
    bytes?: number;
    /** Days since the file was last changed, to tell a fresh export from an
        old one. */
    modifiedDaysAgo?: number;
    /** Folder picks: what the folder held. */
    htmlCount?: number;
    imageCount?: number;
    otherCount?: number;
    hasIndex?: boolean;
    /** read: how it went. */
    ok?: boolean;
    recipes?: number;
    photos?: number;
    skipped?: number;
    category?: string;
    reason?: string;
    /** read, failed file: the first bytes as hex. A zip is 504b0304, an
        iCloud placeholder or an HTML page is something else entirely. */
    magic?: string;
  };
  /**
   * Parsing threw. `reason` is the raw parser message, truncated; `category`
   * is the groupable bucket it fell into.
   */
  recipe_import_failed: {
    source: ImportMethod;
    hostname?: string;
    reason: string;
    category: ImportFailureCode;
    /**
     * The Firebase Storage folder the failed input was stashed in for debugging
     * — image bytes, pasted text, or the URL that wouldn't parse (see
     * lib/failedImportCapture.ts). Absent when there was nothing to capture or
     * the capture didn't land.
     */
    debugPath?: string;
    /**
     * The raw `code: message` behind the failure, when it came from a thrown
     * Firebase error (`ImportErrorMeta.errorDetail`). `reason` is the copy the
     * cook saw, which can't tell a dropped connection from a crashed function.
     */
    errorDetail?: string;
    /**
     * Which bot-protection product we fingerprinted. Only ever set alongside
     * category "blocked", and deliberately a property of that bucket rather
     * than a new `ImportFailureCode`: a separate code would split the existing
     * `blocked` series and break comparability with every chart we already
     * read.
     *
     * This is the number that decides whether getting past these walls is
     * worth paying for, and it is not the number it looks like. Nine of forty
     * recipe sites wall our own fetch, but CookPilot's parser reads five of
     * them anyway, so what matters is how much of a cook's real traffic lands
     * on the remainder.
     */
    botVendor?: BotWallVendor;
    /** As on `recipe_imported`. */
    meterMs?: number;
  } & ImportTimingProps;
  /**
   * This browser reaches our site but not Google, so sign-in, imports and
   * saving can't work on its connection (a VPN, firewall or network filter).
   * Once per page, when the notice appears (lib/googleReachability).
   */
  connection_blocks_google: Record<string, never>;
  /**
   * The import meter didn't answer in time or answered with an error, so the
   * import went ahead without it (it always fails open).
   */
  import_meter_unavailable: {
    op: "reserve" | "settle";
    reason: "timeout" | "error";
    /** What the call was waiting on when it was given up on (lib/importMeter). */
    stage: MeterStage;
    /** The callable's error code, on an error (e.g. `functions/unauthenticated`). */
    code?: string;
  };
  /**
   * How a meter call that timed out ended once it was left to finish. `ok` and
   * a few seconds is a slow answer (a cold start); an error near 70 seconds, or
   * no event at all, is a call that was never going to answer.
   */
  import_meter_late: { op: "reserve" | "settle"; stage: MeterStage; ok: boolean; ms: number };
  /**
   * The meter couldn't be reached for an import and it went ahead on grace
   * (`granted`), or was stopped because the day's grace was used
   * (lib/importMeter `meterGrace`). `usedToday` includes this one when granted.
   */
  import_meter_grace: { granted: boolean; usedToday: number };
  /**
   * "Buy & add recipes" was pressed: an unbought cookbook's free preview was
   * full, so adding went to the cookbook checkout instead.
   */
  cookbook_preview_full: { recipeCount: number; price?: string };
  /**
   * The open cookbook's checkout, from somewhere that buys without
   * downloading: the rail's Buy now beside "3 of 10 free", or the sale
   * banner's Claim cookbook while that book is open.
   */
  cookbook_buy_here: { source: "rail" | "pages" | "sale_banner" | "studio_tool"; recipeCount: number; price?: string };
  /**
   * A free import didn't start because the allowance is used up. It follows a
   * `recipe_import_started` with the same `importId` and has no imported or
   * failed event after it: nothing was parsed. `used` and `limit` are absent
   * when the meter couldn't be reached and its last answer was relied on.
   */
  import_limit_reached: {
    source: ImportMethod;
    hostname?: string;
    importId: string;
    used?: number;
    limit?: number;
  } & Partial<ImportContextProps>;
  /**
   * A single URL turned out to be a "roundup" and yielded more than one recipe
   * (RecipePrinter multi-recipe import) — all of which were added. `count` is how
   * many recipes the page produced. Fires once per such URL, alongside the
   * per-recipe `recipe_imported` events.
   */
  multi_recipe_found: { source: ImportMethod; hostname?: string; count: number };

  // ---- Printing --------------------------------------------------------
  // Card size, photo and duplex are the axes the clipping bug lives on, so
  // they ride along on every print event. Knowing a card overflowed is only
  // actionable alongside the configuration it overflowed in.
  /**
   * One press of Print, reported once its spinner is done (lib/printAttempt).
   * The timings say what the browser did: `printReturnedMs` is how long
   * `print()` held the page (in Chrome and Mac Safari, the whole time the
   * dialog was open), and each `*Ms` is when that event first fired, null if
   * it never did. `endedBy` is what ended the wait; `cap` means nothing did.
   * `error` names a throwing stand-in for `print()` (the Google app's).
   */
  print_attempt: {
    template: RecipePrintTemplate;
    cardSize: PrintCardSize;
    showPhoto: boolean;
    doubleSided: boolean;
    /** 4x6 cards printed two to a Letter sheet (TwoUpPrintPages). */
    twoPerSheet: boolean;
    recipeCount: number;
    browserApp: BrowserApp;
    printIsNative: boolean;
    endedBy: PrintAttemptEnd;
    printReturnedMs: number | null;
    beforeprintMs: number | null;
    afterprintMs: number | null;
    blurMs: number | null;
    spinnerMs: number;
    error?: string;
    handedToSafari: boolean;
  } & PrintLoadState;
  /** Which card designs people actually reach for. */
  template_selected: { template: RecipePrintTemplate; premium: boolean };

  // ---- Money -----------------------------------------------------------
  // Cookbook and the retired per-template purchase never had a paywall
  // impression event: a click on Unlock/Export went straight to RevenueCat
  // checkout, so the price impression WAS `purchase_started` and the "saw the
  // price and backed out" signal was `purchase_cancelled`. RecipePrinter Pro
  // is different on purpose — it unlocks many things at once (every theme,
  // every card size, batch printing), so it gets a real upsell screen
  // (components/ProUpgradeDialog.tsx) before checkout, and `paywall_viewed`
  // below is that screen's impression event.
  /** A Free user reached a control that requires Pro (a locked theme, a
   *  locked card size, an attempt at batch printing). Fired at the point of
   *  contact, before any dialog opens — `source` names the specific control
   *  (e.g. "theme_picker", "card_size_picker") so the funnel shows which
   *  surface actually drives upgrade interest. */
  pro_feature_encountered: { feature: ProFeature; source: string };
  /** Change recipe pressed: swap a recipe card for a different recipe in the
      same theme and size. `source` is where: the card's toolbar, the toolbar
      while the Change recipe tip pointed at it, the "Ready for your next
      recipe?" toast after a print (until 2026-12-21 the "Ready to print your
      next one?" dialog, `next_one_dialog`), or the free way on from Add more. A press, not a swap:
      `change_recipe_completed` is the swap landing. */
  print_different_recipe_clicked: { recipeCount: number; source: ChangeRecipeSource };
  /** Change recipe's new recipe arrived and took the old one's place. The
      adoption measure for the tip: `tipSeen` is whether this device was shown
      it first. */
  change_recipe_completed: { tipSeen: boolean };
  /** A cook replaced their one recipe by hand rather than with Change recipe
      (lib/replaceIntent): deleted it and imported another, imported another
      and deleted it, or imported from home and deleted the old project.
      Fires whether or not the tip shows, so it is the baseline: do people who
      were shown the tip stop doing this? */
  recipe_replaced_by_hand: { route: ReplaceRoute; tipSeen: boolean; usedChangeRecipe: boolean };
  /** The Change recipe tip pointed at the button. Once per device. */
  change_recipe_tip_shown: { route: ReplaceRoute; surface: "desktop" | "phone" };
  /** How it went: Change recipe pressed (`accepted`), closed, Escape, or the
      recipe it pointed at went away. */
  change_recipe_tip_answered: {
    route: ReplaceRoute;
    accepted: boolean;
    how: "change_recipe" | "close" | "escape" | "gone";
  };
  /** "Print as recipe cards" from a cookbook opened a card job of these
   *  recipes. `linked` is false signed out, where they are plain copies. */
  print_as_cards: { recipeCount: number; linked: boolean };
  /** "Make a cookbook" from recipe cards opened a new book. `waiting` didn't
   *  fit the free book and come in once it is bought. */
  make_cookbook_from_cards: { recipeCount: number; waiting: number; linked: boolean };
  /** The Pro upgrade dialog was shown. `trigger` matches
   *  `pro_feature_encountered`'s `source` when it opened one, or names the
   *  entry point otherwise (e.g. "account_menu"). */
  paywall_viewed: {
    trigger: string;
    /** The import limit dialog offered an import pack under its plans
     *  (docs/import-packs.md). Not sent before 2026-12-20. */
    packOffered?: true;
    /** The plans it showed (lib/upgradeOffer `paywallOffer`): a Studio funnel
     *  starts from `studio` or `both`, a Pro one from `pro` or `both`. Not
     *  sent before 2026-12-20. */
    offered: "pro" | "studio" | "both";
    /** The plan it opened on. */
    start: "pro" | "studio";
    /** Print presses only: the lock that stopped the print (`card_size` is a
     *  4×6 card, `theme` a premium theme, `multi_recipe` more than one
     *  recipe), or `several` when more than one applied at once. */
    reason?: "theme" | "card_size" | "font_size" | "multi_recipe" | "several";
    /** Add more only: how many recipes this tab had printed one at a time
     *  today when the dialog said so ("Print the rest all at once"). Absent
     *  when it showed the general Add more (fewer than 2). */
    printed_one_at_a_time?: number;
  };
  /** The upgrade dialog was dismissed from its plan step without Continue
   *  ever being pressed, and it asked why instead of closing (once per person
   *  ever, never on the first opening; see `lib/proDeclineAsked.ts`). Compare against
   *  `pro_decline_answered` for the skip rate. */
  pro_decline_asked: Record<string, never>;
  /** One tap on the "Not upgrading today?" question. Closing it without a tap
   *  sends nothing, so skips are `pro_decline_asked` minus these. "other" carries
   *  what the cook typed as `detail` (trimmed, at most 500 characters). */
  pro_decline_answered: { reason: ProDeclineReason; detail?: string };
  /** A paywall's way on without Pro was taken (lib/proUpgradeCopy
   *  `ProFreeWay`): back to free settings, Change recipe, or one recipe on its
   *  own. `trigger` is the door the paywall opened from, as in `paywall_viewed`. */
  /** "Or get 25 more imports" in the import limit dialog was pressed. `signedIn`
   *  false means it went to sign-in first; `onAccount` that it was the "sign in
   *  to use your extra imports" line instead (docs/import-packs.md). */
  import_pack_clicked: { trigger: string; signedIn: boolean; onAccount: boolean };
  /** A bought pack's imports reached the account (the meter reported them)
   *  `waitedMs` after checkout closed, or didn't within the wait (`landed`
   *  false; RevenueCat keeps redelivering, so they still arrive). */
  import_pack_credited: { landed: boolean; waitedMs: number };
  paywall_free_way_taken: { kind: "revert" | "swap" | "solo" | "another_way" | "buy_book" | "reuse" | "example"; trigger: string };
  /** The Monthly/Annual tile was picked in the upgrade dialog — an interest
   *  signal, fired the moment the toggle changes, before Continue is ever
   *  pressed. Separate from `pro_continue_clicked` so the funnel can tell
   *  "compared plans" apart from "committed to one". */
  /** `plan` is the plan the period was picked for; `both` when one switch sets
      Pro's and Studio's together (side-by-side plans, /pricing, Settings). */
  pro_plan_selected: { cycle: "monthly" | "annual"; plan?: "pro" | "studio" | "both" };
  /** The upgrade dialog's plan changed between Pro and Studio
   *  (lib/upgradeOffer.ts): side by side ("choice") or from the link under
   *  the plan ("link"). */
  upgrade_plan_switched: { plan: "pro" | "studio"; layout: "table" | "choice" | "single" };
  /** The sale banner (components/SaleBanner.tsx) was closed, by which version. */
  sale_banner_dismissed: { standing: "member" | "new" | "none" | "excluded"; via: "close" | "claim_pro" | "claim_cookbook" };
  /** Continue was pressed on the upgrade dialog's plan step, for whichever
   *  cycle was selected at the time — the step right before checkout (signed
   *  in) or the sign-in gate (signed out). */
  /** `switchPlan`: a paying Pro member pressed "Switch to Studio", which opens
   *  the customer portal rather than checkout. */
  /** `led`: the plan the door opened on (`lib/upgradeOffer`), so a Continue on
      the other one counts as a switch between plans even where both are side by
      side and nothing was toggled. `surface`: where, when not the dialog. */
  pro_continue_clicked: {
    cycle: "monthly" | "annual";
    /** "studio_addon": Studio added to Pro Annual (lib/studioAddon.ts). */
    plan?: "pro" | "studio" | "studio_addon";
    switchPlan?: boolean;
    led?: "pro" | "studio";
    surface?: "pricing_page";
  };
  /** The sign-in dialog opened specifically because signing in was required
   *  to continue a Pro purchase (as opposed to the cookbook's existing
   *  "protect your purchase" use of the same dialog). Doubles as the
   *  drop-off checkpoint for signed-out buyers: compare this against
   *  `purchase_completed` (product: "pro") to see how many never finish
   *  signing in. */
  auth_started_from_upgrade: { trigger: string };
  /** The email step got its answer. `outcome` is what the form did next, and the
   *  address itself is never sent. `error` carries the Firebase code. Since
   *  sign-in codes: `code` is a code sent to an address with no password (new or
   *  a code account; the server doesn't say which), `password` one sent to an
   *  address that also has a password. The code is never sent either. */
  auth_email_checked: {
    outcome: "new" | "password" | "code" | "google_only" | "apple_only" | "rate_limited" | "error";
    errorCode?: string;
  };
  /** A sign-in or sign-up was attempted. `via` is only there for Google and
   *  Apple: a redirect leaves the page, so this is the denominator for
   *  `auth_redirect_returned`. */
  auth_attempted: {
    method: "email_code" | "email_create" | "email_signin" | "google" | "apple";
    via?: "popup" | "redirect";
  };
  /** It worked. `recovered` says the create was refused because the account
   *  already existed and the person was signed in anyway. */
  auth_succeeded: {
    method: "email_code" | "email_create" | "email_signin" | "google" | "apple";
    recovered?: "already_signed_in" | "signed_in_existing";
    /** `email_code` only: the code made a new account. */
    created?: boolean;
    /** `email_code` only: the server checking the code (and minting the
     *  sign-in token), then Firebase signing in with that token. */
    verifyMs?: number;
    signInMs?: number;
  };
  /** A signed-in session on this page ended. `sign_out` is a Sign out button
   *  (in any tab); `firebase` is Firebase dropping the session by itself, which
   *  it does when the server says it was revoked or the account disabled.
   *  `minutesSignedIn` counts from when this page first saw them signed in. */
  signed_out: { cause: "sign_out" | "firebase"; minutesSignedIn: number };
  /** It did not. Just the Firebase code (`auth/invalid-credential`), never a
   *  message, which can carry what was typed. */
  auth_failed: {
    method: "email_code" | "email_create" | "email_signin" | "google" | "apple";
    code: string;
  };
  /** The page that a Google/Apple redirect came back to has read its result.
   *  `no_result` is a redirect that left and returned with nobody signed in and
   *  no error, which is exactly what browsers blocking third-party storage do to
   *  redirect sign-in. Compare against `auth_attempted` with `via: "redirect"`. */
  auth_redirect_returned: {
    outcome: "signed_in" | "no_result" | "error";
    code?: string;
  };
  /** A now-unlocked Pro action actually completed after upgrading (e.g. a
   *  previously-locked card size printed). Separate from `purchase_completed`
   *  so the funnel shows "paid" versus "got value" as two distinct steps. */
  pro_feature_used: { feature: ProFeature };
  /** A cook set the same photo layout on recipe after recipe by hand, and
   *  was pointed at the book-wide Photos control (lib/photoStyleStreak.ts).
   *  `accepted` is whether they then picked a layout for every recipe, and
   *  `chosen` which one, since it need not be the one they were setting. */
  photo_style_tip_shown: { mode: "none" | "card" | "full"; remaining: number };
  photo_style_tip_answered: {
    mode: "none" | "card" | "full";
    accepted: boolean;
    chosen?: "none" | "card" | "full";
  };
  /** Asked "Use website photos?" on picking photos for a book whose website
   *  photos are held back: `used` whether they said yes. */
  website_photos_answered: { scope: "book" | "recipe"; used: boolean };
  /** A Pro subscriber opened RevenueCat's billing portal from the account
   *  menu to manage or cancel. Confirms cancellation is actually
   *  discoverable, not just theoretically available. */
  manage_subscription_clicked: { intent?: "change_plan" | "cancel" };
  /** Monthly Studio's reminder after a cookbook's first download
      (lib/studioDoneReminder.ts), and what they chose on it. */
  studio_done_prompt_shown: {};
  studio_done_prompt_choice: { choice: "keep" | "switch" | "cancel" };
  /** A canceled Pro subscriber, still inside their paid period, pressed
   *  Resubscribe — which opens the billing portal to turn renewal back on. */
  resubscribe_clicked: {};
  /** "Why did you cancel?" was shown: once per person ever, to anyone whose
   *  paid plan won't renew (lib/proCancelReason.ts). Compare against
   *  `pro_cancel_reason_answered` for the skip rate. */
  pro_cancel_reason_asked: { plan: "pro" | "studio" };
  /** One tap on "Why did you cancel?". Closing without one sends nothing.
   *  "other" carries what the cook typed as `detail` (at most 500 characters). */
  pro_cancel_reason_answered: { plan: "pro" | "studio"; reason: ProCancelReason; detail?: string };
  /**
   * `customerId` is the RevenueCat app user id, and it is the whole point of
   * these three carrying it.
   *
   * Nothing else in this file can be matched against money. A person is
   * identified only on CookPilot sign-in, and only by the opaque Firebase uid
   * — deliberately no email. A signed-out buyer now has a person record (see
   * `person_profiles`), but it is keyed by an anonymous device id and carries
   * nothing that names them. Signed-out buying is
   * supported. So given a charge in Stripe with an email attached, there was
   * previously NOTHING in PostHog to look it up by: not the person, not the
   * event, not the recording. The purchase looked like it had never happened.
   *
   * This id is the one string that appears on both sides. Paste it from the
   * RevenueCat customer page into PostHog and the events and session are
   * there. Opaque either way (an anonymous RC id, or the Firebase uid), so no
   * PII crosses over.
   */
  purchase_started: PurchaseDoor & {
    product: PurchasedProduct;
    template?: RecipePrintTemplate;
    /** Monthly vs. annual — only meaningful for `product: "pro"`. */
    cycle?: "monthly" | "annual";
    /** Set only for a `product: "cookbook"` purchase resolved against the
     *  discounted product — lets the funnel measure how often the 20%-off
     *  first-cookbook perk is actually used, not just offered. */
    discount?: "pro_first" | "black_friday" | "black_friday_pro";
    /** Cookbook only: the code checkout opened with, from a `?code=` link
     *  (lib/discountCode). A code typed into checkout shows up only on
     *  `purchase_completed`, since it is typed after this fires. */
    discount_code?: string;
    /** Bought as a gift for someone else (lib/giftProduct.ts). */
    gift?: true;
    customerId?: string;
  };
  /**
   * The checkout UX signal, NOT the revenue count. It fires from the buyer's
   * browser only if the tab survives checkout with analytics loaded, so ad
   * blockers, closed tabs and dropped connections lose some (RevenueCat had 12
   * one-time purchases over 45 days to 2026-12-05, this event 11). Use it for
   * funnels: started → completed, cancel rates, which discount was shown.
   *
   * Revenue truth is the purchase events RevenueCat sends to PostHog itself
   * (its built-in PostHog integration, configured in RevenueCat's dashboard,
   * no code here). They land on the same person: RevenueCat's app user id is
   * the Firebase uid, which is also what `identifyUser` passes to PostHog.
   * They aren't in this map because the browser never sends them. Count
   * sales, revenue and renewals with them; see docs/cookbook-unlock-webhook.md.
   */
  purchase_completed: PurchaseDoor & {
    product: PurchasedProduct;
    template?: RecipePrintTemplate;
    cycle?: "monthly" | "annual";
    discount?: "pro_first" | "black_friday" | "black_friday_pro";
    /** Cookbook only: the discount code applied when the purchase went
     *  through, whether it came from a link or was typed into checkout. */
    discount_code?: string;
    /** Bought as a gift for someone else (lib/giftProduct.ts). */
    gift?: true;
    customerId?: string;
  };
  purchase_cancelled: PurchaseDoor & {
    product: PurchasedProduct;
    template?: RecipePrintTemplate;
    cycle?: "monthly" | "annual";
    discount?: "pro_first" | "black_friday" | "black_friday_pro";
    /** Bought as a gift for someone else (lib/giftProduct.ts). */
    gift?: true;
    customerId?: string;
  };
  /**
   * Checkout threw something that wasn't a cancellation.
   *
   * Without this a purchase that succeeds at Stripe and RevenueCat but fails
   * on the way back to the browser is INVISIBLE here: the buyer gets a toast,
   * we record nothing, and the money exists in two systems with no matching
   * event in this one. `purchase_started` with no third event was the only
   * trace, and reading an absence is not the same as reading a failure.
   */
  purchase_failed: PurchaseDoor & {
    product: PurchasedProduct;
    template?: RecipePrintTemplate;
    cycle?: "monthly" | "annual";
    discount?: "pro_first" | "black_friday" | "black_friday_pro";
    reason: string;
    /** Bought as a gift for someone else (lib/giftProduct.ts). */
    gift?: true;
    customerId?: string;
  };
  // ---- Gifts (lib/gift.ts) ----------------------------------------------
  /** "Gift RecipePrinter" was pressed: where from. */
  gift_entry_clicked: {
    from: "home_banner" | "home_banner_holiday" | "profile_menu" | "seo_page" | "pricing" | "top_banner";
    /** seo_page only: the page's slug, and the gift path the link opens. */
    page?: string;
    to?: string;
  };
  /** A question opened in a page's FAQ (components/seo/FaqOpenTracker). */
  faq_question_opened: { question: string; page: string };
  gift_banner_shown: Record<string, never>;
  gift_banner_dismissed: Record<string, never>;
  /** A gift's link was opened (/gift/<code>), before any sign-in. */
  gift_link_opened: { kind?: "cookbook" | "pro_year" | "studio_2mo"; redeemable?: boolean };
  /** A gift was redeemed. `fulfillment` is Pro only: promo, a moved renewal, or still settling. */
  gift_redeemed: { kind: "cookbook" | "pro_year" | "studio_2mo"; fulfillment?: "promo" | "extension" | "pending" };
  /** A redeemed gift Cookbook paid for a book in place of checkout. */
  gift_credit_applied: Record<string, never>;
  /** The buyer copied, shared or printed a gift's card. */
  gift_card_action: { action: "copy" | "share" | "print" };
  /** Claimed via a CookPilot entitlement rather than paid for. */

  // ---- Cookbook export format ------------------------------------------
  /** The print-format preset picker was used to choose a format. */
  cookbook_preset_selected: { preset: CookbookPresetId };
  /** The post-export "Print your cookbook" screen was shown. */
  cookbook_print_options_shown: { preset: CookbookPresetId };
  /** A recommended print-shop link was opened from the export screen. */
  cookbook_printer_clicked: { printer: string; preset?: CookbookPresetId };
  /** Every file in an export package passed validation and is ready for the
      cook's explicit download. */
  /** `recipeCount` and `cookbookId` let a paid book be compared, by size, with
      the books that never got this far (see `ImportContextProps`). */
  cookbook_export_ready: { preset: CookbookPresetId; files: number; recipeCount: number; cookbookId?: string };
  /** Recipe cards were downloaded as a file from the Print button's menu. */
  card_download_started: { output: "pdf" | "png" | "jpg"; recipeCount: number };
  /** The download finished, but the renderer could not load these photos and
      left them off their cards (a website refusing our server). */
  card_download_photos_skipped: { output: "pdf" | "png" | "jpg"; count: number };
  /** A photo in the book showed "photo unavailable". Once per link per page,
      at most ten a page, online only (lib/photoUnavailableReport). `host` only
      for a website's photo. */
  photo_unavailable: { kind: "phone_only" | "inline" | "our_storage" | "website" | "other"; host?: string };
  /** Photos this page could read but no save managed to upload, after every
      retry (lib/photoUploadRetry). */
  photo_upload_gave_up: { count: number };
  /** One pass of copying recipe websites' photos into the cook's Storage
      (lib/websitePhotoCopy): how many copied, how many the sites refused. */
  website_photos_copied: { copied: number; refused: number };
  /** A cookbook downloaded without photos that could not leave the browser.
      `reasons`: the uploads' Storage error codes or error names, comma-joined. */
  cookbook_export_photos_skipped: { preset: CookbookPresetId; count: number; recipeCount: number; reasons: string };
  /** A card download the cook asked for did not produce a file. `status` is
      the route's answer, absent when the request never got one; `reason` says
      which failure it was (`CardExportFailureReason` in
      lib/server/cardExport.ts, or the browser's own `photo_prep`, `network`
      or `no_answer`), and `rendererStatus` the renderer's own status. */
  card_download_failed: { output: "pdf" | "png" | "jpg"; status?: number; reason?: string; rendererStatus?: number };
  /** An account save that didn't land, and why (lib/printSaveWrite.ts). `kb`
      is the recipes document's size: Firestore refuses one over 1024. */
  project_save_failed: {
    reason: "too_large" | "timeout" | "conflict" | "offline" | "permission" | "adoption" | "other";
    recipeCount: number;
    kb: number;
    code?: string;
  };
  /** How a "Newer version found" ended (app/print/state/saveActions.ts). `combined`:
      both versions' changes kept (lib/book/conflictMerge), `fromHere`/`fromThere`
      changes from each. `load_newer` or `overwrite`: the cook chose, after a real
      clash, and `discarded` changes went with that answer (null: the versions
      couldn't be compared). A conflict with no answer is a `project_save_failed`
      `conflict` with none of these. */
  project_conflict_resolved:
    | { answer: "combined"; fromHere: number; fromThere: number; recipeCount: number }
    | { answer: "load_newer" | "overwrite"; discarded: number | null; clashes: number | null; recipeCount: number };
  /** Once per page load, the first time a book's recipes document passes 60%
      of Firestore's limit: the trigger to split books across documents
      (docs/engineering-roadmap.md, "Large cookbooks"). */
  project_size_warning: { recipeCount: number; kb: number; cookbook: boolean };
  // ---- Speed on customers' devices (lib/perfTelemetry.ts) ----------------
  /** The book's first full layout on /print: `ms` from when the page had the
      book until every recipe was measured and paginated. */
  book_ready: { ms: number; recipes: number; cookbook: boolean };
  /** Once as /print is left (or hidden): re-layouts (theme, text size, photo
      changes) and the slowest; the slowest interaction and long-task time
      where the browser reports them (not Safari). */
  book_session_performance: {
    recipes: number;
    cookbook: boolean;
    relayouts: number;
    slowestRelayoutMs: number;
    worstInteractionMs?: number;
    slowInteractions?: number;
    longTaskMs?: number;
    minutes: number;
    /** Account saves that landed and failed in this stretch: the denominator
        for `project_save_failed` (added 2026-12-14). */
    saves?: number;
    saveFailures?: number;
  };
  /** Adding stopped because the project's saved copy is full (lib/projectCapacity.ts):
      `found` arrived, `kept` of them landed. Also a trigger for A-5. */
  project_capacity_reached: { found: number; kept: number; cookbook: boolean };
  /** The book-identity model (lib/book/identity.ts), running in shadow, met an
      event it says can't happen: once per kind and document per page load. The A-1 switch
      waits on this staying quiet. */
  book_identity_anomaly: {
    anomaly: "other_account" | "switched_document" | "detached_other" | "saved_unchecked";
    event: "attached" | "revision_reread" | "detached" | "checked";
    how?: "opened" | "recovered" | "reattached" | "reattached_unsaved" | "saved";
  };
  /** This tab's working copy couldn't be backed up to the device
      (lib/workingDraft.ts), once per page load: storage full or unavailable.
      `kb` is the size of the backup that didn't fit. */
  working_draft_backup_failed: { kb: number };
  /** The tab couldn't store its copy of the recipes or the book (lib/workingBase). Once per page. */
  working_copy_unstored: { part: "queue" | "meta" };
  /** A prepared file's user-gesture download was started. Browsers expose no
      reliable completion signal, so this deliberately does not say finished. */
  cookbook_export_download_started: {
    preset: CookbookPresetId;
    role: "pages" | "cover" | "package";
  };
  /** An export the cook asked for did not produce a file. Until this existed a
      failed export showed the cook an error and recorded nothing, so the paid
      feature could break with no trace but a support email. `stage` is the
      alertable part; `sign_in` is the cook being asked to sign in, not a fault. */
  cookbook_export_failed: {
    preset: CookbookPresetId;
    role: "pages" | "cover";
    stage: CookbookExportFailureStage;
    status?: number;
    /** `unexpected` only: the thrown error's name, never its message. */
    errorName?: string;
  };
  /** An export held back because photo placeholders were still empty
      (books of the cook's own photos). Not a fault: the cook is told which. */
  cookbook_export_cleared_empty_photos: { preset: CookbookPresetId; count: number };
  /** A failed cover was prepared without rendering the safe interior again. */
  cookbook_cover_retry_succeeded: { preset: CookbookPresetId };
  /** A signed-out cookbook owner clicked a "back up your purchase with a free
      account" nudge. `source` distinguishes where the nudge lived (persistent
      editor banner today) so we can see which surface converts guests. */
  protect_prompt_clicked: { source: string };
  /** The "make it a cookbook" offer (first place the price is shown). `price`
      is the displayed per-cookbook price so the offer→dismiss funnel is
      segmentable by price; `recipeCount` = how many recipes they had at the
      time (does library size predict cookbook interest?). */
  cookbook_welcome_shown: { price?: string; recipeCount: number };
  /** Entered the cookbook workspace (built the book). `recipeCount` = library
      size at build time, for segmenting who actually builds cookbooks;
      `template` = the theme the book opened on (rotated premium default or a
      theme the cook had already chosen), so we can see which cookbook themes
      get used. */
  cookbook_workspace_entered: { recipeCount: number; template: RecipePrintTemplate };
  /** The offer dialog was dismissed without building — the price-reveal back-out
      at the offer stage, before any cookbook is built. */
  cookbook_onboarding_dismissed: {
    price?: string;
    /** `skip` and `look_around`: older versions of the welcome. */
    via?: "close" | "look_around" | "skip";
    /** The last step they had reached, if they had: since 2026-12-22 always
        `import`, the Add dialog closed without adding. `pick` is older. */
    recipeStep?: "pick" | "import";
    /** Recipes in the book as the welcome closed: imports made on the last
        step stay in the book whichever way it closes. */
    recipeCount?: number;
  };
  /** The cookbook walkthrough moved to `step` (1-based). `via` says how:
      the buttons, a swipe, the arrow keys, a progress bar, or Skip (which
      jumps to the last step, where the price is). */
  cookbook_tour_step: {
    step: number;
    via: "next" | "back" | "skip" | "swipe" | "key" | "dot";
    /** On the last step, which version it showed: since 2026-12-22 always
        `import`, the Add dialog. `pick` (choosing saved recipes) is older. */
    recipeStep?: "pick" | "import";
    /** With `pick`: how many saved recipes were offered. */
    savedCount?: number;
  };
  /** The walkthrough's last step put recipes in the book. Since 2026-12-22
      that step is the Add dialog, so this is its Add (`choice: "imported"`,
      with no price); the other fields are from the older recipe step. */
  cookbook_onboarding_started: {
    price?: string;
    hasRecipes: boolean;
    /** Which cook reached the last step (with saved recipes: "pick"), and
        what Create cookbook put in: saved recipes, imports from the step, or
        both. */
    recipeStep?: "pick" | "import";
    choice?: "picked" | "imported" | "both";
    /** Recipes the book opens with. */
    recipeCount?: number;
    /** Saved recipes offered, how many of them went in, and how many imports
        made on the step were kept. */
    savedCount?: number;
    picked?: number;
    imported?: number;
  };
  /** A cookbook reached 1, 5 or 10 recipes from recipes added in this visit
      (every cookbook buyer had at least 10). `recipeStep` when this visit's
      welcome showed its last step for this book. */
  cookbook_recipes_reached: { count: 1 | 5 | 10; cookbookId?: string; recipeStep?: "pick" | "import" };
  /** The welcome's last step, with Studio live: Get Studio pressed. */
  cookbook_onboarding_get_studio: { hasRecipes: boolean };
  /** Switched back from a cookbook to plain recipe cards — how sticky the mode
      is (build one, then bail?). `recipeCount` for consistent segmentation. */
  cookbook_cover_layout_selected: { layout: "photo" | "collage" | "typographic" };
  cookbook_front_matter_enabled: { kind: "dedication" | "introduction" };
  cookbook_section_created_from_selection: { count: number };
  /** The organizer's "Sort by" — does anyone reach for A–Z, and do they keep it
      or go back to their own order? */
  cookbook_sorted: { mode: "custom" | "title" };
  /** A recipe (or a whole selection) moved into another section from the tile's
      right-click menu rather than by dragging. */
  cookbook_recipes_moved_to_section: { count: number; via: "tile_menu" };
  cookbook_ready_shown: { freshPurchase: boolean };
  relayout_started: {};

  /** A cook renamed a project: from its card in Projects, or from the saved
      menu inside the open project. */
  project_renamed: { from: "projects" | "project"; kind: "cookbook" | "printProject" };

  /** Opening a saved book found this device holding edits the account never
      received (the tab closed before autosave landed), so the device copy
      opened instead and saved itself (lib/unsavedLocalCopy). Silent for the
      cook; watched to know how often a close outruns a save. */
  unsaved_edits_recovered: { source: "working_copy" | "shelf" };

  feedback_submitted: { type: FeedbackType; source: FeedbackSource };

  /** "Add yours" on the homepage's "Fresh off the printer" strip. Fires once
      the photo and doc have actually landed — see lib/gallerySubmissions. */
  gallery_photo_submitted: {};

  /** Collect recipes (lib/book/collection.ts). Never a photo URL, a token, a
      contributor's name or anything they wrote in these: the token is the
      link's whole secret, and contributors never agreed to be tracked by name. */
  collection_created: {
    collectionId: string;
    hasCover: boolean;
    referredByCollectionId?: string;
  };
  collection_shared: { collectionId: string; method: "copy" | "native_share" | "qr" };
  /** Someone opened a collection's link. */
  collection_viewed: { collectionId: string; status: "open" | "closed" };
  /** Collecting asked for a plan the organizer doesn't have (create, reopen, new link). */
  collection_needs_plan: { collectionId: string; action: "create" | "reopen" | "regenerate" };
  collection_submitted: { collectionId: string; method: "photo" | "url" | "text"; photoCount: number; edited: boolean };
  collection_approved: { collectionId: string; edited: boolean };
  /** A contributor's way out: start their own collection, or print recipe cards. */
  collection_start_own_clicked: { collectionId: string; target: "collection" | "print" };
};

export type AnalyticsEventName = keyof EventProps;

/**
 * The collection whose link brought this browser here (lib/collectionReferral),
 * first one wins: on every later event as a super property (purchases
 * included), and on the person, so a contributor who goes on to make or buy a
 * book of their own can be traced back to the collection that reached them.
 */
export function registerCollectionReferral(collectionId: string): void {
  enqueue((client) => {
    client.register_once({ referred_by_collection_id: collectionId });
    client.setPersonProperties(undefined, { referred_by_collection_id: collectionId });
  });
}

/** Parser messages can be long and are for our eyes; keep them bounded. */
export function truncateReason(value: unknown): string {
  const text =
    value instanceof Error ? value.message : typeof value === "string" ? value : "unknown";
  return text.slice(0, 120);
}

// The loaded PostHog singleton, or null until the deferred import resolves.
// Everything reads through this rather than a module-level `import posthog`,
// which is the whole point: posthog-js is ~220KB and used to be pulled into
// the first-load bundle of every route — including the SEO landing pages,
// which carry the organic traffic and never send anything but a pageview —
// where it competed with LCP to record events nobody needs in the first
// second. It's now dynamically imported, off the critical path (see
// `initAnalytics`), and any event fired before it lands is queued below.
let posthog: PostHog | null = null;
let loadStarted = false;

// Events that fired after `initAnalytics()` but before the posthog bundle
// finished loading — most importantly the very first `$pageview`, which the
// AnalyticsProvider sends on mount, well before an idle-scheduled import can
// resolve. Replayed in order once posthog is ready. Bounded so a burst of
// events during load can't grow it without limit; analytics is best-effort,
// and dropping the oldest few under an unusual flood is the right failure.
const MAX_PENDING_EVENTS = 50;
const pending: Array<(client: PostHog) => void> = [];

function enqueue(capture: (client: PostHog) => void): void {
  if (posthog) {
    capture(posthog);
    return;
  }
  if (!loadStarted) return; // analytics disabled this session (see initAnalytics)
  if (pending.length >= MAX_PENDING_EVENTS) pending.shift();
  pending.push(capture);
}

/**
 * Reports a crash to PostHog error tracking (`$exception`) — deliberately
 * OUTSIDE the typed product-event map above. This is a reliability signal, not
 * a product event, so it doesn't belong in `EventProps`; keeping it separate is
 * the distinction the print error boundary's comment draws. Best-effort and
 * queued like everything else, a no-op when analytics never loaded (non-prod /
 * opted out).
 */
export function captureException(
  error: unknown,
  context?: Record<string, string | number | boolean>,
): void {
  enqueue((client) => {
    const err = error instanceof Error ? error : new Error(String(error));
    client.captureException(err, context);
  });
}

/**
 * Errors nothing caught: a rejected promise nobody awaited, or a throw in an
 * event handler. React's error boundaries report a crash (app/error.tsx), but
 * these never reach one, so until now production had no record of them at
 * all: a save, an import or a print that died quietly looked exactly like one
 * that never started.
 *
 * Reported through `captureException`, so only where analytics runs
 * (production, no opt-out, no Global Privacy Control). Each distinct error
 * once per page load, and at most `MAX_UNCAUGHT_PER_PAGE` in all, so a loop
 * that throws on every frame costs five events, not thousands. A cross-origin
 * "Script error." says nothing and is skipped, as is the browser's own
 * ResizeObserver warning, which isn't an error in the app.
 */
const MAX_UNCAUGHT_PER_PAGE = 5;
const reportedUncaught = new Set<string>();
const IGNORED_UNCAUGHT = [/^Script error\.?$/i, /ResizeObserver loop/i];

/** Whether this uncaught error should be reported, by its message. */
function shouldReportUncaught(message: string): boolean {
  if (!message || IGNORED_UNCAUGHT.some((pattern) => pattern.test(message))) return false;
  const key = message.slice(0, 200);
  if (reportedUncaught.has(key) || reportedUncaught.size >= MAX_UNCAUGHT_PER_PAGE) return false;
  reportedUncaught.add(key);
  return true;
}

function listenForUncaughtErrors(): void {
  window.addEventListener("error", (event) => {
    const error: unknown = event.error ?? event.message;
    const message = error instanceof Error ? error.message : String(error ?? "");
    if (!shouldReportUncaught(message)) return;
    captureException(error, { uncaught: "error", path: window.location.pathname });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason: unknown = event.reason;
    const message = reason instanceof Error ? reason.message : String(reason ?? "");
    if (!shouldReportUncaught(message)) return;
    captureException(reason, { uncaught: "rejection", path: window.location.pathname });
  });
}

// Defer the import to browser idle time so 220KB of analytics never sits in
// front of first paint or interactivity. Falls back to a short timeout where
// requestIdleCallback isn't available (older Safari). The `timeout` cap means
// a page that never goes idle still loads it, just later.
type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
};

function whenIdle(run: () => void): void {
  const idle = (window as IdleWindow).requestIdleCallback;
  if (idle) idle(run, { timeout: 4000 });
  else window.setTimeout(run, 1200);
}

/** Reads a URL flag, treating a bare `?flag` and `?flag=1` the same. */
function urlFlag(params: URLSearchParams, key: string): boolean | null {
  if (!params.has(key)) return null;
  const raw = params.get(key);
  return raw === null || raw === "" || raw === "1" || raw === "true";
}

/** The browser is sending Global Privacy Control, which the privacy policy
    promises we honor: no analytics, no ad measurement. */
export function sendsGlobalPrivacyControl(): boolean {
  if (typeof navigator === "undefined") return false;
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

/**
 * Boots PostHog, unless this browser is one of ours, or its owner said no
 * with Global Privacy Control.
 *
 * Three layers keep our own traffic out, because any one of them alone
 * leaks:
 *   1. Non-production hosts never initialise at all (covers localhost and
 *      preview deploys, which is most of it).
 *   2. `?optout` on the live site calls PostHog's own opt-out BEFORE the
 *      queued first `$pageview` is flushed, so this browser sends nothing and
 *      no person is stored. Persisted in localStorage: survives reloads, dies
 *      if we clear site data. THIS IS THE ONE to reach for when one of us has
 *      to open production.
 *   3. `?internal` tags this session's events with `internal: true`, which the
 *      PostHog project's "internal and test users" filter hides. The events are
 *      still captured and the visitor is still stored as a user; the tag only
 *      keeps them off the dashboards. It is for the case where the events are
 *      the thing under test — an attribution or funnel check you need to watch
 *      land — and never a way to browse the live site quietly. This comment
 *      used to call it "preferable to (2)", which is how a browse-quietly habit
 *      started; at our traffic a handful of stored sessions is a large slice of
 *      a day. Session-scoped on purpose; see `bootPostHog` for what the
 *      permanent version cost.
 */
export function initAnalytics(): void {
  if (loadStarted || typeof window === "undefined") return;

  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key || !isProductionRuntime()) return;
  if (sendsGlobalPrivacyControl()) return;
  // `/export` is only ever opened by the cookbook PDF renderer's headless
  // Chrome on Cloud Run, never by a person. It sits under the root layout like
  // every route, so without this each paid export (and every health-check
  // render) stored a brand-new anonymous PostHog person with an /export
  // pageview: a fresh browser profile every time, so never the same one twice.
  if (window.location.pathname.startsWith("/export")) return;
  // Our own print diagnostics, opened only by us testing in-app browsers.
  if (window.location.pathname.startsWith("/print-check")) return;

  // From here we are committed to loading. Set the flag synchronously (before
  // the await) so events fired between now and the bundle arriving get queued
  // rather than dropped, and so a second call can't start a second import.
  loadStarted = true;
  listenForUncaughtErrors();
  const search = window.location.search;

  // Capture the landing signals NOW, synchronously, before anything can
  // navigate. posthog itself loads on idle (below) and by then this is still
  // the same document, but reading them here makes "these are the values from
  // the very first paint" a guarantee rather than a timing coincidence.
  const attribution: AttributionInput = {
    href: window.location.href,
    referrer: document.referrer,
  };

  whenIdle(() => {
    void import("posthog-js").then(({ default: loaded }) => {
      bootPostHog(loaded, key, search, attribution);
    });
  });
}

/** Runs once the deferred posthog bundle has loaded: configures it, applies
    the opt-out/internal flags, then replays anything captured while waiting. */
function bootPostHog(
  client: PostHog,
  key: string,
  search: string,
  attribution: AttributionInput,
): void {
  client.init(key, {
    // Same-origin proxy (see next.config.mjs). Without it, ad blockers eat a
    // slice of real traffic — disproportionately the technical users.
    api_host: "/ingest",
    ui_host: "https://us.posthog.com",
    /**
     * A person profile for every visitor, not only signed-in ones.
     *
     * This was `identified_only`, which meant a signed-out visitor — nearly
     * everyone, since the app works without an account — produced events with
     * `$process_person_profile: false` and no person behind them. PostHog was
     * recognising the browser correctly the whole time: one device kept the
     * same `Device ID` across sessions nine days apart. There was simply
     * nothing for those visits to belong to, so a returning visitor counted
     * again as a new one and an overnight figure of 24 users was really about
     * 8.
     *
     * Still no PII. The profile is keyed by the anonymous device id PostHog
     * already generates and already puts on every event; signing in still adds
     * only the opaque Firebase uid (see `identifyUser`). What changes is that
     * the id now has somewhere to accumulate.
     *
     * The cost is real and worth stating: PostHog bills events with person
     * processing at a higher rate, and that applies to all traffic rather than
     * just the returning slice. It is the reason the setting used to read
     * `identified_only`.
     */
    person_profiles: "always",
    // App Router handles its own navigation; see AnalyticsProvider.
    capture_pageview: false,
    // Keep the opt-out flag out of cookies, in keeping with the rest.
    opt_out_capturing_persistence_type: "localStorage",
    // Off by default, so the Google app's built-in browser is reported as
    // "Mobile Safari" with no version. A print that failed in an app browser
    // like that (its window.print shim had no native side) looked like Safari.
    detect_google_search_app: true,

    // Everything below is PostHog's automatic capture, and every one of them
    // defaults to ON. Left alone they produced ~60 events in a single browsing
    // session — "clicked select", "right arrow", one per DOM interaction —
    // which buries the dozen events we deliberately chose and burns the quota
    // on noise nobody will ever query. The typed map above is the whole list
    // of things worth recording; if we want a new one we add it there.
    autocapture: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    // Real-user page speed (LCP, INP, CLS, FCP) as `$web_vitals`, one event a
    // page: the only before-and-after a release has from customers' own devices
    // (2026-12-14 evaluation found none). Network timing stays off: it is for
    // session replay and multiplies events.
    capture_performance: { web_vitals: true, network_timing: false },
    // surveys.js was being fetched and polled on every page load despite us
    // having no surveys. Dead weight on a page whose whole selling point is
    // printing quickly.
    disable_surveys: true,

    // $pageleave is one event per pageview and is what powers bounce rate and
    // session duration in the Web Analytics dashboard. It must be forced ON:
    // posthog-js defaults capture_pageleave to "if_capture_pageview", and we
    // send pageviews manually with capture_pageview:false — so at the default
    // it never fires, which is exactly the "$pageleave not detected" warning
    // PostHog shows. Setting it true captures pageleave independently.
    capture_pageleave: true,

    // Session replay is off unless enabled in project settings; this just
    // guarantees typed text is masked from the first recording if it ever is.
    session_recording: {
      maskAllInputs: true,
    },

    // A Safari tab opened by the Google app's print hand-off carries on the
    // cook's own person and session instead of starting a new one per press.
    bootstrap: carriedAnalyticsBootstrap(),
  });

  // The app showing the page, on every event. PostHog's `$browser` calls every
  // iPhone app's web view "Mobile Safari", which hid that print fails in some
  // of them. Per page load, so a link opened in Safari from an app is labelled
  // as Safari. See lib/browserApp.
  client.register_for_session({ browser_app: currentBrowserApp() });

  const params = new URLSearchParams(search);

  const optOut = urlFlag(params, "optout");
  if (optOut === true) client.opt_out_capturing();
  if (optOut === false) client.opt_in_capturing();

  /**
   * `?internal` tags this SESSION, not this browser forever.
   *
   * It used to call `register`, which writes a super property that persists
   * across sessions until something explicitly removes it. Nothing ever did.
   * So one `?internal` visit months ago quietly tagged every event that
   * browser sent afterwards, and the project's "internal and test users"
   * filter then hid all of it from every insight, funnel and replay — for a
   * browser that had long since gone back to being an ordinary one. A real
   * purchase went missing that way: the money was in Stripe and RevenueCat,
   * and PostHog had captured the events and was hiding them.
   *
   * `register_for_session` expires with the session, so the flag can no longer
   * outlive the testing it was for. Add `?internal` when a testing session
   * starts; it holds across navigation within that session.
   */
  const internal = urlFlag(params, "internal");
  if (internal === true) client.register_for_session({ internal: true });
  if (internal === false) {
    client.unregister_for_session("internal");
    client.unregister("internal");
  }

  // Clear the persistent flag left behind by the old behaviour. A browser
  // carrying one is invisible in every dashboard and gives no sign of it, so
  // it is cleared on sight rather than waiting for someone to guess and visit
  // `?internal=0`. The line above re-tags the session when `?internal` is on
  // this URL, so a real testing session is unaffected.
  if (internal !== true && client.get_property("internal")) {
    client.unregister("internal");
  }

  // Register attribution BEFORE flushing the queue so the very first replayed
  // $pageview already carries the first_*/latest_* super properties.
  applyTrafficAttribution(client, attribution);

  posthog = client;

  // Replay events captured while the bundle was loading (the first pageview,
  // and any imports/purchases a fast user triggered before it landed).
  const queued = pending.splice(0, pending.length);
  for (const capture of queued) capture(client);
}

// Session flag: set for the life of a tab. Its absence is how we tell a fresh
// session (new tab / first load) from an in-tab reload, so "latest touch" and
// the Landing Page event fire once per session, not once per page load.
//
// sessionStorage is per-tab by design, so "session" here means "tab": opening
// the site in a second tab is a second Landing Page event with its own
// referrer/landing. That's intentional — each tab genuinely is a distinct
// entry — and it's the granularity PostHog's own $pageleave/session model uses
// too. (It also means a duplicated tab inherits nothing, which is what we want:
// the copy re-attributes from its own URL.)
const LANDING_SESSION_FLAG = "rp_attribution_session";

// The attribution resolved once at boot, kept so a later identify() can copy
// it onto the person without re-reading the URL (which SPA navigation has by
// then changed).
let resolvedAttribution: Attribution | null = null;

// The last distinct id we identified, so repeated auth callbacks (the auth
// hook mounts in several components) don't re-identify on every render.
let lastIdentifiedId: string | null = null;

/** True exactly once per browser session; marks the session as seen. */
function beginLandingSession(): boolean {
  // Storage blocked (private mode / cookie-less) reads as "no flag set", which
  // lands on exactly the behaviour this wants anyway: treat every load as a new
  // session. At worst we register latest-touch and a Landing Page event once per
  // page rather than once per session, which is a tolerable over-count.
  if (sessionStore.get(LANDING_SESSION_FLAG)) return false;
  sessionStore.set(LANDING_SESSION_FLAG, "1");
  return true;
}

function registerFirstTouch(client: PostHog, a: Attribution): void {
  const category = categoryOf(a.source);
  client.register_once({
    first_traffic_source: a.source,
    first_traffic_source_category: category,
    first_referrer: a.referrer,
    first_landing_page: a.landingPage,
    first_utm_source: a.utmSource,
    first_utm_medium: a.utmMedium,
    first_utm_campaign: a.utmCampaign,
    first_gclid: a.gclid,
    first_fbclid: a.fbclid,
    traffic_source: a.source,
    traffic_source_category: category,
    is_ai_traffic: isAiTraffic(a.source),
    latest_traffic_source: a.source,
    latest_referrer: a.referrer,
    latest_landing_page: a.landingPage,
  });
}

/**
 * The whole attribution side effect, in one place (requirements 1–5):
 *   - first_* super properties via `register_once`, never overwritten.
 *   - the rolling "latest known source" fields (`traffic_source`,
 *     `traffic_source_category`, `latest_*`), which advance each new session
 *     but ONLY on a real external source (see below).
 *   - a "Landing Page" event once per session.
 *
 * Super properties (not `$set` person properties) are deliberate. They were
 * originally forced: under `person_profiles: "identified_only"` a `$set` from
 * an anonymous visitor was dropped outright. That is no longer true, but the
 * choice stands on its own — super properties attach to EVERY event, which is
 * exactly "attach to all future events", and it keeps attribution queryable on
 * the events themselves rather than only through a join to the person.
 */
function applyTrafficAttribution(client: PostHog, input: AttributionInput): void {
  const a = resolveAttribution(input);
  resolvedAttribution = a;

  const category = categoryOf(a.source);
  // The rolling "latest known source" fields, kept in one object so the
  // register_once seed, the register advance, and identify() all agree.
  const latest = {
    traffic_source: a.source,
    traffic_source_category: category,
    is_ai_traffic: isAiTraffic(a.source),
    latest_traffic_source: a.source,
    latest_referrer: a.referrer,
    latest_landing_page: a.landingPage,
  };

  // First-touch, plus a one-time seed of the rolling fields so a visitor who
  // only ever arrives direct still has a `traffic_source`. register_once never
  // overwrites, so real external sessions still advance the rolling fields via
  // register() below.
  registerFirstTouch(client, a);

  // Latest-touch and the Landing Page event are per-session, not per-pageview.
  if (!beginLandingSession()) return;

  // Advance the rolling source only on a real external source: a new Direct
  // session (including an internal recipeprinter.com referrer, which resolves
  // to Direct) must not clobber the last known source the person came from.
  if (isExternalSource(a.source)) client.register(latest);

  // Captured directly (not through the typed `track()` map) because it's an
  // internal boot event fired only from here. It records this session's ACTUAL
  // source — Direct included — independent of the sticky rolling fields above.
  client.capture("Landing Page", {
    landing_page: a.landingPage,
    traffic_source: a.source,
    traffic_source_category: category,
    referrer: a.referrer,
    utm_source: a.utmSource,
    utm_medium: a.utmMedium,
    utm_campaign: a.utmCampaign,
    gclid: a.gclid,
    fbclid: a.fbclid,
    /* The raw tag, not just what it resolved to. An unrecognized `ref` is
       classified as Direct on purpose (see `normalizeRefParam`), so this is
       the only place its value survives — and it is what tells us a new
       directory is sending traffic and deserves a rule. */
    ref: a.refParam,
  });
}

/** Records one product event. Queues until posthog loads; no-ops when
    analytics never booted (non-production, missing key, or SSR). */
export function track<K extends AnalyticsEventName>(
  name: K,
  props: EventProps[K],
): void {
  const options = UNCAPPED_EVENTS.has(name) ? { skip_client_rate_limiting: true } : undefined;
  enqueue((client) => client.capture(name, props, options));
}

/**
 * Events that come one per recipe, so an import sends them all at once.
 * posthog-js drops anything past 100 events in a burst, and a 142-recipe
 * Paprika import reached PostHog as 99 (2026-12-10,
 * lib/analyticsImportBurst.test.ts). Every other event keeps the limit.
 */
const UNCAPPED_EVENTS: ReadonlySet<AnalyticsEventName> = new Set<AnalyticsEventName>(["recipe_imported"]);

/** Sets person properties that are never overwritten once set (`$set_once`). Queues like `track`. */
export function setPersonPropertiesOnce(props: Record<string, string>): void {
  enqueue((client) => client.setPersonProperties(undefined, props));
}

/**
 * Keeps PostHog's person in step with who is signed in. Called from the one
 * auth listener with the signed-in uid, or null when nobody is.
 *
 * Signing out ends the person. Without that, everything the next person did on
 * a shared device (a family laptop, a library computer) was recorded against
 * the account signed in before them, referral and purchase attribution
 * included. A signed-out load that still carries a signed-in person (signed
 * out while analytics hadn't loaded, or by an older build) is reset too. An
 * ordinary anonymous visitor is left alone: resetting them would make a new
 * person on every page load.
 */
export function syncAnalyticsIdentity(uid: string | null): void {
  if (uid) {
    identifyUser(uid);
    return;
  }
  const wasIdentified = lastIdentifiedId !== null;
  lastIdentifiedId = null;
  enqueue((client) => {
    if (!wasIdentified && client.get_property("$user_state") !== "identified") return;
    resetPerson(client);
  });
}

/** `reset()` clears every super and session property; put back the ones that
    must outlive it, and never undo an opt-out. */
function resetPerson(client: PostHog): void {
  const optedOut = client.has_opted_out_capturing();
  const internal = (client as PostHog & { get_session_property?: (name: string) => unknown })
    .get_session_property?.("internal") === true;
  client.reset();
  if (optedOut) client.opt_out_capturing();
  client.register_for_session({
    browser_app: currentBrowserApp(),
    ...(internal ? { internal: true } : {}),
  });
  if (resolvedAttribution) registerFirstTouch(client, resolvedAttribution);
}

/** Who this visitor is to PostHog, carried to a tab that cannot share storage. */
export interface CarriedAnalyticsIdentity {
  distinctId: string;
  sessionId: string;
}

/** Where an arriving tab keeps a carried identity until PostHog boots. */
const CARRIED_IDENTITY_KEY = "recipeprinter:analytics-carried:v1";

/**
 * The identity to send with a print hand-off to Safari (lib/printHandoff), or
 * null when there is none to send (not loaded, or opted out).
 *
 * Always the anonymous device id, never the signed-in uid: Safari's tab is
 * signed out, and an identified id arriving signed out is reset at once
 * (`syncAnalyticsIdentity(null)`). identify() already linked the device id to
 * the account, so its events still land on the same person.
 */
export function analyticsIdentityToCarry(): CarriedAnalyticsIdentity | null {
  if (!posthog || posthog.has_opted_out_capturing()) return null;
  const distinctId = posthog.get_property("$device_id") ?? posthog.get_distinct_id();
  const sessionId = posthog.get_session_id();
  if (typeof distinctId !== "string" || !distinctId || !sessionId) return null;
  return { distinctId, sessionId };
}

/**
 * Keeps an arriving tab on the sender's person and session. The tab is the
 * same visit carried on, so it also skips the Landing Page event, which would
 * otherwise count every Print press as a new direct arrival.
 */
export function continueCarriedAnalyticsIdentity(carried: CarriedAnalyticsIdentity): void {
  sessionStore.set(CARRIED_IDENTITY_KEY, JSON.stringify(carried));
  sessionStore.set(LANDING_SESSION_FLAG, "1");
}

/**
 * PostHog's `bootstrap` for a tab that arrived with a carried identity. Taken
 * once, so a later reload (signed in by then, perhaps) is not forced back to it.
 */
export function carriedAnalyticsBootstrap(): { distinctID: string; sessionID: string } | undefined {
  const raw = sessionStore.get(CARRIED_IDENTITY_KEY);
  if (!raw) return undefined;
  sessionStore.remove(CARRIED_IDENTITY_KEY);
  try {
    const carried = JSON.parse(raw) as Partial<CarriedAnalyticsIdentity>;
    if (typeof carried.distinctId !== "string" || typeof carried.sessionId !== "string") return undefined;
    return { distinctID: carried.distinctId, sessionID: carried.sessionId };
  } catch {
    return undefined;
  }
}

/** Test seam: run the queue against a stand-in client. */
export function setAnalyticsClientForTest(client: PostHog | null): void {
  posthog = client;
  loadStarted = client !== null;
  lastIdentifiedId = null;
}

/**
 * Ties this browser's events to a stable person (the CookPilot account uid) and
 * copies the attribution onto the PostHog PERSON — first-touch via `$set_once`
 * (never overwritten), latest-touch via `$set`. Super properties already put
 * attribution on every event; this additionally makes it queryable per-person,
 * which is what "person properties when a user is identified" needs. Anonymous
 * visitors now get a profile too (see `person_profiles`); this is still the
 * only place a person gains a name we chose rather than one PostHog generated.
 *
 * Idempotent per id and safe to call from an auth callback that fires on every
 * mount — repeated calls with the same uid are ignored.
 */
export function identifyUser(distinctId: string): void {
  if (!distinctId || distinctId === lastIdentifiedId) return;
  lastIdentifiedId = distinctId;
  enqueue((client) => {
    const a = resolvedAttribution;
    if (!a) {
      client.identify(distinctId);
      return;
    }
    const category = categoryOf(a.source);
    const latest = {
      traffic_source: a.source,
      traffic_source_category: category,
      is_ai_traffic: isAiTraffic(a.source),
      latest_traffic_source: a.source,
      latest_referrer: a.referrer,
      latest_landing_page: a.landingPage,
    };
    client.identify(
      distinctId,
      // $set — advance latest only on a real external source, mirroring the
      // super-property rule so a Direct session can't clobber the person's
      // last known source.
      isExternalSource(a.source) ? latest : undefined,
      // $set_once — first-touch, plus a one-time seed of the rolling fields.
      {
        first_traffic_source: a.source,
        first_traffic_source_category: category,
        first_referrer: a.referrer,
        first_landing_page: a.landingPage,
        first_utm_source: a.utmSource,
        first_utm_medium: a.utmMedium,
        first_utm_campaign: a.utmCampaign,
        first_gclid: a.gclid,
        first_fbclid: a.fbclid,
        ...latest,
      },
    );
  });
}

/** App Router navigations don't reload the page, so pageviews are manual. */
export function capturePageview(url: string): void {
  enqueue((client) => client.capture("$pageview", { $current_url: url }));
}

/**
 * Closes the pageview above when a CLIENT-SIDE route change ends it.
 *
 * posthog-js only ever fires `$pageleave` from its unload handler — verified
 * in both 1.406 and 1.422, where the only two `capture($pageleave)` calls sit
 * in `_handle_unload`. On a site that navigates with the history API that is
 * once per DOCUMENT, while `$pageview` fires once per ROUTE. The counts then
 * disagree by a wide margin, which is what PostHog's Installation Health
 * reports as "without $pageleave events, bounce rate and session duration
 * might be inaccurate", and it is not something `capture_pageleave: true`
 * can fix: that setting decides WHETHER the unload handler fires, not how
 * often.
 *
 * So the route-change half is ours to send, since the manual `$pageview` is
 * ours too. The unload half stays with posthog-js, and the two do not
 * overlap: React cleanup does not run on a real page unload.
 */
export function capturePageleave(url: string): void {
  enqueue((client) => client.capture("$pageleave", { $current_url: url }));
}
