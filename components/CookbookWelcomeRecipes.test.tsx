// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CookbookWelcomeDialog } from "@/components/CookbookWelcomeDialog";
import type { WelcomeRecipesConfig } from "@/components/CookbookWelcomeRecipes";
import type { QueueItem } from "@/types/recipe";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
// The import panel pulls in the import backend; the step only has to show it.
vi.mock("@/components/ImportPanel", () => ({
  ImportPanel: () => <input placeholder="Paste a recipe link" />,
}));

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

  test("a cook with saved recipes chooses from them, all ticked, and they go in once as copies", async () => {
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([saved("a", "Banana Bread", 3), saved("b", "Pot Roast", 2), saved("c", "Lemon Bars", 1)]),
    );
    const recipes = config();
    const onDone = open(recipes);

    expect(screen.getByRole("heading", { name: "Start with your recipes" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("3 selected");
    // One unticked; the count and the button follow.
    fireEvent.click(screen.getByRole("checkbox", { name: "Don't add Pot Roast" }));
    const add = screen.getByRole("button", { name: "Add 2 recipes" });
    await act(async () => {
      fireEvent.click(add);
      fireEvent.click(add);
    });

    expect(recipes.onAddSaved).toHaveBeenCalledTimes(1);
    const copies = vi.mocked(recipes.onAddSaved).mock.calls[0]![0];
    expect(copies.map((copy) => copy.title).sort()).toEqual(["Banana Bread", "Lemon Bars"]);
    // Copies, under ids of their own: the saved recipe is never the book's.
    expect(copies.every((copy) => !["a", "b", "c"].includes(copy.id) && copy.status === "ready")).toBe(true);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ via: "picked", recipeStep: "pick", savedCount: 3, picked: 2 });
  });

  test("Clear empties the choice, and the book can start empty", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([saved("a", "Banana Bread", 2), saved("b", "Pot Roast", 1)]));
    const recipes = config();
    const onDone = open(recipes);
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    fireEvent.click(screen.getByRole("button", { name: "Start with an empty cookbook" }));
    expect(recipes.onAddSaved).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ via: "skip", recipeStep: "pick", savedCount: 2 });
  });

  test("a cook with none imports, and can go on once a recipe is in or leave it for later", () => {
    const onDone = open(config());
    expect(screen.getByRole("heading", { name: "Let's add your recipes" })).toBeTruthy();
    expect(screen.getByPlaceholderText("Paste a recipe link")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add recipes later" }));
    expect(onDone).toHaveBeenCalledWith({ via: "later", recipeStep: "import" });
  });

  test("an import made there shows in the book, and doesn't turn the step into a list of itself", () => {
    const recipes = config();
    const onDone = vi.fn();
    const { rerender } = render(
      <CookbookWelcomeDialog open price="$15.99" recipes={recipes} onDone={onDone} onClose={vi.fn()} />,
    );
    fireEvent.click(document.querySelector(".cookbook-tour__next")!);
    fireEvent.click(document.querySelector(".cookbook-tour__next")!);
    expect(screen.getByRole("heading", { name: "Let's add your recipes" })).toBeTruthy();

    // The import lands, and is kept as a saved recipe the way every import is.
    const item: QueueItem = { id: "i1", method: "text", source: "Pasted text", status: "parsing", title: "Pasted text", addedAt: 1 };
    rerender(<CookbookWelcomeDialog open price="$15.99" recipes={{ ...recipes, items: [item] }} onDone={onDone} onClose={vi.fn()} />);
    expect(screen.getByText("Importing Pasted text…")).toBeTruthy();
    act(() => {
      localStorage.setItem(HISTORY_KEY, JSON.stringify([saved("x", "Banana Bread", 5)]));
      window.dispatchEvent(new StorageEvent("storage", { key: HISTORY_KEY }));
    });
    const ready = { ...item, status: "ready" as const, title: "Banana Bread" };
    rerender(<CookbookWelcomeDialog open price="$15.99" recipes={{ ...recipes, items: [ready] }} onDone={onDone} onClose={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Let's add your recipes" })).toBeTruthy();
    // Listed the way saved recipes are: ticked, by name.
    expect(screen.getByRole("heading", { name: "Your recipes (1)" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Don't add Banana Bread" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add 1 recipe" }));
    expect(recipes.onRemove).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ via: "imported", recipeStep: "import", kept: 1 });
  });

  test("imports wait in the list like saved recipes: Add keeps the ticked ones, Start empty none", () => {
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
    fireEvent.click(screen.getByRole("checkbox", { name: "Don't add Pot Roast" }));
    expect(recipes.onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add 1 recipe" }));
    expect(recipes.onRemove).toHaveBeenCalledWith(["i2"]);
    expect(onDone).toHaveBeenCalledWith({ via: "imported", recipeStep: "import", kept: 1 });
  });

  test("Start empty after importing takes every import back out of the book", () => {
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
    expect(screen.getByRole("button", { name: "Add 2 recipes" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start empty" }));
    expect(new Set((recipes.onRemove as ReturnType<typeof vi.fn>).mock.calls[0]![0])).toEqual(new Set(["i1", "i2"]));
    expect(onDone).toHaveBeenCalledWith({ via: "skip", recipeStep: "import", imported: 2 });
  });

  test("waits for sign-in before deciding", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([saved("a", "Banana Bread", 1)]));
    open(config({ authReady: false }));
    expect(screen.getByText("Finding your recipes…")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Let's add your recipes" })).toBeNull();
  });
});
