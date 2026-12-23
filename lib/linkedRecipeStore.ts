import type { QueueItem, Recipe, RecipeLink } from "@/types/recipe";
import {
  recipePrinterLinkedRecipePath,
  recipePrinterLinkedRecipesPath,
} from "@/lib/firebase/recipePrinterPaths";
import { stripUndefined } from "@/lib/firebase/stripUndefined";
import {
  fieldPrints,
  linkAfterMerge,
  linkAt,
  mergeLinked,
  offeredFields,
  sameLink,
  storedRecipe,
  type FieldPrints,
  type LinkedMerge,
} from "@/lib/linkedRecipes";

/**
 * The shared record behind a linked recipe, one per recipe per account, at
 * `products/recipePrinter/users/{uid}/linkedRecipes/{id}`.
 *
 * It exists only once a recipe is in use in a second place, so the books and
 * card jobs nobody links cost nothing and need no migration. Projects keep
 * their own copies; this is what those copies agree through. Nothing here is
 * about purchases: what a project may print is decided by the project, never
 * by the recipe (see `computeProLocks`), so a record carries recipe content and
 * bookkeeping and nothing else.
 *
 * Saved projects are listed as members, so a project opened later can find the
 * recipes it shares (`projectIds`, queried with array-contains) and which of its
 * items each one is (`members`). A card job printed from a book and never saved
 * is not a member: it reaches its records through its items' links.
 */
export interface LinkedRecipeRecord {
  recipe: Recipe;
  rev: number;
  updatedAt: number;
  projectIds: string[];
  /** projectId → that project's item id for this recipe. */
  members: Record<string, string>;
  /** The version a member listed before it ever opened with a link (the book
      a recipe was first shared out of) is taken to have agreed with.
      `shared` is what was shared out where that differs: the book's own photo
      choice moved into the recipe (`recipeToShare`), which is not a change to
      offer back to the book. `editedIn` is the saved project whose edit the
      record last took. Both sit in here because the rules fix the record's
      top-level fields. */
  origin: { rev: number; base: FieldPrints; shared?: FieldPrints; editedIn?: string };
}

async function firestore() {
  const [fs, { getDb }] = await Promise.all([import("firebase/firestore"), import("@/lib/firebase/db")]);
  return { fs, db: getDb() };
}

function asRecord(data: unknown): LinkedRecipeRecord | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Partial<LinkedRecipeRecord>;
  if (!record.recipe || typeof record.rev !== "number") return null;
  return {
    recipe: record.recipe,
    rev: record.rev,
    updatedAt: Number(record.updatedAt ?? 0),
    projectIds: Array.isArray(record.projectIds) ? record.projectIds : [],
    members: record.members && typeof record.members === "object" ? record.members : {},
    origin: record.origin ?? { rev: 1, base: fieldPrints(record.recipe) },
  };
}

/** The record id for a recipe first shared out of `projectId`'s item `itemId`.
    Deterministic, so sharing the same recipe twice (two taps, two tabs) lands
    on one record instead of two. */
