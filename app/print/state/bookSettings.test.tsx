// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useBookSettings } from "@/app/print/state/bookSettings";
import { layoutOfLook, lookFor } from "@/lib/themeLooks";
import type { PrintProjectSettings } from "@/types/recipe";

/* Recipe design on the print page's settings store: a theme the cook picks
 * takes the book's layout with it and brings its own appearance; opening a
 * saved book shows it exactly as it was saved, with nothing carried. */

const params = { get: (name: string) => (name === "template" ? "bistro" : null) };

function setUp() {
  return renderHook(() => useBookSettings(params));
}

describe("recipe design in the settings store", () => {
  it("keeps the cook's layout across theme switches and each theme's own appearance", () => {
    const { result } = setUp();
    act(() => {
      result.current.setFontScale(1.2);
      result.current.setRecipeLayout("stacked");
      result.current.setPhotoScale(0.9);
      result.current.setBackground(false);
    });
    act(() => result.current.chooseTemplate("classic"));
    expect(result.current.template).toBe("classic");
    expect(layoutOfLook(result.current.themeLook)).toMatchObject({ fontScale: 1.2, stacked: true, photoScale: 0.9 });
    act(() => result.current.setAccent("forest"));
    act(() => result.current.setFontScale(0.92));
    act(() => result.current.chooseTemplate("bistro"));
    // Bistro's background choice came back; Classic's accent stayed Classic's;
    // the text size changed in Classic is the book's.
    expect(result.current.themeLook.background).toBe(false);
    expect(result.current.themeLook.accent).toBeNull();
    expect(result.current.themeLook.fontScale).toBe(0.92);
    expect(lookFor(result.current.themeLooks, "classic").accent).toBe("forest");
  });

  it("resets layout and appearance separately", () => {
    const { result } = setUp();
    act(() => {
      result.current.setFontScale(1.1);
      result.current.setBackground(false);
    });
    act(() => result.current.resetLayout());
    expect(result.current.themeLook.fontScale).toBe(1);
    expect(result.current.themeLook.background).toBe(false);
    act(() => result.current.setFontScale(1.1));
    act(() => result.current.resetAppearance());
    expect(result.current.themeLook.fontScale).toBe(1.1);
    expect(result.current.themeLook.background).toBeNull();
  });

  it("opens a saved book with each theme exactly as saved, nothing carried", () => {
    const { result } = setUp();
    act(() => result.current.setFontScale(1.2));
    const saved = {
      cardSize: "letter",
      template: "garden",
      doubleSided: true,
      showCutLines: false,
      showPhoto: true,
      showSourceUrl: true,
      // A book saved before recipe design, with a different layout per theme.
      themeLooks: { garden: { fontScale: 0.85 }, bistro: { fontScale: 1.1, stacked: true } },
    } as unknown as PrintProjectSettings;
    act(() => result.current.applySaved(saved));
    expect(result.current.template).toBe("garden");
    expect(result.current.themeLook.fontScale).toBe(0.85);
    expect(lookFor(result.current.themeLooks, "bistro")).toMatchObject({ fontScale: 1.1, stacked: true });
    // The first switch after opening carries what the cook sees.
    act(() => result.current.chooseTemplate("bistro"));
    expect(result.current.themeLook).toMatchObject({ fontScale: 0.85, stacked: false });
  });
});
