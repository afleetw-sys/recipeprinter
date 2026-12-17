#!/usr/bin/env bash
# Put a change on staging on purpose (docs/engineering-roadmap.md, integrity
# audit release A, rows 54 and 55):
#
#   scripts/stage.sh claude/my-branch [claude/other-branch ...]
#   scripts/stage.sh --dry-run claude/my-branch
#   scripts/stage.sh                       # staging = production, nothing else
#
# Staging becomes exactly production plus the branches named, built once. It
# never carries earlier experiments forward, so what's tested is what would
# ship. The push is a fast-forward (a merge commit on top of staging whose
# content is production + candidates), so no history is rewritten and nothing
# needs force. Each run is one Vercel build: batch candidates, don't re-stage
# per tweak; iterate locally (npm run dev / dev:staging).
#
# Whether a change needs staging at all is judged by its risk (CLAUDE.md,
# Releasing), not by this script.
set -euo pipefail

PROD=claude/wizardly-brahmagupta-w9htl1
DRY=0
if [ "${1:-}" = "--dry-run" ]; then DRY=1; shift; fi

git fetch -q origin
prod=$(git rev-parse "origin/$PROD")
staging=$(git rev-parse origin/staging)

# Merge each candidate into production, in a throwaway index, so no working
# tree is touched. A conflict stops everything.
tree=$(git rev-parse "$prod^{tree}")
names=()
for branch in "$@"; do
  tip=$(git rev-parse --verify -q "origin/$branch" || git rev-parse --verify -q "$branch") || {
    echo "No branch $branch (push it first)." >&2; exit 1; }
  # Each candidate brings its own changes since it left production.
  mb=$(git merge-base "$prod" "$tip")
  if ! result=$(git merge-tree --write-tree --name-only --merge-base="$mb" "$tree" "$tip"); then
    echo "$branch conflicts with production + the branches before it, in:" >&2
    printf '%s\n' "$result" | sed -n '2,/^$/p' | sed '/^$/d; s/^/  /' >&2
    exit 1
  fi
  tree=$(printf '%s\n' "$result" | head -1)
  names+=("$branch ($(git rev-parse --short "$tip"))")
done

if [ "$tree" = "$(git rev-parse "$staging^{tree}")" ]; then
  echo "Staging already holds exactly that; nothing to build."
  exit 0
fi

summary="production $(git rev-parse --short "$prod")"
[ ${#names[@]} -gt 0 ] && summary="$summary + ${names[*]}"
echo "Staging will be: $summary"
git diff --stat "$prod" "$tree" | tail -1 | sed 's/^/  beyond production: /'

if [ "$DRY" = 1 ]; then echo "(dry run: nothing pushed)"; exit 0; fi

parents=(-p "$staging" -p "$prod")
for branch in "$@"; do parents+=(-p "$(git rev-parse --verify -q "origin/$branch" || git rev-parse "$branch")"); done
commit=$(git commit-tree "$tree" "${parents[@]}" -m "Stage: $summary")
git push -q origin "$commit:refs/heads/staging"
echo "Pushed staging $(git rev-parse --short "$commit"). Vercel builds it once; staging.recipeprinter.com updates in a few minutes."
