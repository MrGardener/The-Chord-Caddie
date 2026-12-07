#!/bin/sh
# Verify, then commit everything with a conventional commit message.
# Usage: npm run ship -- "feat: short description"   (add --e2e to also run browser checks)
set -e
msg="$1"
case "$msg" in
  feat:*|fix:*|test:*|docs:*|chore:*|refactor:*|perf:*|style:*|build:*|ci:*|feat\(*|fix\(*|docs\(*|chore\(*|refactor\(*|test\(*) ;;
  *) echo "Commit message must be a conventional commit, e.g. \"feat: add capo setting\""; exit 1 ;;
esac
npm run verify
if [ "$2" = "--e2e" ]; then node scripts/e2e.mjs; fi
git add -A
if git diff --cached --quiet; then echo "Nothing to commit."; exit 0; fi
git commit -m "$msg"
