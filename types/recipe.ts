/**
 * What a printed card IS — its size, its look, and how its sections stack.
 *
 * Here rather than in components/RecipeCardPrint, which declared them until
 * 2026-09-12 and is where they are still drawn. This file needs them for
 * `PrintProjectSettings`, so the import ran types → components → types: the
 * bottom layer of the app depending on a 2,100-line React component, and that
 * component depending back on this file. Ten `lib/` modules reached through it
 * too, including lib/analytics, whose event schema is typed on these.
 *
 * It was not free. lib/printSettingsStore exists only because of it — split off
 * so a module that merely READS stored settings would not drag the whole
 * printable-card tree onto the homepage through the validators that compare
 * against the option tables.
 *
 * The tables themselves are values rather than types and live in
 * lib/printTemplates. components/RecipeCardPrint re-exports both, so every
 * existing import site is unaffected.
 */
export type PrintCardSize = "letter" | "card-6x4";

/**
 * One element's own style on a page (a recipe's steps, a cover's title),
 * overriding what its theme and the book's settings give it. Today only its
 * text size: a multiple of the theme's Normal size for this element, between
 * `MIN_TEXT_SIZE` and `MAX_TEXT_SIZE`, which REPLACES the book's size for it. Read through lib/pageLooks.tsx, which drops anything
 * the app can't draw.
 */
export interface ElementStyle {
  /** OLD sizes only (before 2026-12-10): a multiple of the theme's Normal
      that replaced the book's Text size, so Text size stopped moving the
      part. Read as before until the part is resized or Text size moves (see
      `elementScale`); nothing writes it any more except the page footer. */
  textSize?: number;
  /** A multiple of the book's Text size for this part: 1.2 is 20% bigger than
      the rest of the book, at whatever Text size the book is at. */
  partScale?: number;
  /** A photo element's crop: the object-position focal point the cook dragged
      it to, in percent on each axis (50/50 is centred). */
  focusX?: number;
  focusY?: number;
  /** The photo that crop was made on. A different photo in the same place
      starts centred rather than inheriting a crop framed for another picture. */
  focusFor?: string;
  /** A photo element's zoom about its focal point, from 1 (the cover fit) up
      to IMAGE_ZOOM_MAX (lib/imageZoom.ts). Kept with the same `focusFor`. */
  zoom?: number;
}

/**
 * How one page looks beyond what its content and theme decide, kept in one
 * record per page whatever kind of page it is. A new page-level property
 * (a background, a photo's crop) belongs here, beside `elements`, rather than
 * in another field on CoverConfig, Section or RecipePagePlacement. See
 * lib/pageLooks.tsx for the addresses and for how an existing field moves in.
 */
export interface PageLook {
  /** Element name -> its own style. */
  elements?: Record<string, ElementStyle>;
}

/** Page address ("cover", "recipe:<id>", "section:<id>") -> its look. */
export type PageLooks = Record<string, PageLook>;

export type RecipePrintTemplate =
  | "document"
  | "classic"
  | "heirloom"
  | "bistro"
  | "pantry"
  | "counter"
  | "keepsake"
  | "typewriter"
  | "garden"
  | "quilt"
  | "market"
  | "supper"
  | "diner"
  | "poster"
  | "christmas"
  | "fall"
  | "halloween"
  | "winter";

export type CardSectionLayout = "standard" | "stacked";

export interface RecipeIngredient {
  /**
   * `raw` is the line as it will be PRINTED, and is what everything reads —
   * see `ingredientText`, which prefers it and only composes a line out of the
   * parts below when it is absent.
   *
   * So the parts are a fallback, not a second copy: an importer that hands back
   * a parsed breakdown alongside the original line is storing the same sentence
   * twice, and on an 80-recipe book that was 56KB of a 237KB document that
   * nothing ever rendered. Anything writing an ingredient should set `raw` and
   * leave the rest alone unless it genuinely has no whole line to give.
   */
  raw?: string;
  amount?: string;
  unit?: string;
  name?: string;
  note?: string;
  /** Grouping only — a run of consecutive rows sharing a heading. Never
      redundant with `raw`, so it always survives. */
  section?: string;
}

export interface RecipeInstruction {
  step: number;
  text: string;
  section?: string;
}

export interface RecipeNutrition {
  calories?: string;
  protein?: string;
  carbs?: string;
  fat?: string;
  fiber?: string;
  [key: string]: string | undefined;
}

/** A recipe line the page toolbar's "+" menu adds when it is empty. */
export type AddableRecipeLine =
  | "link"
  | "time"
  | "servings"
  | "oven"
  | "note"
  | "description"
  | "contributedBy"
  | "contributor"
  | "category"
  | "ingredients"
  | "steps";

/** How a recipe's list is marked: bullets or numbers (lib/recipeLists.ts). */
export type ListStyle = "bullet" | "number";
/** A list's stored style where it is marked unless switched off: "none" is
    off. */
export type ListChoice = ListStyle | "none";

