/**
 * Seeds the staging project with the books the staging checklist needs
 * (docs/architecture-staging-plan.md, blocker 3): cookbooks of 12, 175 and 400
 * recipes and one just under the capacity guard, in today's saved form, plus the legacy shapes A-5 and A-6 must keep
 * opening (an inline document from before the content split, and a card job
 * holding a stashed cookbook).
 *
 *   RP_SEED_UID=<staging uid> npm run seed:staging                   # dry run: prints what it would write
 *   RP_SEED_UID=<staging uid> RP_SEED_APPLY=1 npm run seed:staging   # writes
 *
 * Staging only: it refuses any Firebase project but `recipeprinter-staging`,
 * before connecting. It creates no sign-in accounts; the books go to an account
 * that already exists in staging, named by --uid (the parser-release account,
 * roadmap row 41). Credentials: a service-account key, or your gcloud
 * application-default login, in GOOGLE_APPLICATION_CREDENTIALS
 * (~/.config/gcloud/application_default_credentials.json).
 *
 * Documents are built with the app's own helpers (`assemblePrintProject`,
 * `slimIngredients`, the parent/content split, and `splitContent` for a book
 * past one document), so they are the shape a real save writes: the nearly full
 * book is about 2.4 MB of recipes and goes in parts, as production stores it.
 * Re-running replaces the seeded books (fixed ids) and touches nothing else in
 * the account. After writing, every book is read back the way the app opens it
 * and the run fails if any is short.
 */
import { loadFirebaseAdmin } from "./firebaseAdminFromNpx.mjs";
import { ENVIRONMENTS } from "@/lib/environmentGuard.mjs";
import { __splitForTest as splitProject, assemblePrintProject, slimIngredients } from "@/lib/printProjects";
import { stripUndefined } from "@/lib/firebase/stripUndefined";
import { firestoreValueSize } from "@/lib/projectSize";
import { PROJECT_CAPACITY_BYTES } from "@/lib/projectCapacity";
import { chooseContentForm, contentPartId, splitContent } from "@/lib/projectContentParts";
import { recipePrinterProjectPath } from "@/lib/firebase/recipePrinterPaths";
import type { PrintProject, PrintProjectSettings, QueueItem, Section } from "@/types/recipe";

const STAGING = ENVIRONMENTS.staging.firebaseProject;
const args = process.argv.slice(2);
const APPLY = args.includes("--apply") || process.env.RP_SEED_APPLY === "1";
const uidArg = args.indexOf("--uid");
const OWNER = (uidArg > -1 ? args[uidArg + 1] : process.env.RP_SEED_UID) ?? "";
const PROJECT = process.env.RP_SEED_PROJECT ?? STAGING;

// Before anything connects.
// The local emulator's demo project too, so the seed itself can be checked against the app.
const EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST) && PROJECT.startsWith("demo-");
if (PROJECT !== STAGING && !EMULATOR) {
  console.error(`The seed writes only to ${STAGING} (or a demo- project in the emulator), not ${PROJECT}. Nothing was changed.`);
  process.exit(2);
}
if (!OWNER) {
  console.error("Name the staging account the books belong to: --uid <uid>. Nothing was changed.");
  process.exit(1);
}

type Write = { label: string; path: string[]; data: Record<string, unknown> };
const writes: Write[] = [];
const projectPath = (id: string) => recipePrinterProjectPath(OWNER, id) as unknown as string[];
/** How many recipes each seeded book holds, for the read-back after writing. */
const expected = new Map<string, number>();

const DISHES = ["Lemon Chicken", "Banana Bread", "Tomato Soup", "Apple Pie", "Beef Stew"];

