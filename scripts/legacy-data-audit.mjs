/**
 * Legacy DATA audit (A-6) — READ ONLY.
 *
 * docs/engineering-roadmap.md, A-6, lists three kinds of old data the app
 * still has code to read. Before any read path is deleted, this counts how
 * much of each is left in production:
 *
 *   1. Saved projects written before the content split (no `contentVersion: 2`):
 *      the recipes still sit inline in the listed document, and the app keeps a
 *      second read path for them (`isInlineDocument` in lib/printProjects.ts).
 *      An inline document re-saves itself into the split the next time it is
 *      saved, so the count only falls when cooks open and save old books.
 *   2. `stashedCookbook`: a whole book set aside by the retired "Print as
 *      recipe cards instead". Nothing creates one any more; six places still
 *      carry or read it (`restoreCookbook` in lib/project.ts brings it back).
 *      Counted in inline documents and in split documents (`content/main`, or
 *      `part-0` for a book split across documents, A-5).
 *   3. The old recovery keys in lib/workingDraft.ts (`LEGACY_KEYS`) live in
 *      each browser's localStorage, so no server can count them. They are
 *      migrated and removed the first time a page reads them; the decision is
 *      how long after the last write (the key change) to keep that reader.
 *      Not counted here.
 *   4. The pre-namespace account profile, `users/{uid}`: the client
 *      (lib/recipePrinterUserProfile.ts) and the server (lib/server/printPass.ts
 *      `activeEntitlements`) read it under the namespaced profile on every
 *      access check, for three fields. Counted: accounts where the old profile
 *      still holds one of them and the namespaced one doesn't, i.e. where
 *      deleting that read would change what the account owns.
 *
 * Only namespaced projects are counted (products/recipePrinter/users/...);
 * the pre-namespace copies are scripts/legacy-collections-audit.mjs.
 *
 * This script never writes: only collection-group `get` with `select`.
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccount.json npm run audit:legacy-data
 *
 * Optional: RP_AUDIT_PROJECT (defaults to cookpilot-bbecb).
 */

const PROJECT_ID = process.env.RP_AUDIT_PROJECT ?? "cookpilot-bbecb";

const NAMESPACE = "products/recipePrinter";

import { loadFirebaseAdmin } from "./firebaseAdminFromNpx.mjs";

const admin = await loadFirebaseAdmin("npm run audit:legacy-data");
admin.initializeApp({ projectId: PROJECT_ID });
const db = admin.firestore();

const millis = (value) =>
  typeof value === "number" ? value : typeof value?.toMillis === "function" ? value.toMillis() : 0;
const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : "unknown");
const range = (stamps) => {
  const known = stamps.filter(Boolean);
  return known.length ? `${day(Math.min(...known))} to ${day(Math.max(...known))}` : "no dates";
};
const isProject = (path) => path.startsWith(`${NAMESPACE}/users/`) && path.split("/").length === 6;
/** Inline when not marked split and its first section still holds items (lib/printProjects.ts). */
const isInline = (data) =>
  data.contentVersion !== 2 && data.contentVersion !== 3 &&
  (!Array.isArray(data.sections) || data.sections.length === 0 || "items" in (data.sections[0] ?? {}));

console.log(`Legacy data audit (A-6) — project ${PROJECT_ID} — read only`);

// Parents: `sections` is needed to tell inline from split, and inline
// documents carry their recipes in it; the read is the price of the answer.
const parents = (await db.collectionGroup("printProjects").select("contentVersion", "updatedAt", "kind", "sections", "stashedCookbook").get())
  .docs.filter((doc) => isProject(doc.ref.path));
const inline = parents.filter((doc) => isInline(doc.data()));
const inlineStash = inline.filter((doc) => doc.data().stashedCookbook);

const contents = (await db.collectionGroup("content").select("stashedCookbook").get())
  // A split book (A-5) keeps its stash in part-0, beside no content/main.
  .docs.filter((doc) => (doc.id === "main" || doc.id === "part-0") && isProject(doc.ref.parent.parent.path));
const splitStash = contents.filter((doc) => doc.data().stashedCookbook);
const updatedOf = new Map(parents.map((doc) => [doc.ref.path, millis(doc.data().updatedAt)]));

console.log("\n1. Saved projects written before the content split");
console.log(`  saved projects            ${parents.length}`);
console.log(`  INLINE (pre-split)        ${inline.length}`);
console.log(`    last updated            ${range(inline.map((doc) => millis(doc.data().updatedAt)))}`);
console.log(`    of those, cookbooks     ${inline.filter((doc) => doc.data().kind === "cookbook").length}`);
console.log(`  split across documents    ${parents.filter((doc) => doc.data().contentVersion === 3).length} (A-5)`);

console.log("\n2. stashedCookbook (a book set aside as recipe cards)");
console.log(`  in inline documents       ${inlineStash.length}`);
console.log(`  in split content          ${splitStash.length}`);
console.log(
  `    last updated            ${range([
    ...inlineStash.map((doc) => millis(doc.data().updatedAt)),
    ...splitStash.map((doc) => updatedOf.get(doc.ref.parent.parent.path) ?? 0),
  ])}`,
);

console.log("\n3. Old recovery keys (lib/workingDraft.ts LEGACY_KEYS): in browsers only, not countable here.");

// 4. Only documents that hold a field: `!= null` leaves out documents without it.
const PROFILE_FIELDS = ["recipePrinterEntitlements", "recipePrinterRevenueCatSyncedAt", "recipePrinterFirstCookbookGrantedAt"];
const holding = async (ref, field) =>
  new Set((await ref.where(field, "!=", null).select().get()).docs.map((doc) => doc.ref.path.split("/").at(-1)));
console.log("\n4. Pre-namespace account profiles (users/{uid}), read under the namespaced one");
for (const field of PROFILE_FIELDS) {
  const legacy = await holding(db.collection("users"), field);
  const namespaced = await holding(db.collection(`${NAMESPACE}/users`), field);
  const onlyLegacy = [...legacy].filter((uid) => !namespaced.has(uid)).length;
  console.log(`  ${field.padEnd(38)} old ${legacy.size}, only in the old profile ${onlyLegacy}`);
}

