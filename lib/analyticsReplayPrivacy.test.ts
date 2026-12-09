// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";

/**
 * Session replay recorded every cook's recipes, books and account details as
 * plain text. The only masking was `maskAllInputs`, but the deck is
 * contenteditable and page text, so titles, ingredients, steps, notes,
 * dedications, cover text and the account email all went to PostHog, while the
 * privacy policy said typed text was masked and the email never sent.
 *
 * This boots analytics, takes the `session_recording` options it hands
 * posthog.init, and records each surface with the real rrweb recorder PostHog
 * ships. Nothing a cook wrote may appear in what would be uploaded, and our own
 * buttons and headings must still read, or replays stop being useful.
 */
const posthogInit = vi.fn();
vi.mock("posthog-js", () => ({
  default: {
    init: posthogInit,
    register_for_session: vi.fn(),
    unregister_for_session: vi.fn(),
    unregister: vi.fn(),
    register_once: vi.fn(),
    register: vi.fn(),
    get_property: vi.fn(),
    opt_out_capturing: vi.fn(),
    opt_in_capturing: vi.fn(),
    capture: vi.fn(),
  },
}));
vi.mock("@/lib/appEnvironment", () => ({ isProductionRuntime: () => true }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetModules();
  posthogInit.mockClear();
  document.body.innerHTML = "";
});

async function replayOptions(): Promise<Record<string, unknown>> {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
  vi.useFakeTimers();
  const { initAnalytics } = await import("./analytics");
  initAnalytics();
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  await new Promise((resolve) => setTimeout(resolve, 50));
  const config = posthogInit.mock.calls[0]?.[1] as { session_recording?: Record<string, unknown> };
  return config.session_recording ?? {};
}

type SentEvent = { event: string; properties: Record<string, unknown> };
/** The hook posthog runs on every event before it leaves the browser. */
function beforeSend(): ((event: SentEvent) => SentEvent | null) | undefined {
  const config = posthogInit.mock.calls[0]?.[1] as { before_send?: (event: SentEvent) => SentEvent | null };
  return config.before_send;
}

/** What rrweb would upload for the page as it stands: its full snapshot. */
async function recordPage(options: Record<string, unknown>): Promise<string> {
  const { record } = await import("posthog-js/dist/rrweb");
  const events: unknown[] = [];
  const stop = record({
    emit: (event: unknown) => events.push(event),
    // PostHog's defaults, which it passes whether or not we set them.
    blockClass: "ph-no-capture",
    maskTextClass: "ph-mask",
    ignoreClass: "ph-ignore-input",
    ...options,
  } as Parameters<typeof record>[0]);
  stop?.();
  return JSON.stringify(events);
}

// What a cook wrote, or who they are. None of it may be recorded.
const MINE = {
  title: "Grandma Rosa's Lemon Drizzle",
  ingredient: "2 cups caster sugar",
  step: "Fold in the zest gently",
  note: "Nonna always doubled the glaze",
  dedication: "For Aunt Philippa",
  book: "The Kowalczyk Family Table",
  chapter: "Sunday Suppers",
  person: "Philippa Kowalczyk",
  email: "philippa.kowalczyk@example.com",
  photo: "https://firebasestorage.googleapis.com/v0/b/x/o/recipeprinter%2Fphotos%2Fcake.jpg",
};

// Our own interface, which replays need to stay readable.
const OURS = { button: "Add recipe", heading: "Settings" };

const PRIVATE = "data-replay-private";

/**
 * Every surface that shows a cook's words, as the page it sits on and the
 * markup that carries them. On the private pages, plain text is masked by the
 * page alone. Where a cook's words sit inside our own buttons, headings, labels
 * or menus, or on a public page, the surface is marked, and `marked` names the
 * components that must carry the mark. `chrome` is our own text that must
 * still read.
 */
