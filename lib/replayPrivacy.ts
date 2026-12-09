/**
 * What session replay may record.
 *
 * A replay is a copy of the page, so anything on screen is recorded unless it
 * is masked. `maskAllInputs` alone covered form fields and nothing else, while
 * the deck is contenteditable and page text: every recipe, book, dedication and
 * the account email went to PostHog as plain text. The rule is now:
 *
 * - On the pages that show a cook's own things (`PRIVATE_ROUTES`), every piece
 *   of text is masked except our own chrome: buttons, tabs, menu items, labels
 *   and headings outside dialogs. Anything new on those pages is masked until
 *   someone decides otherwise, so a new surface can't leak by being forgotten.
 * - Anywhere, text inside an element carrying `REPLAY_PRIVATE` is masked, chrome
 *   or not. Mark a surface when a cook's words sit inside our buttons, headings
 *   or menus (a rail thumbnail, a chapter in a menu, the book title button), or
 *   when it appears on a public page (the homepage import preview).
 * - Photos are blocked: any image not served from our own paths is a cook's
 *   (theme art and logos are all under `/`).
 * - Inputs stay masked, and text-bearing attributes (`alt`, `title`,
 *   `aria-label`) are masked on private pages and inside marked surfaces, so a
 *   title can't leak through them.
 */

/** Spread onto an element whose text is a cook's own: `<div {...REPLAY_PRIVATE}>`. */
export const REPLAY_PRIVATE = { "data-replay-private": "" } as const;

const PRIVATE_SELECTOR = "[data-replay-private]";

/** Pages whose content is a cook's own, or their account. */
const PRIVATE_ROUTES = [
  "/print",
  "/print-cards",
  "/projects",
  "/account",
  "/gift",
  "/redeem",
  "/partner",
  "/welcome",
  "/export",
];

/** Our own interface. Its text stays readable on private pages. */
const CHROME_SELECTOR = [
  "button",
  '[role="button"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="menuitemcheckbox"]',
  '[role="switch"]',
  '[role="radio"]',
  "label",
  "legend",
  "h1",
  "h2",
  "h3",
  "h4",
].join(", ");

/** A dialog's heading can name the recipe it's about ("Delete Lemon Drizzle?"). */
const DIALOG_SELECTOR = 'dialog, [role="dialog"], [role="alertdialog"]';

/** A cook's photo: anything not served from our own paths. */
const CUSTOMER_IMAGE_SELECTOR = 'img:not([src^="/"]), img[src^="//"]';

/** Attributes that can carry the same words as the text. */
const TEXT_ATTRIBUTES = new Set(["alt", "title", "aria-label", "aria-description", "aria-valuetext"]);

function isPrivateRoute(pathname: string): boolean {
  return PRIVATE_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** Whether replay may record this element's text as it is. Fails closed. */
export function replayKeepsText(element: Element | null | undefined, pathname: string): boolean {
  if (!element) return false;
  if (element.closest(PRIVATE_SELECTOR)) return false;
  if (!isPrivateRoute(pathname)) return true;
  const chrome = element.closest(CHROME_SELECTOR);
  if (!chrome) return false;
  if (/^H[1-4]$/.test(chrome.tagName) && chrome.closest(DIALOG_SELECTOR)) return false;
  return true;
}

const mask = (text: string) => text.replace(/\S/g, "*");

function currentPath(): string {
  return typeof window === "undefined" ? "" : window.location.pathname;
}

/** The masking half of posthog's `session_recording` options. */
export function replayMaskingOptions() {
  return {
    maskAllInputs: true,
    // Every text node goes through `maskTextFn`, which decides by the rule above.
    maskTextSelector: "*",
    maskTextFn: (text: string, element?: HTMLElement | null) => {
      // A stylesheet's text changing is CSS, not content; masking it would
      // break the replay's layout.
      if (element && (element.tagName === "STYLE" || element.tagName === "SCRIPT")) return text;
      return replayKeepsText(element, currentPath()) ? text : mask(text);
    },
    maskAttributeFn: (name: string, value: string, element?: Element | null) => {
      // Not shown in a replay, only in its inspector, so these are masked on
      // every private page, our own buttons' included: "Rename Lemon Drizzle"
      // is an aria-label on one of our buttons.
      const marked = !element || Boolean(element.closest(PRIVATE_SELECTOR));
      if (TEXT_ATTRIBUTES.has(name) && (marked || isPrivateRoute(currentPath()))) return mask(value);
      // A recipe's source link inside a marked surface.
      if (name === "href" && marked) return mask(value);
      return value;
    },
    blockSelector: CUSTOMER_IMAGE_SELECTOR,
  };
}

/**
 * Drops the page title from an event sent from a private page. Posthog copies
 * `document.title` onto events, and there it can be the cook's recipe (a
 * shared card's /print/<slug> page is titled with it) or book (printing swaps
 * the title to the book's name for the file name). Our public pages keep it.
 */
export function withoutPrivatePageTitle<T extends { properties?: Record<string, unknown> } | null>(event: T): T {
  if (!event?.properties || !isPrivateRoute(currentPath())) return event;
  const { title: _title, $title: _$title, ...rest } = event.properties;
  return { ...event, properties: rest };
}
