import { describe, expect, it } from "vitest";
import { shareInFlight } from "@/lib/shareInFlight";

/* Six callers read the whole projects list (the Projects page, the project
 * count, linked recipes, the Your-recipes picker, cookbook purchases, the
 * duplicate check), often in the same moment on one page, and each went to
 * the server for its own copy (A-9). Callers asking at the same time share one
 * read; one asking after it has answered gets a fresh one. */
describe("shareInFlight", () => {
  it("shares a call in flight per key, calls afresh once it has settled, and shares a failure only with those already waiting", async () => {
    let calls = 0;
    let fail = false;
    const read = (key: string) =>
      shareInFlight(`summaries:${key}`, async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 1));
        if (fail) throw new Error("unavailable");
        return [key, calls];
      });

    const [a, b] = await Promise.all([read("user-1"), read("user-1")]);
    expect(a).toBe(b);
    expect(calls).toBe(1);

    await read("user-1");
    expect(calls).toBe(2);

    await Promise.all([read("user-1"), read("user-2")]);
    expect(calls).toBe(4);

    fail = true;
    await expect(Promise.all([read("user-1"), read("user-1")])).rejects.toThrow("unavailable");
    expect(calls).toBe(5);
    fail = false;
    await expect(read("user-1")).resolves.toEqual(["user-1", 6]);
  });
});