export interface Recipe {
  title: string;
  /** The note printed under the title in a cookbook ("Notes" in the UI).
      An import fills this with whatever blurb the website carried, which is
      usually SEO filler rather than anything worth printing. */
  description?: string;
  /** The cook's OWN words about this recipe, kept apart from the website's
      blurb above so the settings checkbox can drop one without touching the
      other. Shown stacked under it — see lib/recipeNote.ts. */
  note?: string;
  image?: string;
  /** The cook chose `image` themselves (picked or uploaded it, or removed the
      photo, as `""`), rather than it arriving with the import. A book of the
      cook's own photos shows a chosen photo whatever its source, and holds a
      website's photo back otherwise (lib/bookPhotos.ts). Part of the recipe,
      not the book, so the choice follows a linked recipe into every format. */
  imageChosen?: boolean;
  /** `image` is a website's photo, linked, although the recipe came from the
      cook's own file (a Paprika export's `image_url`). A book of the cook's
      own photos holds it back like any website's (lib/bookPhotos.ts). */
  imageFromWebsite?: boolean;
  sourceUrl?: string;
  sourceName?: string;
  /** The language the recipe is written in, as a BCP 47 tag ("de", "pt-BR").
      CookPilot reports it only when it is sure, so absent means unknown, not
      English. See `recipeLanguageTag` in lib/cookpilot.ts. */
  language?: string;

  prepTime?: string;
  cookTime?: string;
  totalTime?: string;
  servings?: string | number;
  yield?: string;
  /** The oven temperature, as the cook typed it ("350°F", "180°C", "Gas 4"),
      printed as "Oven 350°F" beside the time and servings. Absent unless the
      cook adds it or an import found one (CookPilot `ovenTemperature`); never
      converted between units. See lib/ovenTemp.ts. */
  ovenTemp?: string;

  ingredients: RecipeIngredient[];
  instructions: RecipeInstruction[];

  /** The cook deleted the title on the page, so none prints (Amelia,
      2026-12-21). `title` keeps the name: the rail and the contents still
      call the recipe by it, and bringing the title back restores it. A
      release that doesn't know this prints the title as before. */
  titleRemoved?: boolean;
  /** The card's "Ingredients" / "Steps" headings for this recipe: absent is
      the default, `""` is removed, anything else the cook's own words. See
      lib/recipeHeadings.ts. */
  ingredientsHeading?: string;
  stepsHeading?: string;
  /** The "Notes" heading over notes printed at the foot, the same three
      states (lib/recipeHeadings.ts). */
  notesHeading?: string;
  /** How the recipe's lists are marked, set from the list button on the
      text bar (lib/recipeLists.ts). Absent is how each has always printed:
      ingredients bulleted, steps numbered, notes as paragraphs. */
  ingredientList?: ListChoice;
  stepList?: ListChoice;
  noteList?: ListStyle;
  /** The words before a fact's value ("Serves", "Source"...) for this recipe,
      the same three states as the headings: absent is the default, `""`
      removed, anything else the cook's own (lib/recipeHeadings.ts). */
  labels?: Partial<Record<"time" | "servings" | "oven" | "contributedBy" | "contributor" | "category", string>>;

  tags?: string[];
  cuisine?: string;
  course?: string;
  nutrition?: RecipeNutrition;
  /** Whether the parser thought a link import was all there (CookPilot release 3).
      Only on a recipe in flight: the queue takes it off before the recipe lands
      (`lib/importCompleteness.ts`), so it is never stored or shown again. */
  completeness?: RecipeCompleteness;

  /** The website's byline, as imported. Never printed: it is not the family
      member a recipe came from, which is `contributor`. */
  author?: string;
  datePublished?: string;

  /** Who in the family this recipe came from ("Aunt Carroll"). The cook's own:
      a website import never fills it; a Paprika file fills it from the
      Source the cook typed there (lib/paprikaImport.ts). Printed as "Source"
      (lib/recipeFields.ts): the name is older than the label. */
  contributor?: string;
  /** Who shared the recipe, when that isn't where it came from: Aunt Ruth
      sent it, a magazine printed it (`contributor`, shown as Source). The
      cook's own, typed on the page; no import fills it. Printed as
      "Contributor" (lib/recipeFields.ts). */
  contributedBy?: string;
  /** The cook's own grouping ("Side Dishes"). Never filled from an imported
      `course`, which would start printing on cards that never showed one; a
      Paprika file's categories fill it, being the cook's own. */
  category?: string;
  /** Not a recipe: a gift card (lib/giftCard.ts), printed through the card
      renderer in RecipePrinter's own gift card design (components/gift/GiftCardDesign).
      Only `giftCardRecipe` sets it. */
  giftCard?: GiftCardFaceContent;
}

/** The gift card's look (components/gift/gift-card.css). "classic" is Amelia's own design. */
export type GiftCardDesignId = "classic" | "christmas" | "winter" | "heirloom";

export interface GiftCardFaceContent {
  /** Which look. Missing is "classic". */
  design?: GiftCardDesignId;
  /** The name on the "For" line: "Matthew Winger". Empty prints "For you". */
  to?: string;
  /** "From the kitchen of" line. Empty leaves the line blank to write on. */
  from?: string;
  /** "One Year of Pro" or "One Cookbook". */
  amount: string;
  /** The words under the amount: "Gift". */
  amountLabel: string;
  /** Formatted, `7KQ3-MHXR`, or `XXXX-XXXX` on a sample. */
  code: string;
  /** The QR code as a `data:` URL. */
  qr?: string;
  /** "recipeprinter.com/redeem". */
  url: string;
}

/**
 * Which bot-protection product we fingerprinted on a page we could not read.
 *
 * Recorded so "sites are blocking us" becomes a list of vendors with counts
 * rather than a feeling. `generic` is a 403/429 that looks like a wall but
 * carries no vendor marker; it is deliberately never allowed to spend money.
 */
