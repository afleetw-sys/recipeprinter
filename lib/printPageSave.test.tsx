// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createElement, isValidElement, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SALE_CLAIM_PRO_EVENT } from "@/components/SaleBanner";
import { resetPaywallSeenForTest } from "@/lib/paywallSeen";
import { markPostPrintDialogShownOnDevice, resetPostPrintDialogForTest } from "@/lib/postPrintDialog";

/* Characterizes the save EFFECTS in app/print/page.tsx by rendering the real page
   in jsdom. lib/printSaveWrite and lib/printAutosave cover the write and the
   decisions; what they cannot cover is the wiring: which effect fires when, and
   in what order, as auth, the queue and the edit stream change. The comments in
   the page say those orderings were each a shipped bug.

   Mocked: auth, RevenueCat, layout measurement, the save I/O, and components that
   only paint. Real: the queue, project metadata, toast, and every effect. */

// ---- auth -----------------------------------------------------------------

interface FakeUser {
  uid: string;
  email: string;
  displayName: string;
  isAnonymous: false;
}

const users: Record<"alice" | "bob", FakeUser> = {
  alice: { uid: "alice", email: "alice@example.com", displayName: "Alice", isAnonymous: false },
  bob: { uid: "bob", email: "bob@example.com", displayName: "Bob", isAnonymous: false },
};

const authStore = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let state: { user: unknown; ready: boolean; redirectError: string | null } = {
    user: null,
    ready: true,
    redirectError: null,
  };
  return {
    get: () => state,
    set(next: Partial<typeof state>) {
      state = { ...state, ...next };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
});

vi.mock("@/components/CookPilotAuth", async () => {
  const react = await import("react");
  return {
    useCookPilotAuth: () =>
      react.useSyncExternalStore(authStore.subscribe, authStore.get, authStore.get),
    CookPilotLoginDialog: () => null,
  };
});

// ---- the save I/O ---------------------------------------------------------

const io = vi.hoisted(() => ({
  savePrintProject: vi.fn(),
  adoptAnonymousProject: vi.fn(),
  loadPrintProjectHead: vi.fn(),
  loadPrintProject: vi.fn(),
  deletePrintProject: vi.fn(),
  materializeProjectPhotos: vi.fn(),
}));

vi.mock("@/lib/printProjects", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/printProjects")>();
  return {
    ...original,
    savePrintProject: io.savePrintProject,
    loadPrintProjectHead: io.loadPrintProjectHead,
    loadPrintProject: io.loadPrintProject,
    deletePrintProject: io.deletePrintProject,
  };
});
// jsdom has no IndexedDB: the agreed version's database (lib/agreedVersion) is a
// Map that outlives a "reload"; every other one stays unavailable, as before.
const agreedDb = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/idb", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/idb")>();
  return {
    ...original,
    idbStore: (name: string, version: number, storeName: string) =>
      name !== "recipeprinter-agreed-version"
        ? original.idbStore(name, version, storeName)
        : {
            put: async (key: string, value: unknown) => Boolean(agreedDb.set(key, structuredClone(value))),
            get: async (key: string) => agreedDb.get(key) ?? null,
            keys: async () => Array.from(agreedDb.keys()),
            remove: async (key: string) => void agreedDb.delete(key),
          },
  };
});
vi.mock("@/lib/anonymousProjectAdoption", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/anonymousProjectAdoption")>();
  return { ...original, adoptAnonymousProject: io.adoptAnonymousProject };
});
vi.mock("@/lib/photoStorage", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/photoStorage")>();
  return { ...original, materializeProjectPhotos: io.materializeProjectPhotos };
});

// ---- Firestore's connection around a print --------------------------------

/** Every pause, resume and print(), in the order they happened. */
const printNet = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@/lib/firebase/printPause", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/firebase/printPause")>();
  return {
    ...original,
    pauseFirestoreForPrint: () => printNet.calls.push("pause"),
    resumeFirestoreAfterPrint: () => printNet.calls.push("resume"),
  };
});

// ---- what the print reports ------------------------------------------------

/** Every product event the page sent, in order. */
const analytics = vi.hoisted(() => ({ events: [] as Array<[string, Record<string, unknown>]> }));
vi.mock("@/lib/analytics", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/analytics")>();
  return {
    ...original,
    track: (name: string, props: Record<string, unknown>) => analytics.events.push([name, props]),
  };
});

// ---- leaving for Safari ----------------------------------------------------

/** Every link the page tried to open in Safari. */
const safari = vi.hoisted(() => ({ opened: [] as string[] }));
vi.mock("@/lib/printHandoff", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/printHandoff")>();
  return { ...original, openInSafari: (url: string) => safari.opened.push(url) };
});

// ---- Next -----------------------------------------------------------------

const nav = vi.hoisted(() => ({ push: vi.fn(), search: "" }));
/** The latest props PrintConfigPanel was rendered with: its setters are how a test edits. */
const panel = vi.hoisted(() => ({ props: {} as Record<string, (...args: unknown[]) => void> }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.push, back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => "/print",
}));
vi.mock("next/link", async () => {
  const react = await import("react");
  return {
    default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) =>
      react.createElement("a", { href, ...rest }, children),
  };
});

// ---- layout and purchases: too heavy or external for jsdom ----------------

/** Pages the mocked layout reports. Empty disables Print, which the save tests never press. */
const layout = vi.hoisted(() => ({ navItems: [] as unknown[] }));
vi.mock("@/lib/usePrintSheets", () => ({
  usePrintSheets: () => ({
    hasRecipeBackSide: false,
    continueOnBack: false,
    printLayoutReady: true,
    sheets: [],
    navItems: layout.navItems,
    spreads: [],
    previewConfig: {
      cardSize: "letter",
      template: "classic",
      showPhoto: true,
      showSourceUrl: true,
      showDescription: true,
    },
    awaitingFirstLayout: false,
    measurers: null,
  }),
}));
vi.mock("@/lib/useDeckScroller", () => ({
  useDeckScroller: () => ({
    canvasSide: "front",
    setCanvasSide: vi.fn(),
    deckScale: 1,
    deckRef: { current: null },
    slideRefs: { current: [] },
    goToSlide: vi.fn(),
    goToDeckElement: vi.fn(),
  }),
  useDeckMobile: () => false,
}));
vi.mock("@/lib/usePremiumTemplatePurchase", () => ({
  usePremiumTemplatePurchase: () => ({
    revenueCatUserId: null,
    customerInfo: null,
    customerInfoStatus: "idle",
    customerInfoLastVerifiedAtMs: null,
    setCustomerInfo: vi.fn(),
    markCustomerInfoVerified: vi.fn(),
    selectedPremiumTemplate: null,
  }),
}));
vi.mock("@/lib/useCookbookPurchase", () => ({
  useCookbookPurchase: () => ({
    cookbookPrice: null,
    cookbookLocked: false,
    cookbookAccessStatus: "unlocked",
    cookbookPurchaseBusy: false,
    giftCreditPrompt: null, // undefined reads as an open dialog
    purchaseCookbookAndContinue: vi.fn(),
  }),
}));
vi.mock("@/lib/useProPurchase", () => ({
  useProPurchase: () => ({ proBusy: false, purchaseProAndContinue: vi.fn() }),
}));

