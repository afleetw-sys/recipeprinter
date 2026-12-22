// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrintConfigPanel } from "@/components/print/PrintConfigPanel";
import { accessFor, OWNS_NOTHING } from "@/lib/access/plans";

/* Recipe design (2026-12-21): one panel, Appearance and Layout, the theme
 * library a step away behind Change theme (and first, until a theme is
 * chosen), and Layout saying whose recipes a change applies to. */

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
  localStorage.clear();
});

type Props = ComponentProps<typeof PrintConfigPanel>;

let books = 0;

function renderPanel(overrides: Partial<Props> = {}) {
  const props: Props = {
    configPanelRef: createRef(),
    mobileDrawer: null,
    setMobileDrawer: vi.fn(),
    cookbookMode: true,
    cardSize: "letter",
    setCardSize: vi.fn(),
    fontScale: 1,
    setFontScale: vi.fn(),
    pictureSizes: { photoScale: 1, setPhotoScale: vi.fn(), artScale: 1, setArtScale: vi.fn() },
    accent: null,
    setAccent: vi.fn(),
    posterColor: null,
    setPosterColor: vi.fn(),
    utensil: null,
    setUtensil: vi.fn(),
    recipeLayout: "auto",
    setRecipeLayout: vi.fn(),
    autoLayout: { kind: "none" },
    background: true,
    setBackground: vi.fn(),
    titleFont: null,
    setTitleFont: vi.fn(),
    textFont: null,
    setTextFont: vi.fn(),
    designResets: { layoutCustomized: true, appearanceCustomized: true, resetLayout: vi.fn(), resetAppearance: vi.fn() },
    recipeScope: null,
    layoutExtras: <div data-testid="book-headings" />,
    customizeProMarked: false,
    themeBackgroundShown: () => true,
    photosShown: true,
    anyRecipeHasImage: true,
    anyRecipeHasSourceUrl: false,
    bookPhotoStyle: "card",
    applyBookPhotoStyle: vi.fn(),
    showPhoto: true,
    setShowPhoto: vi.fn(),
    showSourceUrl: true,
    setShowSourceUrl: vi.fn(),
    template: "bistro",
    setTemplate: vi.fn(),
    access: accessFor(OWNS_NOTHING, { kind: "book", grandfathered: true } as never),
    setToastMessage: vi.fn(),
    hasPrintSettingsFields: false,
    cardSettingsFields: null,
    bookKey: `book-${++books}`,
    ...overrides,
  };
  render(<PrintConfigPanel {...props} />);
  return props;
}

const tab = (name: string) => screen.getByRole("button", { name });

