#!/usr/bin/env bash
# Undoes the agent's changes outside <allow-regex>, so that one stray file does not throw away the whole run
# and hide what the agent reported (REQ-149: a defective test was reported, but the guard stopped the run).
#   discard-outside.sh <allow-regex>
# Run it AFTER protected-paths.sh and BEFORE assert-only-changed.sh. Changes to acceptance tests are left
# alone on purpose: they must still fail the run (HARD-RULES 4). Optional env ALLOW_DELETE as in assert-only-changed.sh.
# The undone paths are added to ${RUNNER_TEMP:-/tmp}/discarded-files.txt and reported to the owner.
set -euo pipefail
allow="${1:?allow regex}"
list="${RUNNER_TEMP:-/tmp}/discarded-files.txt"
touch "$list"
while IFS= read -r -d '' entry; do
  xy="${entry:0:2}"; p="${entry:3}"
  if [[ "$p" =~ $allow ]] || [[ "$p" == app/__tests__/acceptance/* ]]; then continue; fi
  if [[ "$xy" == *D* ]] && [ -n "${ALLOW_DELETE:-}" ] && [[ "$p" =~ $ALLOW_DELETE ]]; then continue; fi
  if git cat-file -e "HEAD:$p" 2>/dev/null; then
    git restore --source=HEAD --staged --worktree -- ":(literal)$p"
  else
    git rm -q --cached --ignore-unmatch -- ":(literal)$p"
    rm -f -- "$p"
  fi
  echo "discarded (outside the allowed paths): $p"
  printf '%s\n' "$p" >> "$list"
done < <(git status --porcelain -z --no-renames --untracked-files=all)
sort -u -o "$list" "$list"