export function linkedRecipeId(projectId: string, itemId: string): string {
  return `${projectId}_${itemId}`.replace(/\//g, "_");
}

export interface ShareSource {
  /** The project the recipe is being shared out of. */
  projectId: string;
  /** Whether that project is saved to the account, and so a member. */
  member: boolean;
  itemId: string;
  /** The copy as that project holds it now. */
  recipe: Recipe;
  /** What it shares out (see `recipeToShare`): the same recipe with the book's
      photo choice moved into it. */
  shared: Recipe;
  link?: RecipeLink;
}

/** The link a member holds before it has ever opened with one. */
function originLink(id: string, record: LinkedRecipeRecord): RecipeLink {
  return { id, rev: record.origin.rev, base: record.origin.base };
}

/** The record after an edit made in `projectId` (null: a job nobody saved). */
function withEdit(record: LinkedRecipeRecord, recipe: Recipe, projectId: string | null): LinkedRecipeRecord {
  const { editedIn: _was, ...origin } = record.origin;
  return {
    ...record,
    recipe,
    rev: record.rev + 1,
    updatedAt: Date.now(),
    origin: projectId ? { ...origin, editedIn: projectId } : origin,
  };
}

/**
 * Joins a new copy to its recipe's record, created if this is the first share.
 * The copy holds exactly what the project it came from shows, even where the
 * record has a newer version that project hasn't taken; its link carries on
 * from that project's, so what was turned down there stays turned down.
 */
export async function shareRecipe(uid: string, source: ShareSource): Promise<{ recipe: Recipe; link: RecipeLink }> {
  const { fs, db } = await firestore();
  const recipe = storedRecipe(source.shared);
  const ownId = linkedRecipeId(source.projectId, source.itemId);
  const refTo = (id: string) => fs.doc(db, ...recipePrinterLinkedRecipePath(uid, id));
  const projectId = source.member ? source.projectId : null;
  return fs.runTransaction(db, async (transaction) => {
    const ids = source.link && source.link.id !== ownId ? [source.link.id, ownId] : [ownId];
    for (const id of ids) {
      const snap = await transaction.get(refTo(id));
      const existing = snap.exists() ? asRecord(snap.data()) : null;
      if (!existing) continue;
      const link = source.link?.id === id ? source.link : originLink(id, existing);
      const merge = mergeLinked(recipe, link.base, existing.recipe);
      const record = merge.pushes ? withEdit(existing, storedRecipe(merge.recipe), projectId) : existing;
      if (merge.pushes) transaction.set(refTo(id), stripUndefined(record));
      return { recipe, link: linkAfterMerge(link, record.rev, merge) };
    }
    const base = fieldPrints(storedRecipe(source.recipe));
    const link = linkAt(ownId, 1, recipe);
    const record: LinkedRecipeRecord = {
      recipe,
      rev: 1,
      updatedAt: Date.now(),
      projectIds: source.member ? [source.projectId] : [],
      members: source.member ? { [source.projectId]: source.itemId } : {},
      origin: { rev: 1, base, shared: link.base },
    };
    transaction.set(refTo(ownId), stripUndefined(record));
    return { recipe, link };
  });
}

export interface LinkedUpdate {
  itemId: string;
  /** Fields to write without asking, because they change nothing anyone sees:
      a book's own photo choice, moved into its recipe when it was shared. */
  settled: LinkedMerge["fromRemote"];
  /** The copy's new link, or null when its record is gone and it no longer
      shares anything (it keeps its content). */
  link: RecipeLink | null;
}

/** A change made in another project, for the cook to take or turn down. */
export interface LinkedOffer {
  itemId: string;
  /** `undefined` = the field was removed there. */
  fields: LinkedMerge["fromRemote"];
  /** The saved project it was made in, when that is known. */
  from: string | null;
}

export interface ReconcileResult {
  updates: LinkedUpdate[];
  offers: LinkedOffer[];
}

/** A photo still on its way up is a `blob:` address only its own page can show. */
function isLocalPhoto(image: unknown): boolean {
  return typeof image === "string" && image.startsWith("blob:");
}

/** The same photo's lasting address, for a copy made before it had uploaded:
    without it the copy shows a photo that no longer loads. */
function photoUploaded(recipe: Recipe, fields: LinkedMerge["fromRemote"]): LinkedMerge["fromRemote"] {
  return isLocalPhoto(recipe.image) && fields.image && !isLocalPhoto(fields.image) ? { image: fields.image } : {};
}

/** The fields a book takes back unasked the first time it opens after sharing a
    recipe: the photo it already shows, moved from the book into the recipe. A
    record from before `shared` was kept can only tell while nobody has edited
    it. */
function photoMovedOnShare(record: LinkedRecipeRecord, fields: LinkedMerge["fromRemote"]): LinkedMerge["fromRemote"] {
  const shared = record.origin.shared ?? (record.rev === record.origin.rev ? fieldPrints(record.recipe) : {});
  const now = fieldPrints(record.recipe);
  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => (key === "image" || key === "imageChosen") && shared[key] === now[key]),
  );
}

/**
 * Compares a project's linked copies with their records: edits made here are
 * written to the record, edits made elsewhere come back as `offers` (never
 * applied), and the project's membership is kept true. `projectId` is the project's id when it is saved to
 * the account (and so a member), null for a card job nobody has kept.
 *
 * Reads outside a transaction to find what has to change, then re-reads and
 * writes only those records inside one, so a big book that changed one recipe
 * writes one document.
 */
