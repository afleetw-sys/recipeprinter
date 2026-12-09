import { describe, expect, it } from "vitest";
import { jobWithAdded, jobWithout } from "@/lib/book/document";

/* The print job's edits, which the print page used to write inline as
 * `[...(current ?? []), ...ids]` and `(current ?? []).filter(...)`. An edit
 * that arrives before the job has hydrated (`null`) starts from empty, as
 * those did, and nothing else in the job moves. */

describe("editing the print job", () => {
  it("adds at the end and removes only the named ids, keeping the order, from a job or from none", () => {
    for (const job of [null, [], ["a", "page-1", "b"]] as const) {
      const before = job ?? [];
      expect(jobWithAdded(job, ["c", "d"])).toEqual([...before, "c", "d"]);
      expect(jobWithout(job, new Set(["a", "missing"]))).toEqual(before.filter((id) => id !== "a"));
      expect(jobWithout(job, [])).toEqual([...before]);
    }
  });
});
