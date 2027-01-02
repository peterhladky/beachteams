#!/usr/bin/env bash
# Applies the Developer result: commit, push, open the PR, start CI + review.
# Usage: finish-dev.sh <issue-number> <branch> <check-outcome: success|failure>
. "$(dirname "$0")/lib.sh"
N="${1:?issue number}"; branch="${2:?branch}"; CHECK="${3:?check outcome}"
R=agent-out/result.json
need_file "$R"
jq -e . "$R" >/dev/null || die "result.json is not valid JSON"
status=$(jget "$R" '.status')

branch_has_implementation() {
  local files
  files=$(git diff --name-only "origin/$BASE_BRANCH...HEAD") || return 1
  grep -qE "$IMPL_PATHS" <<<"$files"
}
open_pr_number() { gh pr list --repo "$REPO" --head "$branch" --state open --json number --jq '.[0].number // empty'; }

# A blocked run must never lose the code. Pushes it and opens (or updates) a draft PR marked BLOCKED.
# Sets saved: none (no code), branch (pushed, no PR), pr (pushed, draft PR #$pr), failed.
# Runs inside a condition, where "set -e" is off: every step checks its own result.
save_blocked_work() {
  local body title
  saved=failed; pr=""
  bash scripts/agent/commit-push.sh "$branch" "wip: REQ-$N unfinished (Developer blocked)" --push-head || return 1
  if ! branch_has_implementation; then saved=none; return 0; fi
  saved=branch
  title="BLOCKED: $(issue_title "$N")" || return 1
  body=$(mktemp)
  {
    echo "**Unfinished: the Developer stopped as blocked.** Do not merge, and do not apply any SQL migration from it."
    echo
    echo "## Why it is blocked"
    jq -r '.blocked_reason // "(no reason given)"' "$R" | sed -E 's/^## [Hh]uman gates/## (agent text) Human gates/'
    echo
    echo "## What to do"
    echo "If the issue says an automatic test repair started, do nothing. Otherwise resolve the reason above, then run Actions > agent-developer > Run workflow (issue number $N). It continues from this code. Do not use /fix on this PR."
    echo
    echo "Refs #$N"
    echo
    echo "## Human gates"
    echo "- [ ] Not ready: the Developer is blocked"
  } > "$body"
  pr=$(open_pr_number) || return 1
  if [ -n "$pr" ]; then
    gh api -X PATCH "repos/$REPO/pulls/$pr" -f "title=$title" -F "body=@$body" >/dev/null || return 1
    gh pr ready "$pr" --repo "$REPO" --undo >/dev/null 2>&1 || true
  else
    gh pr create --repo "$REPO" --base "$BASE_BRANCH" --head "$branch" --title "$title" --body-file "$body" --draft >/dev/null || return 1
    pr=$(open_pr_number) || return 1
    [ -n "$pr" ] || return 1
  fi
  saved=pr
}

# Can the pipeline repair this blocker itself? Sets repair: started (Test Designer dispatched),
# used (budget spent: the owner gets a yes/no question) or "" (not a test defect). Older requirements'
# tests are included: the newest approved requirement wins, and verify-test-repair.sh limits the edits
# to older test files that fail with the Developer's code.
decide_test_repair() {
  local hint reason
  repair=""; used=0
  hint=$(bash scripts/agent/classify-failure.sh --json 2>/dev/null | jq -r '.hint // ""') || return 0
  [ "$hint" = test_defect ] || return 0
  reason=$(jq -r '(.blocked_reason // "") | .[0:8000]' "$R")
  # Without saved code the repair cannot be verified against an implementation.
  case "$saved" in pr|branch) ;; *) return 0 ;; esac
  used=$(git log --format=%s "origin/$BASE_BRANCH..HEAD" | grep -cx "test: repair acceptance tests for REQ-$N" || true)
  if [ "$used" -ge "${MAX_TEST_REPAIRS:-1}" ]; then repair=used; return 0; fi
  if dispatch agent-test-repair.yml -f "issue=$N" -f "reason=$reason"; then repair=started; fi
  return 0
}