// ---- components that only paint -------------------------------------------

/** Renders any element-valued props, so a save control passed to the header shows up. */
function passThrough(props: Record<string, unknown>) {
  return createElement(
    "div",
    null,
    ...Object.values(props).filter((value): value is ReactNode => isValidElement(value)),
  );
}
const nullComponent = () => null;

vi.mock("@/components/SiteHeader", () => ({ SiteHeader: passThrough }));
vi.mock("@/components/AccountControl", () => ({
  SAVE_FAILURES: new Set(["offline", "error", "conflict", "adoption"]),
  SAVE_STATUS_LABEL: {
    saving: "Saving…",
    saved: "Saved",
    offline: "Offline, changes pending",
    error: "Couldn’t save",
    conflict: "Newer version found",
    adoption: "Finish saving to your account",
  },
}));
vi.mock("@/components/FeedbackButton", () => ({ FeedbackDialog: nullComponent }));
/** The latest props of the deck and the page's dialogs: a recipe is deleted
    the way a cook deletes one, the deck's delete and then the dialog's confirm. */
const surfaces = vi.hoisted(() => ({
  deck: {} as { onRequestDelete?: (navItem: { kind: string; recipeId: string }) => void },
  dialogs: {} as { onConfirmDeleteRecipe?: () => void; onPrintThisRecipe: () => void; showDonateDialog?: boolean },
}));
vi.mock("@/components/PrintDialogs", () => ({
  PrintDialogs: (props: typeof surfaces.dialogs) => {
    surfaces.dialogs = props;
    return null;
  },
}));
/** The latest props of the two dialogs the cookbook welcome hands between. */
const dialogs = vi.hoisted(() => ({
  add: {} as { open?: boolean; title?: string; onAddUrl?: (url: string) => void },
  welcome: {} as { open?: boolean; onStart?: () => void; hasRecipes?: boolean },
}));
vi.mock("@/components/AddRecipeDialog", () => ({
  AddRecipeDialog: (props: typeof dialogs.add) => {
    dialogs.add = props;
    return null;
  },
}));
vi.mock("@/components/CookbookWelcomeDialog", () => ({
  CookbookWelcomeDialog: (props: typeof dialogs.welcome) => {
    dialogs.welcome = props;
    return null;
  },
}));
vi.mock("@/components/CookbookReadyDialog", () => ({ CookbookReadyDialog: nullComponent }));
vi.mock("@/components/ImagePicker", () => ({
  ImagePicker: nullComponent,
  BookUploadsProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/RecipeLoadingState", () => ({ RecipeLoadingState: nullComponent }));
vi.mock("@/components/ProUpgradeDialog", () => ({ ProUpgradeDialog: nullComponent }));
vi.mock("@/components/print/MobileStructureSheet", () => ({ MobileStructureSheet: nullComponent }));
vi.mock("@/components/print/MobileSheet", () => ({ MobileSheet: nullComponent }));
vi.mock("@/components/print/PrintConfigPanel", () => ({
  PrintConfigPanel: (props: Record<string, (...args: unknown[]) => void>) => {
    panel.props = props;
    return null;
  },
}));
vi.mock("@/components/print/PrintFormatToggle", () => ({ PrintFormatToggle: nullComponent }));
vi.mock("@/components/print/PageRail", () => ({ PageRail: nullComponent }));
vi.mock("@/components/print/PrintDeck", () => ({
  PrintDeck: (props: typeof surfaces.deck) => {
    surfaces.deck = props;
    return null;
  },
  pendingSlotIndexIn: () => -1,
}));

// ---- helpers ---------------------------------------------------------------

function recipeItem(id: string, title: string) {
  return {
    id,
    method: "manual",
    source: "fixture",
    status: "ready",
    title,
    recipe: {
      title,
      ingredients: [{ raw: "2 cups flour" }, { raw: "3 eggs" }],
      instructions: [
        { step: 1, text: "Mix." },
        { step: 2, text: "Cook." },
      ],
    },
  };
}

/** Puts `count` ready recipes in the session queue and print job, as an import would. */
function seedRecipes(count: number) {
  const items = Array.from({ length: count }, (_, i) => recipeItem(`fx-${i + 1}`, `Fixture ${i + 1}`));
  sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify(items));
  sessionStorage.setItem(
    "recipeprinter:print-job:current:v1",
    JSON.stringify({ ids: items.map((item) => item.id) }),
  );
}

// The print page's module graph is loaded once, here, not inside the first
// test: cold, it took most of that test's 5 seconds, and with the whole suite
// running at once it went over, timing that test out and failing every test
// after it in this file (seen 2026-12-10, one full run in two, before and
// after the Studio work alike).
beforeAll(async () => {
  await import("@/app/print/page");
}, 60_000);

async function renderPrintPage() {
  const { default: PrintPage } = await import("@/app/print/page");
  let utils!: ReturnType<typeof render>;
  await act(async () => {
    utils = render(createElement(PrintPage));
  });
  return utils;
}

/** Lets effects, promises and timers run for `ms` of fake time. */
async function settle(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** A change to the book, made the way the cook makes one: through a setting. */
async function editASetting(setting: "setShowSourceUrl" | "setShowPhoto" = "setShowSourceUrl") {
  await act(async () => {
    panel.props[setting]((current: unknown) => !current);
  });
}

/** What the header's save control says. The toast is a role=status too, so it is excluded. */
function saveControlText(): string {
  // The cloud is an icon, so it says where saving stands in its label.
  return Array.from(document.querySelectorAll(".rp-save-cloud, .rp-save-state, [role='status']"))
    .filter((node) => !node.closest(".recipe-toast"))
    .map((node) => (node.getAttribute("aria-label") ?? node.textContent)?.trim())
    .filter(Boolean)
    .join(" | ");
}

function toastText(): string | null {
  return document.querySelector(".recipe-toast span")?.textContent ?? null;
}

function signIn(user: FakeUser = users.alice) {
  act(() => authStore.set({ user, ready: true }));
}

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  agreedDb.clear();
  nav.search = "";
  authStore.set({ user: null, ready: true, redirectError: null });
  io.savePrintProject.mockReset().mockImplementation(async (project: { revision?: number }) => ({
    ...project,
    revision: Number(project.revision ?? 0) + 1,
  }));
  io.adoptAnonymousProject
    .mockReset()
    .mockImplementation(async (_uid: string, project: { revision?: number }) => ({
      ...project,
      revision: 1,
    }));
  io.loadPrintProjectHead.mockReset().mockResolvedValue(null);
  io.loadPrintProject.mockReset().mockResolvedValue(null);
  io.deletePrintProject.mockReset().mockResolvedValue(undefined);
  // Once per page by design; each test here is a fresh page.
  resetPostPrintDialogForTest();
  analytics.events = [];
  io.materializeProjectPhotos
    .mockReset()
    .mockResolvedValue({ photos: {}, uploadedRecipeImages: new Map() });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  cleanup();
  // Unmounting flushes a pending edit, which is async; let it finish before the
  // mocks are torn down, or it logs a spurious failure.
  await vi.advanceTimersByTimeAsync(100);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("what gets kept, and when", () => {
  it("writes nothing for a single recipe, even signed in", async () => {
    seedRecipes(1);
    signIn();
    await renderPrintPage();
    await settle(5000);
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();
    expect(io.savePrintProject).not.toHaveBeenCalled();
  });

  it("writes nothing while signed out, and shows a Save button as the door to sign-in", async () => {
    seedRecipes(2);
    await renderPrintPage();
    await settle(5000);
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();
    expect(io.savePrintProject).not.toHaveBeenCalled();
    expect(document.querySelector("button[aria-label='Sign in to save to Projects']")).not.toBeNull();
  });

  it("keeps a signed-in two-recipe job on its own, exactly once, without a toast", async () => {
    seedRecipes(2);
    signIn();
    await renderPrintPage();
    await settle(5000);

    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
    expect(io.adoptAnonymousProject.mock.calls[0][0]).toBe("alice");
    expect(io.savePrintProject).not.toHaveBeenCalled();
    expect(toastText()).toBeNull();
    expect(saveControlText()).toContain("Saved");
  });

  it("keeps a two-recipe job the moment its cook signs in, level-triggered", async () => {
    seedRecipes(2);
    await renderPrintPage();
    await settle(1000);
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();

    signIn();
    await settle(5000);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
  });

  it("does not write again when nothing changed after the first save", async () => {
    seedRecipes(2);
    signIn();
    await renderPrintPage();
    await settle(10000);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
    expect(io.savePrintProject).not.toHaveBeenCalled();
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Signed in with two recipes, first save landed: the state most editing happens in. */
async function renderKeptProject() {
  seedRecipes(2);
  signIn();
  const utils = await renderPrintPage();
  await settle(5000);
  expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
  return utils;
}

describe("autosaving edits", () => {
  it("writes an edit 1.5s after it settles, against the document it already has", async () => {
    await renderKeptProject();
    await editASetting();
    await settle(1400);
    expect(io.savePrintProject).not.toHaveBeenCalled();

    await settle(200);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    // Revision 1 is what the first save (the adoption) came back with.
    expect(io.savePrintProject.mock.calls[0][0].revision).toBe(1);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
  });

  it("turns a burst of edits into one write", async () => {
    await renderKeptProject();
    await editASetting();
    await settle(1000);
    await editASetting();
    await settle(1000);
    await editASetting();
    await settle(1600);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
  });

  it("does not write an edit that put things back the way they were", async () => {
    await renderKeptProject();
    await editASetting();
    await editASetting();
    await settle(5000);
    expect(io.savePrintProject).not.toHaveBeenCalled();
  });

  it("does not retry a failed autosave on its own, however long it waits", async () => {
    // The retry-storm guard: a failed save never advances the saved baseline, so
    // without it every status change would re-fire the same write forever.
    await renderKeptProject();
    io.savePrintProject.mockRejectedValue(new Error("permission-denied"));
    await editASetting();
    await settle(1600);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    expect(saveControlText()).toContain("Couldn’t save");

    await settle(60000);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
  });

  it("retries when the cook presses the failed button", async () => {
    await renderKeptProject();
    io.savePrintProject.mockRejectedValueOnce(new Error("network"));
    await editASetting();
    await settle(1600);
    expect(saveControlText()).toContain("Couldn’t save");

    await act(async () => {
      (document.querySelector(".rp-save-state--failed") as HTMLButtonElement).click();
    });
    await settle(50);
    expect(io.savePrintProject).toHaveBeenCalledTimes(2);
    expect(saveControlText()).toContain("Saved");
  });

  it("stops autosaving once a conflict is raised, and says so", async () => {
    const { PrintProjectConflictError } = await import("@/lib/printProjects");
    await renderKeptProject();
    io.savePrintProject.mockRejectedValue(new PrintProjectConflictError());
    await editASetting();
    await settle(1600);
    expect(saveControlText()).toContain("Newer version found");

    await editASetting();
    await settle(5000);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
  });

  it("holds a save that arrives mid-write and writes the newest state after it", async () => {
    await renderKeptProject();
    const first = deferred<{ id: string; revision: number }>();
    io.savePrintProject.mockReset();
    io.savePrintProject
      .mockImplementationOnce(() => first.promise)
      .mockImplementation(async (project: { revision?: number }) => ({
        ...project,
        revision: Number(project.revision ?? 0) + 1,
      }));

    await editASetting();
    await settle(1600);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);

    // Two more edits while the first write is still out. Each is a different
    // setting: toggling the same one back would just restore the saved state.
    await editASetting("setShowPhoto");
    await settle(1600);
    await act(async () => {
      panel.props.setTemplate("bistro");
    });
    await settle(1600);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);

    // A real save answers with the document it wrote, id included; without an id
    // the page would rightly treat the next write as a first save.
    const writtenId = io.savePrintProject.mock.calls[0][0].id;
    await act(async () => first.resolve({ id: writtenId, revision: 2 }));
    await settle(50);
    // One more write, not two: newest wins, each snapshot contains the ones before.
    expect(io.savePrintProject).toHaveBeenCalledTimes(2);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
    // ...and it holds the LATEST state (both later edits), not the first one's.
    const settings = io.savePrintProject.mock.calls[1][0].settings;
    expect(settings.showPhoto).toBe(false);
    expect(settings.template).toBe("bistro");
  });
});

describe("leaving and connectivity", () => {
  it("flushes an edit that was still inside the debounce when the page unmounts", async () => {
    const { unmount } = await renderKeptProject();
    await editASetting();
    await settle(500);
    expect(io.savePrintProject).not.toHaveBeenCalled();

    unmount();
    await settle(50);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
  });

  it("does not write on unmount when nothing changed", async () => {
    const { unmount } = await renderKeptProject();
    unmount();
    await settle(50);
    expect(io.savePrintProject).not.toHaveBeenCalled();
  });

  it("flushes on pagehide as well", async () => {
    await renderKeptProject();
    await editASetting();
    await settle(500);
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    await settle(50);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
  });

  it("reports offline for a kept project, and writes again when the connection returns", async () => {
    await renderKeptProject();
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await settle(0);
    expect(saveControlText()).toContain("Offline, changes pending");

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await settle(50);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
  });

  it("says nothing about being offline for a project that was never kept", async () => {
    seedRecipes(1);
    signIn();
    await renderPrintPage();
    await settle(100);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await settle(0);
    expect(saveControlText()).not.toContain("Offline");
  });
});

describe("attaching to a book the account already holds", () => {
  it("waits for the reattach check before its first write", async () => {
    // Saving into that gap sends the write down the adoption path, which replaces
    // the document rather than writing against its revision.
    const head = deferred<null>();
    io.loadPrintProjectHead.mockReturnValue(head.promise);
    seedRecipes(2);
    signIn();
    await renderPrintPage();
    await settle(5000);
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();

    await act(async () => head.resolve(null));
    await settle(50);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
  });

  it("reattaches to a saved book instead of adopting over it, and writes edits against its revision", async () => {
    io.loadPrintProjectHead.mockResolvedValue({ id: "proj-existing", revision: 4 });
    seedRecipes(2);
    signIn();
    await renderPrintPage();
    await settle(5000);
    // Opening it is not an edit: nothing is written, and it is never adopted over.
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();
    expect(io.savePrintProject).not.toHaveBeenCalled();
    expect(saveControlText()).toContain("Saved");

    await editASetting();
    await settle(1600);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    expect(io.savePrintProject.mock.calls[0][0].id).toBe("proj-existing");
    expect(io.savePrintProject.mock.calls[0][0].revision).toBe(4);
  });
});

describe("reloading with edits the account never got", () => {
  // A save failed (offline, or a book too big for one document), then the page
  // reloaded. Reattaching used to mark the copy as in step with the account and
  // say "Saved", so nothing wrote the edits, and reopening the book from
  // Projects after closing the tab opened the account's older copy over them.
  it("writes the device's edits against the version they came from", async () => {
    for (const accountRevision of [4, 6]) {
      cleanup();
      sessionStorage.clear();
      io.savePrintProject.mockClear();
      seedRecipes(2);
      sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ projectId: "proj-existing", sections: [] }));
      sessionStorage.setItem(
        "recipeprinter:working-base:v1",
        JSON.stringify({ projectId: "proj-existing", revision: 4, unsaved: true }),
      );
      io.loadPrintProjectHead.mockResolvedValue({ id: "proj-existing", revision: accountRevision });
      signIn();
      await renderPrintPage();
      await settle(5000);
      // Against revision 4 either way: if the account moved on to 6, that is a
      // conflict the cook answers, not an overwrite.
      expect(io.savePrintProject, `account at ${accountRevision}`).toHaveBeenCalledTimes(1);
      expect(io.savePrintProject.mock.calls[0][0]).toMatchObject({ id: "proj-existing", revision: 4 });
      expect(io.adoptAnonymousProject).not.toHaveBeenCalled();
    }
  });
});

describe("signing in to keep something", () => {
  it("writes exactly once when a Save press and the automatic keep both apply", async () => {
    seedRecipes(2);
    await renderPrintPage();
    await settle(500);
    await act(async () => {
      (document.querySelector("button[aria-label='Sign in to save to Projects']") as HTMLButtonElement).click();
    });
    await settle(50);
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();

    signIn();
    await settle(5000);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
  });

  it("still writes once after the page is destroyed by a sign-in redirect", async () => {
    // On a phone signing in leaves the document; refs and state do not survive.
    seedRecipes(2);
    const first = await renderPrintPage();
    await settle(500);
    await act(async () => {
      (document.querySelector("button[aria-label='Sign in to save to Projects']") as HTMLButtonElement).click();
    });
    first.unmount();

    signIn();
    await renderPrintPage();
    await settle(5000);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
  });
});

describe("a different account", () => {
  it("never writes the first account's project into the second", async () => {
    // Save identity lives in refs so a queued save can read it before React
    // commits, and nothing used to reset them when the account changed: the
    // next save wrote the first account's id and revision into the second
    // account's library. The way to reach a save from here is to promise one
    // while signed out, then sign in as somebody else.
    await renderKeptProject();
    act(() => authStore.set({ user: null }));
    await settle(50);
    await act(async () => {
      (document.querySelector("button[aria-label='Sign in to save to Projects']") as HTMLButtonElement).click();
    });
    await settle(50);
    const adoptsBefore = io.adoptAnonymousProject.mock.calls.length;

    act(() => authStore.set({ user: users.bob }));
    await settle(5000);

    // It goes to bob as a FIRST save (adoption), not as a write against alice's document.
    expect(io.savePrintProject).not.toHaveBeenCalled();
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(adoptsBefore + 1);
    const [uid, project] = io.adoptAnonymousProject.mock.calls[adoptsBefore];
    expect(uid).toBe("bob");
    expect(project.ownerUid).toBe("bob");
    expect(project.revision ?? 0).toBe(0);
  });

  it("writes nothing when one account switches straight to another, until the cook acts", async () => {
    // Pinned as it is today, and worth a decision: the automatic keep fires once
    // per project id, and the first account already spent it, so the second
    // account's job is not kept on its own and does not autosave either.
    await renderKeptProject();
    const before = io.adoptAnonymousProject.mock.calls.length;

    act(() => authStore.set({ user: users.bob }));
    await settle(5000);
    await editASetting();
    await settle(5000);

    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(before);
    expect(io.savePrintProject).not.toHaveBeenCalled();
  });

  it("clears the previous account's Saved status", async () => {
    await renderKeptProject();
    expect(saveControlText()).toContain("Saved");
    act(() => authStore.set({ user: null }));
    await settle(50);
    expect(saveControlText()).not.toContain("Saved");
  });
});

/* Safari will not open the print dialog while any request is loading, and a
   signed-in page has Firestore's stream open for up to a minute. These pin the
   wiring that closes it in time and reopens it after (see lib/firebase/db.ts
   and e2e/quiet-print.spec.ts). */
describe("Firestore's connection around a print", () => {
  afterEach(() => {
    layout.navItems = [];
  });
  beforeEach(() => {
    layout.navItems = [{ id: "fx-1", label: "Fixture 1" }];
    printNet.calls = [];
    analytics.events = [];
    // jsdom has no window.focus; afterprint calls it.
    vi.spyOn(window, "focus").mockImplementation(() => undefined);
    vi.spyOn(window, "print").mockImplementation(() => {
      printNet.calls.push("print");
    });
    // Past the one-time "Have more recipes to print?", which has its own test.
    markPostPrintDialogShownOnDevice();
  });

  /** jsdom's `fireEvent.pointerDown` drops `button`, which `pressPrint` checks. */
  const press = (button: HTMLElement) =>
    act(() => {
      fireEvent(button, new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    });

  const printButton = () => {
    const button = Array.from(document.querySelectorAll("button")).find((b) =>
      /^(Buy & )?Print$/.test(b.textContent?.trim() ?? ""),
    );
    if (!button) throw new Error("no Print button");
    return button;
  };

  it("a press closes it before the click, so print() can stay inside the click", async () => {
    seedRecipes(1);
    await renderPrintPage();
    await settle(100);

    press(printButton());
    expect(printNet.calls).toEqual(["pause"]);
  });

  it("a keyboard press, with no pointerdown, still closes it before print()", async () => {
    seedRecipes(1);
    await renderPrintPage();
    await settle(100);

    act(() => {
      fireEvent.click(printButton());
    });
    expect(printNet.calls.slice(-2)).toEqual(["pause", "print"]);
  });

  it("beforeprint and afterprint reopen it", async () => {
    seedRecipes(1);
    await renderPrintPage();
    await settle(100);

    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(printNet.calls).toEqual(["resume"]);
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(printNet.calls).toEqual(["resume", "resume"]);
  });

  // The Output store (app/print/state/output.ts) took over the print's
  // mechanics from the page; what follows a print stays the page's.
  it("names the PDF after its recipe, gives the tab its name back, and asks nothing after", async () => {
    seedRecipes(1);
    await renderPrintPage();
    await settle(100);
    const pageTitle = document.title;

    act(() => {
      fireEvent.click(printButton());
    });
    expect(document.title).toBe("Fixture 1");
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(document.title).toBe(pageTitle);
    await settle(1000);
    expect(surfaces.dialogs.showDonateDialog).toBe(false);

    // A print the page didn't start (the cook's own Ctrl+P) is left alone.
    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(document.title).toBe(pageTitle);
  });

  it("the first press asks about more recipes, and Print this recipe prints inside its own click", async () => {
    localStorage.clear();
    resetPostPrintDialogForTest();
    resetPaywallSeenForTest();
    seedRecipes(1);
    await renderPrintPage();
    await settle(100);

    press(printButton());
    act(() => {
      fireEvent.click(printButton());
    });
    expect(printNet.calls).not.toContain("print");
    expect(surfaces.dialogs.showDonateDialog).toBe(true);
    // The press's spinner doesn't outlive the press that printed nothing.
    expect(printButton().querySelector("svg.spin")).toBeNull();

    // Synchronously, as the dialog's button calls it: print() inside that click.
    act(() => {
      surfaces.dialogs.onPrintThisRecipe();
    });
    expect(printNet.calls.slice(-2)).toEqual(["pause", "print"]);
    expect(surfaces.dialogs.showDonateDialog).toBe(false);

    // Asked once: the next press prints.
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    printNet.calls = [];
    act(() => {
      fireEvent.click(printButton());
    });
    expect(printNet.calls.slice(-2)).toEqual(["pause", "print"]);
    expect(surfaces.dialogs.showDonateDialog).toBe(false);
  });

  // A cook who closed a paywall and pressed Print met one more upsell in front
  // of the print dialog (Amelia, 2026-12-23).
  it("after a paywall, the first press prints inside its own click and asks nothing", async () => {
    localStorage.clear();
    resetPostPrintDialogForTest();
    resetPaywallSeenForTest();
    seedRecipes(1);
    await renderPrintPage();
    await settle(100);

    act(() => {
      window.dispatchEvent(new Event(SALE_CLAIM_PRO_EVENT));
    });
    act(() => {
      fireEvent.click(printButton());
    });
    expect(printNet.calls.slice(-2)).toEqual(["pause", "print"]);
    expect(surfaces.dialogs.showDonateDialog).toBe(false);
    resetPaywallSeenForTest();
  });

  /** The spinner on the Print button, or null once it has stopped. */
  const printSpinner = () => printButton().querySelector("svg.spin");

  it("a print() that throws (an app's broken stand-in) stops the spinner and says why", async () => {
    // The Google app's in-app browser replaces window.print with a hand-off to
    // the app that throws: `window.webkit.messageHandlers.print` is missing.
    // The throw used to skip everything after print(), so the button spun for
    // good, Firestore stayed paused, and nothing was ever reported.
    for (const viaPointer of [true, false]) {
      seedRecipes(1);
      analytics.events = [];
      vi.spyOn(window, "print").mockImplementation(() => {
        throw new TypeError(
          "undefined is not an object (evaluating 'window.webkit.messageHandlers.print.postMessage')",
        );
      });
      await renderPrintPage();
      await settle(100);
      printNet.calls = [];

      if (viaPointer) press(printButton());
      act(() => {
        fireEvent.click(printButton());
      });
      await settle(50);

      expect(printSpinner(), `spinner, viaPointer=${viaPointer}`).toBeNull();
      expect(printNet.calls.at(-1), `connection, viaPointer=${viaPointer}`).toBe("resume");
      const attempt = analytics.events.find(([name]) => name === "print_attempt");
      expect(attempt?.[1].endedBy, `report, viaPointer=${viaPointer}`).toBe("threw");
      expect(attempt?.[1].error, `report, viaPointer=${viaPointer}`).toMatch(/messageHandlers\.print/);
      cleanup();
    }
  });

  it("an iPhone app whose print() throws hands the same cards to Safari to print", async () => {
    // The Google app on iOS: print() throws and nothing inside the app reaches
    // a print sheet, but Safari, opened with x-safari-https://, prints (tested
    // on a real iPhone 2026-10-08). The deck has to go with it.
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 26_6_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/441.5.989047059 Mobile/15E148 Safari/604.1",
    );
    vi.spyOn(window, "print").mockImplementation(() => {
      throw new TypeError("undefined is not an object (evaluating 'window.webkit.messageHandlers.print.postMessage')");
    });
    safari.opened = [];
    seedRecipes(1);
    localStorage.setItem("recipeprinter:print-settings:v1", JSON.stringify({ showPhoto: false }));
    await renderPrintPage();
    await settle(100);

    act(() => {
      fireEvent.click(printButton());
    });
    expect(safari.opened).toHaveLength(1);
    const link = new URL(safari.opened[0].replace(/^x-safari-https:/, "https:"));
    expect(link.pathname).toBe("/print");
    expect(link.searchParams.get("print")).toBe("1");
    cleanup();

    // Safari: a new tab with nothing in it, opened on that link.
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState(null, "", `${link.pathname}${link.search}${link.hash}`);
    const { seedPrintHandoff } = await import("@/lib/printHandoff");
    expect(seedPrintHandoff()).toBe(true);
    const queue = JSON.parse(sessionStorage.getItem("recipeprinter:queue:v1") ?? "[]");
    expect(queue.map((item: { title: string }) => item.title)).toEqual(["Fixture 1"]);
    expect(JSON.parse(sessionStorage.getItem("recipeprinter:print-job:current:v1") ?? "{}").ids).toEqual(["fx-1"]);
    expect(JSON.parse(localStorage.getItem("recipeprinter:print-settings:v1") ?? "{}").showPhoto).toBe(false);
    // And the recipes are out of the address bar once read.
    expect(window.location.hash).toBe("");
    window.history.replaceState(null, "", "/");
  });

  it("leaving the page reopens it", async () => {
    seedRecipes(1);
    const { unmount } = await renderPrintPage();
    await settle(100);
    printNet.calls = [];

    unmount();
    expect(printNet.calls).toContain("resume");
  });
});

describe("adding recipes", () => {
  function seedMeta(meta: Record<string, unknown>) {
    sessionStorage.setItem(
      "recipeprinter:project-meta:v1",
      JSON.stringify({ projectId: "fx-project", sections: [], ...meta }),
    );
  }

  it("welcomes every new cookbook, however it was started", async () => {
    // The homepage's Cookbook tab used to stamp `cookbookIntroduced` and skip
    // the welcome, so a book begun there opened without it. Every entry point
    // gets it now; the stamp is still read here because older stored meta can
    // carry it.
    const starts: Array<[string, Record<string, unknown>, unknown]> = [
      ["library's New cookbook", {}, null],
      ["homepage Cookbook tab", { cookbookIntroduced: true }, { kind: "empty" }],
      ["a Start a cookbook button elsewhere", {}, { kind: "empty" }],
    ];
    for (const [via, extra, pending] of starts) {
      cleanup();
      sessionStorage.clear();
      dialogs.welcome = {};
      if (pending) sessionStorage.setItem("recipeprinter:pending-import:v1", JSON.stringify(pending));
      seedMeta({ cookbookIntent: true, cookbookBornFresh: true, ...extra });
      await renderPrintPage();
      await settle(3000);
      expect(dialogs.welcome.open, via).toBe(true);
    }
  });

  it("keeps every recipe picked from an app on the homepage's Cookbook tab", async () => {
    const picked = [1, 2, 3].map((n) => ({ ...recipeItem(`pk-${n}`, `Picked ${n}`), method: "paprika" }));
    sessionStorage.setItem("recipeprinter:pending-import:v1", JSON.stringify({ kind: "ready", recipes: picked }));
    seedMeta({ cookbookIntent: true, cookbookBornFresh: true });
    await renderPrintPage();
    await settle(3000);
    const queued = JSON.parse(sessionStorage.getItem("recipeprinter:queue:v1") ?? "[]") as { id: string }[];
    expect(queued.map((item) => item.id)).toEqual(["pk-1", "pk-2", "pk-3"]);
  });

  it("says a re-added recipe is already there in a toast, in cards and in a cookbook", async () => {
    const url = "https://example.com/bourbon-chicken";
    for (const cookbookMode of [false, true]) {
      cleanup();
      sessionStorage.clear();
      const item = { ...recipeItem("fx-bourbon", "Bourbon Chicken"), method: "url", originalUrl: url, source: url };
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item, recipeItem("fx-2", "Fixture 2")]));
      sessionStorage.setItem(
        "recipeprinter:print-job:current:v1",
        JSON.stringify({ ids: ["fx-bourbon", "fx-2"] }),
      );
      seedMeta({ cookbookMode });
      await renderPrintPage();
      await settle(100);
      await act(async () => {
        dialogs.add.onAddUrl!(url);
      });
      await settle(0);
      expect(toastText() ?? "", cookbookMode ? "cookbook" : "cards").toContain("Bourbon Chicken");
    }
  });
});

