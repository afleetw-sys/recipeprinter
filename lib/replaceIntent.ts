import { markTipSeen, tipSeen } from "@/lib/contextualTip";

/**
 * Noticing a cook replacing their recipe by hand, when Change recipe would
 * have done it in one step.
 *
 * Cooks swap recipes three ways without it: delete the recipe and import
 * another, import another and delete the first, or go home, import there, and
 * delete the old project from Projects. What they share is the outcome, so
 * that is what is matched, not a sequence: within a short time, one recipe
 * left and a different one arrived, and the cook had exactly one recipe in
 * front of them before and after. "One in, one out on a deck of one."
 *
 * A deck that grows is someone building a collection; one that only loses
 * recipes is someone tidying; a bigger deck trading one recipe for another is
 * curation. None of those is a replacement. Neither is deleting the recipe
 * that just arrived: that is a wrong import being put right. Cookbooks are
 * never recorded (Change recipe isn't offered in one), and nor is a swap
 * Change recipe made itself.
 *
 * The record lives in localStorage so it spans the trip home and to Projects,
 * and is short-lived: entries older than `REPLACE_WINDOW_MS` are dropped on
 * every read. Every entry is the account's (`owner`, a uid or null signed
 * out), and two entries only pair up when the owner matches, so a shared
 * device never joins one person's delete to another's import. In the deck, the
 * two must also be in the same project, unless the deck was emptied first.
 */

export const REPLACE_WINDOW_MS = 30 * 60 * 1000;
/** A tip earned on Projects waits this long for the cook to open /print. */
export const PENDING_TIP_MS = 24 * 60 * 60 * 1000;

const LEDGER_KEY = "rp-replace-intent";

export type ReplaceRoute = "delete_then_import" | "add_then_delete" | "home_then_delete";

type Owner = string | null;

/** A recipe arriving in, or leaving, a recipe-cards deck. `before`/`after`
    are how many ready recipes the deck held either side of it. */
export interface DeckChange {
  kind: "arrived" | "removed";
  at: number;
  owner: Owner;
  projectId: string;
  recipeId: string;
  before: number;
  after: number;
}

/** The homepage filed the open card project on its way to a new one. */
export interface SetAside {
  kind: "set_aside";
  at: number;
  projectId: string;
  recipeIds: string[];
}

/** A project, or recipes, deleted from Projects. */
export interface Discarded {
  kind: "discarded";
  at: number;
  owner: Owner;
  projectIds: string[];
  recipeIds: string[];
}

export type ReplaceEntry = DeckChange | SetAside | Discarded;

export interface ReplaceMatch {
  route: ReplaceRoute;
  /** The entries the match used up, so it is never counted twice. */
  used: ReplaceEntry[];
}

interface Ledger {
  entries: ReplaceEntry[];
  /** Earned away from the deck (Projects), to show when /print next opens. */
  pendingTip?: { owner: Owner; at: number; route: ReplaceRoute };
}

export function pruneEntries(entries: ReplaceEntry[], now: number): ReplaceEntry[] {
  return entries.filter((entry) => entry.at <= now && now - entry.at <= REPLACE_WINDOW_MS);
}

function inDeckPair(first: DeckChange, second: DeckChange): ReplaceMatch | null {
  if (first.kind === second.kind || first.owner !== second.owner) return null;
  if (second.at - first.at > REPLACE_WINDOW_MS) return null;
  // The same deck, except a deck emptied and then refilled: going home to
  // import into the empty deck starts a new project, and it is still the
  // cook's one recipe traded for another.
  const emptiedThenFilled = first.kind === "removed" && first.after === 0 && second.before === 0;
  if (first.projectId !== second.projectId && !emptiedThenFilled) return null;
  // One recipe in front of the cook before, one after, and nothing else
  // happening to the deck in between.
  if (first.before !== 1 || second.after !== 1 || first.after !== second.before) return null;
  const arrived = first.kind === "arrived" ? first : second;
  const removed = first.kind === "removed" ? first : second;
  // The recipe that just came in, deleted again: a wrong import, put right.
  if (removed.recipeId === arrived.recipeId) return null;
  return {
    route: first.kind === "removed" ? "delete_then_import" : "add_then_delete",
    used: [first, second],
  };
}

/** `later` came after `earlier`, within the window. */
function within(earlier: ReplaceEntry, later: ReplaceEntry): boolean {
  return later.at >= earlier.at && later.at - earlier.at <= REPLACE_WINDOW_MS;
}

