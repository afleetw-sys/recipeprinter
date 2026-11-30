"use client";

/**
 * Notices when a cook keeps doing the same thing, which usually means it
 * isn't working for them, and asks what went wrong in a small card in the
 * corner (components/StrugglePrompt.tsx). One signal:
 *
 *  - print: the same recipes printed `PRINT_REPEATS` times within
 *    `PRINT_WINDOW_MS`, however close together. Counted when each press's
 *    spinner comes down, so a press the spinner swallowed isn't counted.
 *    Printing a different recipe after the post-print "Change recipe" is a
 *    new set of recipes, not a repeat.
 *
 * The import version ("Was there a problem importing this recipe?") was
 * removed 2026-11-30 (Amelia).
 *
 * Asked about at most once per `ASK_COOLDOWN_MS` per browser, and
 * everything lives in localStorage: losing it only means asking a little
 * early or a little late.
 */

export type StruggleKind = "print";

const PRINT_REPEATS = 3;
const PRINT_WINDOW_MS = 30 * 60_000;
const ASK_COOLDOWN_MS = 30 * 24 * 60 * 60_000;

const PRINTS_KEY = "rp-struggle:prints:v1";
const askedKey = (kind: StruggleKind) => `rp-struggle:asked:${kind}:v1`;

export const STRUGGLE_PROMPT_EVENT = "rp:struggle-prompt";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: we just won't notice repeats.
  }
}

function askedRecently(kind: StruggleKind, now: number): boolean {
  const at = read<number>(askedKey(kind), 0);
  return now - at < ASK_COOLDOWN_MS;
}

/** The card has been shown; don't ask about this kind again for a while. */
export function markStrugglePromptShown(kind: StruggleKind, now: number = Date.now()): void {
  write(askedKey(kind), now);
}

function request(kind: StruggleKind, now: number): void {
  if (askedRecently(kind, now)) return;
  window.dispatchEvent(new CustomEvent<StruggleKind>(STRUGGLE_PROMPT_EVENT, { detail: kind }));
}

/**
 * One press of Print, once its spinner is down. `deckKey` names the recipes
 * printed (their ids), so printing a different recipe starts a fresh count.
 */
export function notePrintPress(deckKey: string, now: number = Date.now()): void {
  if (typeof window === "undefined" || !deckKey) return;
  const prev = read<{ deck: string; at: number[] }>(PRINTS_KEY, { deck: "", at: [] });
  const at = [...(prev.deck === deckKey ? prev.at.filter((t) => now - t < PRINT_WINDOW_MS) : []), now];
  write(PRINTS_KEY, { deck: deckKey, at });
  if (at.length >= PRINT_REPEATS) request("print", now);
}
