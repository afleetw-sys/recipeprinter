import { describe, expect, it } from "vitest";
import { isCustomized, isProCustomized, lookFor, normalizeThemeLooks, showsBackground, withLook } from "@/lib/themeLooks";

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