function homePair(entries: ReplaceEntry[]): ReplaceMatch | null {
  for (const aside of entries) {
    if (aside.kind !== "set_aside" || aside.recipeIds.length !== 1) continue;
    const discarded = entries.find(
      (entry): entry is Discarded =>
        entry.kind === "discarded" &&
        within(aside, entry) &&
        (entry.projectIds.includes(aside.projectId) || entry.recipeIds.includes(aside.recipeIds[0]!)),
    );
    if (!discarded) continue;
    const arrived = entries.find(
      (entry): entry is DeckChange =>
        entry.kind === "arrived" &&
        within(aside, entry) &&
        entry.owner === discarded.owner &&
        entry.projectId !== aside.projectId &&
        entry.before === 0 &&
        entry.after === 1,
    );
    if (arrived) return { route: "home_then_delete", used: [aside, arrived, discarded] };
  }
  return null;
}

/** The first replacement the entries show, oldest first, or null. */
export function findReplacement(entries: ReplaceEntry[]): ReplaceMatch | null {
  const sorted = [...entries].sort((a, b) => a.at - b.at);
  const deck = sorted.filter((entry): entry is DeckChange => entry.kind === "arrived" || entry.kind === "removed");
  for (let i = 0; i < deck.length; i++) {
    for (let j = i + 1; j < deck.length; j++) {
      const match = inDeckPair(deck[i]!, deck[j]!);
      if (match) return match;
    }
  }
  return homePair(sorted);
}

function readLedger(now: number): Ledger {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(LEDGER_KEY) ?? "null") as Ledger | null;
    if (!parsed || !Array.isArray(parsed.entries)) return { entries: [] };
    const pendingTip =
      parsed.pendingTip && now - parsed.pendingTip.at <= PENDING_TIP_MS ? parsed.pendingTip : undefined;
    return { entries: pruneEntries(parsed.entries, now), pendingTip };
  } catch {
    return { entries: [] };
  }
}

function writeLedger(ledger: Ledger): void {
  try {
    if (ledger.entries.length === 0 && !ledger.pendingTip) window.localStorage.removeItem(LEDGER_KEY);
    else window.localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger));
  } catch {
    // Unwritable storage just means nothing is noticed.
  }
}

/** Whether this device should still be shown the tip at all. */
export function changeRecipeTipEligible(): boolean {
  return !tipSeen("rp-change-recipe-tip-seen") && !tipSeen("rp-change-recipe-used");
}

/** For analytics: what this device already knew when it happened. */
export function changeRecipeTipHistory(): { tipSeen: boolean; usedChangeRecipe: boolean } {
  return { tipSeen: tipSeen("rp-change-recipe-tip-seen"), usedChangeRecipe: tipSeen("rp-change-recipe-used") };
}

/** Pressed Change recipe: a cook who knows it never needs the tip. */
export function noteChangeRecipeUsed(): void {
  markTipSeen("rp-change-recipe-used");
}

export function markChangeRecipeTipSeen(): void {
  markTipSeen("rp-change-recipe-tip-seen");
}

/**
 * Adds one entry and returns the replacement it completes, if any. A match's
 * entries are taken out, so the same delete is never counted twice. With
 * `keepTip`, an eligible match is also held for /print to show next time it
 * opens (a match made on Projects, where Change recipe isn't).
 */
export function recordReplaceEntry(
  entry: ReplaceEntry,
  { now = Date.now(), keepTip = false }: { now?: number; keepTip?: boolean } = {},
): ReplaceMatch | null {
  const ledger = readLedger(now);
  const entries = [...ledger.entries, entry];
  const match = findReplacement(entries);
  const remaining = match ? entries.filter((candidate) => !match.used.includes(candidate)) : entries;
  const owner = entry.kind === "set_aside" ? null : entry.owner;
  const pendingTip =
    match && keepTip && changeRecipeTipEligible() ? { owner, at: now, route: match.route } : ledger.pendingTip;
  writeLedger({ entries: remaining, pendingTip });
  return match;
}

/** A tip earned on Projects for this account, taken (so it shows once). */
export function takePendingChangeRecipeTip(owner: Owner, now = Date.now()): ReplaceRoute | null {
  const ledger = readLedger(now);
  const pending = ledger.pendingTip;
  if (!pending || pending.owner !== owner) return null;
  writeLedger({ entries: ledger.entries });
  return pending.route;
}
