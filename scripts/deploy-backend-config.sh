#!/usr/bin/env bash
# Deploy RecipePrinter's backend configuration (Firestore rules, Firestore indexes and TTL
# policies, Storage rules) to ONE environment:
#
#   scripts/deploy-backend-config.sh staging
#   scripts/deploy-backend-config.sh production
#
# The files are the same for both (firestore.rules, firestore.indexes.json, storage.rules), so
# the environments can't drift apart in what they allow. Order: staging first, check it there,
# then production. Production refuses unless this exact commit went to staging from this machine
# and you type the project id. No credentials are shared: each deploy uses your own Firebase
# login, and .firebaserc has no default project, so a bare `firebase deploy` goes nowhere.
#
# Afterwards: node scripts/env-drift-check.mjs
set -euo pipefail

cd "$(dirname "$0")/.."
ENV_NAME="${1:-}"
FIREBASE="npx -y firebase-tools@14.27.0"
LOG=".firebase-deploys.log"   # gitignored; which commit went where, from this machine

case "$ENV_NAME" in
  staging)    PROJECT="recipeprinter-staging"; STORAGE="storage:main" ;;
  production) PROJECT="cookpilot-bbecb";       STORAGE="storage:main,storage:legacy" ;;
  *) echo "usage: $0 staging|production" >&2; exit 64 ;;
esac

if [ -n "$(git status --porcelain -- firestore.rules firestore.indexes.json storage.rules firebase.json .firebaserc)" ]; then
  echo "Commit the rules, indexes and firebase config first; a deploy must match a commit." >&2
  exit 1
fi
COMMIT="$(git rev-parse HEAD)"
FILES_HASH="$(cat firestore.rules firestore.indexes.json storage.rules | shasum -a 256 | cut -c1-16)"

echo "Rules tests (emulators)…"
npm run --silent test:rules

if [ "$ENV_NAME" = "production" ]; then
  if ! grep -q "staging ${FILES_HASH}" "$LOG" 2>/dev/null; then
    echo "These exact rules and indexes (${FILES_HASH}) haven't been deployed to staging from here." >&2
    echo "Run: $0 staging   then check staging, then come back." >&2
    exit 1
  fi
  echo
  echo "PRODUCTION (${PROJECT}): Firestore rules, Firestore indexes + TTL, Storage rules."
  echo "Commit ${COMMIT}. This changes what every RecipePrinter and CookPilot customer can read and write."
  read -r -p "Type ${PROJECT} to continue: " CONFIRM
  [ "$CONFIRM" = "$PROJECT" ] || { echo "Not deployed."; exit 1; }
fi

$FIREBASE deploy --project "$ENV_NAME" --only "firestore:rules,firestore:indexes,${STORAGE}"

echo "$(date -u +%FT%TZ) ${ENV_NAME} ${FILES_HASH} ${COMMIT}" >> "$LOG"
echo "Deployed to ${ENV_NAME}. Next: node scripts/env-drift-check.mjs"
