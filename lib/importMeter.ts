import type { ImportMethod } from "@/types/recipe";
import { track } from "@/lib/analytics";
import { noteGoogleFailure } from "@/lib/googleReachability";
import { anonymousOwnerId } from "@/lib/anonymousOwner";
import { readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import { appEnvironment, isProductionRuntime } from "@/lib/appEnvironment";
import { useLocalFunctions } from "@/lib/firebase/emulators";
import { IMPORT_ALLOWANCE_LIVE } from "@/lib/freeImports";
import { normalizeImportURL } from "@/lib/cookpilot";
import { canonicalUrl, unwrapRedirectUrl } from "@/lib/importUrl";
import { localStore } from "@/lib/storage";
import { resetWokenFunctionsForTest, wakeFunction } from "@/lib/wakeFunctions";

/**
 * The client half of the free import allowance (docs/import-meter-plan.md).
 *
 * Every free card-mode import asks CookPilot's `recipePrinterImportMeter` to
 * reserve a slot before any parser request starts, then settles it once the
 * parse succeeds or fails. When the allowance is live and the server says the
 * cook has none left, the import doesn't start. In every other case the meter
 * only ever slows an import down by its own round trip: any error, or an
 * answer slower than 5 seconds, imports normally ("fails open").
 *
 * Every way a recipe comes in counts the same: a link, photos, pasted text, and
 * a recipe picked from a Paprika export or a CookPilot library (Amelia,
 * 2026-11-07: one import is one import, whatever it came from). Cookbooks
 * never reach the meter (they have their own free size, counted in the
 * browser), and neither does a visitor this browser already knows is Pro.
 *
 * The count a cook sees ("4 of 10 free imports used") is always the server's.
 * Each answer is remembered here so the import boxes can show it without
 * asking again; `refreshImportUsage` asks when there is nothing recent.
 */

export const IMPORT_METER_CALLABLE = "recipePrinterImportMeter";
export const IMPORT_METER_TIMEOUT_MS = 5_000;

/**
 * How long an import waits for the meter's answer before it counts as out of
 * reach. Longer than the status and settle calls' 5 seconds: an import that
 * can't be checked doesn't go ahead any more, and the slow answers that used
 * to time out came back. PostHog, 30 days to 2026-12-11: cold calls answered
 * at 5.0-6.0 s, and App Check's token at 8-19 s on Windows Chrome and Edge
 * (one at 48 s). The deck shows the import under way the whole time.
 */
export const IMPORT_METER_RESERVE_PATIENCE_MS = 20_000;

/**
 * Imports a browser may make in a day while the meter can't be reached
 * (`meterGrace`). The rest of those 30 days of failures were browsers that
 * never got an answer at all, every one a real customer who went on to import:
 * Firefox on Android, a Chromebook on two days a week apart, Safari 18 whose
 * calls never left (2026-11-12). Three a day keeps them importing, and caps
 * what a browser that blocks the meter on purpose can get without counting.
 */
export const METER_GRACE_PER_DAY = 3;

/**
 * Whether the client calls `recipePrinterImportMeter` at all. It was false
 * until the callable was deployed to CookPilot and checked on 2026-10-10
 * (`scripts/check-import-meter.mjs`), because calling a function that doesn't
 * exist would cost every free import a failed request. The server's `mode` now
 * decides whether anything is recorded, with no RecipePrinter deploy. Setting
 * this back to false is the client-side rollback (docs/import-meter.md).
 */
export const IMPORT_METER_DEPLOYED = true;

/**
 * Whether this browser may talk to the meter at all. Only the real site does:
 * a local dev server, a LAN address on a phone and a Vercel preview all reach
 * the PRODUCTION backend, and an import made while testing there must not use
 * up anyone's real allowance or write a record of it (Amelia, 2026-10-10). The
 * same rule keeps analytics and RevenueCat off those hosts
 * (`isProductionRuntime`). The exceptions are when the callables are pointed at
 * a local stand-in (`useLocalFunctions`), where metering it is the point, and
 * a staging build (staging.recipeprinter.com and Vercel previews), which only
 * ever reaches the staging backend (lib/environmentGuard.mjs), so its counts
 * are staging's own (2026-12-10: without this, staging never counted a free
 * import and the allowance couldn't be tried there).
 */
export function meterReachableHere(): boolean {
  return IMPORT_METER_DEPLOYED && (isProductionRuntime() || appEnvironment() === "staging" || useLocalFunctions);
}

export type MeteredMethod = "url" | "image" | "text" | "paprika" | "cookpilot";

/** How much of the allowance is used, as the server reports it. */
export interface ImportUsage {
  /** Imports counted in the current 30 days. */
  used: number;
  limit: number;
  /** When the 30 days end and every import comes back (ms), or null when none has been used. */
  nextFreeAt: number | null;
}

export interface MeterAnswer {
  mode: "off" | "measure" | "enforce";
  allowed: boolean;
  /** `limit` on a refusal; `off`, `pro` or `unidentified` when no allowance applies;
      `pack` when bought imports pay for this one. */
  reason?: string;
  usage?: ImportUsage;
  /** Bought imports (lib/importPackProduct.ts), when the server said. */
  extra?: ExtraImports;
}

/**
 * Bought imports, as the server last reported them. Signed in, `left` is the
 * account's own (after the import just reserved, on a reserve). Signed out the
 * server only says whether the account last used here has any (`onAccount`),
 * so the site can say to sign in to use them; `left` is then 0.
 */
export interface ExtraImports {
  left: number;
  onAccount: boolean;
  /** Signed in: how many packs the account has bought, ever (for telling a
      repeat purchase from a first). */
  packsBought?: number;
}

export type Reservation =
  | { status: "skipped" }
  | { status: "reserved"; meterMs: number; stages?: MeterStageTimes; result: MeterAnswer }
  | {
      status: "unavailable";
      meterMs: number;
      stages?: MeterStageTimes;
      reason: "timeout" | "error";
      /** This browser counted the same link or text within the 30 days. */
      repeat?: boolean;
    };

export const SKIPPED: Reservation = { status: "skipped" };

/**
 * Everything that brings a recipe in. Not `manual` (a blank card the cook types
 * into) or `shared` (a card someone sent them): neither is an import.
 */
function isMeteredMethod(method: ImportMethod): method is MeteredMethod {
  return (
    method === "url" || method === "image" || method === "text" || method === "paprika" || method === "cookpilot"
  );
}

/**
 * Whether this import asks the meter at all.
 *
 * `override` is the caller saying "this lands in a cookbook" before the book
 * exists (the homepage's Cookbook tab). It no longer changes the answer: an
 * import into a book is metered like any other, and a book that doesn't
 * exist yet can't be bought.
 */
/**
 * Whether CookPilot's parsers can require the meter's ticket
 * (recipePrinterImportTickets, CookPilot 261a571): every import then reserves,
 * a Pro member's and a bought book's too, so each has a ticket to show, and
 * the meter (not this browser) decides that they aren't counted. A bought
 * book sends its id for the server to check. Off until that CookPilot build
 * is deployed: an older meter would count a bought book's import.
 */
export const METER_TICKETS = false;

export function meterGateFor(input: {
  method: ImportMethod;
  cookbookMode: boolean;
  clientPro: boolean;
  override?: boolean;
  deployed?: boolean;
  /** The open book is bought (or credited, or partner-unlocked). The 10 a
      month count everywhere, books included, except in a bought book, which
      works as if on Studio (lib/access/plans.ts). */
  bookBought?: boolean;
  /** `METER_TICKETS`. */
  tickets?: boolean;
}): "skip" | "reserve" {
  if (!(input.deployed ?? meterReachableHere())) return "skip";
  if (!isMeteredMethod(input.method)) return "skip";
  if (input.tickets ?? METER_TICKETS) return "reserve";
  if (input.clientPro) return "skip";
  if (input.cookbookMode && input.bookBought) return "skip";
  return "reserve";
}

// ---- The remembered count ---------------------------------------------------

const USAGE_STORAGE_KEY = "recipeprinter:import-usage:v1";

/** The last answer the server gave this browser, and whether it was enforcing. */
export interface RememberedUsage extends ImportUsage {
  enforcing: boolean;
}

let remembered: RememberedUsage | null | undefined;
const listeners = new Set<() => void>();

function readRemembered(): RememberedUsage | null {
  if (remembered !== undefined) return remembered;
  remembered = null;
  try {
    const raw = localStore.get(USAGE_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<RememberedUsage>) : null;
    if (parsed && typeof parsed.used === "number" && typeof parsed.limit === "number") {
      remembered = {
        used: parsed.used,
        limit: parsed.limit,
        nextFreeAt: typeof parsed.nextFreeAt === "number" ? parsed.nextFreeAt : null,
        enforcing: parsed.enforcing === true,
      };
    }
  } catch {
    /* An unreadable cache is no cache. */
  }
  return remembered;
}

function remember(next: RememberedUsage | null): void {
  const previous = readRemembered();
  if (JSON.stringify(previous) === JSON.stringify(next)) return;
  remembered = next;
  if (next) localStore.set(USAGE_STORAGE_KEY, JSON.stringify(next));
  else localStore.remove(USAGE_STORAGE_KEY);
  listeners.forEach((listener) => listener());
}

/** For `useSyncExternalStore`: the remembered count, and when it changes. */
export function subscribeImportUsage(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function rememberedImportUsage(): RememberedUsage | null {
  return readRemembered();
}

/**
 * The server said this cook's imports aren't limited (Pro). Remembered so the
 * import boxes on pages that don't load the purchase SDK (the homepage, the
 * SEO pages) don't tell a Pro member about a free allowance.
 */
const UNLIMITED_STORAGE_KEY = "recipeprinter:import-unlimited:v1";
let unlimited: boolean | undefined;

export function importsKnownUnlimited(): boolean {
  if (unlimited === undefined) unlimited = localStore.get(UNLIMITED_STORAGE_KEY) === "true";
  return unlimited;
}

function rememberUnlimited(next: boolean): void {
  if (importsKnownUnlimited() === next) return;
  unlimited = next;
  if (next) localStore.set(UNLIMITED_STORAGE_KEY, "true");
  else localStore.remove(UNLIMITED_STORAGE_KEY);
  listeners.forEach((listener) => listener());
}

/**
 * This browser has just learned the cook is Pro (a purchase finished, or the
 * purchase SDK reported an active entitlement). Forget the free count at once,
 * rather than waiting for the server to say so: a count left at "10 of 10"
 * would keep showing in the ring and stopping imports to someone who just paid.
 */
export function markImportsUnlimited(): void {
  remember(null);
  rememberUnlimited(true);
}

/**
 * Something that knows for sure says this cook is NOT Pro: the purchase SDK's
 * own answer on `/print`, or signing out. Until then "unlimited" stands, so a
 * Pro member is never shown a count or stopped because one request went out
 * before their sign-in had loaded.
 */
export function clearImportsUnlimited(): void {
  rememberUnlimited(false);
}

/**
 * Bought imports, remembered like the count (`recipeprinter:import-extra:v1`,
 * `{left, onAccount}`) so pages that never ask the meter (the account page
 * before it loads, the homepage) still know. Its own key, so the count's
 * stored shape is unchanged and an older tab still reads it.
 */
const EXTRA_STORAGE_KEY = "recipeprinter:import-extra:v1";
let extraRemembered: ExtraImports | undefined;

export function rememberedExtraImports(): ExtraImports {
  if (extraRemembered !== undefined) return extraRemembered;
  extraRemembered = { left: 0, onAccount: false };
  try {
    const raw = localStore.get(EXTRA_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (parsed) {
      const left = typeof parsed.left === "number" && Number.isInteger(parsed.left) && parsed.left > 0 ? parsed.left : 0;
      extraRemembered = {
        left,
        onAccount: parsed.onAccount === true,
        ...(typeof parsed.packsBought === "number" && parsed.packsBought >= 0 ? { packsBought: parsed.packsBought } : {}),
      };
    }
  } catch {
    /* An unreadable cache is no cache. */
  }
  return extraRemembered;
}

function rememberExtra(next: ExtraImports): void {
  const previous = rememberedExtraImports();
  // A reserve or settle says what's left but not how many packs: keep the count.
  const merged = next.packsBought === undefined && previous.packsBought !== undefined && !next.onAccount
    ? { ...next, packsBought: previous.packsBought }
    : next;
  if (JSON.stringify(previous) === JSON.stringify(merged)) return;
  extraRemembered = merged;
  if (merged.left > 0 || merged.onAccount || merged.packsBought) localStore.set(EXTRA_STORAGE_KEY, JSON.stringify(merged));
  else localStore.remove(EXTRA_STORAGE_KEY);
  listeners.forEach((listener) => listener());
}

/**
 * Waits for the meter to report at least `atLeast` bought imports: a pack's
 * purchase is credited by RevenueCat's webhook, usually within a second or
 * two of checkout closing. True once it has; false when `timeoutMs` passes
 * first (the purchase still lands; RevenueCat keeps sending the event).
 */
export async function waitForExtraImports(
  atLeast: number,
  timeoutMs: number,
  pollMs = 1_500,
  now: () => number = Date.now,
): Promise<boolean> {
  const until = now() + timeoutMs;
  for (;;) {
    await refreshImportUsage();
    if (rememberedExtraImports().left >= atLeast) return true;
    if (now() + pollMs > until) return false;
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

export function resetImportUsageForTest(): void {
  remembered = undefined;
  extraRemembered = undefined;
  unlimited = undefined;
  resetWokenFunctionsForTest();
  pendingDedupeKeys.clear();
  listeners.clear();
  unanswered = null;
  siteAddress = null;
}

/**
 * The count as it stands now. The 30 days are a fixed window: they start with
 * the first import, and when they end every import comes back together. So a
 * remembered count whose reset time has passed is zero, even if the server
 * hasn't been asked since.
 */
export function usageNow(usage: ImportUsage, nowMs: number): ImportUsage {
  if (usage.nextFreeAt === null || usage.nextFreeAt > nowMs) return usage;
  return { used: 0, limit: usage.limit, nextFreeAt: null };
}

function parseUsage(record: Record<string, unknown>): ImportUsage | undefined {
  const { used, limit, nextFreeAt } = record;
  if (typeof used !== "number" || !Number.isFinite(used)) return undefined;
  if (typeof limit !== "number" || !Number.isFinite(limit) || limit <= 0) return undefined;
  return { used, limit, nextFreeAt: typeof nextFreeAt === "number" ? nextFreeAt : null };
}

/** The bought imports an answer reports: a count signed in, a yes signed out, or nothing said. */
export function parseExtra(record: Record<string, unknown>): ExtraImports | undefined {
  const { extraLeft, extraOnAccount } = record;
  if (typeof extraLeft === "number" && Number.isInteger(extraLeft) && extraLeft >= 0) {
    const { packsBought } = record;
    return {
      left: extraLeft,
      onAccount: false,
      ...(typeof packsBought === "number" && Number.isInteger(packsBought) && packsBought >= 0 ? { packsBought } : {}),
    };
  }
  if (extraOnAccount === true) return { left: 0, onAccount: true };
  return undefined;
}

function parseAnswer(data: unknown, op?: "status"): MeterAnswer | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  if (record.mode !== "off" && record.mode !== "measure" && record.mode !== "enforce") return null;
  const usage = parseUsage(record);
  // A status that says nothing about bought imports means there are none to
  // tell of here (signed out, with no account behind this browser that has
  // any); a reserve or settle that says nothing leaves what's known alone.
  const extra = parseExtra(record) ?? (op === "status" && record.reason !== "off" && record.reason !== "unidentified"
    ? { left: 0, onAccount: false }
    : undefined);
  return {
    mode: record.mode,
    // Only an explicit `false` is a refusal. Anything else imports.
    allowed: record.allowed !== false,
    ...(typeof record.reason === "string" ? { reason: record.reason } : {}),
    ...(usage ? { usage } : {}),
    ...(extra ? { extra } : {}),
  };
}

/** Keeps the remembered count in step with whatever the server just said. */
function noteAnswer(answer: MeterAnswer): void {
  if (answer.extra) rememberExtra(answer.extra);
  if (answer.usage) {
    // A count does NOT mean "not Pro". The server only recognises Pro on a
    // call that carried the account's sign-in, and a call from a page that
    // hasn't loaded sign-in yet is answered as the bare browser. So a count
    // never switches "unlimited" off: only something that actually knows the
    // cook isn't Pro does (`clearImportsUnlimited`).
    remember({ ...answer.usage, enforcing: answer.mode === "enforce" });
  } else if (answer.reason === "pro") {
    remember(null);
    rememberUnlimited(true);
  } else if (answer.reason === "off" || answer.reason === "unidentified") {
    // Off, or a caller the server can't identify: no count applies.
    remember(null);
  }
}

// ---- Talking to the meter ---------------------------------------------------

class MeterTimeout extends Error {}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new MeterTimeout()), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * This browser's time zone, sent with every meter call so the reset lands on
 * the cook's own midnight: the banner shows a date ("Resets Nov 9"), and
 * whoever waits for that date finds their imports back from its first minute.
 */
function browserTimeZone(): { tz?: string } {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? { tz } : {};
  } catch {
    return {};
  }
}

/**
 * Where a meter call had got to when it was given up on.
 *
 * - `load`: fetching our own code, the parser and Firebase chunks.
 * - `app_check`: waiting for an App Check token. The SDK puts no time limit
 *   on this; a reCAPTCHA script that never loads waits forever.
 * - `auth`: waiting for sign-in to finish starting up, on a page that started
 *   it. The callable waits for that before its request goes out, also with no
 *   time limit.
 * - `call`: the request, and the function answering it (a cold start lands
 *   here).
 */
export type MeterStage = "load" | "app_check" | "auth" | "call";

/**
 * How long a reservation spent in each stage, for the import events (audit F1).
 * A stage the call never reached is absent; on a timeout, the stage it was in
 * runs to the moment it was given up on.
 */
export interface MeterStageTimes {
  meterLoadMs?: number;
  meterAppCheckMs?: number;
  meterAuthMs?: number;
  meterCallMs?: number;
}

const STAGE_ORDER: Array<[MeterStage, keyof MeterStageTimes]> = [
  ["load", "meterLoadMs"],
  ["app_check", "meterAppCheckMs"],
  ["auth", "meterAuthMs"],
  ["call", "meterCallMs"],
];

function stageTimes(marks: Partial<Record<MeterStage, number>>, endMs: number): MeterStageTimes {
  const out: MeterStageTimes = {};
  STAGE_ORDER.forEach(([stage, field], index) => {
    const from = marks[stage];
    if (from === undefined) return;
    const next = STAGE_ORDER.slice(index + 1).find(([later]) => marks[later] !== undefined);
    out[field] = Math.max(0, (next ? marks[next[0]]! : endMs) - from);
  });
  return out;
}

/**
 * The App Check token the callable is about to ask for, asked for first so the
 * wait has a name. The SDK caches it, so the callable's own request for it
 * answers at once and nothing is fetched twice. Never throws: a token that
 * can't be had is the callable's to deal with, exactly as before.
 */
async function appCheckTokenReady(): Promise<void> {
  try {
    const [{ getToken }, { getFirebaseApp }, { currentAppCheck }] = await Promise.all([
      import("firebase/app-check"),
      import("@/lib/firebase/client"),
      import("@/lib/firebase/appCheck"),
    ]);
    getFirebaseApp();
    const appCheck = currentAppCheck();
    if (appCheck) await getToken(appCheck);
  } catch {
    /* The callable asks again and reports what it finds. */
  }
}

/**
 * Sign-in finished starting up, if this page started it, waited for first so
 * the wait has a name. The callable asks Auth for a token before sending, and
 * that waits on the same startup. A page that never started sign-in skips it.
 */
async function authReady(): Promise<void> {
  try {
    const { currentFirebaseAuth } = await import("@/lib/firebase/client");
    await currentFirebaseAuth()?.authStateReady();
  } catch {
    /* The callable leaves the token off and reports what it finds. */
  }
}

/**
 * This browser's address as recipeprinter.com sees it, signed by our server
 * (app/api/meter-address). A network block is copied from PostHog, which sees
 * that address, while this browser may reach the meter over IPv6 under another
 * one; sending it lets the block apply. Fetched when the meter is warmed (the
 * import panel opening) and kept until a couple of minutes before the
 * signature runs out. A meter call never waits for it: one that goes out first
 * is checked by the address the meter sees, as before.
 */
type SiteAddress = { ip: string; exp: number; sig: string };
type SiteAddressEntry = { value?: SiteAddress | null };
let siteAddress: SiteAddressEntry | null = null;
const SITE_ADDRESS_REFRESH_MS = 2 * 60 * 1000;

function loadSiteAddress(): SiteAddressEntry {
  const current = siteAddress;
  if (current && (current.value === undefined || (current.value && current.value.exp - Date.now() > SITE_ADDRESS_REFRESH_MS))) {
    return current;
  }
  const entry: SiteAddressEntry = {};
  siteAddress = entry;
  void Promise.resolve()
    .then(() => fetch("/api/meter-address", { cache: "no-store" }))
    .then(async (response) => {
      if (response.status !== 200) return null;
      const body = (await response.json()) as Partial<SiteAddress>;
      return typeof body.ip === "string" && typeof body.exp === "number" && typeof body.sig === "string"
        ? { ip: body.ip, exp: body.exp, sig: body.sig }
        : null;
    })
    .catch(() => null)
    .then((value) => {
      entry.value = value;
      // Nothing to send (a blip, or nothing signed): ask again next time.
      if (!value && siteAddress === entry) siteAddress = null;
    });
  return entry;
}

async function callMeter(
  data: Record<string, unknown>,
  onStage: (stage: MeterStage) => void = () => {},
): Promise<unknown> {
  // Through `callCookPilotParser`, like `loadImageImportQuota`, so the call
  // carries App Check and `rpAnonId` the same way every parser call does.
  const address = loadSiteAddress();
  const { callCookPilotParser } = await import("@/lib/parser");
  onStage("app_check");
  await appCheckTokenReady();
  onStage("auth");
  await authReady();
  onStage("call");
  return callCookPilotParser(IMPORT_METER_CALLABLE, {
    ...data,
    ...browserTimeZone(),
    ...(address.value && address.value.exp > Date.now() ? { siteAddress: address.value } : {}),
  });
}

/**
 * A meter call that was given up on and still hasn't answered. Every call
 * waits on the same App Check and sign-in startup, so while one is stuck there
 * the next would only queue behind it: on 2026-11-12 one Safari page waited
 * the full five seconds on every import, and none of its calls ever came back.
 * Until this one answers, either way, a reservation fails open at once (the
 * same answer it would get after the wait) and the hang is reported once.
 */
let unanswered: Promise<unknown> | null = null;

function noteUnanswered(work: Promise<unknown>): void {
  unanswered = work;
  const answered = () => {
    if (unanswered === work) unanswered = null;
  };
  work.then(answered, answered);
}

/**
 * Reports a meter call that didn't answer, and, when it was a timeout, how the
 * abandoned call ended. The second event is what tells a slow answer from no
 * answer: a cold start comes back a few seconds late and fine, a hang comes
 * back a minute later as an error or never. A timeout behind a call already
 * reported stuck isn't reported again: it's the same wait.
 */
function reportUnavailable(
  op: "reserve" | "settle",
  err: unknown,
  stage: MeterStage,
  work: Promise<unknown>,
  startedAt: number,
): "timeout" | "error" {
  const reason = err instanceof MeterTimeout ? "timeout" : "error";
  if (reason === "timeout") {
    if (unanswered) return reason;
    noteUnanswered(work);
  }
  const code =
    reason === "error" && err && typeof err === "object" && typeof (err as { code?: unknown }).code === "string"
      ? (err as { code: string }).code.slice(0, 60)
      : undefined;
  track("import_meter_unavailable", { op, reason, stage, ...(code ? { code } : {}) });
  if (reason === "error") noteGoogleFailure(err);
  if (reason === "timeout") {
    const late = (ok: boolean) =>
      track("import_meter_late", { op, stage, ok, ms: Date.now() - startedAt });
    work.then(
      () => late(true),
      () => late(false),
    );
  }
  return reason;
}

/**
 * Wakes the meter before it's needed (see lib/wakeFunctions). Not for a cook
 * this browser knows is Pro, who never waits on it, or off the real site.
 */
export function warmImportMeter(nowMs: number = Date.now()): void {
  if (!meterReachableHere() || useLocalFunctions || importsKnownUnlimited()) return;
  wakeFunction(IMPORT_METER_CALLABLE, nowMs);
  void loadSiteAddress();
}

/**
 * A short, per-browser hash of what was imported, so re-importing the same
 * link or text within the window counts once (decision D2). Salted with this
 * browser's own id, so the server can't match it against a known recipe page.
 * Absent where `crypto.subtle` isn't (an insecure origin): that import is
 * simply never deduped.
 */
export async function dedupeKeyFor(input: string): Promise<string | undefined> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle || !input) return undefined;
    const bytes = new TextEncoder().encode(`${anonymousOwnerId()}\n${input}`);
    const digest = new Uint8Array(await subtle.digest("SHA-256", bytes));
    return Array.from(digest.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

/** Pasted text, normalized enough that a re-paste matches. */
export function normalizedTextForDedupe(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * What the meter dedupes a link or pasted text on. The queue and the pages
 * that hand imports off to `/print` both ask here, so a link pasted on the
 * homepage is recognised as the one imported on `/print` last week.
 */
export function meterDedupeInput(input: { kind: "url"; url: string } | { kind: "text"; text: string }): string {
  if (input.kind === "text") return normalizedTextForDedupe(input.text);
  const url = input.url.trim();
  return canonicalUrl(unwrapRedirectUrl(url)) || unwrapRedirectUrl(normalizeImportURL(url));
}

/**
 * What the meter dedupes a recipe from a recipe app on: its id in that app
 * ("paprika:…", "cookpilot:…"), which is the same every time it's picked.
 */
export function readyDedupeInput(recipe: { id: string }): string {
  return recipe.id;
}

/**
 * A recipe picked from a Paprika export or a CookPilot library, as it comes
 * from that app: its id is the app's own (lib/paprikaImport, lib/cookpilotRecipes).
 * That pick is an import and counts toward the free allowance; a copy of it
 * made later gets a new id and doesn't.
 */
export function isRecipeAppPick(recipe: { id: string; method: ImportMethod }): boolean {
  return (
    (recipe.method === "paprika" && recipe.id.startsWith("paprika:")) ||
    (recipe.method === "cookpilot" && recipe.id.startsWith("cookpilot:"))
  );
}

/**
 * Whether a payload handed to `/print` is an import the allowance counts: a
 * link, photos, text or a fresh recipe-app pick. Not a blank card, and not
 * copies of recipes the cook already has (Your recipes), which reuse what was
 * imported once.
 */
export function countsAsImport(payload: { kind: string; recipes?: Array<{ id: string; method: ImportMethod }> }): boolean {
  if (payload.kind === "empty") return false;
  if (payload.kind === "ready") return (payload.recipes ?? []).some(isRecipeAppPick);
  return true;
}

/**
 * `meterDedupeInput` for a payload handed to `/print`; none for photos, or for
 * several recipe-app picks at once (each is counted on its own on `/print`).
 */
export function handoffDedupeInput(payload: {
  kind: string;
  url?: string;
  text?: string;
  recipes?: Array<{ id: string }>;
}): string | undefined {
  if (payload.kind === "url" && payload.url) return meterDedupeInput({ kind: "url", url: payload.url });
  if (payload.kind === "text" && payload.text) return meterDedupeInput({ kind: "text", text: payload.text });
  if (payload.kind === "ready" && payload.recipes?.length === 1) return readyDedupeInput(payload.recipes[0]!);
  return undefined;
}

// ---- What this browser has already had counted -------------------------------

/**
 * The dedupe keys of imports this browser had counted, with when. A repeat
 * uses nothing, so it imports even at the limit (D2), and the two checks made
 * here rather than by the server need to know one when they see it: the page
 * that would otherwise stop the cook before `/print`, and rule E1 when the
 * meter can't be reached. The server's answer, when there is one, decides.
 * Only the salted hashes the meter is sent anyway are kept.
 */
const COUNTED_STORAGE_KEY = "recipeprinter:import-counted:v1";
const COUNTED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const COUNTED_MAX = 50;

type CountedImport = { k: string; at: number };

function readCounted(nowMs: number): CountedImport[] {
  try {
    const parsed = JSON.parse(localStore.get(COUNTED_STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is CountedImport =>
        typeof entry?.k === "string" && typeof entry?.at === "number" && nowMs - entry.at < COUNTED_WINDOW_MS,
    );
  } catch {
    return [];
  }
}

function rememberCounted(key: string, nowMs: number): void {
  const kept = readCounted(nowMs).filter((entry) => entry.k !== key);
  localStore.set(COUNTED_STORAGE_KEY, JSON.stringify([...kept, { k: key, at: nowMs }].slice(-COUNTED_MAX)));
}

function countedBefore(key: string | undefined, nowMs: number): boolean {
  return Boolean(key) && readCounted(nowMs).some((entry) => entry.k === key);
}

/** Each reserved import's dedupe key, until it settles. */
const pendingDedupeKeys = new Map<string, string>();

/**
 * Reserves this import with the meter. Never throws and never takes longer
 * than `IMPORT_METER_TIMEOUT_MS`: a missing, slow or broken meter comes back
 * as "unavailable" and the import goes ahead.
 */
export async function reserveImport(input: {
  importId: string;
  method: MeteredMethod;
  dedupeInput?: string;
  /** A bought book this lands in, for the meter to check and not count
      (`METER_TICKETS`). */
  bookId?: string;
}): Promise<Reservation> {
  const startedAt = Date.now();
  const at: { stage: MeterStage } = { stage: "load" };
  // When each stage began, for `stages` on the answer. Timing only.
  const marks: Partial<Record<MeterStage, number>> = { load: startedAt };
  const keyed = input.dedupeInput ? dedupeKeyFor(input.dedupeInput) : Promise.resolve(undefined);
  if (unanswered) {
    const repeat = countedBefore(await keyed, Date.now());
    return { status: "unavailable", meterMs: Date.now() - startedAt, reason: "timeout", ...(repeat ? { repeat } : {}) };
  }
  const work = (async () => {
    const dedupeKey = await keyed;
    if (dedupeKey) pendingDedupeKeys.set(input.importId, dedupeKey);
    const data = await callMeter(
      {
        op: "reserve",
        importId: input.importId,
        method: input.method,
        ...(dedupeKey ? { dedupeKey } : {}),
        ...(input.bookId && METER_TICKETS ? { bookId: input.bookId } : {}),
      },
      (stage) => {
        at.stage = stage;
        marks[stage] = Date.now();
      },
    );
    const parsed = parseAnswer(data);
    if (!parsed) throw new Error("recipePrinterImportMeter returned an unexpected shape");
    return parsed;
  })();
  try {
    const result = await withTimeout(work, IMPORT_METER_RESERVE_PATIENCE_MS);
    noteAnswer(result);
    void reportGraceImports();
    // A refused import never settles.
    if (!result.allowed) pendingDedupeKeys.delete(input.importId);
    const endMs = Date.now();
    return { status: "reserved", meterMs: endMs - startedAt, stages: stageTimes(marks, endMs), result };
  } catch (err) {
    const reason = reportUnavailable("reserve", err, at.stage, work, startedAt);
    // Hashing is local and quick, so it has always finished by the time the
    // meter has been given up on.
    const repeat = countedBefore(await keyed, Date.now());
    const endMs = Date.now();
    const stages = stageTimes(marks, endMs);
    return { status: "unavailable", meterMs: endMs - startedAt, stages, reason, ...(repeat ? { repeat } : {}) };
  }
}

/**
 * Tells the meter how the import ended. Fire-and-forget: the cook never waits
 * on it, and a lost settle only leaves a pending entry that expires on its own.
 * Its answer carries the count with this import in it, which is what the
 * import boxes show next.
 */
export function settleImport(importId: string, outcome: "success" | "failure"): void {
  // Went ahead on grace: never reserved, so there is nothing to settle now.
  // A success is reported once the meter answers again (`reportGraceImports`).
  if (settleGraceImport(importId, outcome)) return;
  const dedupeKey = pendingDedupeKeys.get(importId);
  pendingDedupeKeys.delete(importId);
  if (dedupeKey && outcome === "success") rememberCounted(dedupeKey, Date.now());
  const startedAt = Date.now();
  const at: { stage: MeterStage } = { stage: "load" };
  const work = callMeter({ op: "settle", importId, outcome }, (stage) => (at.stage = stage));
  void withTimeout(work, IMPORT_METER_TIMEOUT_MS).then(
    (data) => {
      const answer = parseAnswer(data);
      if (answer) noteAnswer(answer);
    },
    (err) => {
      reportUnavailable("settle", err, at.stage, work, startedAt);
    },
  );
}

/**
 * Asks the server for the count without importing anything. Quiet on failure:
 * the import boxes simply keep showing what they had.
 */
export async function refreshImportUsage(): Promise<void> {
  if (!meterReachableHere()) return;
  try {
    // Someone who has been signed in here is asked AS their account, so the
    // server can see Pro and the account's own count. That means waiting for
    // sign-in to finish restoring first; without it the call would go out as
    // the bare browser. A visitor who has never signed in skips this entirely
    // and loads no sign-in code.
    if (readCookPilotWasSignedIn()) {
      const { getFirebaseAuth } = await import("@/lib/firebase/client");
      await withTimeout(getFirebaseAuth().authStateReady(), IMPORT_METER_TIMEOUT_MS);
    }
    const answer = parseAnswer(await withTimeout(callMeter({ op: "status" }), IMPORT_METER_TIMEOUT_MS), "status");
    if (answer) {
      noteAnswer(answer);
      void reportGraceImports();
    }
  } catch {
    /* Keep what we had. */
  }
}

/**
 * Whether this import must not start: the allowance is live, and either the
 * server just refused it, or the server couldn't be reached and its last
 * answer to this browser was "none left" (rule E1). The second half is what
 * makes blocking the meter's request useless to someone already at the limit,
 * without ever stopping anyone because of an outage on our side: a browser
 * that was under the limit, or has no answer on record, always imports.
 */
export function importRefused(
  reservation: Reservation,
  nowMs: number = Date.now(),
  live: boolean = IMPORT_ALLOWANCE_LIVE,
): boolean {
  if (!live) return false;
  if (reservation.status === "reserved") {
    return reservation.result.mode === "enforce" && reservation.result.allowed === false;
  }
  if (reservation.status !== "unavailable" || reservation.repeat) return false;
  const last = readRemembered();
  if (!last || !last.enforcing) return false;
  // Bought imports left: not out, so the meter being out of reach is handled
  // as it is for anyone with imports left (`meterUnchecked`).
  if (rememberedExtraImports().left > 0) return false;
  const now = usageNow(last, nowMs);
  return now.used >= now.limit;
}

/**
 * Whether this import's recipes count toward the free imports: it reserved,
 * and the answer carried a count (not Pro, not off). A meter out of reach
 * counts too, so the cook still chooses how many to add. With several recipes
 * found, each one added is an import of its own (lib/recipeChoice).
 */
export function reservationCounts(reservation: Reservation): boolean {
  if (reservation.status === "skipped") return false;
  if (reservation.status === "unavailable") return true;
  return reservation.result.mode !== "off" && Boolean(reservation.result.usage);
}

/**
 * How many recipes this import may add on the free imports left, its own
 * first one included, or null when nothing caps it (measuring, or no answer).
 * The server's count is from before this import was put on record, and a
 * repeat of something already counted is free.
 */
export function importsLeftFor(reservation: Reservation): number | null {
  if (reservation.status !== "reserved") return null;
  const { result } = reservation;
  if (result.mode !== "enforce" || !result.usage) return null;
  const left = Math.max(0, result.usage.limit - result.usage.used);
  // Bought imports pay for recipes past the free ones, each its own import
  // (`countExtraImports`). The server's `extraLeft` is after this import.
  const extra = result.extra?.left ?? 0;
  return (result.reason === "duplicate" ? left + 1 : Math.max(1, left)) + extra;
}

/**
 * A meter that couldn't be reached: the import isn't started (Amelia,
 * 2026-12-11; it used to go ahead), unless it may go ahead on grace
 * (`meterGrace`): a link or text this browser already imported in the 30
 * days, or one of the day's few unchecked imports. `importRefused` is asked
 * first, so a browser whose last answer was "none left" gets the limit, not
 * grace. Otherwise the cook gets a card to try again.
 */
export function meterUnchecked(
  reservation: Reservation,
  live: boolean = IMPORT_ALLOWANCE_LIVE,
  grace?: { importId: string; method: MeteredMethod },
  nowMs: number = Date.now(),
): boolean {
  if (!live || reservation.status !== "unavailable") return false;
  if (reservation.repeat) return false;
  return !(grace && meterGrace(grace.importId, grace.method, nowMs));
}

// ---- Grace: imports made while the meter is out of reach -------------------

const GRACE_STORAGE_KEY = "recipeprinter:import-grace:v1";
const DAY_MS = 24 * 60 * 60 * 1000;
/** A success not yet reported is dropped after the allowance's own 30 days. */
const GRACE_REPORT_WINDOW_MS = 30 * DAY_MS;

interface GraceImport {
  id: string;
  method: MeteredMethod;
  at: number;
  /** Unset while it runs; a failure is never reported (it isn't counted). */
  outcome?: "success" | "failure";
  /** Put on record with the meter (`reportGraceImports`). */
  reported?: true;
}

function readGrace(nowMs: number): GraceImport[] {
  try {
    const parsed = JSON.parse(localStore.get(GRACE_STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is GraceImport =>
        !!row &&
        typeof row.id === "string" &&
        typeof row.method === "string" &&
        typeof row.at === "number" &&
        // Still counting toward today, or a success still to report.
        (nowMs - row.at < DAY_MS ||
          (row.outcome === "success" && !row.reported && nowMs - row.at < GRACE_REPORT_WINDOW_MS)),
    );
  } catch {
    return [];
  }
}

function writeGrace(rows: GraceImport[]): void {
  if (rows.length === 0) localStore.remove(GRACE_STORAGE_KEY);
  else localStore.set(GRACE_STORAGE_KEY, JSON.stringify(rows));
}

/**
 * Whether this import may go ahead without the meter's answer, and if so
 * records it: fewer than `METER_GRACE_PER_DAY` taken in the last 24 hours.
 * The remembered count goes up by one so the import box stays honest and
 * reaches "none left" on its own.
 */
export function meterGrace(importId: string, method: MeteredMethod, nowMs: number = Date.now()): boolean {
  const rows = readGrace(nowMs);
  const today = rows.filter((row) => nowMs - row.at < DAY_MS).length;
  if (today >= METER_GRACE_PER_DAY) {
    track("import_meter_grace", { granted: false, usedToday: today });
    return false;
  }
  writeGrace([...rows, { id: importId, method, at: nowMs }]);
  const last = readRemembered();
  if (last) {
    const now = usageNow(last, nowMs);
    remember({ ...last, used: now.used + 1, nextFreeAt: now.nextFreeAt ?? nowMs + 30 * DAY_MS });
  }
  track("import_meter_grace", { granted: true, usedToday: today + 1 });
  return true;
}

/** Records how a grace import ended. True when `importId` was one. */
function settleGraceImport(importId: string, outcome: "success" | "failure"): boolean {
  const nowMs = Date.now();
  const rows = readGrace(nowMs);
  const row = rows.find((entry) => entry.id === importId);
  if (!row) return false;
  row.outcome = outcome;
  writeGrace(rows);
  return true;
}

let reportingGrace = false;

/**
 * Puts the successful grace imports on record once the meter answers again,
 * so they count toward the allowance like any other: a reserve and a success
 * settle each, one at a time. One that can't be put on record now stays for
 * the next answer.
 */
async function reportGraceImports(): Promise<void> {
  if (reportingGrace) return;
  reportingGrace = true;
  try {
    for (const row of readGrace(Date.now()).filter((entry) => entry.outcome === "success" && !entry.reported)) {
      await withTimeout(callMeter({ op: "reserve", importId: row.id, method: row.method }), IMPORT_METER_TIMEOUT_MS);
      await withTimeout(callMeter({ op: "settle", importId: row.id, outcome: "success" }), IMPORT_METER_TIMEOUT_MS);
      const rest = readGrace(Date.now());
      const reported = rest.find((entry) => entry.id === row.id);
      // Kept while it still counts toward today's grace.
      if (reported) reported.reported = true;
      writeGrace(rest);
    }
  } catch {
    /* Still out of reach: the rest wait for the next answer. */
  } finally {
    reportingGrace = false;
  }
}

/**
 * Whether this browser's last answer from the server says there are no free
 * imports left right now. For a page that would otherwise send the cook off to
 * `/print` just to be refused there: it can say so where they are. The count is
 * refreshed when an import box mounts (`useImportUsage`), so this is as fresh
 * as the page load, and it is false whenever there is no enforcing answer on
 * record, so it never stops a first-time visitor.
 */
export function importsSpent(nowMs: number = Date.now(), live: boolean = IMPORT_ALLOWANCE_LIVE): boolean {
  if (!live || importsKnownUnlimited()) return false;
  // Bought imports carry on where the free ones stop.
  if (rememberedExtraImports().left > 0) return false;
  const last = readRemembered();
  if (!last || !last.enforcing) return false;
  const now = usageNow(last, nowMs);
  return now.used >= now.limit;
}

const refusalListeners = new Set<() => void>();

/** `FrontDoorUpgradeHost` listens here so it can open the upgrade dialog. */
export function subscribeImportRefusal(listener: () => void): () => void {
  refusalListeners.add(listener);
  return () => refusalListeners.delete(listener);
}

/**
 * For a page that hands an import off to `/print` (the homepage, the SEO
 * capture blocks). When the cook is out of free imports, the upgrade dialog
 * opens where they are and this answers true: the caller then does nothing
 * else, instead of walking them to an empty print page to be refused there
 * (Amelia, 2026-10-10). The dialog is opened by `FrontDoorUpgradeHost` on
 * that page; with none mounted to open it, this answers false and the
 * handoff goes ahead as before, to be refused on `/print`. A link or text this
 * browser already had counted (`meterDedupeInput`) goes ahead too: importing
 * it again uses nothing.
 */
export async function refuseImportIfSpent(dedupeInput?: string): Promise<boolean> {
  if (!importsSpent() || refusalListeners.size === 0) return false;
  if (dedupeInput && countedBefore(await dedupeKeyFor(dedupeInput), Date.now())) return false;
  refusalListeners.forEach((listener) => listener());
  return true;
}

/** How long the meter held this import up, for the import events. */
export function meterMsOf(reservation: Reservation): { meterMs?: number } & MeterStageTimes {
  return reservation.status === "skipped" ? {} : { meterMs: reservation.meterMs, ...reservation.stages };
}

/** How many imports were already used when this one began, for `recipe_imported`. */
export function meterImportedFields(reservation: Reservation): { meter_used?: number; meter_limit?: number } {
  if (reservation.status !== "reserved" || !reservation.result.usage) return {};
  return { meter_used: reservation.result.usage.used, meter_limit: reservation.result.usage.limit };
}
