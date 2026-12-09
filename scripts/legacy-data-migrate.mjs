/**
 * A-6: moves saved projects still in the pre-split inline form into the split
 * form (parent + `content/main`), so the inline reader in lib/printProjects.ts
 * can eventually go. docs/engineering-roadmap.md, A-6.
 *
 * Dry run by default: reads, prints what each project would become, writes
 * nothing. `--apply` writes, one transaction per project, re-reading it first
 * and skipping any that changed or stopped being inline since the dry run.
 *
 * `--apply` refuses production (cookpilot-bbecb) in this version. Production
 * writes come after a staging rehearsal on seeded legacy documents, through
 * environments' `scripts/productionWriteGate.mjs`, and with Amelia's go-ahead.
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=… RP_AUDIT_PROJECT=recipeprinter-staging npm run migrate:legacy-data [-- --apply]
 */
import { loadFirebaseAdmin } from "./firebaseAdminFromNpx.mjs";
import { isInlineDocument, splitInlineDocument } from "./legacyMigration.mjs";

const PROJECT_ID = process.env.RP_AUDIT_PROJECT ?? "cookpilot-bbecb";
const PRODUCTION = "cookpilot-bbecb";
const NAMESPACE = "products/recipePrinter";
const APPLY = process.argv.includes("--apply");
const LIMIT = 1_048_576;

// First, before anything connects.
if (APPLY && PROJECT_ID === PRODUCTION) {
  console.error("--apply does not write to production in this version. Nothing was changed.");
  process.exit(2);
}

const admin = await loadFirebaseAdmin("npm run migrate:legacy-data");
admin.initializeApp({ projectId: PROJECT_ID });
const db = admin.firestore();
const isProject = (path) => path.startsWith(`${NAMESPACE}/users/`) && path.split("/").length === 6;
const kb = (value) => `${(JSON.stringify(value).length / 1024).toFixed(1)} KB`;

console.log(`Legacy data migration (A-6): project ${PROJECT_ID}, ${APPLY ? "APPLYING" : "dry run, nothing is written"}`);

const candidates = (await db.collectionGroup("printProjects").get()).docs.filter(
  (doc) => isProject(doc.ref.path) && isInlineDocument(doc.data()),
);
console.log(`inline projects: ${candidates.length}`);

let migrated = 0;
let skipped = 0;
for (const doc of candidates) {
  const plan = splitInlineDocument(doc.data());
  if (!plan) continue;
  const tooBig = JSON.stringify(plan.content).length > LIMIT;
  console.log(
    `  ${doc.ref.path}: parent ${kb(plan.parent)}, content ${kb(plan.content)}, ${plan.parent.recipeCount} recipes${tooBig ? "  TOO LARGE, skipped" : ""}`,
  );
  if (!APPLY || tooBig) {
    if (tooBig) skipped += 1;
    continue;
  }
  const before = doc.data().updatedAt;
  const done = await db.runTransaction(async (transaction) => {
    const fresh = await transaction.get(doc.ref);
    const data = fresh.data();
    if (!fresh.exists || !data || !isInlineDocument(data) || data.updatedAt !== before) return false;
    const now = splitInlineDocument(data);
    if (!now) return false;
    transaction.set(doc.ref.collection("content").doc("main"), now.content);
    transaction.set(doc.ref, now.parent);
    return true;
  });
  if (done) migrated += 1;
  else {
    skipped += 1;
    console.log("    changed since the read, skipped");
  }
}
console.log(APPLY ? `migrated ${migrated}, skipped ${skipped}` : `would migrate ${candidates.length - skipped}, skip ${skipped}`);