/** Recipes like e2e/perf.spec.ts's, sized by how many lines each has. */
function recipes(count: number, prefix: string, ingredients = 10, steps = 7): QueueItem[] {
  return Array.from({ length: count }, (_, i) => {
    const title = `Recipe ${String(i + 1).padStart(3, "0")} ${DISHES[i % DISHES.length]}`;
    return {
      id: `${prefix}-r${i + 1}`,
      method: "manual",
      source: "staging seed",
      status: "ready",
      title,
      addedAt: i,
      recipe: {
        title,
        note: "Family favourite. Double the sauce if serving a crowd.",
        servings: "4",
        ingredients: Array.from({ length: ingredients }, (_, k) => ({ raw: `${k + 1} cup ingredient number ${k + 1}, chopped` })),
        instructions: Array.from({ length: steps }, (_, k) => ({
          step: k + 1,
          text: `Step ${k + 1}: stir everything together over medium heat until smooth.`,
        })),
      },
    } as unknown as QueueItem;
  });
}

function chapters(items: QueueItem[], prefix: string, count = 8): Section[] {
  const per = Math.ceil(items.length / count);
  return Array.from({ length: count }, (_, c) => ({
    id: `${prefix}-s${c + 1}`,
    title: `Chapter ${c + 1}`,
    items: items.slice(c * per, (c + 1) * per),
  })).filter((section) => section.items.length > 0) as unknown as Section[];
}

const COOKBOOK: PrintProjectSettings = {
  cardSize: "letter",
  template: "classic",
  doubleSided: false,
  showPhoto: true,
  showSourceUrl: false,
  showCutLines: false,
  cookbookMode: true,
  tableOfContents: true,
  cookbookWelcomeCompleted: true,
};

const CARDS: PrintProjectSettings = { ...COOKBOOK, cardSize: "card-6x4", cookbookMode: false, tableOfContents: false };

function project(id: string, title: string, sections: Section[], settings: PrintProjectSettings, extra: Partial<PrintProject> = {}): PrintProject {
  return stripUndefined(
    slimIngredients({
      ...assemblePrintProject({ id, ownerUid: OWNER, title, projectTitle: title, sections, settings }),
      ...extra,
      revision: 1,
      saveId: `seed-${id}`,
    }),
  ) as PrintProject;
}

/**
 * Today's saved form, as `savePrintProject` writes a new book: the listed parent
 * and `content/main`, or, past `SPLIT_ABOVE_BYTES`, `content/part-0` … `part-N`
 * with the parent naming them (contentVersion 3; lib/projectContentParts).
 */
function savedForm(p: PrintProject) {
  const { parent, content } = splitProject(p);
  const stripped = stripUndefined(content);
  const saveId = String(p.saveId);
  if (chooseContentForm({ bytes: firestoreValueSize(stripped), storedVersion: undefined }) === "main") {
    return { parent: stripUndefined({ ...parent, contentVersion: 2 }), content: stripped, docs: [{ id: "main", data: stripped as unknown as Record<string, unknown> }] };
  }
  const parts = splitContent(stripped, saveId);
  return {
    parent: stripUndefined({ ...parent, contentVersion: 3, contentParts: parts.length, contentWriteId: saveId }),
    content: stripped,
    docs: parts.map((part) => ({ id: contentPartId(part.index), data: stripUndefined(part) as unknown as Record<string, unknown> })),
  };
}

/** Each content document a saved book writes, as seed writes. */
function contentWrites(id: string, docs: Array<{ id: string; data: Record<string, unknown> }>): Write[] {
  return docs.map((doc) => ({
    label: docs.length > 1 ? `  its recipes, ${doc.id}` : "  its recipes",
    path: [...projectPath(id), "content", doc.id],
    data: doc.data,
  }));
}

/** The most recipes that stay under the capacity guard, so adding a few more is refused. */
function nearlyFull(prefix: string): QueueItem[] {
  const bytes = (count: number) =>
    firestoreValueSize(savedForm(project(prefix, "", chapters(recipes(count, prefix), prefix), COOKBOOK)).content);
  let low = 1;
  let high = 5000;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (bytes(mid) < PROJECT_CAPACITY_BYTES * 0.98) low = mid;
    else high = mid - 1;
  }
  return recipes(low, prefix);
}