const SURFACES: { name: string; path: string; html: string; marked?: string[]; chrome?: string[] }[] = [
  {
    name: "print deck: cards front and back, two-up sheets, the measurer",
    path: "/print",
    marked: [
      "components/print/PrintDeck.tsx",
      "components/print/ScaledPage.tsx",
      "components/print/TwoUpPrintPages.tsx",
      "components/RecipeFaceMeasurer.tsx",
    ],
    html: `<header><h1>${OURS.heading}</h1><button>${OURS.button}</button></header>
      <section ${PRIVATE}><div ${PRIVATE}><article class="recipe-card"><h2 contenteditable="true">${MINE.title}</h2>
      <ul><li contenteditable="true">${MINE.ingredient}</li></ul><ol><li>${MINE.step}</li></ol>
      <button>${MINE.note}</button><img src="${MINE.photo}" alt="${MINE.title}"></article></div></section>`,
    chrome: [OURS.heading, OURS.button],
  },
  {
    name: "cookbook pages: cover, dedication, chapter divider, contents",
    path: "/print",
    marked: ["components/print/ScaledPage.tsx"],
    html: `<div ${PRIVATE}><section><h1>${MINE.book}</h1><p>${MINE.dedication}</p>
      <h2>${MINE.chapter}</h2><p>Recipes from ${MINE.person}</p></section></div>`,
  },
  {
    name: "page rail, thumbnails and organizer, desktop and phone",
    path: "/print",
    marked: ["components/print/PageRail.tsx", "components/print/MobilePagesPanel.tsx"],
    html: `<h2>${OURS.heading}</h2><nav ${PRIVATE}><button aria-label="${MINE.title}">${MINE.title}</button>
      <h3>${MINE.chapter}</h3><label><input type="checkbox">${MINE.title}</label></nav>`,
    chrome: [OURS.heading],
  },
  {
    name: "chapter picker and Move menu, dialog headings, settings panel fields",
    path: "/print",
    marked: ["components/print/PageSettings.tsx", "components/print/MoveToSectionMenu.tsx"],
    html: `<aside><h2>${OURS.heading}</h2><label>Title <input value="${MINE.title}"></label>
      <textarea>${MINE.step}</textarea><p>${MINE.note}</p><div>${MINE.ingredient}</div>
      <button ${PRIVATE}><span>${MINE.chapter}</span></button>
      <div role="menu" ${PRIVATE} aria-label="${MINE.title}"><button role="menuitem">${MINE.chapter}</button></div>
      <button aria-label="Rename ${MINE.book}">${OURS.button}</button></aside>
      <div role="dialog"><h2>Delete ${MINE.title}?</h2><button>${OURS.button}</button></div>`,
    chrome: [OURS.heading, OURS.button],
  },
  {
    name: "add, pick and photo dialogs",
    path: "/print",
    marked: ["components/import/RecipeSourceList.tsx"],
    html: `<div role="dialog"><h2>We found recipes on ${MINE.book}</h2><div ${PRIVATE}><h3>Your recipes</h3>
      <button>${MINE.title}</button><label><input type="checkbox">${MINE.title}</label></div>
      <button><img src="data:image/jpeg;base64,${btoa(MINE.photo)}" alt="${MINE.title}"></button>
      <img src="${MINE.photo}"><button>${OURS.button}</button></div>`,
    chrome: [OURS.button],
  },
  {
    name: "Projects and Your recipes",
    path: "/projects",
    marked: ["app/projects/page.tsx", "components/DataTable.tsx"],
    html: `<h1>${OURS.heading}</h1><ul><li><a href="/print?project=1" aria-label="Open ${MINE.book}"></a>
      <img src="${MINE.photo}"><h3 ${PRIVATE}>${MINE.book}</h3><button aria-label="Rename ${MINE.book}">${OURS.button}</button></li></ul>
      <table><thead><tr><th>${OURS.heading}</th></tr></thead><tbody ${PRIVATE}><tr><td>
      <label><input type="checkbox" aria-label="Select ${MINE.title}">${MINE.title}</label></td></tr></tbody></table>`,
    chrome: [OURS.heading, OURS.button],
  },
  {
    name: "account page",
    path: "/account",
    marked: ["components/AccountPersonalDetails.tsx"],
    html: `<h1>${OURS.heading}</h1><div ${PRIVATE}><span>PK</span><p>${MINE.person}</p><p>${MINE.email}</p></div>
      <ul><li><span>${MINE.book}</span></li></ul><div role="dialog"><h2>A cookbook for ${MINE.person}</h2></div>`,
    chrome: [OURS.heading],
  },
  {
    name: "account menu in the header, on any page",
    path: "/",
    marked: ["components/AccountAvatarButton.tsx"],
    html: `<h1>${OURS.heading}</h1><button aria-label="Open account menu"><span ${PRIVATE}>PK</span></button>
      <div role="menu"><div ${PRIVATE}><p>${MINE.person}</p><p>${MINE.email}</p></div><a href="/projects">${OURS.button}</a></div>`,
    chrome: [OURS.heading, OURS.button],
  },
  {
    name: "gift, redeem and partner pages",
    path: "/gift",
    marked: ["components/gift/GiftCardDesign.tsx"],
    html: `<h1>${OURS.heading}</h1><label>To <input value="${MINE.person}"></label><p>${MINE.email}</p>
      <div ${PRIVATE}><p>For ${MINE.person}</p><span>${MINE.dedication}</span></div>`,
    chrome: [OURS.heading],
  },
  {
    name: "partner dashboard",
    path: "/partner",
    html: `<h1>${OURS.heading}</h1><table><tr><td>${MINE.email}</td></tr></table><p>${MINE.person}</p>`,
    chrome: [OURS.heading],
  },
  {
    name: "homepage import: photo previews and recipe lists",
    path: "/",
    marked: ["components/ImportPanel.tsx", "components/import/RecipeSourceList.tsx"],
    html: `<h1>${OURS.heading}</h1><button>${OURS.button}</button><input value="${MINE.photo}">
      <span ${PRIVATE}><img src="blob:https://recipeprinter.com/1" alt="${MINE.title}">
      <span>${MINE.title}.jpg</span><button aria-label="Remove ${MINE.title}"></button></span>
      <div ${PRIVATE}><button>${MINE.title}</button></div>`,
    chrome: [OURS.heading, OURS.button],
  },
];