export type BotWallVendor =
  | "cloudflare"
  | "vercel"
  | "datadome"
  | "perimeterx"
  | "akamai"
  | "imperva"
  | "sucuri"
  | "generic";

export interface ParseResult {
  success: true;
  /** One or more recipes. A normal page yields exactly one; a "roundup" URL
      (RecipePrinter multi-recipe import) yields several. */
  recipes: Recipe[];
}

export interface ParseError {
  success: false;
  error: string;
  /**
   * Set when CookPilot's full parser already ran server-side and definitively
   * found no recipe. The client's fallback calls that same parser through its
   * own callable, so a retry would re-run identical work for an identical
   * answer — twice the wait for the cook and twice the parse cost. Absent means
   * the parser was never consulted (not configured for this deployment) or gave
   * an inconclusive answer, and the fallback is still worth trying.
   */
  parserExhausted?: true;
  /**
   * Set when *our own* route turned the request away to protect the parser
   * budget, before any parsing was attempted. Distinct from `parserExhausted`,
   * which means the parser ran and answered: here nothing ran at all. The
   * client must not treat it as a reason to reach the same parser through its
   * callable instead — that would route around the limit and spend exactly the
   * budget the limit exists to protect.
   */
  rateLimited?: true;
  /**
   * The route's own verdict about why this failed, so the client stops
   * inferring one from the HTTP status. Optional because a response from a
   * deploy that predates this field, or a fetch that never reached the route
   * at all, still has to land in a sensible bucket — see
   * `categoryForRouteStatus` in lib/parser.ts.
   */
  failure?: ImportFailureCode;
  /** The cause CookPilot named (`pdf-not-supported`, `paywall`), when it named one. */
  reason?: string;
  /** Only when `failure === "blocked"` and we actually fingerprinted a wall. */
  botWall?: { vendor: BotWallVendor };
}

export type ParseResponse = ParseResult | ParseError;

/* ── Print queue ──────────────────────────────────────────────────────────
   RecipePrinter's primary object is a Print Queue, not a saved library.
   Each method mirrors one of CookPilot's supported import sources.            */

export type ImportMethod =
  | "url"
  | "image"
  | "text"
  | "cookpilot"
  | "paprika"
  | "shared"
  /** Typed in by hand on the deck rather than imported from anywhere — the
      blank recipe "or add manually" starts. Its own provenance on purpose:
      these skip the parser entirely, so counting them as an import would put
      recipes that were never parsed into the parser's success rate. */
  | "manual";

/**
 * What the import switch offers, which is not the same list as `ImportMethod`.
 *
 * "apps" is a tab (the integrations panel: CookPilot, Paprika) rather than a
 * way a recipe arrived — a recipe added from it lands in the queue as
 * `cookpilot` or `paprika`, never as "apps". Keeping the two unions apart is
 * what stops a tab id from leaking into analytics or a saved queue item.
 */
export type ImportTab = "url" | "image" | "text" | "apps";

/** Recipe order within a section: arranged by hand, or kept alphabetical. */
export type RailSortMode = "custom" | "title";

/**
 * Which bucket an import failure belongs in.
 *
 * Domain vocabulary before it is an analytics one: it types `ParseError.failure`
 * and `QueueItem.errorCode` above and below, so the route, the parser and the
 * queue all name a failure the same way and a dashboard can compare them.
 * Declared here rather than in lib/analytics (which re-exports it, so the
 * existing import sites are unaffected) because this file used to import it
 * from there — the bottom layer reaching up into lib for a type it owns.
 */
/** What CookPilot's completeness check found missing from a recipe it imported. */
export type CompletenessMissing = "ingredients" | "steps" | "quantities" | "caption-end";

/** Where the rest of a partial recipe may be: where the post's words send the cook, a recipe page it links to, or the video. */
export type CompletenessHint =
  | { where: "profile" | "comments" | "message" | "photos" | "video" }
  | { where: "link"; url: string };

/** CookPilot's `completeness` on a link import (release 3). Partial still imports. */
export interface RecipeCompleteness {
  status: "complete" | "partial";
  missing: CompletenessMissing[];
  hint: CompletenessHint | null;
}

export type ImportFailureCode =
  | "blocked"
  | "not_found"
  | "no_recipe"
  | "rate_limited"
  | "no_files"
  | "decode_failed"
  | "too_large"
  | "backend_unavailable"
  // The import meter couldn't be reached, so a new import wasn't started:
  // it never fails open (Amelia, 2026-12-11). Trying again asks it again.
  | "meter_unavailable"
  // CookPilot refused the call and this browser can't get an App Check token
  // (reCAPTCHA failing on its connection). Not our outage, not the input.
  | "security_check"
  // The request never got an answer: the connection dropped on the way.
  | "network"
  | "timeout"
  // A recipe-app export file we couldn't read: not the archive we expected, or
  // nothing recipe-shaped inside it. Nothing was ever parsed.
  | "unreadable_file"
  // A reserved name (example.com, localhost, anything under .test). Not a
  // parser failure: nothing was ever there to parse.
  | "placeholder"
  // A search results or listing page (a Google search, a site's own /search).
  // Its own bucket for the same reason as `placeholder`: no_recipe is supposed
  // to mean the parser read a real recipe page and found nothing, and that is
  // the number that measures the parser. A link that never had a recipe on it
  // inflating that number makes the one metric we tune against lie.
  | "search_page"
  // Two web addresses run together (`https://www.phttps://…`). Answered from
  // the URL's shape like `search_page`, and kept out of `no_recipe` for the
  // same reason.
  | "joined_links"
  // Not something an import reads (CookPilot's `unsupported`): an image or
  // file link, a profile or listing page. Kept out of `no_recipe` for the same
  // reason as `search_page`. Stored on failed queue items as `errorCode`, which
  // old releases only ever compare with "meter_unavailable", so they read it.
  | "unsupported"
  | "unknown";

