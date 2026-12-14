# Production guard

Claude sessions on this Mac don't touch production imports, production secrets or the production
site unless Amelia says yes to that one run. Automated testing and evaluation run on staging.

## Why

On 2026-12-13/14 a parser evaluation session read `cookpilot-bbecb`'s `RECIPEPRINTER_PARSER_SECRET`
and `OPENAI_KEY` from Secret Manager with gcloud and replayed:
- about 320 social links against the production parser, at 2026-12-14 03Z and 12Z;
- an AI evaluation (`runEval.ts --record`, an LLM judge) on the production OpenAI key.

It billed ScraperAPI and OpenAI and ran the OpenAI credits out. Customers' photo and link imports
then failed for about an hour (22:48 ET on 12-13), some shown as "no recipe". Earlier sessions did
the same on a smaller scale on 12-03 and 12-04. These calls made up most of the roughly 2,300 OpenAI
requests that the function logs couldn't account for (CookPilot `Documentation/OPENAI_SPEND.md`).

Nothing in a repo script could have stopped it: the commands were written on the spot, so the guard
sits in front of every command instead.

## What it does

`scripts/production-guard/guard.mjs` runs as a Claude Code `PreToolUse` hook (in
`~/.claude/settings.json`) before every Bash command and browser navigation, in every session and
subagent.

| Answer | For |
|---|---|
| Refused | Reading a `cookpilot-bbecb` secret; a program that can make network requests (curl, node, python…) given a production function, Cloud Run or `recipeprinter.com/api/` URL; a production function URL built from a variable; reading a secret key out of `.env.local` or `functions/.env` |
| Amelia approves each run | `deploy-parser.sh --deploy`, `parser-release-check.sh --production`, `rollback-parser.sh`, `deploy-functions.sh <group> --deploy`, the monitor's `checks/*.mjs`; opening recipeprinter.com in a browser |
| Allowed | Staging, `gcloud logging read` on production, the PostHog report scripts, everything else |

The test (`guard.test.mjs`) replays the incident's real commands.

It reads the whole command text, so a commit message or heredoc that quotes a production command is
refused too. Write such text with the file tools and commit with `git commit -F <file>`.

Install, or update after changing the guard:

```bash
node scripts/production-guard/install.mjs
```

Check that it's installed and current:

```bash
node scripts/production-guard/install.mjs --check
```

## What it isn't

It reads command text, so it's a seatbelt, not a vault. A session that hid the project id on
purpose would get past it. Real separation means production keys aren't on this Mac at all:

- **The main checkout's `.env.local`** still holds the production parser URL, parser secret and an
  OpenAI key (docs/environments.md). Pointing it at staging removes the largest exposure.
- **An OpenAI "Development" project** with its own capped key, for evaluations. Proposed as
  CookPilot roadmap O10 (`Documentation/OPENAI_SPEND.md`); until it exists, evaluations replay
  recorded answers.
- **CookPilot's `functions/.env`** holds production values (the scraper key among them) because
  `firebase deploy` reads it. Only the deploy scripts should touch it.

The monitor (`recipeprinter-monitor`, GitHub Actions) is the one place that imports on production by
design: one link a day, with its own secrets. It doesn't run on this Mac.
