// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { isChunkLoadError } from "@/lib/printErrorRecovery";
import { installStaleBuildRecovery } from "@/lib/staleBuildRecovery";

/**
 * A tab open across a deploy runs the old build's webpack runtime, which asks
 * for a module the new build doesn't have. Since Next 15 that rarely surfaces
 * as "Loading chunk failed": it is `undefined.call`, in each browser's words,
 * thrown inside the webpack runtime. From 2026-12-10 to 12-13, 8 of these
 * reached 7 people (one iPhone cook 3 times on /print), always as an unhandled
 * rejection, which no error page sees, so nothing reloaded and whatever was
 * loading just didn't arrive.
 *
 * The rule: recognised in every browser's wording, but only when the webpack
 * runtime threw it (the same words from our own code are a bug, not a stale
 * build); and the reload that fixes it waits until the cook isn't typing in a
 * field, so the edit in hand reaches the tab's saved copy first. Once, never
 * in a loop.
 */
const RUNTIME_STACK = "at r (https://www.recipeprinter.com/_next/static/chunks/webpack-8f1c2a.js:1:1442)";
const STALE_MESSAGES = [
  "Cannot read properties of undefined (reading 'call')", // Chrome, Edge
  "undefined is not an object (evaluating 'e[a].call')", // Safari
  "can't access property \"call\", e[a] is undefined", // Firefox
];

const staleError = (message: string, stack = `TypeError: ${message}\n    ${RUNTIME_STACK}`) =>
  Object.assign(new TypeError(message), { stack });

let reload: ReturnType<typeof vi.fn>;
let uninstall: () => void = () => {};
let visibility: DocumentVisibilityState = "visible";
beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  document.body.innerHTML = '<input aria-label="Servings" /><button>Print</button>';
  reload = vi.fn();
  Object.defineProperty(window, "location", { value: { ...window.location, reload }, configurable: true });
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { get: () => visibility, configurable: true });
});
afterEach(() => {
  uninstall();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const reject = (reason: unknown) => {
  const event = new Event("unhandledrejection") as PromiseRejectionEvent;
  Object.assign(event, { reason, promise: Promise.resolve() });
  window.dispatchEvent(event);
};

test("a stale build's missing module is recognised in every browser and reloads once, when the cook isn't mid-edit", () => {
  for (const message of STALE_MESSAGES) {
    expect(isChunkLoadError(staleError(message)), message).toBe(true);
    // The same words thrown by our own code are a bug to see, not a reload.
    expect(isChunkLoadError(staleError(message, `TypeError: ${message}\n    at save (app/print/page.js:1:1)`)), message).toBe(false);
  }

  for (const message of STALE_MESSAGES) {
    sessionStorage.clear();
    reload.mockClear();
    uninstall();
    uninstall = installStaleBuildRecovery();

    // Typing in a field: the reload waits, so the edit in hand isn't lost.
    const field = document.querySelector("input")!;
    field.focus();
    reject(staleError(message));
    expect(reload, `${message}: waits while editing`).not.toHaveBeenCalled();

    // Leaving the field lets it reload, once the blur's edit has had time to
    // reach the tab's copy.
    field.blur();
    expect(reload, `${message}: not mid-commit`).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(reload, `${message}: reloads after the edit`).toHaveBeenCalledTimes(1);

    // A second one before the new build loads doesn't reload again.
    reject(staleError(message));
    expect(reload).toHaveBeenCalledTimes(1);
  }

  // Not editing: at once. A hidden tab: at once too, nobody is looking.
  for (const state of ["visible", "hidden"] as const) {
    sessionStorage.clear();
    reload.mockClear();
    uninstall();
    uninstall = installStaleBuildRecovery();
    visibility = state;
    reject(staleError(STALE_MESSAGES[0]));
    expect(reload, state).toHaveBeenCalledTimes(1);
  }

  // Any other rejection leaves the page alone.
  sessionStorage.clear();
  reload.mockClear();
  uninstall();
  uninstall = installStaleBuildRecovery();
  reject(new TypeError("Failed to fetch"));
  reject(staleError(STALE_MESSAGES[0], "TypeError: x\n    at ours (app/page.js:1:1)"));
  expect(reload).not.toHaveBeenCalled();
});
