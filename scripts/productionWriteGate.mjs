// @ts-check
/**
 * Scripts that change data stop before writing to production unless `--production` is on the
 * command line. Their default project is production (they were written for it), so without this a
 * script meant for staging, or run from a stale shell, would write customer data. Reading needs no
 * flag. See docs/environments.md.
 */
import { ENVIRONMENTS } from "../lib/environmentGuard.mjs";

/**
 * @param {{ firebaseProject?: string, revenueCatProject?: string, writing: boolean, argv?: string[] }} target
 */
export function requireProductionFlag({ firebaseProject, revenueCatProject, writing, argv = process.argv }) {
  if (!writing) return;
  const production =
    firebaseProject === ENVIRONMENTS.production.firebaseProject ||
    (revenueCatProject !== undefined && revenueCatProject === ENVIRONMENTS.production.revenueCatProject);
  if (production && !argv.includes("--production")) {
    console.error(
      "This would write to PRODUCTION. Re-run with --production if that is what you mean,\n" +
        "or point it at staging (the project env var this script reads). Nothing was changed.",
    );
    process.exit(2);
  }
}
