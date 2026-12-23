/**
 * "Newer version found", answered without throwing a tab's work away.
 *
 * Two tabs or devices hold one book; one saves; the other's next save meets a
 * revision it didn't write. Until 2026-12-21 the cook's only answers were
 * "load that version", which dropped everything this tab had changed, or "keep
 * the edits in front of you", which wrote over everything the other one had.
 * In production (2026-12-20) a cook kept importing into the refused tab, so
 * either answer lost recipes.
 *
 * The tab knows the book as it last saved or opened it (the autosave baseline,
 * `lastSavedFingerprintRef`), so each side's changes can be told apart:
 *  - a recipe, chapter, book setting or layout setting changed on one side only
 *    takes that side's version (added, edited or deleted);
 *  - so does an order, or which chapter a recipe is in: a list reordered on one
 *    side keeps that side's order, with what the other side added placed in it;
 *  - the same change made on both sides is one change;
 *  - the same thing changed differently on both sides is a clash, and only then
 *    is the cook asked, with today's prompt.
 *
 * Recipes are compared the way they are stored (`slimRecipe`, undefined fields
 * dropped, keys in a fixed order), so a recipe read back from the account is
 * not mistaken for an edit. A false difference can only turn a combine into a
 * clash, never pick the wrong side: a side is taken only when the other side is
 * exactly the baseline.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import type { ProjectMeta } from "@/lib/project";
import type { QueueItem } from "@/types/recipe";
import { printableQueueItem } from "@/lib/printableRecipe";
import { slimRecipe } from "@/lib/slimIngredients";
import { LOADED_BASELINE } from "@/lib/printAutosave";

/** A book as the page holds it: what `printProjectFingerprint` describes. */
export interface BookState {
  items: QueueItem[];
  meta: ProjectMeta;
  layout: Record<string, unknown>;
}

export type ConflictOutcome =
  | {
      kind: "combined";
      book: BookState;
      /** Changes this tab made that the combined book keeps. */
      fromHere: number;
      /** Changes the other tab or device made that the combined book keeps. */
      fromThere: number;
    }
  | {
      kind: "clash";
      /** What changed both ways, for the console and telemetry. */
      clashes: string[];
      /** Changes "load that version" would throw away. */
      onlyHere: number;
      /** Changes "keep the edits in front of you" would throw away. */
      onlyThere: number;
    };

type SectionMeta = ProjectMeta["sections"][number];

const ABSENT = "\u0000absent";

/** JSON with undefined dropped and object keys sorted: equal content, equal text. */
function canonical(value: unknown): string {
  if (value === undefined) return ABSENT;
  return JSON.stringify(value, (_key, inner) => {
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      return Object.fromEntries(
        Object.keys(inner)
          .filter((key) => (inner as Record<string, unknown>)[key] !== undefined)
          .sort()
          .map((key) => [key, (inner as Record<string, unknown>)[key]]),
      );
    }
    return inner;
  });
}

/** A recipe as the device stores it and a save writes it. A tab read back after
    a reload has only that much of it, so anything more isn't a change. */
function itemKey(item: QueueItem | undefined): string {
  if (!item) return ABSENT;
  const stored = printableQueueItem(item);
  return canonical(stored.recipe ? { ...stored, recipe: slimRecipe(stored.recipe) } : stored);
}

interface Merge<T> {
  value: T | undefined;
  /** This side's change was taken. */
  here: boolean;
  there: boolean;
  clash: boolean;
  /** Changed here and not identically there: what loading theirs would lose. */
  onlyHere: boolean;
  onlyThere: boolean;
}

function threeWay<T>(base: T | undefined, here: T | undefined, there: T | undefined, key: (value: T | undefined) => string = canonical): Merge<T> {
  const b = key(base);
  const h = key(here);
  const t = key(there);
  const changedHere = h !== b;
  const changedThere = t !== b;
  const same = h === t;
  const result = { onlyHere: changedHere && !same, onlyThere: changedThere && !same };
  if (same) return { value: there, here: false, there: false, clash: false, ...result };
  if (!changedHere) return { value: there, here: false, there: true, clash: false, ...result };
  if (!changedThere) return { value: here, here: true, there: false, clash: false, ...result };
  return { value: undefined, here: false, there: false, clash: true, ...result };
}

/**
 * `into` with each of `additions` placed after the entry it followed in
 * `order`, past any run of `skip` entries already there (the other side's own
 * additions at that point stay together and come first). An addition that
 * followed nothing goes first.
 */