describe("session replay privacy", () => {
  test("no surface records a cook's recipes, books, photos or account details, and our own chrome stays readable", async () => {
    const options = await replayOptions();
    for (const surface of SURFACES) {
      window.history.replaceState(null, "", surface.path);
      document.body.innerHTML = surface.html;
      const recorded = await recordPage(options);
      for (const [kind, text] of Object.entries(MINE)) {
        expect(recorded, `${surface.name}: the ${kind} was recorded`).not.toContain(text);
      }
      for (const text of surface.chrome ?? []) {
        expect(recorded, `${surface.name}: our own "${text}" was masked`).toContain(text);
      }
      for (const file of surface.marked ?? []) {
        expect(readFileSync(file, "utf8"), `${file} does not mark its customer text`).toMatch(/\{\.\.\.REPLAY_PRIVATE\}|data-replay-private=""/);
      }
    }
  });

  /* A shared card's page (/print/<slug>) is titled with the recipe, and a
     printing book swaps its title to the book's name; posthog copies the
     page title onto events. On private pages it's dropped; elsewhere kept. */
  test("events from private pages don't carry a page title naming the cook's recipe", async () => {
    await replayOptions();
    const send = beforeSend();
    expect(send, "no before_send hook").toBeTypeOf("function");
    for (const path of ["/print/lemon-drizzle-abc123", "/print", "/projects", "/account"]) {
      window.history.replaceState(null, "", path);
      const sent = send!({ event: "$pageview", properties: { title: MINE.title, $title: MINE.title, $pathname: path } });
      expect(JSON.stringify(sent), `${path}: the title was sent`).not.toContain(MINE.title);
    }
    window.history.replaceState(null, "", "/how-to-print-recipe-cards");
    const ours = send!({ event: "$pageview", properties: { title: OURS.heading } });
    expect(ours?.properties.title).toBe(OURS.heading);
  });
});
