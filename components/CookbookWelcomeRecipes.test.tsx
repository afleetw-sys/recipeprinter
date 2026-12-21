// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CookbookWelcomeDialog } from "@/components/CookbookWelcomeDialog";
import type { WelcomeRecipesConfig } from "@/components/CookbookWelcomeRecipes";
import type { QueueItem } from "@/types/recipe";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
// The import panel pulls in the import backend; the step only has to show it.
// Its RecipePrinter tile is drawn the way RecipeAppsPanel draws it, from the
// step's saved-recipes context.
vi.mock("@/components/ImportPanel", async () => {
  const { SavedRecipesSource, useSavedRecipesSource } = await import("@/components/import/SavedRecipesSource");
  function ImportPanel() {
    const savedRecipes = useSavedRecipesSource();
    return (
      <>
        <input placeholder="Paste a recipe link" />
        {savedRecipes && (
          <div data-testid="recipeprinter-tile">
            <SavedRecipesSource
              uid={savedRecipes.uid}
              currentProjectId={savedRecipes.currentProjectId}
              onAdd={savedRecipes.onAdd}
              items={[]}
              commitLabel="Add recipes"
              picks={savedRecipes.picks}
            />
          </div>
        )}
      </>
    );
  }
  return { ImportPanel };
});

const HISTORY_KEY = "recipeprinter:recipe-history:v1";

function saved(id: string, title: string, importedAt: number) {
  return {
    id,
    title,
    method: "text",
    source: "Pasted text",
    importedAt,
    recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix." }] },
  };
}

function config(overrides: Partial<WelcomeRecipesConfig> = {}): WelcomeRecipesConfig {
  return {
    uid: null,
    authReady: true,
    currentProjectId: "new-book",
    items: [],
    onAddSaved: vi.fn(async (copies: QueueItem[]) => copies.length),
    onAddUrl: vi.fn(),
    onAddImageFiles: vi.fn(),
    onAddText: vi.fn(),
    onAddReadyRecipes: vi.fn(async () => 0),
    onRemove: vi.fn(),
    lastSource: "url",
    onSourceUsed: vi.fn(),
    savedSource: null,
    ...overrides,
  };
}