function placeAfterPredecessors(into: string[], additions: Set<string>, order: readonly string[], skip: Set<string>): string[] {
  const out = into.filter((id) => !additions.has(id));
  order.forEach((id, index) => {
    if (!additions.has(id) || out.includes(id)) return;
    let at = 0;
    for (let back = index - 1; back >= 0; back -= 1) {
      const found = out.indexOf(order[back]!);
      if (found >= 0) {
        at = found + 1;
        break;
      }
    }
    while (at < out.length && skip.has(out[at]!)) at += 1;
    out.splice(at, 0, id);
  });
  return out;
}

/**
 * One list's order, three ways, read only from the entries all three hold, so
 * adding or deleting on one side is not a reorder. `null`: reordered both ways.
 * `side` is whose order to build on; `there` when neither changed it.
 */
function orderFrom(base: readonly string[], here: readonly string[], there: readonly string[]): { side: "here" | "there"; changed: "here" | "there" | null } | null {
  const shared = new Set(base.filter((id) => here.includes(id) && there.includes(id)));
  const order = (list: readonly string[]) => list.filter((id) => shared.has(id)).join("\u0000");
  const [b, h, t] = [order(base), order(here), order(there)];
  if (h === t) return { side: "there", changed: null };
  if (h === b) return { side: "there", changed: "there" };
  if (t === b) return { side: "here", changed: "here" };
  return null;
}

function withoutItemIds(section: SectionMeta | undefined): Omit<SectionMeta, "itemIds"> | undefined {
  if (!section) return undefined;
  const { itemIds: _itemIds, ...rest } = section;
  return rest;
}