/* Characterization (2026-12-06): what these paths do today, pinned before the
   identity and workflow work after the season (docs/engineering-roadmap.md,
   A-1 and A-2) touches them. Each one is a path where getting it wrong writes
   over a saved book. */

/** A saved book as the account returns it. */
function savedProject(id: string, revision: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    revision,
    ownerUid: "alice",
    kind: "printProject",
    createdAt: 1,
    updatedAt: 2,
    sections: [{ id: "s1", title: "", items: [recipeItem("sv-1", "Saved 1"), recipeItem("sv-2", "Saved 2")] }],
    settings: { cardSize: "letter", template: "classic", doubleSided: false, showPhoto: true, showSourceUrl: true, showCutLines: false },
    ...extra,
  };
}

describe("opening a saved project from its link", () => {
  it("opens it without writing, then saves edits against its revision", async () => {
    nav.search = "project=proj-linked";
    io.loadPrintProject.mockResolvedValue(savedProject("proj-linked", 6));
    signIn();
    await renderPrintPage();
    await settle(5000);
    expect(io.loadPrintProject).toHaveBeenCalledWith("alice", "proj-linked");
    expect(io.savePrintProject).not.toHaveBeenCalled();
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();
    const queued = JSON.parse(sessionStorage.getItem("recipeprinter:queue:v1") ?? "[]") as { id: string }[];
    expect(queued.map((item) => item.id)).toEqual(["sv-1", "sv-2"]);

    await editASetting();
    await settle(1600);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    expect(io.savePrintProject.mock.calls[0][0]).toMatchObject({ id: "proj-linked", revision: 6 });
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();
  });

  it("never writes to the linked book when the read fails, however long it waits", async () => {
    // A failed read is not proof the account lacks the book: falling back to
    // anything this device holds would arm an adoption over the saved one.
    // Today the tab's own earlier working copy is still kept, under its own
    // id and refusing to overwrite (roadmap, A-1 note); the linked book is
    // never touched.
    nav.search = "project=proj-linked";
    io.loadPrintProject.mockRejectedValue(new Error("unavailable"));
    seedRecipes(2);
    signIn();
    await renderPrintPage();
    await settle(10000);
    expect(io.savePrintProject).not.toHaveBeenCalled();
    for (const [, project, options] of io.adoptAnonymousProject.mock.calls) {
      expect(project.id).not.toBe("proj-linked");
      expect(options).toMatchObject({ overwriteExisting: false });
    }
  });
});

