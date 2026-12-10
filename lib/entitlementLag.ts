/**
 * The gap after a purchase while the server still says no.
 *
 * The browser hears about a purchase from RevenueCat at once. The routes that
 * render files read only what CookPilot's RevenueCat webhook writes to
 * Firestore, which lands seconds to a minute later. A download in that gap is
 * refused, so a caller that knows the purchase happened asks again on these
 * delays (about a minute and a half in all) before showing the refusal. The
 * server's check is unchanged: this only waits for it to agree.
 */
export const JUST_BOUGHT_RETRY_DELAYS_MS = [3000, 3000, 4000, 5000, 5000, 10_000, 10_000, 15_000, 15_000, 20_000];