export type QueueItemStatus = "parsing" | "ready" | "error";

export interface QueueItem {
  id: string;
  method: ImportMethod;
  /** Human-readable origin: hostname for URLs, filename for images, etc. */
  source: string;
  /** Full original URL for `url` items, kept so a failed parse can be retried. */
  originalUrl?: string;
  status: QueueItemStatus;
  /** Best-known title, falls back to the source until parsing resolves. */
  title: string;
  recipe?: Recipe;
  /** Not a recipe: a page of the book's own (see lib/bookPages.ts). A blank
      page travels with the recipes, in a chapter's order, so it saves,
      reorders and exports with them. It never has a `recipe`, which is
      otherwise what an import still running looks like, so anything asking
      "is this a recipe yet?" checks `isBookPage` first. */
  pageKind?: "blank";
  /** What the cook has put on one of the book's own pages. It starts empty, a
      blank page in the book's theme, and takes the same things a dedication
      does: a heading, a message and a signature, over the paper or a photo, or
      their own image instead (see `BookPageContent`). */
  pageContent?: BookPageContent;
  error?: string;
  /** The failure's bucket, for surfaces too small for `error`'s full sentence
      (the toast). Absent on items that failed before this was recorded. */
  errorCode?: ImportFailureCode;
  /** Getting Pro would get past this failure, so its card may offer Pro. Only
      ever the hourly photo limit outside a cookbook (`ImportError.offersPro`). */
  offersPro?: boolean;
  /** The Add tab that can bring this recipe in when the failure says where it
      is instead (a screenshot of a video, the pasted caption of a post behind a
      sign-in): `tryInsteadFor` in lib/importFailureReason.ts. */
  tryInstead?: ImportTab;
  /**
   * The page that was parsing this went away before the parse finished (a
   * reload, a sign-in redirect, a discarded tab), so there is no answer to wait
   * for. Set by the queue, never by a parser, and it is what lets the same link
   * be added again instead of being mistaken for a duplicate of itself.
   */
  interrupted?: boolean;
  /**
   * A photo this browser is holding locally and has not uploaded (the key into
   * `lib/localPhotos.ts`). Paprika exports embed their photos as base64 inside
   * the file, and we deliberately don't upload those on import — a photo only
   * reaches Firebase Storage when the recipe reaches somewhere that persists
   * it (saving a project, exporting a cookbook).
   *
   * While it's local, `recipe.image` is a `blob:` URL, which dies with the
   * document. This id is what survives serialization, so the queue can rebuild
   * that URL after a reload — and what the save-time sweep uploads from.
   */
  localPhotoId?: string;
  /** This recipe is shared with other projects: an edit in one is offered to
      the others. See lib/linkedRecipes.ts. */
  link?: RecipeLink;
  addedAt: number;
}

/**
 * Which shared recipe record a linked copy belongs to (lib/linkedRecipeStore)
 * and the version of it this copy last agreed with: the record's revision, and
 * a fingerprint of each recipe field as it was then. Comparing a copy, that
 * version and the record field by field is what tells an edit made here from
 * one made elsewhere (lib/linkedRecipes.ts).
 */
export interface RecipeLink {
  id: string;
  rev: number;
  base: Record<string, string>;
  /** Changes made elsewhere that the cook was offered here and turned down,
      as the fingerprint of each field's version ("" = the field removed), so
      the same change isn't offered twice. */
  declined?: Record<string, string>;
}

/* ── Print project ────────────────────────────────────────────────────────
   The section-based document model that scales from a single recipe print
   to a full cookbook without ever becoming a different object. A `Section`
   holds `QueueItem`s (not a simplified recipe wrapper) so the existing
   parsing/retry lifecycle in lib/queue.ts keeps working unchanged inside it.
   See the "Document model: sections, not divider objects" section of the
   implementation plan for the reasoning. */

/** How ONE opener photo slot shows its photo(s) — the opener card and the
    facing/art page each carry their own independently (see `Section` below):
    - `none` — no photo in this slot;
    - `photo` — a single photo;
    - `grid` — a curated photo collage.
    Absent resolves via `resolveCardPhotoMode`/`resolveArtPhotoMode`: the book's
    Photos default when there is one, else `none`. Only meaningful in cookbook
    mode. */
export type SlotPhotoMode = "none" | "photo" | "grid";