export async function reconcileLinkedRecipes(
  uid: string,
  projectId: string | null,
  items: readonly QueueItem[],
): Promise<ReconcileResult> {
  const { fs, db } = await firestore();
  const recordRef = (id: string) => fs.doc(db, ...recipePrinterLinkedRecipePath(uid, id));
  const result: ReconcileResult = { updates: [], offers: [] };

  const records = new Map<string, LinkedRecipeRecord>();
  const claimed = new Set<string>();
  if (projectId) {
    const snap = await fs.getDocsFromServer(
      fs.query(
        fs.collection(db, ...recipePrinterLinkedRecipesPath(uid)),
        fs.where("projectIds", "array-contains", projectId),
      ),
    );
    for (const docSnap of snap.docs) {
      const record = asRecord(docSnap.data());
      if (!record) continue;
      records.set(docSnap.id, record);
      claimed.add(docSnap.id);
    }
  }

  // Every linked copy, including one this project has not opened since its
  // recipe was shared out of it (it is listed as a member but carries no link
  // yet: it agreed with the record's first version).
  const linked: Array<{ item: QueueItem & { recipe: Recipe }; link: RecipeLink; adopted: boolean }> = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!item.recipe || !item.link || seen.has(item.link.id)) continue;
    seen.add(item.link.id);
    linked.push({ item: item as QueueItem & { recipe: Recipe }, link: item.link, adopted: false });
  }
  const stale: string[] = [];
  for (const id of Array.from(claimed)) {
    const record = records.get(id)!;
    const memberId = record.members[projectId!];
    if (seen.has(id)) continue;
    const item = items.find((candidate) => candidate.id === memberId);
    if (item?.recipe && !item.link) {
      seen.add(id);
      linked.push({
        item: item as QueueItem & { recipe: Recipe },
        link: originLink(id, record),
        adopted: true,
      });
    } else {
      // Removed from this project (or now linked to something else): this
      // project stops being a member, and nothing else is touched.
      stale.push(id);
    }
  }

  const unread = linked.filter(({ link }) => !records.has(link.id));
  const fetched = await Promise.all(unread.map(({ link }) => fs.getDocFromServer(recordRef(link.id))));
  fetched.forEach((snap, index) => {
    const record = snap.exists() ? asRecord(snap.data()) : null;
    if (record) records.set(unread[index]!.link.id, record);
  });

  const needsMembership = (record: LinkedRecipeRecord, itemId: string) =>
    Boolean(projectId) && (record.members[projectId!] !== itemId || !record.projectIds.includes(projectId!));

  /** One copy's answer, once its record says `record` (`rev` after a write). */
  const settle = (out: ReconcileResult, { item, link, adopted }: (typeof linked)[number], record: LinkedRecipeRecord, merge: LinkedMerge) => {
    const settled = { ...(adopted ? photoMovedOnShare(record, merge.fromRemote) : {}), ...photoUploaded(item.recipe, merge.fromRemote) };
    const offerable = Object.fromEntries(Object.entries(merge.fromRemote).filter(([key]) => !(key in settled)));
    const next = linkAfterMerge(link, record.rev, { ...merge, fromRemote: offerable });
    if (adopted || !sameLink(next, link)) out.updates.push({ itemId: item.id, settled, link: next });
    const fields = offeredFields(item.recipe, next, offerable);
    // A photo still uploading there can't be shown here. Offered once it has.
    if (isLocalPhoto(fields.image)) delete fields.image;
    if (Object.keys(fields).length === 0) return;
    const others = record.projectIds.filter((id) => id !== projectId);
    const editedIn = others.find((id) => id === record.origin.editedIn);
    out.offers.push({ itemId: item.id, fields, from: editedIn ?? (others.length === 1 ? others[0]! : null) });
  };

  const toWrite: typeof linked = [];
  for (const entry of linked) {
    const record = records.get(entry.link.id);
    if (!record) {
      // Its record is gone: every other place let it go. The copy keeps its
      // recipe and simply stops sharing it.
      result.updates.push({ itemId: entry.item.id, settled: {}, link: null });
      continue;
    }
    const merge = mergeLinked(entry.item.recipe, entry.link.base, record.recipe);
    if (merge.pushes || needsMembership(record, entry.item.id)) {
      toWrite.push(entry);
      continue;
    }
    settle(result, entry, record, merge);
  }

  if (toWrite.length === 0 && stale.length === 0) return result;

  const written = await fs.runTransaction(db, async (transaction) => {
    const out: ReconcileResult = { updates: [], offers: [] };
    const fresh = await Promise.all(toWrite.map(({ link }) => transaction.get(recordRef(link.id))));
    const freshStale = await Promise.all(stale.map((id) => transaction.get(recordRef(id))));
    toWrite.forEach((entry, index) => {
      const snap = fresh[index]!;
      const record = snap.exists() ? asRecord(snap.data()) : null;
      if (!record) {
        out.updates.push({ itemId: entry.item.id, settled: {}, link: null });
        return;
      }
      const merge = mergeLinked(entry.item.recipe, entry.link.base, record.recipe);
      const projectIds = projectId && !record.projectIds.includes(projectId)
        ? [...record.projectIds, projectId]
        : record.projectIds;
      const members = projectId ? { ...record.members, [projectId]: entry.item.id } : record.members;
      const edited = merge.pushes ? withEdit(record, storedRecipe(merge.recipe), projectId) : record;
      const next = { ...edited, projectIds, members };
      transaction.set(recordRef(entry.link.id), stripUndefined(next));
      settle(out, entry, next, merge);
    });
    stale.forEach((id, index) => {
      const snap = freshStale[index]!;
      const record = snap.exists() ? asRecord(snap.data()) : null;
      if (!record || !projectId) return;
      const projectIds = record.projectIds.filter((member) => member !== projectId);
      const members = { ...record.members };
      delete members[projectId];
      // The last project using it let it go. A card job still holding a link to
      // it just stops sharing (see the `!record` branches above).
      if (projectIds.length === 0) transaction.delete(recordRef(id));
      else transaction.set(recordRef(id), stripUndefined({ ...record, projectIds, members }));
    });
    return out;
  });

  result.updates.push(...written.updates);
  result.offers.push(...written.offers);
  return result;
}

/**
 * A deleted project stops being a member of everything it shared. Records it
 * was the last member of go too. No other project's copy is touched: removing
 * a recipe from one place never removes it from another.
 */
export async function leaveLinkedRecipes(uid: string, projectId: string): Promise<void> {
  await reconcileLinkedRecipes(uid, projectId, []);
}

