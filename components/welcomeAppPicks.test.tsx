// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CookbookWelcomeDialog } from "@/components/CookbookWelcomeDialog";
import type { WelcomeRecipesConfig } from "@/components/CookbookWelcomeRecipes";
import type { QueueItem } from "@/types/recipe";

/*
 * The new cookbook's last step, picking from Paprika and CookPilot (Amelia,
 * 2026-12-21): a free book takes several recipes up to its free size, and a
 * tick picks one, with no Add button after it, like the RecipePrinter tile:
 * the picks go into the book at Create cookbook.
 */

vi.mock("@/lib/analytics", () => ({ track: vi.fn(), truncateReason: (reason: string) => reason }));

const cookPilot = vi.hoisted(() => ({
  summaries: [] as { id: string; title: string; tags: string[]; systemTags: string[]; ingredientNames: string[] }[],
}));
vi.mock("@/components/CookPilotAuth", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCookPilotAuth: () => ({ user: { uid: "cook" }, ready: true, redirectError: null }),
}));
vi.mock("@/lib/cookpilotRecipes", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getCachedCookPilotSummaries: () => cookPilot.summaries,
  getCachedCookPilotTotal: () => cookPilot.summaries.length,
  hasMoreCookPilotSummaries: () => false,
  loadCookPilotQueueItems: async (_uid: string, targets: { id: string; title: string }[]) => ({
    items: targets.map((summary) => recipeItem(`cookpilot:${summary.id}`, summary.title, "cookpilot")),
    failedIds: [],
  }),
}));

/* What the welcome hands the import panel, for the panel's own say on picking. */
const panel = vi.hoisted(() => ({ source: "paprika" as "paprika" | "cookpilot", props: null as Record<string, unknown> | null }));

// The import panel pulls in the import backend. Its Recipe apps tab is drawn
// the way RecipeAppsPanel draws it: the caller's say on single-select wins,
// and without one a free cook gets the one-recipe card rule.
vi.mock("@/components/ImportPanel", async () => {
  const { PaprikaImportSource } = await import("@/components/import/PaprikaImportSource");
  const { CookPilotImportSource } = await import("@/components/CookPilotRecipePicker");
  function ImportPanel(props: {
    items: QueueItem[];
    onAddReadyRecipes: (recipes: QueueItem[]) => number | Promise<number>;
    librarySingleSelect?: boolean;
    bookRoom?: number | null;
  }) {
    panel.props = props;
    const singleSelect = props.librarySingleSelect ?? true;
    return panel.source === "paprika" ? (
      <PaprikaImportSource
        items={props.items}
        onAddRecipes={props.onAddReadyRecipes}
        commitLabel="Add recipes"
        onChooseAnotherFile={() => {}}
        singleSelect={singleSelect}
        bookRoom={props.bookRoom ?? null}
      />
    ) : (
      <CookPilotImportSource
        items={props.items}
        onAddRecipes={props.onAddReadyRecipes}
        commitLabel="Add recipes"
        singleSelect={singleSelect}
      />
    );
  }
  return { ImportPanel };
});

import { setPaprikaLibrary } from "@/lib/paprikaLibrary";

function recipeItem(id: string, title: string, method: QueueItem["method"]): QueueItem {
  return {
    id,
    method,
    source: method,
    status: "ready",
    title,
    recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix." }] },
  } as QueueItem;
}

const TITLES = ["Pancakes", "Waffles", "Lemon Bars"];

/** The book, as the print page's queue keeps it. */
function Book({ onAdd, onRemove }: { onAdd: (recipes: QueueItem[]) => void; onRemove: (ids: string[]) => void }) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const recipes: WelcomeRecipesConfig = {
    uid: null,
    authReady: true,
    currentProjectId: "new-book",
    items,
    onAddSaved: async (copies) => copies.length,
    onAddUrl: () => {},
    onAddImageFiles: () => {},
    onAddText: () => {},
    onAddReadyRecipes: async (picks) => {
      onAdd(picks);
      setItems((current) => [...current, ...picks]);
      return picks.length;
    },
    onRemove,
    lastSource: "apps",
    onSourceUsed: () => {},
    savedSource: null,
    bookRoom: 10 - items.length,
  };
  return <CookbookWelcomeDialog open price="$15.99" recipes={recipes} onDone={() => {}} onClose={() => {}} />;
}

beforeEach(() => {
  localStorage.clear();
  setPaprikaLibrary({
    fileName: "Export.paprikarecipes",
    entries: TITLES.map((title, index) => ({
      id: `p${index}`,
      queueId: `paprika:p${index}`,
      recipe: { title, ingredients: [{ raw: "1 egg" }], instructions: [{ step: 1, text: "Cook." }] },
    })),
  } as never);
  cookPilot.summaries = TITLES.map((title, index) => ({ id: `c${index}`, title, tags: [], systemTags: [], ingredientNames: [] }));
});
afterEach(() => {
  cleanup();
  setPaprikaLibrary(null);
  document.body.innerHTML = "";
});

describe("picking from a recipe app on the new cookbook's last step", () => {
  test.each(["paprika", "cookpilot"] as const)(
    "%s: several recipes, picked by their ticks and added at Create cookbook",
    async (source) => {
      panel.source = source;
      const onAdd = vi.fn();
      const onRemove = vi.fn();
      render(<Book onAdd={onAdd} onRemove={onRemove} />);
      fireEvent.click(document.querySelector(".cookbook-tour__next")!);
      fireEvent.click(document.querySelector(".cookbook-tour__next")!);

      // A free book holds 10, and the list is told so.
      expect(panel.props?.bookRoom).toBe(10);
      // Tickboxes, not a one-recipe choice, and no Add button to press after.
      expect(screen.queryAllByRole("radio")).toHaveLength(0);
      expect(screen.queryByRole("button", { name: /^Add( \d+)? recipes?$/ })).toBeNull();

      fireEvent.click(screen.getByRole("checkbox", { name: "Add Pancakes" }));
      expect(screen.getByText("1 recipe selected")).toBeTruthy();
      fireEvent.click(screen.getByRole("checkbox", { name: "Add Waffles" }));
      expect(screen.getByText("2 recipes selected")).toBeTruthy();

      // A tick only picks, like the RecipePrinter tile: nothing is read from
      // the app or put in the book before Create cookbook.
      expect(onAdd).not.toHaveBeenCalled();
      expect(panel.props?.bookRoom).toBe(10);

      // Unticking takes it out of the picks, and ticking it again puts it back.
      const pancakes = () => screen.getByRole("checkbox", { name: /Pancakes/ });
      expect(pancakes().getAttribute("aria-checked")).toBe("true");
      fireEvent.click(pancakes());
      expect(screen.getByText("1 recipe selected")).toBeTruthy();
      expect(pancakes().getAttribute("aria-checked")).toBe("false");
      fireEvent.click(pancakes());
      expect(screen.getByText("2 recipes selected")).toBeTruthy();

      // Create cookbook adds what is still picked, and only that.
      fireEvent.click(pancakes());
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Create cookbook" }));
      });
      await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
      expect(onAdd.mock.calls[0]![0].map((item: QueueItem) => item.title)).toEqual(["Waffles"]);
      expect(onRemove).not.toHaveBeenCalled();
    },
  );
});