function open(recipes: WelcomeRecipesConfig, onDone = vi.fn()) {
  render(<CookbookWelcomeDialog open price="$15.99" recipes={recipes} onDone={onDone} onClose={vi.fn()} />);
  // Two steps of pictures, then the recipes.
  fireEvent.click(document.querySelector(".cookbook-tour__next")!);
  fireEvent.click(document.querySelector(".cookbook-tour__next")!);
  return onDone;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("the welcome's last step", () => {
  test("still three steps, the last the cook's recipes", () => {
    open(config());
    expect(screen.getByText("Step 3 of 3")).toBeTruthy();
    expect(document.querySelector(".cookbook-tour__next")).toBeNull();
  });

  test("a cook's saved recipes wait ticked behind the summary, and go in once as copies on Create", async () => {
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([saved("a", "Banana Bread", 3), saved("b", "Pot Roast", 2), saved("c", "Lemon Bars", 1)]),
    );
    const recipes = config();
    const onDone = open(recipes);

    expect(screen.getByRole("heading", { name: "Let's add your recipes" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Paste a recipe link")).toBeTruthy();
    const summary = screen.getByRole("button", { name: /3 recipes selected/ });
    expect(summary.textContent).toContain("3 imported before");
    // Behind the summary until it's opened.
    expect(screen.queryByRole("checkbox", { name: "Don't add Pot Roast" })).toBeNull();
    fireEvent.click(summary);
    fireEvent.click(screen.getByRole("checkbox", { name: "Don't add Pot Roast" }));
    expect(screen.getByRole("button", { name: /2 recipes selected/ })).toBeTruthy();

    const create = screen.getByRole("button", { name: "Create cookbook" });
    await act(async () => {
      fireEvent.click(create);
      fireEvent.click(create);
    });
    expect(recipes.onAddSaved).toHaveBeenCalledTimes(1);
    const copies = vi.mocked(recipes.onAddSaved).mock.calls[0]![0];
    expect(copies.map((copy) => copy.title).sort()).toEqual(["Banana Bread", "Lemon Bars"]);
    // Copies, under ids of their own: the saved recipe is never the book's.
    expect(copies.every((copy) => !["a", "b", "c"].includes(copy.id) && copy.status === "ready")).toBe(true);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ via: "created", recipeStep: "pick", savedCount: 3, picked: 2, kept: 0 });
  });

  test("saved recipes are picked in the RecipePrinter tile, which has no Add: its ticks are the list below", async () => {
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([saved("a", "Banana Bread", 3), saved("b", "Pot Roast", 2), saved("c", "Lemon Bars", 1)]),
    );
    const recipes = config({ savedSource: { uid: null, currentProjectId: "new-book", onAdd: vi.fn() } });
    const onDone = open(recipes);
    const tile = await screen.findByTestId("recipeprinter-tile");
    const ticked = (box: HTMLElement) => box.getAttribute("aria-checked") === "true" || (box as HTMLInputElement).checked === true;
    const tileBox = (title: string) => within(tile).getByRole("checkbox", { name: new RegExp(title) });

    // Every saved recipe starts ticked in the tile, and the tile adds nothing itself.
    for (const title of ["Banana Bread", "Pot Roast", "Lemon Bars"]) expect(ticked(tileBox(title))).toBe(true);
    expect(within(tile).queryByRole("button", { name: /^Add/ })).toBeNull();

    // Unticked in the tile: out of the list below.
    fireEvent.click(tileBox("Pot Roast"));
    expect(ticked(tileBox("Pot Roast"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /2 recipes selected/ }));
    const below = document.getElementById("welcome-picked-list")!;
    expect(within(below).queryByText("Pot Roast")).toBeNull();
    expect(within(below).getByText("Banana Bread")).toBeTruthy();

    // Unticked below: unticked in the tile too.
    fireEvent.click(within(below).getByRole("checkbox", { name: "Don't add Lemon Bars" }));
    expect(ticked(tileBox("Lemon Bars"))).toBe(false);
    // Ticked again in the tile: back below.
    fireEvent.click(tileBox("Pot Roast"));
    expect(within(below).getByText("Pot Roast")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Create cookbook" }));
    });
    const copies = vi.mocked(recipes.onAddSaved).mock.calls[0]![0];
    expect(copies.map((copy) => copy.title).sort()).toEqual(["Banana Bread", "Pot Roast"]);
    expect(recipes.savedSource!.onAdd).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ via: "created", recipeStep: "pick", savedCount: 3, picked: 2, kept: 0 });
  });

  test("with nothing ticked, the way past is Add recipes later, and the book starts empty", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([saved("a", "Banana Bread", 2), saved("b", "Pot Roast", 1)]));
    const recipes = config();
    const onDone = open(recipes);
    fireEvent.click(screen.getByRole("button", { name: /2 recipes selected/ }));
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    // Only picked recipes are listed, so none picked is the empty list.
    expect(screen.queryByRole("button", { name: /recipes? selected/ })).toBeNull();
    // Nothing chosen: no Create cookbook, a quiet way past instead.
    expect(screen.queryByRole("button", { name: "Create cookbook" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add recipes later" }));
    expect(recipes.onAddSaved).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ via: "skip", recipeStep: "pick", savedCount: 2, imported: 0 });
  });

  test("a cook with none sees the importer alone, and can add recipes later", () => {
    const onDone = open(config());
    expect(screen.getByRole("heading", { name: "Let's add your recipes" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Paste a recipe link")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /selected/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Create cookbook" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add recipes later" }));
    expect(onDone).toHaveBeenCalledWith({ via: "skip", recipeStep: "import", savedCount: 0, imported: 0 });
  });

  test("an import made there joins the selection once, not again as a saved recipe", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([saved("a", "Pot Roast", 1)]));
    const recipes = config();
    const onDone = vi.fn();
    const { rerender } = render(
      <CookbookWelcomeDialog open price="$15.99" recipes={recipes} onDone={onDone} onClose={vi.fn()} />,
    );
    fireEvent.click(document.querySelector(".cookbook-tour__next")!);
    fireEvent.click(document.querySelector(".cookbook-tour__next")!);

    const item: QueueItem = { id: "i1", method: "text", source: "Pasted text", status: "parsing", title: "Pasted text", addedAt: 1 };
    rerender(<CookbookWelcomeDialog open price="$15.99" recipes={{ ...recipes, items: [item] }} onDone={onDone} onClose={vi.fn()} />);
    expect(screen.getByText("Importing your recipe…")).toBeTruthy();
    // The import is kept as a saved recipe, the way every import is.
    act(() => {
      localStorage.setItem(HISTORY_KEY, JSON.stringify([saved("x", "Banana Bread", 5), saved("a", "Pot Roast", 1)]));
      window.dispatchEvent(new StorageEvent("storage", { key: HISTORY_KEY }));
    });
    const ready = { ...item, status: "ready" as const, title: "Banana Bread" };
    rerender(<CookbookWelcomeDialog open price="$15.99" recipes={{ ...recipes, items: [ready] }} onDone={onDone} onClose={vi.fn()} />);

    expect(screen.getByText("Banana Bread added")).toBeTruthy();
    const summary = screen.getByRole("button", { name: /2 recipes selected/ });
    expect(summary.textContent).toContain("1 imported before · 1 newly imported");
    fireEvent.click(summary);
    expect(screen.getAllByRole("checkbox", { name: "Don't add Banana Bread" })).toHaveLength(1);
  });

  test("Create cookbook keeps the ticked imports and takes the unticked ones back out", async () => {
    const recipes = config();
    const onDone = vi.fn();
    const ready = (id: string, title: string): QueueItem => ({ id, method: "url", source: "example.com", status: "ready", title, addedAt: 1 });
    render(
      <CookbookWelcomeDialog
        open
        price="$15.99"
        recipes={{ ...recipes, items: [ready("i1", "Banana Bread"), ready("i2", "Pot Roast")] }}
        onDone={onDone}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(document.querySelector(".cookbook-tour__next")!);
    fireEvent.click(document.querySelector(".cookbook-tour__next")!);
    // Every one is new to a cook with nothing saved, so the summary doesn't say so.
    expect(screen.getByRole("button", { name: /2 recipes selected/ }).textContent).not.toContain("newly imported");
    fireEvent.click(screen.getByRole("button", { name: /2 recipes selected/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Don't add Pot Roast" }));
    // Nothing leaves the book until Create.
    expect(recipes.onRemove).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Create cookbook" }));
    });
    expect(recipes.onRemove).toHaveBeenCalledWith(["i2"]);
    expect(onDone).toHaveBeenCalledWith({ via: "created", recipeStep: "import", savedCount: 0, picked: 0, kept: 1 });
  });

  test("with every import unticked, Add recipes later takes them all out for an empty book", async () => {
    const recipes = config();
    const onDone = vi.fn();
    const ready = (id: string, title: string): QueueItem => ({ id, method: "url", source: "example.com", status: "ready", title, addedAt: 1 });
    render(
      <CookbookWelcomeDialog
        open
        price="$15.99"
        recipes={{ ...recipes, items: [ready("i1", "Banana Bread"), ready("i2", "Pot Roast")] }}
        onDone={onDone}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(document.querySelector(".cookbook-tour__next")!);
    fireEvent.click(document.querySelector(".cookbook-tour__next")!);
    fireEvent.click(screen.getByRole("button", { name: /2 recipes selected/ }));
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add recipes later" }));
    });
    expect(new Set(vi.mocked(recipes.onRemove).mock.calls[0]![0])).toEqual(new Set(["i1", "i2"]));
    expect(onDone).toHaveBeenCalledWith({ via: "skip", recipeStep: "import", savedCount: 0, imported: 2 });
  });

  test("waits for sign-in before reading saved recipes", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([saved("a", "Banana Bread", 1)]));
    open(config({ authReady: false }));
    expect(screen.getByText("Finding your recipes…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /selected/ })).toBeNull();
  });
});
