/**
 * firebase-admin for the legacy-data scripts (A-6), which run it through
 * `npx --package firebase-admin@13` rather than adding it to the app.
 */
import { createRequire } from "node:module";
import path from "node:path";

/** `npx --package` puts the package's `.bin` on PATH but nowhere a bare
    `import` looks, so resolve from those directories when the import misses. */
function requireFromNpx(name) {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!dir.endsWith(path.join("node_modules", ".bin"))) continue;
    try {
      return createRequire(path.join(dir, "..", "noop.js"))(name);
    } catch {
      // Not in this one; keep looking.
    }
  }
  throw new Error(`${name} not found`);
}

/** The admin SDK, or a clear exit when it or the credentials are missing. */
export async function loadFirebaseAdmin(command) {
  let admin;
  try {
    try {
      admin = (await import("firebase-admin")).default;
    } catch {
      admin = requireFromNpx("firebase-admin");
    }
  } catch {
    console.error(
      "firebase-admin is not resolvable. Run this via:\n\n" +
        `  GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccount.json ${command}\n`,
    );
    process.exit(1);
  }
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error(
      "No credentials found. Set GOOGLE_APPLICATION_CREDENTIALS to a service-account\n" +
        "key for the project (Firebase console > Project settings > Service accounts\n" +
        "> Generate new private key). Keep the file outside the repo.\n",
    );
    process.exit(1);
  }
  return admin;
}
