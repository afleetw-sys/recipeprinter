import { describe, expect, it } from "vitest";
import { PARSE_ROUTE_BUDGET_MS } from "@/lib/importBudget";
import { URL_IMPORT_DEADLINE_MS } from "@/lib/parser";

/* The browser gave up on a link import at 75 s while /api/parse kept working
 * to 85 s, so an import the server finished at 80 s was thrown away (and its
 * parse still billed) with "That took too long" (M3). The browser has to wait
 * at least as long as the route can take, plus the trip back. */
describe("a link import's deadlines", () => {
  it("the browser outlasts the route's own budget", () => {
    expect(URL_IMPORT_DEADLINE_MS).toBeGreaterThanOrEqual(PARSE_ROUTE_BUDGET_MS + 2_000);
  });
});
