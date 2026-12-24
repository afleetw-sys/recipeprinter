// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrintConfigPanel } from "@/components/print/PrintConfigPanel";
import type { ProChange } from "@/lib/access/proChanges";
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
    layoutExtras: <div data-testid="book-headings" />,
    customizePro: null,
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

  it("opens Layout at Photo size each time a Photo dialog asks for it", () => {
    const props = renderPanel();
    cleanup();
    const { rerender } = render(<PrintConfigPanel {...props} photoSizeRequest={0} />);
    expect(tab("Basics").getAttribute("aria-pressed")).toBe("true");
    for (const photoSizeRequest of [1, 2]) {
      rerender(<PrintConfigPanel {...props} photoSizeRequest={photoSizeRequest} />);
      expect(tab("Layout").getAttribute("aria-pressed")).toBe("true");
      expect(within(group("Photos")!).getByRole("button", { name: /photo size/i })).toBeTruthy();
      fireEvent.click(tab("Basics"));
    }
  });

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

  it("customizes the chosen theme from its tile or the list's heading, with a way back to the themes", () => {
    const ways = {
      tile: () => document.querySelector<HTMLButtonElement>(".recipe-template-customize")!,
      heading: () => screen.getByRole("button", { name: "Customize this theme" }),
    };
    for (const [way, button] of Object.entries(ways)) {
      cleanup();
      renderPanel();
      expect(themes(), way).toBeGreaterThan(5);
      expect(screen.queryByRole("button", { name: /^Title font/i })).toBeNull();
      fireEvent.click(button());
      const theme = group("Customize this theme")!;
      expect(themes(), way).toBe(0);
      expect(within(theme).getByRole("checkbox", { name: /background color/i })).toBeTruthy();
      expect(within(theme).getByRole("button", { name: /^Title font/i })).toBeTruthy();
      expect(within(theme).queryByRole("radiogroup", { name: "Layout" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Back to themes" }));
      expect(themes(), way).toBeGreaterThan(5);
    }
  });

  it("sets Layout out for every theme, with headings & fields a page of their own", () => {
    renderPanel();
    fireEvent.click(tab("Layout"));
    expect(themes()).toBe(0);
    // The theme's own colors and fonts aren't here: they're under its tile.
    expect(screen.queryByRole("button", { name: /^Title font/i })).toBeNull();
    expect(within(group("Recipe layout")!).getByRole("radiogroup", { name: "Layout" })).toBeTruthy();
    expect(within(group("Recipe layout")!).queryByRole("button", { name: /^Photo placement/ })).toBeNull();
    expect(within(group("Photos")!).getByRole("button", { name: /^Photo placement/ })).toBeTruthy();
    expect(screen.queryByTestId("book-headings")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Recipe headings & fields" }));
    expect(within(group("Recipe headings & fields")!).getByTestId("book-headings")).toBeTruthy();
    expect(group("Photos")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to Layout" }));
    expect(screen.queryByTestId("book-headings")).toBeNull();
    expect(group("Photos")).toBeTruthy();
  });

  it("resets this theme's own colors and fonts, only while there's a change; Layout has no Reset", () => {
    const props = renderPanel();
    fireEvent.click(document.querySelector<HTMLButtonElement>(".recipe-template-customize")!);
    fireEvent.click(screen.getByRole("button", { name: /reset/i }));
    expect(props.designResets.resetAppearance).toHaveBeenCalledTimes(1);
    // Fixed to the panel's foot: it isn't in what scrolls.
    expect(document.querySelector(".recipe-config-panel__scroll .recipe-customize__reset")).toBeNull();
    expect(props.designResets.resetLayout).not.toHaveBeenCalled();
    fireEvent.click(tab("Layout"));
    expect(screen.queryByRole("button", { name: /reset/i })).toBeNull();
    expect(props.designResets.resetLayout).not.toHaveBeenCalled();
    cleanup();

    renderPanel({ designResets: { layoutCustomized: false, appearanceCustomized: false, resetLayout: vi.fn(), resetAppearance: vi.fn() } });
    fireEvent.click(document.querySelector<HTMLButtonElement>(".recipe-template-customize")!);
    expect(screen.queryByRole("button", { name: /reset/i })).toBeNull();
    fireEvent.click(tab("Layout"));
    expect(screen.queryByRole("button", { name: /reset/i })).toBeNull();
  });

  it("offers Photo size only while the photos have a place, cards and cookbooks", () => {
    const photoSize = () => screen.queryByRole("button", { name: /^(Recipe )?photo size/i });
    for (const cookbookMode of [false, true]) {
      for (const [bookPhotoStyle, shown] of [["card", true], ["none", false], [null, true]] as const) {
        renderPanel({ cookbookMode, bookPhotoStyle });
        fireEvent.click(tab("Layout"));
        expect(Boolean(photoSize()), `${cookbookMode ? "cookbook" : "cards"} ${bookPhotoStyle}`).toBe(shown);
        cleanup();
      }
    }
    renderPanel({ cookbookMode: true, bookPhotoStyle: "above" });
    fireEvent.click(tab("Layout"));
    expect(photoSize()).toBeTruthy();
  });

  it("sets Layout for the whole book: no settings for one recipe", () => {
    renderPanel();
    fireEvent.click(tab("Layout"));
    expect(screen.queryByRole("button", { name: /apply changes to/i })).toBeNull();
  });

  it("opens each phone button on its own sheet, without tabs: a card's Size and Theme apart", () => {
    const tabsShown = () => screen.queryByRole("group", { name: "Recipe design" }) !== null;
    const sizeShown = () => document.querySelector(".print-format-toggle") !== null;

    renderPanel({ mobileDrawer: "size", cookbookMode: false });
    expect(screen.getByRole("heading", { name: "Size" })).toBeTruthy();
    expect(sizeShown()).toBe(true);
    expect(themes()).toBe(0);
    expect(tabsShown()).toBe(false);
    cleanup();

    renderPanel({ mobileDrawer: "theme", cookbookMode: false });
    expect(screen.getByRole("heading", { name: "Theme" })).toBeTruthy();
    expect(themes()).toBeGreaterThan(5);
    // The chosen tile's Customize, and none over the list.
    expect(screen.queryByRole("button", { name: "Customize this theme" })).toBeNull();
    expect(document.querySelector(".recipe-template-customize")).toBeTruthy();
    expect(sizeShown()).toBe(false);
    expect(tabsShown()).toBe(false);
    cleanup();

    renderPanel({ mobileDrawer: "basics", cookbookMode: true });
    expect(screen.getByRole("heading", { name: "Basics" })).toBeTruthy();
    expect(themes()).toBeGreaterThan(5);
    expect(tabsShown()).toBe(false);
    cleanup();

    renderPanel({ mobileDrawer: "customize", cookbookMode: false });
    expect(screen.getByRole("heading", { name: "Layout" })).toBeTruthy();
    expect(group("Photos")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Layout" })).toBeTruthy();
    expect(themes()).toBe(0);
    expect(tabsShown()).toBe(false);
    cleanup();

    // A computer's panel keeps its tabs, and no crown on the whole panel.
    renderPanel({ cookbookMode: false, customizePro: { changes: ["accent", "scale"], onUpgrade: vi.fn() } });
    expect(tabsShown()).toBe(true);
    expect(document.querySelector(".recipe-design-panel__header .pro-badge")).toBeNull();
  });

  const crowns = () => [...document.querySelectorAll(".recipe-design-panel .pro-badge")];
  const banner = () => document.querySelector(".pro-change-banner");
  const onCards = (changes: ProChange[], onUpgrade = vi.fn()) => renderPanel({ cookbookMode: false, customizePro: { changes, onUpgrade } });

  it("crowns nothing on Layout until a setting has made the design Pro, then only that setting's name", () => {
    onCards([]);
    fireEvent.click(tab("Layout"));
    expect(crowns()).toHaveLength(0);
    expect(banner()).toBeNull();
    // Not in an open list either.
    fireEvent.click(screen.getByRole("button", { name: /^Photo size/ }));
    expect(document.querySelectorAll("[role=menuitemradio]").length).toBeGreaterThan(1);
    expect(document.querySelector("[role=menuitemradio] .pro-badge")).toBeNull();
    cleanup();

    const names: Array<[ProChange, string]> = [
      ["scale", "Scale"],
      ["textSize", "Scale"],
      ["artSize", "Scale"],
      ["partSize", "Scale"],
      ["stacked", "Layout"],
      ["sideBySide", "Layout"],
      ["photoSize", "Photo size"],
    ];
    for (const [change, name] of names) {
      onCards([change]);
      fireEvent.click(tab("Layout"));
      expect(crowns().map((crown) => crown.parentElement!.textContent), change).toEqual([name]);
      expect(banner(), change).toBeTruthy();
      cleanup();
    }
  });

  it("crowns Customize this theme once the theme is changed, in and out of it", () => {
    for (const change of ["accent", "bandColor", "utensil", "titleFont", "bodyFont"] as const) {
      onCards([change]);
      const customize = screen.getByRole("button", { name: "Customize this theme" });
      expect(customize.querySelector(".pro-badge"), change).toBeTruthy();
      expect(banner(), change).toBeNull();
      fireEvent.click(customize);
      expect(crowns().map((crown) => crown.parentElement!.textContent), change).toEqual(["Customize this theme"]);
      expect(banner(), change).toBeTruthy();
      cleanup();
    }
  });

  it("keeps each banner to the settings under it, opens the upgrade, and shows none where customizing is included", () => {
    const onUpgrade = vi.fn();
    onCards(["accent"], onUpgrade);
    fireEvent.click(tab("Layout"));
    expect(banner()).toBeNull();
    fireEvent.click(tab("Basics"));
    fireEvent.click(screen.getByRole("button", { name: "Customize this theme" }));
    fireEvent.click(within(banner() as HTMLElement).getByRole("button"));
    expect(onUpgrade).toHaveBeenCalledTimes(1);
    cleanup();

    renderPanel({ cookbookMode: false, customizePro: null, accent: "x" as never, recipeLayout: "stacked", fontScale: 1.1 });
    fireEvent.click(tab("Layout"));
    expect(crowns()).toHaveLength(0);
    expect(banner()).toBeNull();
  });

  it("offers a card's Photos under Customize for one card on a free account, photo or not", () => {
    for (const anyRecipeHasImage of [true, false]) {
      renderPanel({
        cookbookMode: false,
        anyRecipeHasImage,
        access: accessFor(OWNS_NOTHING, { kind: "cards" } as never),
      });
      fireEvent.click(tab("Layout"));
      expect(screen.getByRole("button", { name: /^Photo placement/ })).toBeTruthy();
      cleanup();
    }
  });
});