describe("opening another book while a save is still in flight", () => {
  /** Book B: a different book with different recipes. */
  const bookB = () =>
    savedProject("proj-b", 3, {
      sections: [{ id: "s1", title: "", items: [recipeItem("b-1", "Book B 1"), recipeItem("b-2", "Book B 2")] }],
    });

  /** Every write's target id and the recipe ids it carried. */
  function writes() {
    return io.savePrintProject.mock.calls.map(([project]) => ({
      id: project.id as string,
      recipes: (project.sections as { items: { id: string }[] }[]).flatMap((section) => section.items.map((item) => item.id)),
    }));
  }

  it("a save that lands after another book opened never writes that book's recipes into the first", async () => {
    // Book A is open and an edit's save is slow (photo uploads, a poor
    // connection). The cook opens book B from the account menu: a client-side
    // navigation, so the page doesn't remount. A's save then lands after B is
    // on screen. Nothing about that late answer may point the page back at A
    // while it holds B's recipes, or the next autosave writes B over A.
    nav.search = "project=proj-a";
    io.loadPrintProject.mockImplementation(async (_uid: string, id: string) =>
      id === "proj-b" ? bookB() : savedProject("proj-a", 6),
    );
    signIn();
    const utils = await renderPrintPage();
    await settle(5000);

    let landA!: () => void;
    io.savePrintProject.mockImplementationOnce(
      (project: { revision?: number }) =>
        new Promise((resolve) => {
          landA = () => resolve({ ...project, revision: Number(project.revision ?? 0) + 1 });
        }),
    );
    await editASetting();
    await settle(1600);
    expect(writes()).toEqual([{ id: "proj-a", recipes: ["sv-1", "sv-2"] }]);

    const { default: PrintPage } = await import("@/app/print/page");
    nav.search = "project=proj-b";
    await act(async () => {
      utils.rerender(createElement(PrintPage));
    });
    await settle(3000);
    const queued = JSON.parse(sessionStorage.getItem("recipeprinter:queue:v1") ?? "[]") as { id: string }[];
    expect(queued.map((item) => item.id)).toEqual(["b-1", "b-2"]);

    await act(async () => landA());
    await settle(3000);
    await editASetting();
    await settle(3000);

    for (const write of writes()) {
      const isBookB = write.recipes.some((id) => id.startsWith("b-"));
      expect(write.id).toBe(isBookB ? "proj-b" : "proj-a");
    }
    // B's edit reached B, against B's own revision.
    const toB = io.savePrintProject.mock.calls.filter(([project]) => project.id === "proj-b");
    expect(toB.length).toBeGreaterThan(0);
    expect(toB[0][0].revision).toBe(3);
  });
});