export function combineConflictingBooks({ base, here, there }: { base: BookState; here: BookState; there: BookState }): ConflictOutcome {
  const clashes: string[] = [];
  let fromHere = 0;
  let fromThere = 0;
  let onlyHere = 0;
  let onlyThere = 0;
  function count<T>(merge: Merge<T>, what: string): Merge<T> {
    if (merge.clash) clashes.push(what);
    if (merge.here) fromHere += 1;
    if (merge.there) fromThere += 1;
    if (merge.onlyHere) onlyHere += 1;
    if (merge.onlyThere) onlyThere += 1;
    return merge;
  }

  // Recipes and book pages, by id.
  const byId = (state: BookState) => new Map(state.items.map((item) => [item.id, item] as const));
  const [baseItems, hereItems, thereItems] = [byId(base), byId(here), byId(there)];
  const allIds = new Set([...baseItems.keys(), ...hereItems.keys(), ...thereItems.keys()]);
  const merged = new Map<string, QueueItem>();
  for (const id of allIds) {
    const result = count(threeWay(baseItems.get(id), hereItems.get(id), thereItems.get(id), itemKey), `recipe ${id}`);
    if (result.value) merged.set(id, result.value);
  }
  const addedHere = new Set([...hereItems.keys()].filter((id) => !baseItems.has(id) && !thereItems.has(id) && merged.has(id)));
  const addedThere = new Set([...thereItems.keys()].filter((id) => !baseItems.has(id)));

  /** One list both sides may have reordered and added to. `keep` is what ends
      up in it; an entry the chosen side's list lacks goes after the one it
      followed on the other. */
  function mergeList(baseList: readonly string[], hereList: readonly string[], thereList: readonly string[], keep: (id: string) => boolean, what: string): string[] {
    const from = orderFrom(baseList, hereList, thereList);
    if (!from) {
      clashes.push(what);
      onlyHere += 1;
      onlyThere += 1;
    } else if (from.changed === "here") {
      fromHere += 1;
      onlyHere += 1;
    } else if (from.changed === "there") {
      fromThere += 1;
      onlyThere += 1;
    }
    const [spine, other, spineAdded] = from?.side === "here" ? [hereList, thereList, addedHere] : [thereList, hereList, addedThere];
    const into = spine.filter(keep);
    return placeAfterPredecessors(into, new Set(other.filter((id) => keep(id) && !into.includes(id))), other, spineAdded);
  }

  // Book settings and layout, key by key. Chapters are merged below.
  function mergeKeys(baseRecord: Record<string, unknown>, hereRecord: Record<string, unknown>, thereRecord: Record<string, unknown>, ignore: string[], label: string) {
    const out: Record<string, unknown> = { ...thereRecord };
    const keys = new Set([...Object.keys(baseRecord), ...Object.keys(hereRecord), ...Object.keys(thereRecord)]);
    for (const key of keys) {
      if (ignore.includes(key)) continue;
      const result = count(threeWay(baseRecord[key], hereRecord[key], thereRecord[key]), `${label} ${key}`);
      if (result.value === undefined) delete out[key];
      else out[key] = result.value;
    }
    return out;
  }
  const meta = mergeKeys(
    base.meta as unknown as Record<string, unknown>,
    here.meta as unknown as Record<string, unknown>,
    there.meta as unknown as Record<string, unknown>,
    ["sections", "projectId"],
    "book setting",
  );
  const layout = mergeKeys(base.layout, here.layout, there.layout, [], "layout");

  // Chapters: each one's own fields three ways, then which recipes it holds.
  const sectionsOf = (state: BookState) => new Map((state.meta.sections ?? []).map((section) => [section.id, section] as const));
  const [baseSections, hereSections, thereSections] = [sectionsOf(base), sectionsOf(here), sectionsOf(there)];
  const sectionAttrs = new Map<string, Omit<SectionMeta, "itemIds">>();
  for (const id of new Set([...baseSections.keys(), ...hereSections.keys(), ...thereSections.keys()])) {
    const result = count(
      threeWay(withoutItemIds(baseSections.get(id)), withoutItemIds(hereSections.get(id)), withoutItemIds(thereSections.get(id))),
      `chapter ${id}`,
    );
    if (result.value) sectionAttrs.set(id, result.value);
  }

  const sectionOrder = mergeList(
    [...baseSections.keys()],
    [...hereSections.keys()],
    [...thereSections.keys()],
    (id) => sectionAttrs.has(id),
    "order of the chapters",
  );

  // Which chapter each recipe is in, three ways. One side's new recipe is
  // where that side put it; a chapter the other side deleted can't hold it.
  const homesOf = (sections: Map<string, SectionMeta>) => new Map([...sections].flatMap(([id, section]) => section.itemIds.map((item) => [item, id] as const)));
  const [baseHomes, hereHomes, thereHomes] = [homesOf(baseSections), homesOf(hereSections), homesOf(thereSections)];
  const homes = new Map<string, string>();
  for (const id of merged.keys()) {
    const [hereHome, thereHome] = [hereHomes.get(id), thereHomes.get(id)];
    let home = thereHome;
    if (!thereItems.has(id)) home = hereHome;
    else if (baseItems.has(id) && hereItems.has(id)) home = count(threeWay(baseHomes.get(id), hereHome, thereHome), `chapter of recipe ${id}`).value;
    const kept = [home, hereHome, thereHome].find((candidate) => candidate !== undefined && sectionAttrs.has(candidate));
    if (kept !== undefined) homes.set(id, kept);
  }

  // A side with no chapters at all lists its recipes in one run, so that is
  // its order for whichever chapter the other side has them in.
  const listOf = (state: BookState, sections: Map<string, SectionMeta>, id: string) =>
    sections.size === 0 ? state.items.map((item) => item.id) : (sections.get(id)?.itemIds ?? []);
  const sections: SectionMeta[] = sectionOrder.map((id) => ({
    ...sectionAttrs.get(id)!,
    itemIds: mergeList(
      listOf(base, baseSections, id),
      listOf(here, hereSections, id),
      listOf(there, thereSections, id),
      (item) => homes.get(item) === id,
      `order of chapter ${id}`,
    ),
  }));

  // Recipes no chapter holds (recipe cards), in their own order.
  const loose = (state: BookState, held: Map<string, string>) => state.items.map((item) => item.id).filter((id) => !held.has(id));
  const looseOrder = mergeList(
    loose(base, baseHomes),
    loose(here, hereHomes),
    loose(there, thereHomes),
    (id) => merged.has(id) && !homes.has(id),
    "order of the recipes",
  );

  if (clashes.length > 0) return { kind: "clash", clashes, onlyHere, onlyThere };

  // The flat order follows the chapters, then anything no chapter holds.
  const inOrder = [...sections.flatMap((section) => section.itemIds), ...looseOrder];
  // Never lose one: a recipe whose chapter went (deleted on one side) and that
  // was loose on neither goes last.
  const flat = [...new Set([...inOrder, ...merged.keys()])];
  return {
    kind: "combined",
    book: {
      items: flat.map((id) => merged.get(id)!),
      meta: { ...(meta as unknown as ProjectMeta), projectId: there.meta.projectId ?? here.meta.projectId, sections },
      layout,
    },
    fromHere,
    fromThere,
  };
}

/**
 * The book as the autosave last saved or opened it, read back from its
 * baseline. Null when there is none to compare against: nothing saved yet, a
 * book only just opened, or anything that isn't a fingerprint.
 */
export function bookFromBaseline(fingerprint: string | null): BookState | null {
  if (!fingerprint || fingerprint === LOADED_BASELINE) return null;
  try {
    const parsed = JSON.parse(fingerprint) as { items?: unknown; meta?: unknown } & Record<string, unknown>;
    if (!parsed || !Array.isArray(parsed.items) || !parsed.meta || typeof parsed.meta !== "object") return null;
    const { items, meta, ...layout } = parsed;
    return { items: items as QueueItem[], meta: meta as ProjectMeta, layout };
  } catch {
    return null;
  }
}
