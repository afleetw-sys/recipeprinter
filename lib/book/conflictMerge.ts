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

function itemKey(item: QueueItem | undefined): string {
  if (!item) return ABSENT;
  return canonical(item.recipe ? { ...item, recipe: slimRecipe(item.recipe) } : item);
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
  const itemOrder = placeAfterPredecessors(
    there.items.map((item) => item.id).filter((id) => merged.has(id)),
    addedHere,
    here.items.map((item) => item.id),
    addedThere,
  );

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

  if (clashes.length > 0) return { kind: "clash", clashes, onlyHere, onlyThere };

  const sectionOrder = placeAfterPredecessors(
    [...thereSections.keys()].filter((id) => sectionAttrs.has(id)),
    new Set([...hereSections.keys()].filter((id) => sectionAttrs.has(id) && !thereSections.has(id))),
    [...hereSections.keys()],
    new Set([...thereSections.keys()].filter((id) => !baseSections.has(id))),
  );
  const placed = new Set<string>();
  const sections: SectionMeta[] = sectionOrder.map((id) => {
    const baseList = baseSections.get(id)?.itemIds;
    const hereList = hereSections.get(id)?.itemIds;
    const thereList = thereSections.get(id)?.itemIds;
    let list: string[];
    if (hereList && canonical(thereList) === canonical(baseList)) list = [...hereList];
    else if (thereList && canonical(hereList) === canonical(baseList)) list = [...thereList];
    else list = placeAfterPredecessors([...(thereList ?? [])], new Set((hereList ?? []).filter((item) => addedHere.has(item))), hereList ?? [], addedThere);
    list = list.filter((item) => merged.has(item) && !placed.has(item));
    list.forEach((item) => placed.add(item));
    return { ...sectionAttrs.get(id)!, itemIds: list };
  });
  // A recipe both lists dropped (moved here into a chapter the other side also
  // changed) goes where this tab put it, or failing that where the other had it.
  for (const id of itemOrder) {
    if (placed.has(id)) continue;
    const home = [hereSections, thereSections]
      .map((map) => [...map.values()].find((section) => section.itemIds.includes(id)))
      .find((section) => section && sections.some((kept) => kept.id === section.id));
    if (!home) continue;
    const target = sections.find((kept) => kept.id === home.id)!;
    target.itemIds = placeAfterPredecessors(target.itemIds, new Set([id]), home.itemIds, addedThere);
    placed.add(id);
  }

  // The flat order follows the chapters, then anything no chapter holds.
  const flat = [...sections.flatMap((section) => section.itemIds), ...itemOrder.filter((id) => !placed.has(id))];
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
