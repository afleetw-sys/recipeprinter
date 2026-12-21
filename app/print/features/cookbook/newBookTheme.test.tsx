// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBookSettings } from "@/app/print/state/bookSettings";
import { usePageDialogsState } from "@/app/print/state/uiState";
import { DEFAULT_COOKBOOK_TEMPLATE } from "@/lib/premiumTemplates";
import { DEFAULT_THEME_LOOK, isCustomized, lookFor, type ThemeLooks } from "@/lib/themeLooks";
import { RECIPE_PRINT_TEMPLATE_OPTIONS } from "@/lib/printTemplates";
import type { RecipePrintTemplate } from "@/types/recipe";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/adTags", () => ({ reportCookbookCreated: vi.fn() }));

// The book's settings and the page's dialogs are the real stores; the rest of
// the page is still.
const page = vi.hoisted(() => ({ settings: null as unknown, dialogs: null as unknown }));
const projectMeta = new Proxy({ meta: { sections: [] } } as Record<string, unknown>, {
  // Every setter a no-op; `restoreCookbook` returning nothing makes a new book.
  get: (target, key: string) => (key in target ? target[key] : (target[key] = vi.fn())),
});
vi.mock("@/app/print/state/stores", () => ({
  usePageDialogsStore: () => page.dialogs,
  useDeckFocusStore: () => ({ followImportAfterScaffoldRef: { current: false }, setFollowImportTick: vi.fn(), setPendingFocusNavId: vi.fn() }),
  useBookSettingsStore: () => page.settings,
  useProjectMetaStore: () => projectMeta,
  usePrintJobStore: () => ({ items: [], removeFromJob: vi.fn() }),
}));

import { useCookbookBuild } from "@/app/print/features/cookbook/useCookbookBuild";

let settings: ReturnType<typeof useBookSettings>;
let startBook: () => void = () => {};

function NewBook() {
  settings = useBookSettings({ get: () => null });
  page.settings = settings;
  page.dialogs = usePageDialogsState();
  const { beginCookbookBuild } = useCookbookBuild({
    coverPhotoCandidates: [],
    setCookbookBuilding: vi.fn(),
    activeNavIndexResetRef: { current: null },
    setBookHiddenUntilBuilt: vi.fn(),
    arrivalAddSource: { current: null },
    cookbookPrice: "$15.99",
  });
  startBook = () => beginCookbookBuild({ offerAfter: true });
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const themes = RECIPE_PRINT_TEMPLATE_OPTIONS.map((option) => option.id as RecipePrintTemplate);
const customized = { fontScale: 1.2, accent: "sage", titleFont: "bistro", background: false } as const;

/**
 * A theme's look (fonts, colour, sizes, layout, background) belongs to the book
 * it was set in. The page holds the device's last looks (lib/printSettings.ts
 * hydrates them on every visit), so a new book used to open wearing whatever
 * the last book or recipe cards had done to its theme (Amelia, 2026-12-20).
 * Whatever came before, a new book opens on the default book theme with every
 * theme as it ships.
 */
describe("a new cookbook's theme", () => {
  it.each([
    { before: "the last book customized the book theme", template: DEFAULT_COOKBOOK_TEMPLATE, looks: { [DEFAULT_COOKBOOK_TEMPLATE]: customized } },
    { before: "cards on another theme, customized", template: "document" as RecipePrintTemplate, looks: { document: customized } },
    { before: "every theme customized", template: themes[themes.length - 1]!, looks: Object.fromEntries(themes.map((id) => [id, customized])) },
  ])("starts on its own defaults when $before", async ({ template, looks }) => {
    render(<NewBook />);
    act(() => {
      settings.setTemplate(template);
      settings.setThemeLooks(looks as ThemeLooks);
    });

    act(() => startBook());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(settings.template).toBe(DEFAULT_COOKBOOK_TEMPLATE);
    expect(settings.themeLook).toEqual(DEFAULT_THEME_LOOK);
    for (const id of themes) expect(isCustomized(lookFor(settings.themeLooks, id)), id).toBe(false);
  });
});
