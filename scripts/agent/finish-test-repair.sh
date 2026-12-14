#!/usr/bin/env bash
# Applies the result of an automatic acceptance test repair.
# Usage: finish-test-repair.sh <issue-number> <branch> <verify-outcome: success|failure> <state-dir>
#   repaired + checks passed  -> commit to the agent branch, restart the Developer (no human needed)
#   repaired + checks failed  -> the diff becomes a ready-made pull request into the agent branch
#   not_a_defect              -> the Developer is restarted with the explanation
#   needs_decision            -> the owner gets one yes/no question (answered through handle-answer.sh)
. "$(dirname "$0")/lib.sh"
N="${1:?issue number}"; branch="${2:?branch}"; CHECK="${3:?verify outcome}"; dir="${4:?state directory}"
R=agent-out/result.json
need_file "$R"; need_file agent-out/comment.md
jq -e . "$R" >/dev/null || die "result.json is not valid JSON"
status=$(jget "$R" '.status')
subject="test: repair acceptance tests for REQ-$N"

auth="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 | tr -d '\n')"
push_branch() { git -c "http.https://github.com/.extraheader=$auth" push -q origin "HEAD:refs/heads/$branch"; }
line() { jq -r --arg k "$1" '.[$k] // "" | tostring | gsub("[\r\n]+"; " ") | .[0:600]' "$R"; }

# A real decision: the workflow writes the yes/no question itself, so the format is always the same.
if [ "$status" = "needs_decision" ]; then
  question=$(line question); yes=$(line if_yes); no=$(line if_no)
  [ -n "$question" ] && [ -n "$yes" ] && [ -n "$no" ] || die "needs_decision requires question, if_yes and if_no"
  push_branch   # keeps only the sync with main; the agent's edits are not committed
  needs_human "$N" "<!-- pipeline-question: repair-decision -->
**Question: $question**
- \`yes\`: $yes
- \`no\`: $no

Reply \`yes\` or \`no\` (you may add a sentence after it). The pipeline continues by itself.

$(cat agent-out/comment.md)"
  exit 0
fi

if [ "$status" = "not_a_defect" ]; then
  # Nothing to decide: the Developer gets the explanation. The empty commit counts against the repair budget.
  git reset -q --hard HEAD && git clean -fdq
  git commit -q --allow-empty -m "$subject"
  push_branch
  note=$(mktemp)
  {
    echo "**Automatic test repair: the test is correct, so no test was changed.** The Developer was restarted with this explanation. Nothing for you to do."
    echo
    cat agent-out/comment.md
  } > "$note"
  label_rm "$N" state:needs-human
  comment "$N" "$note"
  dispatch agent-developer.yml -f "issue=$N"
  echo "Test is correct; Developer dispatched"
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
push_branch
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
needs_human "$N" "<!-- pipeline-question: repair-apply -->
**Question: the automatic checks did not accept the test repair in pull request #$pr. Apply it anyway?**
- \`yes\`: the change goes to the agent branch and the Developer restarts.
- \`no\`: nothing changes.

Why the checks refused it:
$(cat "$dir/verdict.md" 2>/dev/null || echo "- the verification did not finish; see the workflow run")"
