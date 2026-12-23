import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Browser tests run once, in the merge queue. The queue's rule needs checks
// named "e2e (1)" to "e2e (3)" on the pull request too, so stand-ins report
// them there without testing anything. A stand-in that also ran in the queue
// would let a broken build through to production as tested.

const workflow = readFileSync(".github/workflows/ci.yml", "utf8");

/** One job's text: from its name to the next line indented as little. */
function job(name: string): string {
  const [, rest = ""] = workflow.split(`\n  ${name}:\n`);
  return rest.split(/\n {2}\S/)[0];
}
const setting = (text: string, key: string) => text.match(new RegExp(`^\\s+${key}: (.+)$`, "m"))?.[1];

describe("CI's browser tests", () => {
  it("are real everywhere but on a pull request, where only the stand-ins report", () => {
    expect(setting(job("e2e"), "if")).toBe("github.event_name != 'pull_request'");
    expect(job("e2e")).toContain("npm run test:e2e");
    expect(setting(job("e2e-in-queue"), "if")).toBe("github.event_name == 'pull_request'");
  });

  it("have a stand-in for each machine, under the name the queue's rule needs", () => {
    expect(setting(job("e2e"), "shard")).toBe("[1, 2, 3]");
    expect(setting(job("e2e-in-queue"), "shard")).toBe("[1, 2, 3]");
    expect(setting(job("e2e-in-queue"), "name")).toBe("e2e (${{ matrix.shard }})");
  });
});
