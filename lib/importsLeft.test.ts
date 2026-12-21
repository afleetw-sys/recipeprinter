import { describe, expect, test } from "vitest";
import { importAllowanceLine, usageRingFor } from "@/lib/freeImports";

/**
 * The account avatar's ring and the account menu with bought imports
 * (Amelia, 2026-12-21: with 10 of 10 free used and 24 bought left, the ring
 * was full and red, a warning about nothing). The menu counts every import
 * left; the ring shows the free allowance only while it's being used.
 */
const RESET = Date.UTC(2027, 0, 9, 12);

describe("imports left, wherever they came from", () => {
  test("the ring follows the free allowance, steps aside while bought imports cover it, and warns only when every import is nearly gone", () => {
    // Amelia's rule: free ones used up with bought ones left, no ring at all;
    // using free ones again (after the reset), the normal ring; free ones used
    // up and no bought ones left, the full red ring. Never red while bought
    // imports remain.
    const cases: { used: number; extra: number; ring: number | null; warns: boolean }[] = [
      { used: 0, extra: 0, ring: null, warns: false },
      { used: 4, extra: 0, ring: 4, warns: false },
      { used: 9, extra: 0, ring: 9, warns: true },
      { used: 10, extra: 0, ring: 10, warns: true },
      { used: 10, extra: 24, ring: null, warns: false },
      { used: 10, extra: 1, ring: null, warns: false },
      { used: 0, extra: 24, ring: null, warns: false },
      { used: 4, extra: 25, ring: 4, warns: false },
      { used: 9, extra: 3, ring: 9, warns: false },
    ];
    for (const { used, extra, ring, warns } of cases) {
      const drawn = usageRingFor({ used, limit: 10 }, extra);
      expect(drawn?.used ?? null, `${used} used, ${extra} bought`).toBe(ring);
      expect(drawn?.warn ?? false, `${used} used, ${extra} bought`).toBe(warns);
    }
    expect(usageRingFor(null, 24)).toBeNull();
  });

  test("the menu leads with how many are left in all, and only then when the free ones reset", () => {
    expect(importAllowanceLine({ used: 10, limit: 10, nextFreeAt: RESET }, 24).lead).toContain("24");
    expect(importAllowanceLine({ used: 4, limit: 10, nextFreeAt: RESET }, 0).lead).toContain("6");
    expect(importAllowanceLine({ used: 4, limit: 10, nextFreeAt: RESET }, 25).lead).toContain("31");
    expect(importAllowanceLine({ used: 4, limit: 10, nextFreeAt: RESET }, 0).detail).toBeDefined();
    expect(importAllowanceLine({ used: 4, limit: 10, nextFreeAt: null }, 0).detail).toBeUndefined();
    // Nothing used and nothing bought: the allowance, as before.
    expect(importAllowanceLine(null, 0)).toEqual(importAllowanceLine({ used: 0, limit: 10, nextFreeAt: null }, 0));
  });
});
