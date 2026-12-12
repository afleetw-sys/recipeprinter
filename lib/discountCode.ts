/**
 * A discount code that arrived in a link (`?code=FROMPAPRIKA`), kept until the
 * cook buys a cookbook so checkout opens with it already applied.
 *
 * Kept in localStorage, not memory: a link usually lands on a marketing page or
 * the homepage, the cookbook is bought later on /print, and buying needs an
 * account, which on a phone means a sign-in REDIRECT that throws the page away
 * (lib/purchaseAfterSignIn). Anything held in memory is gone by checkout.
 *
 * RevenueCat checks the code, not us: an unknown or expired one shows its own
 * error in the checkout's code field and the cook can remove it. So this only
 * screens out values that can't be a code at all.
 */

const STORAGE_KEY = "rp.discountCode";
/** Long enough to read an email on Monday and make the book at the weekend. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const CODE_SHAPE = /^[A-Za-z0-9_-]{3,40}$/;

/**
 * The cookbook products a link's code is applied to when checkout opens. The
 * codes are scoped to these in RevenueCat (FROMPAPRIKA: `cookbook` and the
 * Black Friday `cookbook_bf`), so on the Pro-only prices (`cookbook_pro_first`,
 * `cookbook_pro_bf`) a prefilled code would only open checkout on an error.
 * The code field is still there on those for anyone who wants to try one.
 */
const PREFILL_PRODUCT_IDS = new Set([
  "cookbook",
  "cookbook_bf",
  // Once Studio is on sale, advertised codes are percentage codes scoped to
  // Studio, for customers who've never bought (decision D5), so a link's code
  // opens Studio checkout already applied.
  "studio_monthly",
  "studio_annual",
]);

export function prefillsDiscountCode(productId: string): boolean {
  return PREFILL_PRODUCT_IDS.has(productId);
}

export function discountCodeFromSearch(search: string): string | null {
  const raw = new URLSearchParams(search).get("code")?.trim() ?? "";
  return CODE_SHAPE.test(raw) ? raw : null;
}

export function rememberDiscountCodeFromUrl(search: string, now = Date.now()): void {
  const code = discountCodeFromSearch(search);
  if (!code) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, savedAt: now }));
  } catch {
    // Private mode or storage full: the code field is still in checkout.
  }
}

export function rememberedDiscountCode(now = Date.now()): string | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const { code, savedAt } = JSON.parse(raw) as { code?: unknown; savedAt?: unknown };
    if (typeof code !== "string" || !CODE_SHAPE.test(code)) return null;
    if (typeof savedAt !== "number" || now - savedAt > KEEP_MS) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return code;
  } catch {
    return null;
  }
}

export function forgetDiscountCode(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}
