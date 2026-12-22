import { describe, expect, it } from "vitest";
import {
  carryLayout,
  isAppearanceCustomized,
  isCustomized,
  isLayoutCustomized,
  isProCustomized,
  layoutOfLook,
  lookFor,
  normalizeThemeLooks,
  showsBackground,
  withLook,
  withoutAppearance,
  withoutLayout,
} from "@/lib/themeLooks";

describe("theme background color", () => {
  it("defaults off on recipe cards and on in a cookbook, for old and untouched themes", () => {
    for (const looks of [{}, normalizeThemeLooks({ typewriter: {} }, {})]) {
      const look = lookFor(looks, "typewriter");
      expect(look.background).toBeNull();
      expect(showsBackground(look, "typewriter", false)).toBe(false);
      expect(showsBackground(look, "typewriter", true)).toBe(true);
    }
    // A theme that's white anyway has nothing to turn off.
    expect(showsBackground(lookFor({}, "classic"), "classic", false)).toBe(true);
  });

  it("keeps the cook's pick per theme over the default, and Reset clears it", () => {
    const on = withLook({}, "typewriter", { background: true });
    expect(on).toEqual({ typewriter: { background: true } });
    expect(showsBackground(lookFor(on, "typewriter"), "typewriter", false)).toBe(true);
    expect(isCustomized(lookFor(on, "typewriter"))).toBe(true);
    expect(isProCustomized(lookFor(on, "typewriter"))).toBe(false);

    const off = withLook({}, "typewriter", { background: false });
    expect(showsBackground(lookFor(off, "typewriter"), "typewriter", true)).toBe(false);
    expect(lookFor(off, "winter").background).toBeNull();

    expect(withLook(on, "typewriter", { background: null })).toEqual({});
  });

  it("reads the saved value defensively", () => {
    expect(lookFor(normalizeThemeLooks({ typewriter: { background: false } }, {}), "typewriter").background).toBe(false);
    expect(lookFor(normalizeThemeLooks({ typewriter: { background: true } }, {}), "typewriter").background).toBe(true);
    expect(lookFor(normalizeThemeLooks({ typewriter: { background: "false" } }, {}), "typewriter").background).toBeNull();
    expect(normalizeThemeLooks({ winter: { background: false } }, {})).toEqual({});
    expect(withLook({}, "document", { background: false })).toEqual({});
  });
});

describe("recipe layout", () => {
  const layoutOf = (looks: Parameters<typeof lookFor>[0]) => {
    const look = lookFor(looks, "classic");
    return look.stacked ? "stacked" : look.sideBySide ? "side" : "auto";
  };

  it("reads every stored form: none (Auto), the old Stacked, the new Side by side", () => {
    expect(layoutOf(normalizeThemeLooks(undefined, {}))).toBe("auto");
    expect(layoutOf(normalizeThemeLooks({ classic: {} }, {}))).toBe("auto");
    expect(layoutOf(normalizeThemeLooks({ classic: { stacked: true } }, {}))).toBe("stacked");
    expect(layoutOf(normalizeThemeLooks({ classic: { sideBySide: true } }, {}))).toBe("side");
    // Never written together; if both ever are, Stacked wins, as a release
    // that knows only `stacked` would read it.
    expect(layoutOf(normalizeThemeLooks({ classic: { stacked: true, sideBySide: true } }, {}))).toBe("stacked");
    expect(layoutOf(normalizeThemeLooks({ classic: { sideBySide: "yes" } }, {}))).toBe("auto");
  });

  it("stores each choice as one key, and Auto as nothing", () => {
    expect(withLook({}, "classic", { stacked: true, sideBySide: false })).toEqual({ classic: { stacked: true } });
    expect(withLook({}, "classic", { stacked: false, sideBySide: true })).toEqual({ classic: { sideBySide: true } });
    const side = withLook({}, "classic", { stacked: false, sideBySide: true });
    expect(withLook(side, "classic", { stacked: false, sideBySide: false })).toEqual({});
    expect(withLook(side, "classic", { stacked: true, sideBySide: false })).toEqual({ classic: { stacked: true } });
  });

  it("is Pro either way, and Auto is not", () => {
    expect(isProCustomized(lookFor({ classic: { stacked: true } }, "classic"))).toBe(true);
    expect(isProCustomized(lookFor({ classic: { sideBySide: true } }, "classic"))).toBe(true);
    expect(isProCustomized(lookFor({}, "classic"))).toBe(false);
  });
});

