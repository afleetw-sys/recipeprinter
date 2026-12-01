import { describe, expect, it } from "vitest";
import {
  BLACK_FRIDAY_ENDS_AT_MS,
  BLACK_FRIDAY_LAST_DAY_FROM_MS,
  isBlackFridayLive,
} from "./blackFriday";

/** Weekday and wall-clock time of an instant in Eastern time. */
function eastern(ms: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(ms))
      .map((part) => [part.type, part.value]),
  );
  return { weekday: parts.weekday, time: `${parts.hour}:${parts.minute}` };
}

// The banner says "until Sunday", then "ends tonight" on the last day. The sale
// was set to end on "Sun Nov 30", which in 2026 is a Monday, so on the real
// Sunday it still said "until Sunday" and ran a day past it (Amelia,
// 2026-11-29: through midnight tonight, Eastern).
describe("Black Friday sale end", () => {
  it("runs through the end of a Sunday, Eastern, and says 'ends tonight' all that day", () => {
    // Ends at midnight Eastern, as Sunday turns into Monday.
    expect(eastern(BLACK_FRIDAY_ENDS_AT_MS)).toEqual({ weekday: "Mon", time: "00:00" });
    expect(eastern(BLACK_FRIDAY_ENDS_AT_MS - 1).weekday).toBe("Sun");

    // "Ends tonight" starts at midnight Eastern the same Sunday.
    expect(eastern(BLACK_FRIDAY_LAST_DAY_FROM_MS)).toEqual({ weekday: "Sun", time: "00:00" });
    expect(eastern(BLACK_FRIDAY_LAST_DAY_FROM_MS - 1).weekday).toBe("Sat");

    expect(isBlackFridayLive(BLACK_FRIDAY_ENDS_AT_MS - 1)).toBe(true);
    expect(isBlackFridayLive(BLACK_FRIDAY_ENDS_AT_MS)).toBe(false);
  });
});
