import { appEnvironment } from "@/lib/appEnvironment";

/**
 * Whether Collect recipes shows (lib/book/collection.ts): in development and
 * on staging, and in production once Amelia turns it on, after CookPilot's
 * `recipePrinterCollection` and the rules are deployed there. Off, nothing
 * shows in a book and `/c` is not found. Not a client module, so the `/c`
 * route's server code can ask too.
 */
const LIVE_IN_PRODUCTION = false;

export function collectRecipesLive(): boolean {
  return appEnvironment() !== "production" || LIVE_IN_PRODUCTION;
}