export interface Section {
  id: string;
  /** Untitled = no visible grouping in the UI, no divider page when printed. */
  title?: string;
  /** What prints as the opener's title, independent of `title` (the section's
      real, organizational name — used by the rail, the mobile sheet, the TOC
      and the running header, and never touched by this).
      `undefined` = follow `title` (default); `""` = explicitly cleared on the
      page, so nothing prints there. Mirrors `intro`'s own undefined/""
      convention below. */
  titleOverride?: string;
  /** Optional secondary line on a cookbook section opener. */
  subtitle?: string;
  /** The opener CARD's own photo (cookbook mode only) — lives inside the
      templated title page itself, entirely independent of the facing/art
      page's `artPhotoUrl` below (a cook can set either, both, or neither). */
  cardPhotoMode?: SlotPhotoMode;
  cardPhotoUrl?: string;
  /** Curated photos for a `grid` card (a small in-card collage). */
  cardGridImages?: string[];
  /** Where the opener card's photo goes, as on the front cover: "card" (In
      page), in the opener's band above the chapter's words on the theme's own
      page; "background", the picture fills the page with the words over it.
      Unset is "background", what every chapter photo did before there was a
      choice. */
  cardPhotoPlacement?: "card" | "background";
  /** The facing page's own photo (cookbook mode only) — a separate leaf that
      exists only when it has a photo, a collage, or a caption (see
      `artCaption`). Entirely independent of the opener card's `cardPhotoUrl`
      above. */
  artPhotoMode?: SlotPhotoMode;
  artPhotoUrl?: string;
  /** Curated photos for a `grid` facing page (a chapter collage). */
  artGridImages?: string[];
  /** Free-text caption printed on the facing page. On its own — with no photo
      or collage set — it still earns the section a facing page. */
  artCaption?: string;
  /** Short chapter intro line shown on the opener (cookbook mode only). */
  intro?: string;
  /** Whether this named section receives a printed opener page. */
  showOpener?: boolean;
  /** Legacy books may retain explicit Chapter One/Two labels. */
  numberAsChapter?: boolean;
  items: QueueItem[];
}

/** A section stripped to what's persisted: the organizational fields plus the
    member ids, never recipe content (which the queue owns). `Section` is this
    joined against the live item list — see `buildSections` in lib/project.ts. */
export type SectionMeta = Omit<Section, "items"> & { itemIds: string[] };

/** Which print-format preset a cookbook exports at. Each id maps to a full
    page geometry (trim size, bleed, margin, binding gutter) in
    `lib/cookbookPresets.ts`. Only meaningful in cookbook mode. */
export type CookbookPresetId =
  | "us-letter"
  | "coil-us-letter"
  | "hardcover-us-letter"
  | "hardcover-8x10";

/** How a single recipe's (unchanged) card is placed on the cookbook page.
    `full` — one card per sheet (a cookbook always gives each recipe its own full
    page, even when the recipe doesn't fill it). `image-spread` — the card on a
    recto page with a full-bleed photo on the facing verso. Only meaningful in
    cookbook mode; plain card printing ignores it entirely. */
export type RecipePageLayout = "full" | "image-spread";

/** Per-recipe cookbook placement, keyed by `QueueItem.id`. Kept out of
    `QueueItem` so the import/parse/queue lifecycle stays untouched by a
    book-only concern (mirrors how section membership lives in ProjectMeta). */
export interface RecipePagePlacement {
  pageLayout?: RecipePageLayout;
  /** Facing-page image for the `image-spread` layout. */
  heroImageUrl?: string;
  /** Focal point (CSS object-position, 0–100%) for the full-bleed image-spread
      photo, so a cook can reposition the crop instead of always center-cutting.
      Absent = 50/50 (centered). */
  heroFocusX?: number;
  heroFocusY?: number;
  /** How far the full-bleed photo is zoomed IN past its cover fit, as a scale
      about the focal point above. 1 (or absent) = the plain cover crop; the
      page always stays fully covered, so there is nothing below 1. */
  heroZoom?: number;
  /** The photo the crop above was set on. A linked recipe's photo can change
      from somewhere else, and a crop made for one photo is wrong for another,
      so the crop applies only while this is still the photo shown. Absent on
      crops made before, which keep applying as they always did. */
  heroCropFor?: string;
  /** Per-page override of the book-wide "Include recipe photo" default
      (cookbook mode). `undefined` = follow the global toggle; `true`/`false` =
      force this recipe's header photo on/off regardless. Ignored for
      `image-spread`, whose photo IS the facing page. */
  showPhoto?: boolean;
  /** Per-recipe override of the book-wide `photoAbove`: an in-page photo
      across the top of this recipe's page (`true`) or beside its title
      (`false`). `undefined` = follow the book. Means nothing unless the
      recipe shows its photo in the page. */
  photoAbove?: boolean;
  /** Per-recipe override of the book-wide "Recipe link" setting (cookbook mode),
      the link's counterpart to `showPhoto`. `undefined` = follow the book;
      `true`/`false` = force this recipe's source link on/off. Adding a link to
      one recipe sets this on that recipe alone, so it never turns links on for
      the rest of the book. */
  showSourceUrl?: boolean;
  /**
   * The photo this recipe was imported with, once the cook has replaced it.
   *
   * Choosing a custom photo overwrites `recipe.image`, so without this the
   * imported photo left the dialog the moment it was replaced, with no way back
   * to it short of re-importing the recipe. Photos the cook uploaded and then
   * replaced are not kept: a new photo changes the recipe's one photo. Books
   * from before 2026-11-24 kept every replaced photo, newest first; read it
   * through `photoArrivedWith` (lib/bookPhotos.ts). Kept here rather than on
   * the recipe because it is a fact about this project's presentation.
   */
  photoHistory?: string[];
  /**
   * The photo this book shows for the recipe, in a book with
   * `ownPhotosOnly`: one the cook picked or uploaded, used both in the page
   * and as the full-page photo. Absent = no photo, whatever the recipe
   * imported with. Ignored by older books, which still use `recipe.image`.
   */
  photoUrl?: string;
}