for (const size of [12, 175, 400]) {
  const id = `seed-cookbook-${size}`;
  const { parent, docs } = savedForm(project(id, `Seed: ${size} recipes`, chapters(recipes(size, id), id), COOKBOOK));
  writes.push({ label: `${size}-recipe cookbook`, path: projectPath(id), data: parent }, ...contentWrites(id, docs));
  expected.set(id, size);
}
{
  const id = "seed-cookbook-full";
  const items = nearlyFull(id);
  const { parent, docs } = savedForm(project(id, `Seed: nearly full (${items.length} recipes)`, chapters(items, id), COOKBOOK));
  writes.push(
    { label: `nearly full cookbook, ${items.length} recipes (98% of the capacity guard by stored size, split into ${docs.length} parts)`, path: projectPath(id), data: parent },
    ...contentWrites(id, docs),
  );
  expected.set(id, items.length);
}
{
  // Before the split (A-6): recipes inline on the parent, no contentVersion, no content/main.
  const id = "seed-legacy-inline";
  const p = project(id, "Seed: legacy inline book", chapters(recipes(12, id), id, 3), COOKBOOK);
  const { contentVersion: _version, ...inline } = p as PrintProject & { contentVersion?: number };
  writes.push({ label: "legacy inline book (written before the content split)", path: projectPath(id), data: inline as unknown as Record<string, unknown> });
  expected.set(id, 12);
}
{
  // A card job holding the cookbook it was switched away from (StashedCookbook).
  const id = "seed-stashed-cookbook";
  const stashed = recipes(6, `${id}-book`);
  const p = project(id, "Seed: cards with a stashed cookbook", chapters(recipes(4, id), id, 1), CARDS, {
    stashedCookbook: {
      tableOfContents: true,
      sections: [{ id: `${id}-book-s1`, title: "Stashed chapter", itemIds: stashed.map((item) => item.id) }],
    } as never,
  });
  const { parent, docs } = savedForm(p);
  writes.push({ label: "card job with a stashed cookbook", path: projectPath(id), data: parent }, ...contentWrites(id, docs));
  expected.set(id, 4);
}

console.log(`Staging seed: project ${PROJECT}, account ${OWNER}, ${APPLY ? "WRITING" : "dry run, nothing is written"}`);
for (const write of writes) {
  console.log(`  ${write.label}\n    ${write.path.join("/")}  ${(firestoreValueSize(write.data) / 1024).toFixed(0)} KB`);
}
console.log(`  (capacity guard: ${(PROJECT_CAPACITY_BYTES / 1024).toFixed(0)} KB of recipes)`);
if (!APPLY) process.exit(0);

const admin = await loadFirebaseAdmin("npm run seed:staging");
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const ids = [...new Set(writes.map((write) => write.path.slice(0, 6).join("/")))];
for (const id of ids) {
  // Replace, not merge: a re-run leaves exactly the seeded book, with no parts left from another form.
  const ref = db.doc(id);
  const parts = await ref.collection("content").listDocuments();
  await Promise.all(parts.map((part) => part.delete()));
  await ref.delete();
}
for (const write of writes) await db.doc(write.path.join("/")).set(write.data);
console.log(`Wrote ${writes.length} documents.`);

// Read every book back the way the app opens it: the parent, then content/main
// or the parts it names (or its inline sections, before the split).
const countItems = (data: Record<string, unknown> | undefined) =>
  ((data?.sections as Section[] | undefined) ?? []).reduce((total, section) => total + (section.items?.length ?? 0), 0);
let incomplete = 0;
for (const [id, want] of expected) {
  const ref = db.doc(projectPath(id).join("/"));
  const parent = (await ref.get()).data();
  let got = 0;
  if (!parent) got = -1;
  else if (parent.contentVersion === 3) {
    for (let index = 0; index < Number(parent.contentParts ?? 0); index += 1) {
      got += countItems((await ref.collection("content").doc(contentPartId(index)).get()).data());
    }
  } else if (parent.contentVersion === 2) got = countItems((await ref.collection("content").doc("main").get()).data());
  else got = countItems(parent);
  if (got !== want) incomplete += 1;
  console.log(`  ${got === want ? "ok" : "INCOMPLETE"}  ${id}: ${got < 0 ? "missing" : `${got} of ${want} recipes`}`);
}
if (incomplete) {
  console.error(`${incomplete} seeded book(s) did not read back whole.`);
  process.exit(1);
}