if [ "$status" = "blocked" ]; then
  save_blocked_work || echo "::warning::could not save all of the blocked work"
  decide_test_repair
  msg=$(mktemp)
  {
    if [ "$repair" = used ]; then
      # The marker must be the first line: handle-answer.sh reads it.
      echo "<!-- pipeline-question: repair-again -->"
      echo "**Question: the automatic test repair already ran $used times for this requirement and a test still looks wrong. Run it once more?**"
      echo "- \`yes\`: the Test Designer repairs the tests again and the Developer restarts."
      echo "- \`no\`: nothing runs; the unfinished work stays where it is."
      echo
    fi
    if [ "$repair" = started ]; then
      echo "The Developer agent reports a defective acceptance test. **The Test Designer is repairing it automatically; you do not need to do anything.**"
    else
      echo "The Developer agent stopped and needs a human decision. **This requirement is not finished.**"
    fi
    echo
    case "$saved" in
      pr) echo "The unfinished code is saved in draft PR #$pr (branch \`$branch\`). Do not merge it or apply its migrations yet." ;;
      branch) echo "The unfinished code is saved on branch \`$branch\`, but the draft PR could not be created or updated." ;;
      none) echo "No application code had been written, so there was nothing to save." ;;
      *) echo "WARNING: the code of this run could not be saved. See the workflow run." ;;
    esac
    echo
    jq -r '.blocked_reason // "(no reason given)"' "$R"
    if [ -s agent-out/pr-body.md ]; then echo; echo "---"; echo "Notes from the agent (not verified by the pipeline):"; echo; cat agent-out/pr-body.md; fi
    discarded_section
    if [ -z "$repair" ]; then
      echo
      echo "When resolved, run the Developer again: Actions > agent-developer > Run workflow (issue number $N)."
      echo "If instead a test has to change, post your answer here, then remove and re-add the label that starts the Test Designer (\`state:design-approved\`, or \`state:req-approved\` for low risk)."
    fi
  } > "$msg"
  export TEST_REPAIR="$repair"
  failure_report_append "$msg"
  if [ "$repair" = started ]; then label_rm "$N" state:needs-human; else label_add "$N" "state:needs-human"; fi
  comment "$N" "$msg"
  [ -z "$RUN_URL" ] || comment_text "$N" "Workflow run: $RUN_URL"
  exit 0
fi
[ "$status" = "done" ] || die "unknown status '$status'"

before=$(git rev-parse HEAD)
bash scripts/agent/commit-push.sh "$branch" "feat: implement REQ-$N" --push-head
after=$(git rev-parse HEAD)
# No new commit is fine when the branch already holds the code (saved by an earlier blocked run).
if [ "$before" = "$after" ] && ! branch_has_implementation; then
  needs_human "$N" "The Developer finished without writing any application code."
  exit 0
fi

title=$(issue_title "$N")
risk=$(risk_of "$N")
changed=$(git diff --name-only "origin/$BASE_BRANCH...HEAD")
deps=false; migs=""
# Acceptance tests that already existed on the base branch and were changed or removed on this one.
older=$(git diff --name-only --no-renames --diff-filter=MD "origin/$BASE_BRANCH...HEAD" -- app/__tests__/acceptance)
printf '%s\n' "$changed" | grep -qE '^app/package(-lock)?\.json$' && deps=true
migs=$(printf '%s\n' "$changed" | grep -E '^supabase/migrations/.*\.sql$' || true)

# Edge Functions (folders starting with _ hold shared code and are not deployed on their own).
funcs=$(printf '%s\n' "$changed" | sed -nE 's#^supabase/functions/([A-Za-z0-9][A-Za-z0-9_-]*)/.*#\1#p' | sort -u)
if [ -z "$funcs" ] && grep -q '^supabase/functions/_' <<<"$changed"; then funcs="<every function that uses the changed shared code>"; fi

# Acceptance tests the pipeline repaired on this branch: the owner must see and accept them.
repaired=$(git log --format= --name-only -E --grep="^test: repair acceptance tests for REQ-$N\$" "origin/$BASE_BRANCH..HEAD" | sed '/^$/d' | sort -u)