describe("recipe design: appearance stays with its theme, layout follows the book", () => {
  // A Bistro book the cook has formatted (bigger text, Stacked, smaller
  // photos) and styled (Bistro's background off, its own fonts).
  const bistro = withLook({}, "bistro", {
    fontScale: 1.1,
    photoScale: 0.9,
    stacked: true,
    background: false,
    titleFont: "lora",
  });

  it("carries every layout choice to the new theme and keeps the new theme's appearance", () => {
    for (const layout of [
      { fontScale: 1.2, photoScale: 1.1, stacked: true, sideBySide: false },
      { fontScale: 0.85, photoScale: 1, stacked: false, sideBySide: true },
      { fontScale: 1, photoScale: 0.9, stacked: false, sideBySide: false },
    ] as const) {
      const from = withLook({ garden: { accent: undefined, background: true, textFont: "creepster" } }, "bistro", layout);
      const to = lookFor(carryLayout(from, "bistro", "garden"), "garden");
      expect(layoutOfLook(to)).toMatchObject(layout);
      expect(to.background).toBe(true);
      expect(to.textFont).toBe("creepster");
      // The theme left behind is untouched.
      expect(lookFor(carryLayout(from, "bistro", "garden"), "bistro")).toEqual(lookFor(from, "bistro"));
    }
  });

  it("brings a theme's own appearance back when the cook returns to it", () => {
    let looks = carryLayout(bistro, "bistro", "classic");
    looks = withLook(looks, "classic", { accent: "forest" });
    looks = carryLayout(looks, "classic", "bistro");
    const back = lookFor(looks, "bistro");
    expect(back.background).toBe(false);
    expect(back.titleFont).toBe("lora");
    expect(back.accent).toBeNull();
    expect(lookFor(looks, "classic").accent).toBe("forest");
  });

  it("keeps a layout changed in another theme when the cook returns", () => {
    let looks = carryLayout(bistro, "bistro", "classic");
    looks = withLook(looks, "classic", { fontScale: 0.85, stacked: false, sideBySide: true });
    looks = carryLayout(looks, "classic", "bistro");
    expect(layoutOfLook(lookFor(looks, "bistro"))).toMatchObject({ fontScale: 0.85, stacked: false, sideBySide: true });
  });

  it("moves art size only between themes that have art to size", () => {
    const garden = withLook({ christmas: { artScale: 0.85 } }, "garden", { artScale: 1.15 });
    expect(lookFor(carryLayout(garden, "garden", "christmas"), "christmas").artScale).toBe(1.15);
    // Bistro has no art to size, so Christmas keeps its own.
    expect(lookFor(carryLayout(carryLayout(garden, "garden", "bistro"), "bistro", "christmas"), "christmas").artScale).toBe(0.85);
  });

  it("stores a carried default layout as nothing, in the shape every release reads", () => {
    const looks = carryLayout({ garden: { fontScale: 1.2 } }, "bistro", "garden");
    expect(looks).toEqual({});
    expect(normalizeThemeLooks(carryLayout(bistro, "bistro", "garden"), {})).toEqual(carryLayout(bistro, "bistro", "garden"));
  });

  it("resets layout and appearance apart", () => {
    const noLayout = lookFor(withoutLayout(bistro, "bistro"), "bistro");
    expect(isLayoutCustomized(noLayout)).toBe(false);
    expect(noLayout.background).toBe(false);
    expect(noLayout.titleFont).toBe("lora");
    const noAppearance = lookFor(withoutAppearance(bistro, "bistro"), "bistro");
    expect(isAppearanceCustomized(noAppearance)).toBe(false);
    expect(layoutOfLook(noAppearance)).toMatchObject({ fontScale: 1.1, photoScale: 0.9, stacked: true });
    expect(withoutAppearance(withoutLayout(bistro, "bistro"), "bistro")).toEqual({});
  });
});
