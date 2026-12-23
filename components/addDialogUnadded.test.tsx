// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddRecipeDialog } from "@/components/AddRecipeDialog";
import { hasOverlayEntry } from "@/lib/overlayHistory";
import { setPaprikaLibrary } from "@/lib/paprikaLibrary";
import { openSavedRecipesNext, rememberRecipeAppsSource } from "@/lib/recipeAppsSource";
import type { QueueItem } from "@/types/recipe";

/**
 * Some cooks take ticking a recipe for adding it: they tick three, press the X,
 * and the three are gone (Amelia, 2026-12-23). Closing with recipes ticked asks
 * first, from every picker and by every way out.
 */

const TITLES = ["Borscht", "Kasha", "Pierogi"];

const auth = vi.hoisted(() => ({ user: null as { uid: string } | null }));
vi.mock("@/components/CookPilotAuth", () => ({
  useCookPilotAuth: () => ({ user: auth.user, ready: true, redirectError: null }),
  CookPilotLoginDialog: () => null,
}));
vi.mock("@/lib/useSingleRecipeOnly", () => ({ useSingleRecipeOnly: () => false }));
vi.mock("@/lib/useStandaloneProUpgrade", () => ({
  useStandaloneProUpgrade: () => ({
    openProUpgrade: () => {},
    proUpgradeDialog: null,
    proMessage: null,
    proJustActivated: false,
  }),
}));
vi.mock("@/lib/localRecipeHistory", async (original) => {
  const history = ["Borscht", "Kasha", "Pierogi"].map((title, index) => ({
    id: `kept-${index}`,
    importedAt: index + 1,
    title,
    method: "url",
    originalUrl: `https://example.com/${title}`,
    recipe: { title, ingredients: [{ raw: "1 egg" }], instructions: [{ step: 1, text: "Cook." }] },
  }));
  return { ...(await original<object>()), useLocalHistory: () => history };
});
vi.mock("@/lib/cookpilotRecipes", async (original) => {
  const summaries = ["Borscht", "Kasha", "Pierogi"].map((title, index) => ({
    id: `cp-${index}`,
    title,
    createdAt: new Date(0),
    ingredientNames: [],
    tags: [],
    systemTags: [],
  }));
  return {
    ...(await original<object>()),
    getCachedCookPilotSummaries: () => summaries,
    hasMoreCookPilotSummaries: () => false,
    getCachedCookPilotTotal: () => 3,
    loadCookPilotRecipeTotal: async () => 3,
    loadCookPilotRecipeSummaries: async () => summaries,
    loadCookPilotQueueItems: async (_uid: string, targets: { id: string; title: string }[]) => ({
      items: targets.map((target) => ({ id: `cookpilot:${target.id}`, method: "cookpilot", title: target.title })),
      failedIds: [],
    }),
  };
});

type Picker = "paprika" | "cookpilot" | "saved" | "book";
const PICKERS: Picker[] = ["paprika", "cookpilot", "saved", "book"];

beforeEach(() => {
  setPaprikaLibrary({
    fileName: "Export.paprikarecipes",
    skipped: 0,
    entries: TITLES.map((title, index) => ({
      id: `p-${index}`,
      queueId: `paprika:p-${index}`,
      recipe: { title, ingredients: [{ raw: "1 egg" }], instructions: [{ step: 1, text: "Cook." }] } as never,
    })) as never,
  });
});
/** Long enough for a closed dialog to take its own entry off the history. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));
/** Unmounts, leaving no dialog's entry behind for the next Back to spend. */
async function closeAll() {
  cleanup();
  await waitFor(() => expect(hasOverlayEntry(window.history.state)).toBe(false));
  await settled();
}

afterEach(async () => {
  await closeAll();
  setPaprikaLibrary(null);
  rememberRecipeAppsSource(null);
  auth.user = null;
});

/** Opens the Add dialog on a picker. `add` answers how many went in. */
async function openPicker(picker: Picker, add: (count: number) => number = (count) => count) {
  auth.user = picker === "cookpilot" ? { uid: "u1" } : null;
  rememberRecipeAppsSource(picker === "book" ? null : picker);
  const onClose = vi.fn();
  const added = vi.fn();
  render(
    <AddRecipeDialog
      open
      onClose={onClose}
      items={[]}
      onAddUrl={() => {}}
      onAddImageFiles={() => {}}
      onAddText={() => {}}
      onAddReadyRecipes={(recipes: QueueItem[]) => {
        added(recipes.length);
        return add(recipes.length);
      }}
      lastSource="apps"
      onSourceUsed={() => {}}
      librarySingleSelect={false}
      from={picker === "book" ? "book" : "new"}
      chapterTarget={
        picker === "book"
          ? { options: [{ id: "s1", label: "Desserts" }], value: "s1", onChange: () => {} }
          : undefined
      }
      bookRecipes={
        picker === "book"
          ? {
              recipes: TITLES.map((title, index) => ({
                item: { id: `b-${index}`, method: "url", status: "ready", title, addedAt: 0 } as never,
                chapterTitle: "",
                sectionId: "s0",
              })),
              onMove: (ids) => added(ids.length),
            }
          : undefined
      }
    />,
  );
  await screen.findAllByRole("checkbox");
  return { onClose, added };
}

