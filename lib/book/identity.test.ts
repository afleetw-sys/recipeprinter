import { describe, expect, it } from "vitest";
import { NO_IDENTITY, saveTarget, transition, type BookIdentity, type IdentityEvent } from "@/lib/book/identity";

/* Which document a working copy is (A-1). Every transition, and every event
 * the model calls impossible: each is a way a book could be written somewhere
 * it doesn't belong (another account, another document). */

function run(events: IdentityEvent[], from: BookIdentity = NO_IDENTITY) {
  const anomalies: string[] = [];
  let state = from;
  for (const event of events) {
    const next = transition(state, event);
    if (next.anomaly) anomalies.push(`${event.type}: ${next.anomaly}`);
    state = next.state;
  }
  return { state, anomalies };
}

type ForAccount<E> = E extends { account: string } ? Omit<E, "account"> : never;
const alice = (event: ForAccount<IdentityEvent>) => ({ ...event, account: "alice" }) as IdentityEvent;

describe("which document a working copy is", () => {
  it("a draft is checked, saved for the first time, and stays that document", () => {
    const { state, anomalies } = run([
      { type: "account_changed", account: "alice" },
      { type: "checked", account: "alice" },
      alice({ type: "attached", id: "book-1", revision: 1, how: "saved" }),
      alice({ type: "attached", id: "book-1", revision: 2, how: "saved" }),
    ]);
    expect(state).toEqual({ account: "alice", attachedId: "book-1", revision: 2, checked: true, everKept: "book-1" });
    expect(anomalies).toEqual([]);
    expect(saveTarget(state, "working-1")).toBe("book-1");
  });

  it("opening, recovering and reattaching each attach, and a draft saves to its own id", () => {
    for (const how of ["opened", "recovered", "reattached", "reattached_unsaved"] as const) {
      const { state, anomalies } = run([
        { type: "account_changed", account: "alice" },
        alice({ type: "attached", id: "book-1", revision: 4, how }),
        { type: "checked", account: "alice" },
      ]);
      expect(state, how).toMatchObject({ attachedId: "book-1", revision: 4, checked: true, everKept: "book-1" });
      expect(anomalies, how).toEqual([]);
    }
    expect(saveTarget(NO_IDENTITY, "working-1")).toBe("working-1");
  });

  it("a conflict's re-read revision is kept, attached or not", () => {
    const { state, anomalies } = run([
      { type: "account_changed", account: "alice" },
      { type: "checked", account: "alice" },
      alice({ type: "revision_reread", revision: 9 }),
    ]);
    expect(state).toMatchObject({ attachedId: null, revision: 9 });
    expect(anomalies).toEqual([]);
  });

  it("an emptied card job becomes a draft again but is still one the cook kept", () => {
    const { state, anomalies } = run([
      { type: "account_changed", account: "alice" },
      { type: "checked", account: "alice" },
      alice({ type: "attached", id: "cards-1", revision: 3, how: "saved" }),
      alice({ type: "detached", id: "cards-1" }),
    ]);
    expect(state).toEqual({ account: "alice", attachedId: null, revision: 0, checked: true, everKept: "cards-1" });
    expect(anomalies).toEqual([]);
  });

  it("a different account starts from nothing: no document, no check, nothing kept", () => {
    const { state } = run([
      { type: "account_changed", account: "alice" },
      { type: "checked", account: "alice" },
      alice({ type: "attached", id: "book-1", revision: 2, how: "saved" }),
      { type: "account_changed", account: "bob" },
    ]);
    expect(state).toEqual({ ...NO_IDENTITY, account: "bob" });
  });

  it("names every event that would write a book where it doesn't belong", () => {
    const attached = run([
      { type: "account_changed", account: "alice" },
      { type: "checked", account: "alice" },
      alice({ type: "attached", id: "book-1", revision: 2, how: "saved" }),
    ]).state;
    const bobs = run([{ type: "account_changed", account: "bob" }]).state;
    expect(
      [
        run([alice({ type: "attached", id: "book-1", revision: 2, how: "reattached" })], bobs),
        run([alice({ type: "revision_reread", revision: 5 })], bobs),
        run([{ type: "checked", account: "alice" }], bobs),
        run([alice({ type: "attached", id: "book-2", revision: 1, how: "saved" })], attached),
        run([alice({ type: "attached", id: "book-2", revision: 1, how: "reattached" })], attached),
        // Opening another book from its link is a switch the cook asked for.
        run([alice({ type: "attached", id: "book-2", revision: 1, how: "opened" })], attached),
        run([alice({ type: "detached", id: "book-2" })], attached),
        run([alice({ type: "attached", id: "book-1", revision: 1, how: "saved" })], run([{ type: "account_changed", account: "alice" }]).state),
      ].map(({ anomalies }) => anomalies),
    ).toEqual([
      ["attached: other_account"],
      ["revision_reread: other_account"],
      ["checked: other_account"],
      ["attached: switched_document"],
      ["attached: switched_document"],
      [],
      ["detached: detached_other"],
      ["attached: saved_unchecked"],
    ]);
  });
});