export interface CoverConfig {
  title: string;
  subtitle?: string;
  author?: string;
  /** Optional edition or year line, e.g. "2026 Family Edition". */
  edition?: string;
  /** How the author line is introduced. */
  creditLabel?: "by" | "compiled-by";
  /** Curated cookbook cover composition. */
  layout?: "photo" | "collage" | "typographic";
  imageUrl?: string;
  /** A photo collage cover — the first few recipe photos in a grid. Takes
      precedence over `imageUrl`; empty/undefined falls back to a single
      `imageUrl`, and neither means a photo-free typographic cover. */
  gridImages?: string[];
  template: RecipePrintTemplate;
  /** Back-cover-only closing line ("from the kitchen of…"). */
  blurb?: string;
  /** Front-cover treatment. `photo` (default) fills the page with the image and
      sets the title over a scrim; `band` puts the title on a solid lower band. */
  style?: "photo" | "band";
  /** What kind of page this is. Unset: the theme's design, its words over an
      optional photo. "image": the cook's own image edge to edge, with no theme
      and no text (a cover they designed themselves, say). "blank": nothing.
      The words are kept either way, so going back to the design hands them
      back. */
  pageType?: "image" | "blank";
  /** What a `pageType: "image"` page shows. Its own field, apart from the
      design's `imageUrl`, so neither choice overwrites the other. */
  pageImageUrl?: string;
  /** Front cover only: where its photo or collage goes. "card": a smaller
      picture under the title, on the theme's own designed page. "background":
      the picture fills the page with the words over it. Unset follows the
      book: "card" in a book with `quietTheme`, "background" in every book
      made before (lib/bookTheme.tsx `coverPhotoPlacement`). */
  photoPlacement?: "card" | "background";
}

/** A book page's own words and pictures, in the shape a dedication keeps them,
    so it is drawn by the same themed page. */
export type BookPageContent = Partial<
  Pick<CoverConfig, "title" | "blurb" | "author" | "imageUrl" | "gridImages" | "layout" | "pageType" | "pageImageUrl">
>;

export interface CookbookFrontMatter {
  kind: "dedication" | "introduction";
  heading?: string;
  body?: string;
  /** Optional closing line, e.g. "— The Smith Family". */
  signature?: string;
  /** A full-bleed photo in place of the page's words — the opening page's
      counterpart to a chapter opener's photo-only facing page. Heading/body/
      signature are kept rather than cleared when this is set, so turning the
      photo off hands back exactly what was written. */
  imageUrl?: string;
  /** A curated collage instead of one photo. Takes precedence over `imageUrl`
      when `layout` is "collage" — mirrors `CoverConfig.gridImages`. */
  gridImages?: string[];
  /** "typographic" (default) prints the heading/body/signature; "photo"/
      "collage" prints the image full-bleed with no text at all. Same union as
      `CoverConfig.layout` on purpose — this travels through that shape on its
      way to and from the shared cover editor and `CoverFace`. */
  layout?: "typographic" | "photo" | "collage";
  /** Where the photo sits, as `CoverConfig.photoPlacement`: behind the words
      (unset) or in the page under them ("card"). */
  photoPlacement?: "card" | "background";
  /** What kind of page this is. Unset: the theme's design, its words over an
      optional photo. "image": the cook's own image edge to edge, with no theme
      and no text (a cover they designed themselves, say). "blank": nothing.
      The words are kept either way, so going back to the design hands them
      back. */
  pageType?: "image" | "blank";
  /** What a `pageType: "image"` page shows. Its own field, apart from the
      design's `imageUrl`, so neither choice overwrites the other. */
  pageImageUrl?: string;
}

