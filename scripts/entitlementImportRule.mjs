/**
 * Release E (roadmap row 69): only the plan model and the purchase adapter
 * decide which plan an account is on. Everything else asks lib/access
 * (`canUse`, `holdsPlan`, `downloadsEveryBook`, `planEntitlementId`), so a
 * second copy of "pro or studio" can't grow somewhere a test doesn't look.
 *
 * Guarded: naming the plan entitlement ids, or reading RevenueCat's
 * entitlements by a plan's literal id. Not guarded: plan names in display,
 * pricing and marketing (Amelia, 2026-12-17).
 *
 * Used by scripts/print-architecture-check.mjs, so it runs in `npm run verify`.
 */

/** Where an entitlement may be named: the plan model, the purchase adapter,
    and the two files that define the ids. */
export const MAY_NAME_ENTITLEMENTS = [
  /^lib\/access\//,
  /^lib\/recipePrinterPurchases\.ts$/,
  /^lib\/proProduct\.ts$/,
  /^lib\/studioProduct\.ts$/,
];

const ENTITLEMENT_ID_NAMES = /\bRECIPEPRINTER_(PRO|STUDIO)_ENTITLEMENT_ID\b/;
const LITERAL_READ = /entitlements\s*\.\s*(active|all)\s*\[\s*["'](pro|studio)["']\s*\]|\.entitlements\??\.(active|all)\??\.(pro|studio)\b/;

function withoutComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Problems in one file, by its repository path (forward slashes). */
export function entitlementRuleProblems(path, source) {
  if (/\.(test|spec)\.(ts|tsx|mjs)$/.test(path)) return [];
  if (MAY_NAME_ENTITLEMENTS.some((allowed) => allowed.test(path))) return [];
  const code = withoutComments(source);
  const problems = [];
  if (ENTITLEMENT_ID_NAMES.test(code)) {
    problems.push(
      `${path} names a plan entitlement id: ask lib/access (canUse, holdsPlan, planEntitlementId) instead, so plans are decided in one place.`,
    );
  }
  if (LITERAL_READ.test(code)) {
    problems.push(`${path} reads a plan's entitlement by its literal id: use planEntitlementId(plan) from lib/access.`);
  }
  return problems;
}
