// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrintConfigPanel } from "@/components/print/PrintConfigPanel";
import { accessFor, OWNS_NOTHING } from "@/lib/access/plans";

/* Recipe design (2026-12-21): one panel, Basics and Customize. Basics is a
 * card's print size and every theme, there to pick from; Customize keeps this
 * theme's colors and fonts apart from the recipes' formatting, which says
 * whose recipes a change applies to. */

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
    ...overrides,
  };
  render(<PrintConfigPanel {...props} />);
  return props;
}

const tab = (name: string) => screen.getByRole("button", { name });

describe("Recipe design panel", () => {
  const themes = () => document.querySelectorAll(".recipe-template-option").length;
  const group = (name: string) => screen.queryByRole("region", { name });

  it("opens on Basics: a card's size and every theme, with no Change button first", () => {
    for (const cookbookMode of [false, true]) {
      renderPanel({ cookbookMode });
      expect(tab("Basics").getAttribute("aria-pressed")).toBe("true");
      expect(themes()).toBeGreaterThan(5);
      expect(screen.queryByRole("button", { name: "Change theme" })).toBeNull();
      // A cookbook's page format is chosen when it's downloaded.
      expect(Boolean(document.querySelector(".print-format-toggle"))).toBe(!cookbookMode);
      // Customize's settings wait under their own tab.
      expect(screen.queryByRole("radiogroup", { name: "Layout" })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Title font/i })).toBeNull();
      cleanup();
    }
  });

  it("stays on the themes through a pick", () => {
    const props = renderPanel();
    fireEvent.click(document.querySelector(".recipe-template-option--garden")!);
    expect(props.setTemplate).toHaveBeenCalledWith("garden");
    expect(themes()).toBeGreaterThan(5);
    expect(props.setMobileDrawer).not.toHaveBeenCalled();
  });

  it("customizes the chosen theme from its tile in Basics, with a way back to the themes", () => {
    renderPanel();
    expect(themes()).toBeGreaterThan(5);
    expect(screen.queryByRole("button", { name: /^Title font/i })).toBeNull();
    fireEvent.click(document.querySelector<HTMLButtonElement>(".recipe-template-customize")!);
    const theme = group("Customize this theme")!;
    expect(themes()).toBe(0);
    expect(within(theme).getByRole("checkbox", { name: /background color/i })).toBeTruthy();
    expect(within(theme).getByRole("button", { name: /^Title font/i })).toBeTruthy();
    expect(within(theme).queryByRole("radiogroup", { name: "Layout" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to themes" }));
    expect(themes()).toBeGreaterThan(5);
  });

  it("sets Customize out in sections every theme shares, each opening and closing", () => {
    renderPanel();
    fireEvent.click(tab("Customize"));
    expect(themes()).toBe(0);
    const toggle = (name: string) => within(group(name)!).getByRole("button", { name });
    // The theme's own colors and fonts aren't here: they're under its tile.
    expect(screen.queryByRole("button", { name: /^Title font/i })).toBeNull();
    // The layout opens; Photos and the words wait closed.
    expect(toggle("Recipe layout").getAttribute("aria-expanded")).toBe("true");
    expect(toggle("Photos").getAttribute("aria-expanded")).toBe("false");
    expect(toggle("Recipe headings & fields").getAttribute("aria-expanded")).toBe("false");
    expect(within(group("Recipe layout")!).getByRole("radiogroup", { name: "Layout" })).toBeTruthy();
    expect(within(group("Recipe layout")!).queryByRole("button", { name: /^Photo placement/ })).toBeNull();

    // Each opens what it holds, and only that.
    expect(screen.queryByRole("button", { name: /^Photo placement/ })).toBeNull();
    fireEvent.click(toggle("Photos"));
    expect(within(group("Photos")!).getByRole("button", { name: /^Photo placement/ })).toBeTruthy();
    expect(screen.queryByTestId("book-headings")).toBeNull();
    fireEvent.click(toggle("Recipe headings & fields"));
    expect(within(group("Recipe headings & fields")!).getByTestId("book-headings")).toBeTruthy();
    fireEvent.click(toggle("Recipe layout"));
    expect(screen.queryByRole("radiogroup", { name: "Layout" })).toBeNull();
  });

  it("resets this theme's own, or everything every theme shares, and only while there's a change", () => {
    const props = renderPanel();
    fireEvent.click(document.querySelector<HTMLButtonElement>(".recipe-template-customize")!);
    fireEvent.click(within(group("Customize this theme")!).getByRole("button", { name: /reset colors and fonts/i }));
    expect(props.designResets.resetAppearance).toHaveBeenCalledTimes(1);
    expect(props.designResets.resetLayout).not.toHaveBeenCalled();
    fireEvent.click(tab("Customize"));
    fireEvent.click(screen.getByRole("button", { name: /reset settings for every theme/i }));
    expect(props.designResets.resetLayout).toHaveBeenCalledTimes(1);
    expect(props.designResets.resetAppearance).toHaveBeenCalledTimes(1);
    cleanup();

    renderPanel({ designResets: { layoutCustomized: false, appearanceCustomized: false, resetLayout: vi.fn(), resetAppearance: vi.fn() } });
    fireEvent.click(document.querySelector<HTMLButtonElement>(".recipe-template-customize")!);
    expect(screen.queryByRole("button", { name: /reset/i })).toBeNull();
    fireEvent.click(tab("Customize"));
    expect(screen.queryByRole("button", { name: /reset/i })).toBeNull();
  });

  it("applies the recipe layout to every recipe, or to the selected one only when asked", () => {
    renderPanel({
      recipeScope: { title: "Pea Soup", customized: true, content: <div data-testid="pea-soup-only" /> },
    });
    fireEvent.click(tab("Customize"));
    const applyTo = () => screen.getByRole("button", { name: /apply changes to/i });
    expect(applyTo().textContent).toMatch(/All recipes/);
    expect(screen.queryByTestId("pea-soup-only")).toBeNull();

    fireEvent.click(applyTo());
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Only Pea Soup/ }));
    expect(screen.getByTestId("pea-soup-only")).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Layout" })).toBeNull();
    // The book's Reset isn't one recipe's: that recipe's own sits in its view.
    expect(screen.queryByRole("button", { name: /reset settings for every theme/i })).toBeNull();

    fireEvent.click(applyTo());
    fireEvent.click(screen.getByRole("menuitemradio", { name: /All recipes/ }));
    expect(screen.getByRole("radiogroup", { name: "Layout" })).toBeTruthy();
  });

  it("offers no recipe scope without a recipe to scope to", () => {
    renderPanel();
    fireEvent.click(tab("Customize"));
    expect(screen.queryByRole("button", { name: /apply changes to/i })).toBeNull();
  });

  it("opens a phone's Basics and Customize buttons on their own sheet, without tabs", () => {
    const tabsShown = () => screen.queryByRole("group", { name: "Recipe design" }) !== null;

    renderPanel({ mobileDrawer: "basics", cookbookMode: false });
    expect(screen.getByRole("heading", { name: "Basics" })).toBeTruthy();
    expect(themes()).toBeGreaterThan(5);
    expect(document.querySelector(".print-format-toggle")).toBeTruthy();
    expect(tabsShown()).toBe(false);
    cleanup();

    renderPanel({ mobileDrawer: "customize", cookbookMode: false });
    expect(screen.getByRole("heading", { name: "Customize" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Photos" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Layout" })).toBeTruthy();
    expect(themes()).toBe(0);
    expect(tabsShown()).toBe(false);
    cleanup();

    // A computer's panel keeps its tabs, and no crown on the whole panel.
    renderPanel({ cookbookMode: false, customizeProMarked: true });
    expect(tabsShown()).toBe(true);
    expect(document.querySelector(".recipe-design-panel__header .pro-badge")).toBeNull();
  });

  it("offers a card's Photos under Customize for one card on a free account, photo or not", () => {
    for (const anyRecipeHasImage of [true, false]) {
      renderPanel({
        cookbookMode: false,
        anyRecipeHasImage,
        access: accessFor(OWNS_NOTHING, { kind: "cards" } as never),
      });
      fireEvent.click(tab("Customize"));
      fireEvent.click(screen.getByRole("button", { name: "Photos" }));
      expect(screen.getByRole("button", { name: /^Photo placement/ })).toBeTruthy();
      cleanup();
    }
  });
});