export interface PrintProjectSettings {
  /** The project this one was made from: the cookbook these cards were printed
      from, or the cards this cookbook was made from. For the "From …" line
      under its name. Absent on projects made before 2026-12-23, which work it
      out from their recipes (`madeFromLinks`). */
  madeFromProjectId?: string;
  cardSize: PrintCardSize;
  template: RecipePrintTemplate;
  doubleSided: boolean;
  showPhoto: boolean;
  showSourceUrl: boolean;
  /** @deprecated Notes have no on/off any more — an empty note prints nothing,
      so "hidden" and "blank" were the same page reached two ways, and the
      switch was the half that hid the slot you write into.

      It is back, doing the narrower job it should always have done: it includes
      or excludes the WEBSITE's blurb, and never the cook's own note. Unticking
      it empties that half out of the field rather than hiding the field, and
      ticking it puts it back above whatever the cook has written (see
      lib/recipeNote.ts). Absent = on, which is how every book saved before this
      already reads. */
  showDescription?: boolean;
  showCutLines: boolean;
  /** The cook's text size on every recipe page, one of `FONT_SCALES`
      (lib/fontScale.ts). Absent = Normal, which is how every book saved before
      it existed reads. Read through `normalizeFontScale`, never directly.
      Since 2026-11 each theme keeps its own (`themeLooks`); this is the
      current theme's, for the exports, which draw only that one. */
  fontScale?: number;
  /** The current theme's photo size, one of `PHOTO_SCALES`
      (lib/photoScale.ts). Absent = Normal. */
  photoScale?: number;
  /** Every theme's own text size, photo size and accent (lib/themeLooks.ts). Absent on a
      book saved before, whose `fontScale` was every theme's. Read through
      `normalizeThemeLooks`, never directly. */
  themeLooks?: Partial<
    Record<
      RecipePrintTemplate,
      {
        fontScale?: number;
        photoScale?: number;
        accent?: string;
        posterColor?: number;
        utensil?: string;
      }
    >
  >;
  /** How the cook has styled single pages and the elements on them, keyed by
      page address. See lib/pageLooks.tsx. Absent = every page follows its
      theme and the book's settings. */
  pageLooks?: PageLooks;
  /** Which recipe fields the book shows, for every recipe in it whatever its
      theme (lib/recipeFields.ts, Recipe details' "Show on recipes"). Absent =
      the book as it always printed. */
  fieldSwitches?: Partial<Record<string, boolean>>;
  /** The book's own section headings, for every recipe that hasn't renamed
      its own (lib/recipeHeadings.ts `recipeHeading`): "Method" in place of
      "Steps". Absent = each recipe prints the default in its own language.
      Added 2026-12-21 (Recipe design); a release from before ignores it. */
  recipeHeadings?: Partial<Record<"ingredientsHeading" | "stepsHeading" | "notesHeading", string>>;
  /** The book's own printed words, "on back", "continued", "Serves"...
      (lib/recipeHeadings.ts `BookWords`): absent is the default, `""`
      removed. Added 2026-12-21; a release from before ignores it. */
  printedWords?: Partial<Record<"onBack" | "nextPage" | "continued" | "time" | "servings" | "oven" | "contributedBy" | "contributor" | "category", string>>;
  /** See `ProjectMeta.sampleLines`: optional lines never written show sample
      text (lib/bookPageSamples.ts). Absent on books made before. */
  sampleLines?: boolean;
  /** See `ProjectMeta.quietTheme`. Absent on books made before. */
  quietTheme?: boolean;
  /** See `ProjectMeta.optionalLinesExplicit`. Saved so a reloaded book isn't
      taken for one from before optional lines and migrated again. */
  optionalLinesExplicit?: boolean;
  /** Book-only settings — stay undefined/off until "Make it a cookbook" has
      been used to opt into the cookbook experience. */
  cookbookMode?: boolean;
  tableOfContents?: boolean;
  sectionDividers?: boolean;
  /** The print-format preset a cookbook was last exported at (see
      `CookbookPresetId`). Undefined for plain-card projects and older cookbooks
      saved before presets existed — those fall back to the default preset. */
  bookPreset?: CookbookPresetId;
  /** The premium-workspace introduction has been completed for this project. */
  cookbookWelcomeCompleted?: boolean;
  tocKicker?: string;
  tocTitle?: string;
  photoStyle?: "none" | "card" | "full";
  /** See `ProjectMeta.photoAbove`. */
  photoAbove?: boolean;
  /** A cookbook made after recipe photos stopped being pulled in: it shows
      only photos the cook added (`RecipePagePlacement.photoUrl`), never the
      image a recipe imported with. Absent on every older book, which keep
      working exactly as they did. */
  ownPhotosOnly?: boolean;
  /** In a book with `ownPhotosOnly`: the cook chose to use the photos recipes
      imported with from websites too (see lib/bookPhotos.ts). Absent = off. */
  websitePhotos?: boolean;
  /** Every photo the cook uploaded into this book, newest last, so each photo
      picker can offer them whether or not they are on a page: picking one
      again, or picking another, never loses an upload (components/ImagePicker
      `BookUploadsProvider`). */
  uploadedPhotos?: string[];
  /** How the cook chose to order recipes within each section. A property of the
      BOOK, not of the browser looking at it: "A-Z" is a standing instruction
      that keeps sorting as recipes are added and retitled, so it has to come
      back with the book on another day or another device. Absent = "custom",
      which is every project saved before this and every hand-arranged one. */
  railSortMode?: RailSortMode;
  /**
   * Which import source the Add-recipe dialog opens on: the last one a recipe
   * was actually added from.
   *
   * A property of the PROJECT, like `railSortMode` above, and for the same
   * reason. How a book gets filled is a habit of the book: a cook working from
   * a shoebox of typed-up cards pastes text every time, and used to click past
   * Link to reach it on every single add. A cook building from bookmarks never
   * leaves Link and never notices this exists.
   *
   * Absent = Link, which is every project saved before this and every new one.
   */
  lastImportSource?: ImportTab;
}

/**
 * Everything cookbook-specific that switching back to recipe cards sets aside,
 * so returning to the book restores it rather than making the cook rebuild it.
 *
 * This is persisted with the project on purpose. The stash lives in session
 * metadata while you work, but "switch to cards" also detaches the working copy
 * onto a fresh project id — so without carrying the stash into the saved
 * document, reopening that card project later found no stash and silently
 * scaffolded a brand-new book instead of restoring the one that was set aside.
 * Only ids and organizational fields, so it stays small.
 */