describe("a new cookbook's first save", () => {
  it("keeps an empty cookbook as soon as it's made, once, without the card job's toast", async () => {
    sessionStorage.setItem(
      "recipeprinter:project-meta:v1",
      JSON.stringify({ projectId: "fx-book", sections: [], cookbookMode: true, cookbookWelcomeCompleted: true }),
    );
    signIn();
    await renderPrintPage();
    await settle(5000);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
    const [uid, project] = io.adoptAnonymousProject.mock.calls[0];
    expect(uid).toBe("alice");
    expect(project).toMatchObject({ id: "fx-book", kind: "cookbook" });
    expect(toastText()).toBeNull();

    await settle(10000);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
    expect(io.savePrintProject).not.toHaveBeenCalled();
  });
});

/* A save refused because another tab or device saved first ("Newer version
 * found") combines the two on its own when they changed different things.
 * Until 2026-12-23 that waited for the cook to press the status, and nobody
 * did (5 people in 14 days, 0 answers), so their edits stayed on one device.
 * lib/book/conflictMerge.ts has the rule for what combines. */
describe("a save refused because another tab saved first", () => {
  const settings = { cardSize: "letter", template: "classic", doubleSided: false, showPhoto: true, showSourceUrl: true, showDescription: true, showCutLines: false };
  const theirs = (extra: Record<string, unknown> = {}) =>
    savedProject("proj-linked", 7, {
      settings,
      sections: [{ id: "s1", title: "", items: [recipeItem("sv-1", "Saved 1"), recipeItem("sv-2", "Saved 2"), recipeItem("sv-3", "Theirs")] }],
      ...extra,
    });
  const queuedIds = () => (JSON.parse(sessionStorage.getItem("recipeprinter:queue:v1") ?? "[]") as { id: string }[]).map((item) => item.id);
  const recipeIds = (project: { sections: { items: { id: string }[] }[] }) => project.sections.flatMap((section) => section.items.map((item) => item.id));
  const answers = () => analytics.events.filter(([name]) => name === "project_conflict_resolved").map(([, props]) => props);

  /** The book open at revision 6; the account then moves to `newer`, and this
      tab's next save is refused. */
  async function refusedBy(newer: ReturnType<typeof savedProject>) {
    const { PrintProjectConflictError } = await import("@/lib/printProjects");
    nav.search = "project=proj-linked";
    io.loadPrintProject.mockResolvedValue(savedProject("proj-linked", 6, { settings }));
    signIn();
    await renderPrintPage();
    await settle(5000);
    io.loadPrintProject.mockResolvedValue(newer);
    io.savePrintProject.mockRejectedValueOnce(new PrintProjectConflictError());
    await editASetting();
    await settle(1550);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
  }

  let confirm: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  });
  afterEach(() => {
    document.querySelectorAll("[data-test-field]").forEach((node) => node.remove());
  });

  it("keeps both sides without being asked, and carries on saving", async () => {
    await refusedBy(theirs());
    await settle(3000);
    expect(io.savePrintProject).toHaveBeenCalledTimes(2);
    const written = io.savePrintProject.mock.calls[1][0];
    expect(written).toMatchObject({ id: "proj-linked", revision: 7, settings: { showSourceUrl: false } });
    expect(recipeIds(written)).toEqual(["sv-1", "sv-2", "sv-3"]);
    expect(queuedIds()).toEqual(["sv-1", "sv-2", "sv-3"]);
    expect(panel.props.showSourceUrl).toBe(false);
    expect(saveControlText()).toContain("Saved");
    expect(confirm).not.toHaveBeenCalled();
    expect(answers()).toMatchObject([{ answer: "combined", auto: true }]);

    // Nothing more to write until the cook changes something, then it lands on
    // the combined version.
    await settle(10000);
    expect(io.savePrintProject).toHaveBeenCalledTimes(2);
    await editASetting("setShowPhoto");
    await settle(1600);
    expect(io.savePrintProject).toHaveBeenCalledTimes(3);
    expect(io.savePrintProject.mock.calls[2][0].revision).toBe(8);
    expect(recipeIds(io.savePrintProject.mock.calls[2][0])).toEqual(["sv-1", "sv-2", "sv-3"]);
  });

  it("waits while a field is being typed in", async () => {
    const field = document.createElement("input");
    field.dataset.testField = "";
    document.body.append(field);
    await refusedBy(theirs());
    field.focus();
    await settle(20000);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    expect(queuedIds()).toEqual(["sv-1", "sv-2"]);
    await act(async () => field.blur());
    await settle(3000);
    expect(io.savePrintProject).toHaveBeenCalledTimes(2);
    expect(queuedIds()).toEqual(["sv-1", "sv-2", "sv-3"]);
  });

  it("keeps an edit made while the two are being combined", async () => {
    await refusedBy(theirs());
    const write = deferred<Record<string, unknown>>();
    io.savePrintProject.mockImplementationOnce(() => write.promise);
    await settle(1000);
    expect(io.savePrintProject).toHaveBeenCalledTimes(2);
    await editASetting("setShowPhoto");
    const combined = io.savePrintProject.mock.calls[1][0];
    io.loadPrintProject.mockResolvedValue({ ...combined, revision: 8 });
    await act(async () => write.resolve({ ...combined, revision: 8 }));
    await settle(5000);
    const last = io.savePrintProject.mock.calls.at(-1)![0];
    expect(last).toMatchObject({ revision: 8, settings: { showSourceUrl: false, showPhoto: false } });
    expect(recipeIds(last)).toEqual(["sv-1", "sv-2", "sv-3"]);
    expect(panel.props.showPhoto).toBe(false);
    expect(saveControlText()).toContain("Saved");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("writes nothing and leaves the choice to the cook when both changed the same thing", async () => {
    await refusedBy(theirs({ sections: [{ id: "s1", title: "", items: [recipeItem("sv-1", "Saved 1"), recipeItem("sv-2", "Saved 2")] }], title: "x", settings: { ...settings, showSourceUrl: "theirs" } }));
    await settle(60000);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    expect(saveControlText()).toContain("Newer version found");
    // Asked only when they press it, never by a dialog out of nowhere.
    expect(confirm).not.toHaveBeenCalled();
    await act(async () => {
      (document.querySelector(".rp-save-state--failed") as HTMLButtonElement).click();
    });
    await settle(50);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("tries again after a dropped connection, but not forever", async () => {
    await refusedBy(theirs());
    io.loadPrintProject.mockRejectedValue(new Error("unavailable"));
    io.loadPrintProject.mockClear();
    // In steps: a try's re-render only lands when a step ends.
    for (let step = 0; step < 60; step += 1) await settle(2000);
    const tries = io.loadPrintProject.mock.calls.length;
    expect(tries).toBeGreaterThan(1);
    expect(tries).toBeLessThanOrEqual(4);
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    expect(saveControlText()).toContain("Newer version found");
    expect(confirm).not.toHaveBeenCalled();
  });

  // Phones throw background tabs away, so a conflict is often met, or still
  // waiting, on a page that has just loaded and remembers nothing. Production
  // 2026-12-23: an iPhone cook's stayed unsettled for hours.
  describe("after a reload", () => {
    const typing = () => {
      const field = document.createElement("input");
      field.dataset.testField = "";
      document.body.append(field);
      field.focus();
      return field;
    };
    /** The tab comes back, by the book's link or on plain /print. */
    async function reload(search: string, newer: ReturnType<typeof savedProject>) {
      cleanup();
      document.querySelectorAll("[data-test-field]").forEach((node) => node.remove());
      const { PrintProjectConflictError } = await import("@/lib/printProjects");
      nav.search = search;
      io.loadPrintProject.mockResolvedValue(newer);
      io.loadPrintProjectHead.mockResolvedValue({ id: "proj-linked", revision: newer.revision });
      io.savePrintProject.mockReset().mockImplementation(async (project: { revision: number }) => ({ ...project, revision: project.revision + 1 }));
      io.savePrintProject.mockRejectedValueOnce(new PrintProjectConflictError());
      await renderPrintPage();
      await settle(2000);
      for (let step = 0; step < 5; step += 1) await settle(1000);
    }
    const expectBothSides = () => {
      expect(io.savePrintProject).toHaveBeenCalledTimes(2);
      const written = io.savePrintProject.mock.calls[1][0];
      expect(written).toMatchObject({ id: "proj-linked", revision: 7, settings: { showSourceUrl: false } });
      expect(recipeIds(written)).toEqual(["sv-1", "sv-2", "sv-3"]);
      expect(queuedIds()).toEqual(["sv-1", "sv-2", "sv-3"]);
      expect(saveControlText()).toContain("Saved");
      expect(confirm).not.toHaveBeenCalled();
      // One change here, one there: a side that merely reads back differently
      // after the reload would count as more.
      expect(answers()).toMatchObject([{ answer: "combined", fromHere: 1, afterReload: true }]);
    };

    it.each(["project=proj-linked", ""])("still keeps both sides of a refused save (opened with '%s')", async (search) => {
      await refusedBy(theirs());
      typing(); // so this page never gets to combine them
      await settle(2000);
      expect(io.savePrintProject).toHaveBeenCalledTimes(1);
      await reload(search, theirs());
      expectBothSides();
    });

    it("keeps both sides of an edit the page was closed on before it was ever sent", async () => {
      nav.search = "project=proj-linked";
      io.loadPrintProject.mockResolvedValue(savedProject("proj-linked", 6, { settings }));
      signIn();
      await renderPrintPage();
      await settle(5000);
      await editASetting();
      await settle(300);
      io.savePrintProject.mockRejectedValue(new Error("unavailable")); // the closing tab's save doesn't land
      cleanup();
      await settle(0);
      await reload("", theirs());
      expectBothSides();
    });

    it("asks, writing nothing, when the device didn't keep the agreed version", async () => {
      await refusedBy(theirs());
      typing();
      await settle(2000);
      agreedDb.clear();
      await reload("project=proj-linked", theirs());
      expect(io.savePrintProject).toHaveBeenCalledTimes(1);
      expect(saveControlText()).toContain("Newer version found");
      expect(confirm).not.toHaveBeenCalled();
    });

    it("never compares against an account's version kept for someone else", async () => {
      await refusedBy(theirs());
      typing();
      await settle(2000);
      agreedDb.forEach((value, key) => agreedDb.set(key, { ...(value as object), uid: "bob" }));
      await reload("project=proj-linked", theirs());
      expect(io.savePrintProject).toHaveBeenCalledTimes(1);
      expect(saveControlText()).toContain("Newer version found");
    });
  });
});

describe("answering a save conflict", () => {
  async function raiseConflict() {
    const { PrintProjectConflictError } = await import("@/lib/printProjects");
    await renderKeptProject();
    io.savePrintProject.mockRejectedValueOnce(new PrintProjectConflictError());
    await editASetting();
    await settle(1600);
    expect(saveControlText()).toContain("Newer version found");
  }

  it("overwrites against the account's current revision when the cook keeps their edits", async () => {
    await raiseConflict();
    io.loadPrintProjectHead.mockResolvedValue({ id: "fx-project", revision: 9 });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    await act(async () => {
      (document.querySelector(".rp-save-state--failed") as HTMLButtonElement).click();
    });
    await settle(50);
    expect(io.savePrintProject).toHaveBeenCalledTimes(2);
    expect(io.savePrintProject.mock.calls[1][0].revision).toBe(9);
    expect(saveControlText()).toContain("Saved");
  });

  it("opens the newer version instead, writing nothing, when the cook chooses it", async () => {
    await raiseConflict();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const assign = vi.fn();
    const location = window.location;
    Object.defineProperty(window, "location", { configurable: true, value: { ...location, assign } });
    try {
      await act(async () => {
        (document.querySelector(".rp-save-state--failed") as HTMLButtonElement).click();
      });
      await settle(50);
      expect(assign).toHaveBeenCalledTimes(1);
      expect(String(assign.mock.calls[0][0])).toMatch(/^\/print\?project=/);
      expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: location });
    }
  });
});

