#!/usr/bin/env bash
# Applies the result of an automatic acceptance test repair.
# Usage: finish-test-repair.sh <issue-number> <branch> <verify-outcome: success|failure> <state-dir>
#   repaired + checks passed  -> commit to the agent branch, restart the Developer (no human needed)
#   repaired + checks failed  -> the diff becomes a ready-made pull request into the agent branch
#   not_a_defect              -> two agents disagree: the owner decides
. "$(dirname "$0")/lib.sh"
N="${1:?issue number}"; branch="${2:?branch}"; CHECK="${3:?verify outcome}"; dir="${4:?state directory}"
R=agent-out/result.json
need_file "$R"; need_file agent-out/comment.md
jq -e . "$R" >/dev/null || die "result.json is not valid JSON"
status=$(jget "$R" '.status')
subject="test: repair acceptance tests for REQ-$N"

if [ "$status" = "not_a_defect" ]; then
  needs_human "$N" "**Automatic test repair: the Test Designer says the test is correct** (nothing was changed). The Developer disagrees, so you decide.

$(cat agent-out/comment.md)

To side with the Test Designer: run Actions > agent-developer > Run workflow (issue number $N). It reads this comment."
  exit 0
fi
[ "$status" = "repaired" ] || die "unknown status '$status'"

changed=$(git status --porcelain --untracked-files=all | sed -E 's/^.{3}//')
if [ -z "$changed" ]; then
  needs_human "$N" "The Test Designer reported a repair but changed no file.

$(cat agent-out/comment.md)"
  exit 0
fi
files=$(printf '%s\n' "$changed" | sed 's/^/- `/; s/$/`/')

if [ "$CHECK" = success ]; then
  bash scripts/agent/commit-push.sh "$branch" "$subject" --push-head
  note=$(mktemp)
  {
    echo "**Acceptance test repaired automatically.** Nothing for you to do now; you review the change with the pull request (G3)."
    echo
    cat agent-out/comment.md
    echo
    echo "Changed files:"
    echo "$files"
    echo
    echo "Mechanical checks passed: fewer failing tests, none removed, skipped or loosened to pass without the feature. The Developer was restarted."
  } > "$note"
  label_rm "$N" state:needs-human
  comment "$N" "$note"
  dispatch agent-developer.yml -f "issue=$N"
  echo "Repair applied; Developer dispatched"
  exit 0
fi

# Rejected by the checks: keep the agent branch unchanged (except the sync with main) and offer the diff.
proposal="agent-repair/req-$N"
auth="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 | tr -d '\n')"
git -c "http.https://github.com/.extraheader=$auth" push origin "HEAD:refs/heads/$branch"
bash scripts/agent/commit-push.sh "$proposal" "$subject" --force
body=$(mktemp)
{
  echo "**Proposed test repair for #$N that the automatic checks did not accept.** Read the diff before merging."
  echo
  echo "## Why it was not applied automatically"
  cat "$dir/verdict.md" 2>/dev/null || echo "- the verification did not finish; see the workflow run"
  echo
  echo "## Test Designer's explanation"
  sed -E 's/^## [Hh]uman gates/## (agent text) Human gates/' agent-out/comment.md
  echo
  echo "## After merge"
  echo "Run Actions > agent-developer > Run workflow (issue number $N)."
  echo
  echo "## Human gates"
  echo "- [ ] G3: I read the diff and accept this change to the acceptance tests"
} > "$body"
pr=$(gh pr list --repo "$REPO" --head "$proposal" --state open --json number --jq '.[0].number // empty')
if [ -n "$pr" ]; then
  gh api -X PATCH "repos/$REPO/pulls/$pr" -F "body=@$body" >/dev/null
else
  gh pr create --repo "$REPO" --base "$branch" --head "$proposal" --title "Proposed test repair for REQ-$N" --body-file "$body" >/dev/null
  pr=$(gh pr list --repo "$REPO" --head "$proposal" --state open --json number --jq '.[0].number // empty')
fi
needs_human "$N" "The automatic test repair did not pass the checks, so it was not applied. It is ready as pull request #$pr: merge it if you agree, then run Actions > agent-developer (issue number $N).

$(cat "$dir/verdict.md" 2>/dev/null || true)"
