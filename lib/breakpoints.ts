import queries from "./breakpoints.json";

/**
 * The layouts the app switches between, named by what they are rather than by
 * a width. One source for TypeScript, Tailwind (`compact:`, `expanded:` and
 * `touch:` variants, tailwind.config.ts) and the CSS files, whose hand-written
 * copies the design-system audit checks against breakpoints.json.
 *
 * - `compact`: the phone layout. Phones, the iPad mini and the 11-inch iPads
 *   by device size, whichever way up; any window 820px or narrower. This is
 *   /print's layout switch (see the note on DECK_MOBILE_QUERY), and dialogs and
 *   titles that follow the layout use it too.
 * - `expanded`: its exact opposite, the desktop layout, which a 13-inch iPad
 *   gets.
 * - `expandedNarrow`: the desktop layout in a window under 1120px, by width
 *   alone. There a rail (180px or more), the page and the settings panel
 *   (260px or more) don't all fit with room for the page, so /print's settings
 *   panel stops being a column and slides over the page when opened.
 * - `expandedTouch`: the desktop layout on a touch screen (a 13-inch iPad).
 * - `touch`: any touch screen, whatever its layout. Tap sizes follow this, not
 *   the width: a 13-inch iPad on the desktop layout still needs a finger's room.
 *
 * Tailwind's own `sm:` (640px) and `lg:` (1024px) stay for page content that
 * reflows with the width, such as a grid going from one column to two. They're
 * not layouts and don't need to agree with this.
 */
export const COMPACT_QUERY = queries.compact;
export const EXPANDED_QUERY = queries.expanded;
export const EXPANDED_NARROW_QUERY = queries.expandedNarrow;
export const EXPANDED_TOUCH_QUERY = queries.expandedTouch;
export const TOUCH_QUERY = queries.touch;
