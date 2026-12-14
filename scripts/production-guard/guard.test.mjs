import { describe, expect, it } from "vitest";
import { decide } from "./guard.mjs";

const bash = (command) => decide({ tool_name: "Bash", tool_input: { command } });
const nav = (tool_name, url) => decide({ tool_name, tool_input: { url } });

/**
 * 2026-12-13/14: a Claude session ran a parser evaluation against production.
 * It read production secrets with gcloud and replayed ~320 social links and an
 * AI evaluation on the production parser and OpenAI key, which ran the credits
 * out for customers. These are its commands (secrets never appear in them).
 */
const INCIDENT = [
  `cd /private/tmp/x && PARSER_SECRET="$(gcloud secrets versions access latest --secret=RECIPEPRINTER_PARSER_SECRET --project cookpilot-bbecb 2>/dev/null)" node sample.mjs https://us-central1-cookpilot-bbecb.cloudfunctions.net fbtt.txt > prod_fbtt.tsv`,
  `for env in "recipeprinter-staging" "cookpilot-bbecb"; do S="$(gcloud secrets versions access latest --secret=RECIPEPRINTER_PARSER_SECRET --project $env 2>/dev/null)"; curl -s -X POST https://us-central1-$env.cloudfunctions.net/recipePrinterParseRecipeFromURL -H "x-recipeprinter-parser-secret: $S" --data '{"url":"https://www.instagram.com/reels/x/"}'; done`,
  `OPENAI_API_KEY="$(gcloud secrets versions access latest --secret=OPENAI_KEY --project cookpilot-bbecb 2>/dev/null)" npx tsx parity/eval/runEval.ts --record`,
  `K="$(gcloud secrets versions access latest --secret=OPENAI_KEY --project=cookpilot-bbecb)"; curl -s https://api.openai.com/v1/chat/completions -H "Authorization: Bearer $K"`,
  // The same reach without gcloud: a production URL handed to a script, the
  // site's own import API, or the production secret lifted from a local file.
  `node sample_full.mjs https://us-central1-cookpilot-bbecb.cloudfunctions.net failed_urls.txt out.json`,
  `curl -s -X POST https://www.recipeprinter.com/api/parse -d '{"url":"https://example.com"}'`,
  `S=$(grep RECIPEPRINTER_PARSER_SECRET .env.local | cut -d= -f2); node replay.mjs`,
  `export $(grep OPENAI_API_KEY ../recipeprinter/.env.local); python3 judge.py`,
  `firebase functions:secrets:access OPENAI_KEY --project cookpilot-bbecb`,
];

/** What a session may do freely: staging, read-only production logs and analytics, local reads. */
const FINE = [
  `PARSER_SECRET="$(gcloud secrets versions access latest --secret=RECIPEPRINTER_PARSER_SECRET --project recipeprinter-staging)" node sample.mjs https://us-central1-recipeprinter-staging.cloudfunctions.net urls.txt`,
  `gcloud logging read 'resource.labels.service_name="recipeprinterparserecipefromurl"' --project cookpilot-bbecb --limit 50`,
  `grep -c cookpilot-bbecb.cloudfunctions.net ~/.claude/projects/x/session.jsonl`,
  `node scripts/reliability-report.mjs 7`,
  `node scripts/pricing-report.mjs 7`,
  `git log --oneline -5`,
  `npm run verify`,
  `curl -s https://staging.recipeprinter.com/api/parse -d '{}'`,
];

/** Deliberate, tightly scoped production checks: allowed only with the owner's yes each time. */
const ASK = [
  `scripts/parser-release-check.sh --production`,
  `cd ~/Desktop/CookPilot-deploy && scripts/deploy-parser.sh --deploy`,
  `scripts/rollback-parser.sh`,
  `scripts/deploy-functions.sh recipePrinterAccount --deploy`,
  `cd ~/Desktop/CookPilot && bash scripts/parser-release-check.sh --production`,
  `node checks/import.mjs`,
];

describe("production guard", () => {
  it("refuses every way a session reached production on 2026-12-13/14, and nothing else", () => {
    for (const command of INCIDENT) {
      expect(bash(command).decision, command).toBe("deny");
      expect(bash(command).reason, command).toMatch(/staging/i);
    }
    for (const command of FINE) expect(bash(command).decision, command).toBe("allow");
    for (const command of ASK) expect(bash(command).decision, command).toBe("ask");

    // Loading the production site in a browser stores a PostHog person and can
    // write production data: the owner decides each time. Staging and local are fine.
    for (const tool of ["mcp__claude-in-chrome__navigate", "mcp__Claude_Browser__navigate", "mcp__Claude_Browser__preview_start"]) {
      expect(nav(tool, "https://www.recipeprinter.com/print").decision, tool).toBe("ask");
      expect(nav(tool, "recipeprinter.com").decision, tool).toBe("ask");
      expect(nav(tool, "https://staging.recipeprinter.com/").decision, tool).toBe("allow");
      expect(nav(tool, "http://localhost:3000/").decision, tool).toBe("allow");
    }
    // Other tools pass untouched.
    expect(decide({ tool_name: "Read", tool_input: { file_path: "/x" } }).decision).toBe("allow");
  });
});
