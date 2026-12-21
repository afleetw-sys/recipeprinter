// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Signed out, with recipes imported on this browser: Your RecipePrinter
// recipes is on offer.
vi.mock("@/components/CookPilotAuth", () => ({ useCookPilotAuth: () => ({ user: null, ready: true }) }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

import { ImportPanel } from "@/components/ImportPanel";

const HISTORY_KEY = "recipeprinter:recipe-history:v1";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(
    HISTORY_KEY,
    JSON.stringify([
      {
        id: "a",
        title: "Banana Bread",
        method: "text",
        source: "Pasted text",
        importedAt: 1,
        recipe: { title: "Banana Bread", ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix." }] },
      },
    ]),
  );
});
afterEach(cleanup);

const OTHER_WAYS = /Or add recipes another way/;
/** The names in the "Or add recipes another way" row. */
function otherWays(): string[] {
  const row = screen.getByText(OTHER_WAYS).parentElement!;
  return within(row)
    .getAllByRole("button")
    .map((button) => button.textContent!.trim());
}

/**
 * A Paprika-led import (the Paprika cookbook page, its book's welcome and Add
 * dialog) lists every other way in one row under the export: Your RecipePrinter
 * recipes is one of them, not a link of its own under the drop zone (Amelia,
 * 2026-12-20). The row lists every way but the one on screen, whichever that is.
 */
describe("a Paprika-led import's other ways in", () => {
  it("lists Your RecipePrinter recipes beside Link, Photo and Text, and never the view on screen", { timeout: 30_000 }, async () => {
    render(
      <ImportPanel
        items={[]}
        initialMode="apps"
        showAllModes
        primarySource="paprika"
        onAddUrl={() => {}}
        onAddImageFiles={() => {}}
        onAddText={() => {}}
        onAddReadyRecipes={() => 0}
      />,
    );
    // The apps panel loads on its own; the row learns from it.
    await waitFor(() => expect(otherWays()).toContain("Your RecipePrinter recipes"), { timeout: 15_000 });

    // On the Paprika export: every other way, RecipePrinter among them, and
    // nowhere else.
    expect(otherWays()).toEqual(["Your RecipePrinter recipes", "Link", "Photo", "Text"]);
    expect(screen.getAllByRole("button", { name: /Your RecipePrinter recipes/ })).toHaveLength(1);

    // Opened from the row: its recipes, and the row now offers the export back.
    fireEvent.click(screen.getByRole("button", { name: /Your RecipePrinter recipes/ }));
    expect(await screen.findByText("Banana Bread")).toBeTruthy();
    expect(otherWays()).toEqual(["Paprika export", "Link", "Photo", "Text"]);

    // Back to the export from the row.
    fireEvent.click(screen.getByRole("button", { name: /Paprika export/ }));
    await act(async () => {});
    expect(screen.queryByText("Banana Bread")).toBeNull();
    expect(otherWays()).toEqual(["Your RecipePrinter recipes", "Link", "Photo", "Text"]);

    // From another way (Link): RecipePrinter is still a press away and opens.
    fireEvent.click(screen.getByRole("button", { name: /^Link/ }));
    expect(otherWays()).toEqual(["Paprika export", "Your RecipePrinter recipes", "Photo", "Text"]);
    fireEvent.click(screen.getByRole("button", { name: /Your RecipePrinter recipes/ }));
    expect(await screen.findByText("Banana Bread")).toBeTruthy();
    expect(otherWays()).toEqual(["Paprika export", "Link", "Photo", "Text"]);
  });
});