body=$(mktemp)
{
  if [ -s agent-out/pr-body.md ]; then
    sed -E 's/^## [Hh]uman gates/## (agent text) Human gates/' agent-out/pr-body.md
  else
    echo "## What changed"; echo "(The Developer agent did not provide a description.)"
  fi
  echo
  echo "---"
  echo "Closes #$N"
  echo
  echo "## Pipeline status"
  echo "- Checks run by the workflow (lint, types, tests): **$([ "$CHECK" = success ] && echo PASSED || echo FAILED)**"
  echo "- Risk tier: \`risk:${risk:-unknown}\`"
  echo "- Branch: \`$branch\`"
  if [ "$deps" = true ]; then echo "- **Dependencies changed** - read the package.json / lockfile diff carefully"; fi
  if [ -n "$migs" ]; then echo "- **SQL migrations in this PR** (apply to Supabase only after merge, by you):"; printf '%s\n' "$migs" | sed 's/^/  - `/; s/$/`/'; fi
  if [ -n "$funcs" ]; then echo "- **Supabase Edge Functions in this PR** (deploy after merge and after the migrations, by you):"; printf '%s\n' "$funcs" | sed 's/^/  - `npx supabase functions deploy /; s/$/`/'; fi
  if [ -n "$older" ]; then echo "- **Older acceptance tests changed** (replaced criteria, value updates or automatic repairs, each explained in the comments of #$N):"; printf '%s\n' "$older" | sed 's/^/  - `/; s/$/`/'; fi
  if [ -n "$repaired" ]; then echo "- **Acceptance tests repaired automatically** (the Developer reported a defect, the Test Designer changed them; reason in #$N):"; printf '%s\n' "$repaired" | sed 's/^/  - `/; s/$/`/'; fi
  discarded_section
  echo
  phone_prep_section "$branch"
  echo
  echo "## Human gates"
  echo "- [ ] G3: I read the review and security comments and the traceability table"
  echo "- [ ] G3: I looked at the Files changed tab for surprises (dependencies, permissions, supabase/, auth)"
  echo "- [ ] G4: I tested the acceptance criteria on a real phone (branch \`$branch\`)"
  echo "- [ ] G4: Any SQL migration was reviewed by me and will be applied by me after merge"
  if [ -n "$older" ]; then echo "- [ ] G3: I read the changes to older acceptance tests and accept them"; fi
  if [ -n "$repaired" ]; then echo "- [ ] G3: I read the automatic acceptance test repair and accept it"; fi
} > "$body"

draft=()
[ "$CHECK" = success ] || draft=(--draft)
existing=$(open_pr_number)
if [ -n "$existing" ]; then
  pr="$existing"
  gh api -X PATCH "repos/$REPO/pulls/$pr" -f "title=$title" -F "body=@$body" >/dev/null
  if [ "$CHECK" = success ]; then
    gh pr ready "$pr" --repo "$REPO" >/dev/null 2>&1 \
      || comment_text "$pr" "This pull request is finished but still a draft. Click **Ready for review** before merging."
  fi
else
  gh pr create --repo "$REPO" --base "$BASE_BRANCH" --head "$branch" --title "$title" --body-file "$body" "${draft[@]}" >/dev/null
  pr=$(gh pr list --repo "$REPO" --head "$branch" --state open --json number --jq '.[0].number')
fi
[ -z "$risk" ] || label_add "$pr" "risk:$risk"
[ "$deps" = false ] || label_add "$pr" "deps-changed"
label_rm "$N" state:tests-ready state:needs-human
label_add "$N" "state:in-review"
if [ "$CHECK" != success ]; then
  needs_human "$N" "The Developer could not get all checks green after two attempts. A draft PR (#$pr) was opened with the current state. Look at it, then comment \`/fix <what to change>\` on the PR."
fi
dispatch ci.yml -f "pr=$pr"
dispatch agent-review.yml -f "pr=$pr"
echo "PR #$pr ready"
