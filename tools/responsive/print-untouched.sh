#!/usr/bin/env bash
# Print is untouched: renders the print decks (print.spec.ts) from a base
# ref (where this branch left production, by default) and from this checkout, then compares them
# (print-compare.mjs). Exit 0 only if card boxes, page counts, PDF pages and
# sizes, and print screenshots are identical. About 15 minutes: two
# production builds against the e2e emulators. Never touches production.
#
#   tools/responsive/print-untouched.sh [base-ref]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
# Default: where this branch left production, so only this branch's changes
# are compared (production's tip may hold unrelated print changes since).
base="${1:-$(git -C "$repo" merge-base HEAD origin/claude/wizardly-brahmagupta-w9htl1)}"
tmp="$(dirname "$repo")/$(basename "$repo")-print-base"
projects=(--project desktop-1440 --project pixel-7)

git -C "$repo" worktree add --detach "$tmp" "$base" >/dev/null
trap 'git -C "$repo" worktree remove --force "$tmp" >/dev/null 2>&1 || true' EXIT
ln -s "$repo/node_modules" "$tmp/node_modules"
mkdir -p "$tmp/tools/responsive"
cp "$here"/{fixture.ts,print.spec.ts,playwright.config.ts} "$tmp/tools/responsive/"

rm -rf "$here/out/before/print" "$here/out/after/print"
(cd "$tmp" && CI=1 RESPONSIVE_LABEL=before npx playwright test --config tools/responsive/playwright.config.ts tools/responsive/print.spec.ts "${projects[@]}")
mkdir -p "$here/out/before"
cp -R "$tmp/tools/responsive/out/before/print" "$here/out/before/print"
(cd "$repo" && CI=1 RESPONSIVE_LABEL=after npx playwright test --config tools/responsive/playwright.config.ts tools/responsive/print.spec.ts "${projects[@]}")
node "$here/print-compare.mjs" before after