const addDialog = () => document.querySelector<HTMLElement>(".recipe-add-dialog")!;
const question = () => {
  const title = document.getElementById("confirm-dialog-title");
  return title?.closest<HTMLElement>("[role='dialog']") ?? null;
};
const ticks = () => within(addDialog()).getAllByRole("checkbox");
const tickedCount = () => ticks().filter((row) => row.getAttribute("aria-checked") === "true").length;
const tick = (count: number) => ticks().slice(0, count).forEach((row) => fireEvent.click(row));
const pressIn = async (dialog: HTMLElement, which: "close" | "leave" | "add") => {
  const [close, leave, add] = within(dialog).getAllByRole("button");
  await act(async () => {
    fireEvent.click({ close, leave, add }[which]!);
  });
};
const escape = () => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }));
const onOverlayEntry = () => hasOverlayEntry(window.history.state);
/** The phone's Back gesture, once the dialog on top has its history entry. */
const back = () =>
  act(async () => {
    await settled();
    expect(onOverlayEntry()).toBe(true);
    const landed = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
    window.history.back();
    await landed;
    await settled();
  });

const WAYS_OUT: Record<string, () => Promise<unknown>> = {
  "the X": () =>
    act(async () => void fireEvent.click(addDialog().querySelector(".recipe-add-dialog__close")!)),
  Escape: escape,
  Back: back,
  "a tap outside": () =>
    act(async () => void fireEvent.click(document.querySelector(".recipe-add-dialog__backdrop")!)),
};

describe("Closing Add recipes with recipes ticked but not added", () => {
  it.each(PICKERS)("asks with the real count, by every way out, and going back keeps the ticks: %s", async (picker) => {
    const { onClose, added } = await openPicker(picker);
    tick(3);
    for (const [name, leave] of Object.entries(WAYS_OUT)) {
      await leave();
      expect(question()?.querySelector("h2")?.textContent, name).toMatch(/\b3\b/);
      // Every way back from the question, one per way in.
      if (name === "Escape") await escape();
      else if (name === "Back") await back();
      else await pressIn(question()!, "close");
      expect(question(), name).toBeNull();
      expect(tickedCount(), name).toBe(3);
    }
    expect(onClose).not.toHaveBeenCalled();
    expect(added).not.toHaveBeenCalled();
  });

  it.each(PICKERS)("adds them, or leaves without them, from the question: %s", async (picker) => {
    const leaving = await openPicker(picker);
    tick(1);
    await WAYS_OUT["the X"]!();
    expect(question()?.querySelector("h2")?.textContent).toMatch(/\b1\b/);
    await pressIn(question()!, "leave");
    expect(leaving.onClose).toHaveBeenCalledTimes(1);
    // Not reported as an add.
    expect(leaving.onClose.mock.calls[0]![0]).toBeFalsy();
    expect(leaving.added).not.toHaveBeenCalled();
    await closeAll();

    const adding = await openPicker(picker);
    tick(2);
    await WAYS_OUT["the X"]!();
    await pressIn(question()!, "add");
    await waitFor(() => expect(adding.onClose).toHaveBeenCalledTimes(1));
    expect(adding.onClose).toHaveBeenCalledWith(true);
    expect(adding.added.mock.calls).toEqual([[2]]);
  });

  it.each(PICKERS)("closes straight away with nothing ticked: %s", async (picker) => {
    for (const name of ["the X", "Escape", "Back"]) {
      const { onClose } = await openPicker(picker);
      // Ticked and unticked again is nothing ticked.
      tick(1);
      tick(1);
      await WAYS_OUT[name]!();
      expect(question(), name).toBeNull();
      expect(onClose, name).toHaveBeenCalledTimes(1);
      await closeAll();
    }
  });

  // A paywall or a full project turns some or all of them away: those stay
  // ticked under it, in the open dialog, rather than going with it.
  it.each(["paprika", "cookpilot", "saved"] as const)("keeps what a limit turned away ticked: %s", async (picker) => {
    for (const room of [0, 1]) {
      const { onClose } = await openPicker(picker, () => room);
      tick(3);
      await WAYS_OUT["the X"]!();
      await pressIn(question()!, "add");
      await waitFor(() => expect(tickedCount()).toBe(3 - room));
      expect(onClose).not.toHaveBeenCalled();
      // The import limit's paywall offers recipes they already have, and this
      // dialog is still open under it: it has to go there.
      await act(async () => openSavedRecipesNext());
      expect(addDialog().querySelector("#saved-recipe-search")).not.toBeNull();
      await closeAll();
    }
  });
});
