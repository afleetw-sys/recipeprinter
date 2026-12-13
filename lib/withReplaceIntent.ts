/**
 * Runs `use` with lib/replaceIntent once it has loaded. It is in no page's
 * first load (scripts/bundle-budget.mjs): a static import shared by the home
 * page and /print splits both pages' bundles. A page left while it loads
 * cancels the load, and then there is nothing to note.
 */
export function withReplaceIntent(use: (intent: typeof import("./replaceIntent")) => void): void {
  import("./replaceIntent").then(use, () => undefined);
}