/* The book-identity model (lib/book/identity.ts) runs in shadow beside the
 * page's own fields until the A-1 switch. These are the two ways a working
 * copy's identity changes that no other test here reaches; each must do what
 * it did before and raise no anomaly, so a quiet production report means
 * something before saves are switched to read the model. */
describe("identity changes the shadow model must agree with", () => {
  const anomalies = () => analytics.events.filter(([name]) => name === "book_identity_anomaly");

  it("an emptied card job deletes its account copy and is a draft again", async () => {
    seedRecipes(2);
    signIn();
    await renderPrintPage();
    await settle(5000);
    expect(io.adoptAnonymousProject).toHaveBeenCalledTimes(1);
    const keptAs = io.adoptAnonymousProject.mock.calls[0][1].id as string;

    for (const recipeId of ["fx-1", "fx-2"]) {
      await act(async () => surfaces.deck.onRequestDelete!({ kind: "recipe", recipeId }));
      await act(async () => surfaces.dialogs.onConfirmDeleteRecipe!());
    }
    await settle(3000);
    expect(io.deletePrintProject).toHaveBeenCalledTimes(1);
    expect(io.deletePrintProject.mock.calls[0].slice(0, 2)).toEqual(["alice", keptAs]);
    expect(anomalies()).toEqual([]);
  });

  it("a link to a book this device has newer edits of opens them, and saves them to that book", async () => {
    nav.search = "project=proj-linked";
    io.loadPrintProject.mockResolvedValue(savedProject("proj-linked", 6));
    // The tab closed before its last edits reached the account: the device
    // holds the same book, based on revision 6, with different recipes.
    seedRecipes(2);
    sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ projectId: "proj-linked", sections: [] }));
    sessionStorage.setItem(
      "recipeprinter:working-base:v1",
      JSON.stringify({ projectId: "proj-linked", revision: 6, unsaved: true }),
    );
    signIn();
    await renderPrintPage();
    await settle(5000);

    expect(analytics.events.some(([name]) => name === "unsaved_edits_recovered")).toBe(true);
    const queued = JSON.parse(sessionStorage.getItem("recipeprinter:queue:v1") ?? "[]") as { id: string }[];
    expect(queued.map((item) => item.id)).toEqual(["fx-1", "fx-2"]);
    expect(io.adoptAnonymousProject).not.toHaveBeenCalled();
    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    expect(io.savePrintProject.mock.calls[0][0]).toMatchObject({ id: "proj-linked", revision: 6 });
    expect(anomalies()).toEqual([]);
  });

  it("opening another saved book from the account menu switches to it, and saves go there", async () => {
    // A client-side navigation: the page doesn't remount, so the working copy
    // goes from one attached document straight to another.
    nav.search = "project=proj-a";
    io.loadPrintProject.mockImplementation(async (_uid: string, id: string) => savedProject(id, id === "proj-b" ? 3 : 6));
    signIn();
    const utils = await renderPrintPage();
    await settle(5000);

    const { default: PrintPage } = await import("@/app/print/page");
    nav.search = "project=proj-b";
    await act(async () => {
      utils.rerender(createElement(PrintPage));
    });
    await settle(3000);
    await editASetting();
    await settle(3000);

    expect(io.savePrintProject).toHaveBeenCalledTimes(1);
    expect(io.savePrintProject.mock.calls[0][0]).toMatchObject({ id: "proj-b", revision: 3 });
    expect(anomalies()).toEqual([]);
  });
});
