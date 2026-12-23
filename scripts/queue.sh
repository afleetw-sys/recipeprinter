#!/usr/bin/env bash
# Ship pull requests through production's merge queue (CLAUDE.md, Releasing):
#
#   scripts/queue.sh 681 682 684   # queue each PR whose required checks are green
#   scripts/queue.sh               # show what's in the queue
#
# Joining the queue is the decision to ship: the queue tests the PR on top of
# production's tip (plus anything ahead of it), merges that exact commit when
# verify, rules and e2e pass, and Vercel deploys it. Several PRs queued
# together are built together, so there's no batch branch to make by hand,
# and no branch ever needs updating to catch up.
#
# The browser tests run here for the first time (the PR's own e2e checks are
# stand-ins, .github/workflows/ci.yml), so watch until it merges: a PR that
# fails leaves the queue, unmerged. `gh run list --event merge_group` has the run.
#
# Why not `gh pr merge`: on this repo it asks for auto-merge, which is off,
# and fails with "Auto merge is not allowed". This uses the queue's own API.
set -euo pipefail

REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
PROD=claude/wizardly-brahmagupta-w9htl1

show_queue() {
  gh api graphql -f owner="${REPO%/*}" -f name="${REPO#*/}" -f branch="$PROD" -f query='
    query($owner:String!,$name:String!,$branch:String!){
      repository(owner:$owner,name:$name){ mergeQueue(branch:$branch){
        entries(first:20){ nodes{ position state pullRequest{ number title } } } } } }' \
    --jq '.data.repository.mergeQueue.entries.nodes[] | "\(.position). #\(.pullRequest.number) \(.state)  \(.pullRequest.title)"'
}

if [ $# -eq 0 ]; then
  out=$(show_queue)
  echo "${out:-The queue is empty.}"
  exit 0
fi

status=0
for n in "$@"; do
  # The PR's own CI must be green first: the queue would only fail it later.
  if ! gh pr checks "$n" --repo "$REPO" --required >/dev/null 2>&1; then
    echo "#$n not queued: its required checks aren't all green (gh pr checks $n --required)." >&2
    status=1
    continue
  fi
  id=$(gh pr view "$n" --repo "$REPO" --json id -q .id)
  gh api graphql -f id="$id" -f query='
    mutation($id:ID!){ enqueuePullRequest(input:{pullRequestId:$id}){
      mergeQueueEntry{ position state } } }' \
    --jq ".data.enqueuePullRequest.mergeQueueEntry | \"#$n queued at position \(.position)\""
done
exit $status
