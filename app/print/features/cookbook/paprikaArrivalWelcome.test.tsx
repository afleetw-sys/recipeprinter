// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MutableRefObject } from "react";
import { usePageDialogsState } from "@/app/print/state/uiState";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/adTags", () => ({ reportCookbookCreated: vi.fn() }));
// The last step's importer pulls in the import backend; it only has to say
// what it was opened on.
vi.mock("@/components/ImportPanel", () => ({
  ImportPanel: ({ initialMode, primarySource }: { initialMode: string; primarySource?: string }) => (
    <p data-testid="importer">{`${initialMode}:${primarySource ?? "every tab"}`}</p>
  ),
}));

// The page's dialog state is the real store's; the rest of the page is still.
const page = vi.hoisted(() => ({ dialogs: null as unknown }));
const projectMeta = new Proxy({ meta: { sections: [], lastImportSource: "url" } } as Record<string, unknown>, {
  // Every setter a no-op; `restoreCookbook` returning nothing makes a new book.
  get: (target, key: string) => (key in target ? target[key] : (target[key] = vi.fn())),
});
vi.mock("@/app/print/state/stores", () => ({
  usePageDialogsStore: () => page.dialogs,
  useDeckFocusStore: () => ({ followImportAfterScaffoldRef: { current: false }, setFollowImportTick: vi.fn(), setPendingFocusNavId: vi.fn() }),
  useBookSettingsStore: () => ({ template: "bistro", cardSize: "letter", setCardSize: vi.fn(), setShowPhoto: vi.fn(), setTemplate: vi.fn(), setThemeLooks: vi.fn() }),
  useProjectMetaStore: () => projectMeta,
  usePrintJobStore: () => ({ items: [], removeFromJob: vi.fn() }),
  useQueueStore: () => ({ items: [], addReadyRecipes: vi.fn(), addUrl: vi.fn(), addImageFiles: vi.fn(), addText: vi.fn(), remove: vi.fn() }),
  useRecipeChoiceStore: () => ({ recipeChoice: null }),
}));

import { useCookbookBuild } from "@/app/print/features/cookbook/useCookbookBuild";
import { CookbookWelcomePane } from "@/app/print/features/cookbook/CookbookWelcomePane";

let startBook: () => void = () => {};

function NewBook({ arrival }: { arrival: MutableRefObject<"paprika" | null> }) {
  page.dialogs = usePageDialogsState();
  const { beginCookbookBuild } = useCookbookBuild({
    coverPhotoCandidates: [],
    setCookbookBuilding: vi.fn(),
    activeNavIndexResetRef: { current: null },
    setBookHiddenUntilBuilt: vi.fn(),
    arrivalAddSource: arrival,
    cookbookPrice: "$15.99",
  });
  startBook = () => beginCookbookBuild({ offerAfter: true });
  return (
    <CookbookWelcomePane
      cookbookPrice="$15.99"
      partner={false}
      recipeCount={0}
      cookbookMode
      cookbookProjectId="new-book"
      cookPilotUser={null}
      cookPilotAuthReady
      savedRecipesSource={null}
      recipeChoiceAnchorPresent={false}
      bookCapOpen={false}
      showProUpgradeDialog={false}
      bookRoom={null}
    />
  );
}

/** Starts a new book and walks its welcome to the last step. */
async function welcomeToLastStep() {
  act(() => startBook());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  // The whole welcome, from its first step.
  expect(screen.getByText("Step 1 of 3")).toBeTruthy();
  fireEvent.click(document.querySelector(".cookbook-tour__next")!);
  fireEvent.click(document.querySelector(".cookbook-tour__next")!);
  expect(screen.getByText("Step 3 of 3")).toBeTruthy();
  return screen.getByTestId("importer").textContent;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/**
 * A book started from the Paprika cookbook page (`/print?add=paprika`) gets the
 * same welcome as every new book: it used to skip the welcome and open Add
 * recipes instead (Amelia, 2026-12-18). Its one difference is the last step,
 * which opens on the Paprika import. Only for that arrival's own book: every
 * other book, a later one on the same visit included, opens on the usual tabs.
 */
describe("the cookbook welcome after a Paprika arrival", () => {
  it.each([
    { who: "a Paprika arrival", arrival: "paprika" as const, lastStep: "apps:paprika" },
    { who: "everyone else", arrival: null, lastStep: "url:every tab" },
  ])("shows in full for $who, its last step on $lastStep", async ({ arrival, lastStep }) => {
    render(<NewBook arrival={{ current: arrival }} />);
    expect(await welcomeToLastStep()).toBe(lastStep);

    // Another new book on this visit: the usual tabs.
    expect(await welcomeToLastStep()).toBe("url:every tab");
  });
});
