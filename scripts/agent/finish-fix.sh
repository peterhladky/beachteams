#!/usr/bin/env bash
# Applies a /fix run to an existing agent PR. Usage: finish-fix.sh <pr-number> <branch> <check-outcome>
. "$(dirname "$0")/lib.sh"
PR="${1:?pr number}"; branch="${2:?branch}"; CHECK="${3:?check outcome}"
R=agent-out/result.json
need_file "$R"
jq -e . "$R" >/dev/null || die "result.json is not valid JSON"
status=$(jget "$R" '.status')

if [ "$status" = "blocked" ]; then
  msg=$(mktemp)
  { echo "The Developer could not apply the requested fix:"; echo; jq -r '.blocked_reason // "(no reason given)"' "$R"; discarded_section; } > "$msg"
  failure_report_append "$msg"
  comment "$PR" "$msg"
  exit 0
fi
[ "$status" = "done" ] || die "unknown status '$status'"

# BEFORE is the branch tip from before the agents ran (the Developer's work may already be committed).
before="${BEFORE:-$(git rev-parse HEAD)}"
bash scripts/agent/commit-push.sh "$branch" "fix: requested changes on PR #$PR" --push-head
after=$(git rev-parse HEAD)
if [ "$before" = "$after" ]; then
  comment_text "$PR" "The Developer finished without changing any file."
  exit 0
fi

# New commits invalidate earlier human sign-off: untick the Human gates checklist.
cur=$(mktemp); new=$(mktemp)
gh pr view "$PR" --repo "$REPO" --json body --jq .body > "$cur"
awk '/^## Human gates/{f=1; print; next} /^## /{f=0} f{sub(/^- \[[xX]\]/, "- [ ]")} {print}' "$cur" > "$new"
gh api -X PATCH "repos/$REPO/pulls/$PR" -F "body=@$new" >/dev/null

# The request becomes part of the requirement, so reviewers and later runs follow it.
if [ "$CHECK" = success ] && [ -n "${ISSUE:-}" ]; then bash "$(dirname "$0")/owner-change.sh" record "$ISSUE"; fi

msg=$(mktemp)
{
  echo "### Fix applied"
  echo "- Checks run by the workflow (lint, types, tests): **$([ "$CHECK" = success ] && echo PASSED || echo FAILED)**"
  echo "- The Human gates checklist was reset: please re-check before merging."
  discarded_section
  if [ -s agent-out/test-notes.md ]; then
    echo
    echo "**Older acceptance tests were updated to your request** (please look at them at G3):"
    echo
    sed -E 's/^## [Hh]uman gates/## (agent text) Human gates/' agent-out/test-notes.md
  fi
  echo
  [ ! -s agent-out/pr-body.md ] || sed -E 's/^## [Hh]uman gates/## (agent text) Human gates/' agent-out/pr-body.md
} > "$msg"
comment "$PR" "$msg"
dispatch ci.yml -f "pr=$PR"
dispatch agent-review.yml -f "pr=$PR"
echo "Fix pushed to $branch"