export interface StashedCookbook {
  cover?: CoverConfig;
  backCover?: CoverConfig;
  dedication?: CoverConfig;
  frontMatter?: CookbookFrontMatter;
  photoStyle?: "none" | "card" | "full";
  tableOfContents?: boolean;
  tocKicker?: string;
  tocTitle?: string;
  railSortMode?: RailSortMode;
  sectionDividers?: boolean;
  cookbookPreset?: CookbookPresetId;
  sections: SectionMeta[];
  itemPlacements?: Record<string, RecipePagePlacement>;
}

export interface PrintProject {
  id: string;
  /** Distinguishes automatic cookbook persistence from opt-in card projects. */
  kind?: "cookbook" | "printProject";
  /** The project this one was copied from, by the one-way "make a cookbook
      from these recipes" / "make recipe cards from this book" action — see
      lib/projectCopy.ts. Absent means either a legacy document (still using
      the reversible cookbookMode/stashedCookbook toggle) or one that has
      never been copied. Pure lineage: nothing renders from it, and nothing
      about the two projects stays in sync. Never set for a document created
      any other way. */
  sourceProjectId?: string;
  /** Optimistic-concurrency version. Legacy documents default to 0. */
  revision?: number;
  /** Which save wrote this revision: a fresh id per `savePrintProject` call,
      so a tab can tell its own landed write from another tab's. */
  saveId?: string;
  /** Present only once the project has been saved to Firestore. */
  ownerUid?: string;
  /** What this project is CALLED — the name the library and the workspace bar
      show. Derived from the cover / first recipe unless `projectTitle` below
      says otherwise, so this stays the one field a list has to read. */
  title?: string;
  /**
   * A name the cook typed, as distinct from one we derived.
   *
   * Kept beside `title` rather than folded into it because the two answer
   * different questions on the way back IN: `title` is what to show, and this
   * is whether anyone chose it. Without it a reopened project cannot tell a
   * rename from a cover title, so either the rename is lost or renaming the
   * cover stops renaming the project. Absent means "inherit" — see
   * `projectDisplayTitle`.
   */
  projectTitle?: string;
  /** Always at least one section; a brand-new project is one untitled section. */
  sections: Section[];
  cover?: CoverConfig;
  backCover?: CoverConfig;
  /** Optional dedication / front-matter page (cookbook mode). See ProjectMeta. */
  dedication?: CoverConfig;
  /** Typed replacement for the legacy dedication-as-cover representation. */
  frontMatter?: CookbookFrontMatter;
  settings: PrintProjectSettings;
  /** Per-recipe cookbook page layouts, keyed by `QueueItem.id` (see
      `RecipePagePlacement`). Absent for plain card projects. Kept alongside
      sections so a saved cookbook restores its per-recipe layout choices. */
  itemPlacements?: Record<string, RecipePagePlacement>;
  /** A book set aside by switching this project to recipe cards. See
      `StashedCookbook`. Absent for projects that were never a cookbook. */
  stashedCookbook?: StashedCookbook;
  createdAt: number;
  updatedAt: number;
  /**
   * Storage layout of the document this was read from.
   *
   * Absent (or 1) means the whole book — every recipe's ingredients and
   * instructions — is inline in the `printProjects/{id}` document, which is the
   * shape everything was written in before the split. 2 means the recipes live
   * in `printProjects/{id}/content/main` and the parent carries only what the
   * projects list draws. 3 means a book too big for one document, its recipes
   * in `content/part-0` … `part-N` (lib/projectContentParts.ts). Readers accept
   * all three; writers produce 2, or 3 past the size threshold, so an inline
   * book migrates the next time it is saved.
   */
  contentVersion?: 1 | 2 | 3;
}

/**
 * The heavy half of a saved project, in its own document.
 *
 * Everything here scales with the number of recipes; nothing here is needed to
 * draw a project card. Kept as a subdocument rather than a subcollection per
 * recipe because a book is always opened whole — one read either way — and a
 * per-recipe collection would turn opening a cookbook into N reads to solve a
 * problem the measurements say we do not have (~1.9 kB/recipe, so the 1 MiB
 * ceiling sits near 540 recipes).
 */
export interface PrintProjectContent {
  sections: Section[];
  itemPlacements?: Record<string, RecipePagePlacement>;
  stashedCookbook?: StashedCookbook;
}

/**
 * A saved project as the projects grid and the account menu need it.
 *
 * These two screens draw a title, a date, a recipe count and four thumbnails,
 * and between them they were the reason every saved cookbook was downloaded in
 * full on page load and on every avatar click. Measured on a representative
 * 80-recipe book: 151 kB fetched to render 1.7 kB of card. `recipeCount` and
 * `coverThumbs` are denormalized on save precisely so that read can stop
 * touching recipes at all.
 *
 * `sections` is `SectionMeta` — ids, no content — which is also all
 * `lib/duplicateProjects.ts` ever compared.
 */
export interface PrintProjectSummary {
  id: string;
  kind?: "cookbook" | "printProject";
  revision?: number;
  ownerUid?: string;
  title?: string;
  /** See `PrintProject.sourceProjectId`. Carried onto the summary so
      `lib/duplicateProjects.ts` can tell a deliberate copy apart from an
      accidental fork without reading the heavy content document. */
  sourceProjectId?: string;
  createdAt: number;
  updatedAt: number;
  /** Total recipes across all sections. */
  recipeCount: number;
  /** Up to four recipe photos in book order, for the cover mosaic. */
  coverThumbs: string[];
  sections: SectionMeta[];
  contentVersion?: 1 | 2 | 3;
}