describe("Recipe design panel", () => {
  it("shows the selected theme and its own settings, not the whole library", () => {
    renderPanel();
    expect(screen.getByRole("complementary", { name: "Recipe design" })).toBeTruthy();
    expect(tab("Theme").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Bistro")).toBeTruthy();
    expect(document.querySelectorAll(".recipe-template-option")).toHaveLength(0);
    expect(screen.getByRole("checkbox", { name: /background color/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Titles font/i })).toBeTruthy();
    // Layout's choices wait under their own tab.
    expect(screen.queryByRole("radiogroup", { name: "Ingredients and steps" })).toBeNull();
  });

  it("opens the library from Change theme, stays in it through a pick, and goes back to the theme's settings", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Change theme" }));
    expect(document.querySelectorAll(".recipe-template-option").length).toBeGreaterThan(5);
    expect(screen.getByRole("heading", { name: "Themes" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Back to recipe design" }));
    expect(document.querySelectorAll(".recipe-template-option")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Change theme" }));
    fireEvent.click(document.querySelector(".recipe-template-option--garden")!);
    expect(props.setTemplate).toHaveBeenCalledWith("garden");
    // Still in the library to try another, and the phone's sheet stays open.
    expect(document.querySelectorAll(".recipe-template-option").length).toBeGreaterThan(5);
    expect(props.setMobileDrawer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Back to recipe design" }));
    expect(document.querySelectorAll(".recipe-template-option")).toHaveLength(0);
    expect(tab("Theme").getAttribute("aria-pressed")).toBe("true");
  });

  it("opens the library from the theme's own picture too", () => {
    renderPanel();
    fireEvent.click(document.querySelector(".recipe-design-panel__theme-card")!);
    expect(document.querySelectorAll(".recipe-template-option").length).toBeGreaterThan(5);
  });

  it("keeps the layout under Layout: sizes, Auto / Side by side / Stacked, photos and headings", () => {
    renderPanel();
    fireEvent.click(tab("Layout"));
    expect(screen.getByRole("radiogroup", { name: "Ingredients and steps" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Photos" })).toBeTruthy();
    expect(screen.getByTestId("book-headings")).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /background color/i })).toBeNull();
  });

  it("resets each tab's choices and only those", () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /reset colors and fonts/i }));
    expect(props.designResets.resetAppearance).toHaveBeenCalledTimes(1);
    expect(props.designResets.resetLayout).not.toHaveBeenCalled();
    fireEvent.click(tab("Layout"));
    fireEvent.click(screen.getByRole("button", { name: /reset layout/i }));
    expect(props.designResets.resetLayout).toHaveBeenCalledTimes(1);
    expect(props.designResets.resetAppearance).toHaveBeenCalledTimes(1);
  });

  it("offers a reset only while there is something to reset", () => {
    renderPanel({ designResets: { layoutCustomized: false, appearanceCustomized: false, resetLayout: vi.fn(), resetAppearance: vi.fn() } });
    expect(screen.queryByRole("button", { name: /reset/i })).toBeNull();
    fireEvent.click(tab("Layout"));
    expect(screen.queryByRole("button", { name: /reset/i })).toBeNull();
  });

  it("applies Layout to every recipe, or to the selected one only when asked", () => {
    renderPanel({
      recipeScope: { title: "Pea Soup", customized: true, content: <div data-testid="pea-soup-only" /> },
    });
    fireEvent.click(tab("Layout"));
    const applyTo = () => screen.getByRole("button", { name: /apply changes to/i });
    expect(applyTo().textContent).toMatch(/All recipes/);
    expect(screen.queryByTestId("pea-soup-only")).toBeNull();

    fireEvent.click(applyTo());
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Only Pea Soup/ }));
    expect(applyTo().textContent).toMatch(/Pea Soup/);
    expect(screen.getByTestId("pea-soup-only")).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Ingredients and steps" })).toBeNull();

    fireEvent.click(applyTo());
    fireEvent.click(screen.getByRole("menuitemradio", { name: /All recipes/ }));
    expect(screen.getByRole("radiogroup", { name: "Ingredients and steps" })).toBeTruthy();
  });

  it("offers no recipe scope without a recipe to scope to", () => {
    renderPanel();
    fireEvent.click(tab("Layout"));
    expect(screen.queryByRole("button", { name: /apply changes to/i })).toBeNull();
  });

  it("opens on the themes while a book is on the theme it started with, untouched", () => {
    renderPanel({
      template: "document",
      designResets: { layoutCustomized: false, appearanceCustomized: false, resetLayout: vi.fn(), resetAppearance: vi.fn() },
    });
    expect(document.querySelectorAll(".recipe-template-option").length).toBeGreaterThan(5);
    // Going back is a choice made: the design stays, Document and all.
    fireEvent.click(screen.getByRole("button", { name: "Back to recipe design" }));
    expect(document.querySelectorAll(".recipe-template-option")).toHaveLength(0);
    expect(screen.getByText("Document")).toBeTruthy();
  });

  it("opens a phone's Theme and Layout buttons on their own sheet, without tabs", () => {
    const untouched = {
      template: "document",
      designResets: { layoutCustomized: false, appearanceCustomized: false, resetLayout: vi.fn(), resetAppearance: vi.fn() },
    } as const;
    const libraryShown = () => document.querySelectorAll(".recipe-template-option").length > 0;
    const tabsShown = () => screen.queryByRole("group", { name: "Recipe design" }) !== null;

    // Layout opens Layout, even on a new book that would offer the themes.
    renderPanel({ ...untouched, mobileDrawer: "layout", cookbookMode: false });
    expect(screen.getByRole("heading", { name: "Layout" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Photos" })).toBeTruthy();
    expect(libraryShown()).toBe(false);
    expect(tabsShown()).toBe(false);
    cleanup();

    // Theme opens on the themes there.
    renderPanel({ ...untouched, mobileDrawer: "theme" });
    expect(libraryShown()).toBe(true);
    cleanup();

    // A chosen theme: Theme opens on it, Layout's tiles nowhere.
    renderPanel({ mobileDrawer: "theme", cookbookMode: false });
    expect(screen.getByRole("heading", { name: "Theme" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Photos" })).toBeNull();
    expect(tabsShown()).toBe(false);
    cleanup();

    // A computer's panel keeps its tabs.
    renderPanel({ cookbookMode: false });
    expect(tabsShown()).toBe(true);
  });

  it("offers the themes first once per book, not on every reload", () => {
    const untouched = {
      template: "document",
      designResets: { layoutCustomized: false, appearanceCustomized: false, resetLayout: vi.fn(), resetAppearance: vi.fn() },
    } as const;
    const libraryShown = () => document.querySelectorAll(".recipe-template-option").length > 0;

    // Until the book is known, the design: no library flashing up on a reload.
    renderPanel({ ...untouched, bookKey: null });
    expect(libraryShown()).toBe(false);
    cleanup();

    renderPanel({ ...untouched, bookKey: "pea-soup-book" });
    expect(libraryShown()).toBe(true);
    cleanup();

    // A reload, nothing picked: the design, not the library again.
    renderPanel({ ...untouched, bookKey: "pea-soup-book" });
    expect(libraryShown()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Change theme" }));
    expect(libraryShown()).toBe(true);
    cleanup();

    // Another new book still starts on the themes.
    renderPanel({ ...untouched, bookKey: "cake-book" });
    expect(libraryShown()).toBe(true);
  });

  it("opens on the design once the starting theme has been changed", () => {
    renderPanel({ template: "document" });
    expect(document.querySelectorAll(".recipe-template-option")).toHaveLength(0);
  });

  it("puts a card's print size first in Layout, and no crown on the whole panel", () => {
    renderPanel({ cookbookMode: false, customizeProMarked: true });
    expect(document.querySelector(".print-format-toggle")).toBeNull();
    expect(document.querySelector(".recipe-design-panel__header .pro-badge")).toBeNull();
    fireEvent.click(tab("Layout"));
    expect(document.querySelector(".print-format-toggle")).toBeTruthy();
  });

  it("offers a card's Photos on Layout for one card on a free account, photo or not", () => {
    for (const anyRecipeHasImage of [true, false]) {
      renderPanel({
        cookbookMode: false,
        anyRecipeHasImage,
        access: accessFor(OWNS_NOTHING, { kind: "cards" } as never),
      });
      fireEvent.click(tab("Layout"));
      expect(screen.getByRole("radiogroup", { name: "Photos" })).toBeTruthy();
      cleanup();
    }
  });
});
