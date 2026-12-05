#!/usr/bin/env bash
# Applies the Test Designer result and hands over to the Developer.
# Usage: finish-testdesigner.sh <issue-number> <trigger-label>
. "$(dirname "$0")/lib.sh"
N="${1:?issue number}"
TRIGGER="${2:?trigger label}"
R=agent-out/result.json
need_file "$R"; need_file agent-out/comment.md
jq -e . "$R" >/dev/null || die "result.json is not valid JSON"
status=$(jget "$R" '.status')

case "$status" in
  needs_answers)
    label_rm "$N" "$TRIGGER"
    needs_human "$N" "$(cat agent-out/comment.md)

Answer in a comment, then re-apply the label \`$TRIGGER\` to run the Test Designer again."
    exit 0
    ;;
  ready) ;;
  *) die "unknown status '$status'";;
esac

compgen -G "app/__tests__/acceptance/req-$N/*.test.*" >/dev/null || die "no acceptance test files were created for REQ-$N"
need_file "docs/test-plans/REQ-$N.md"

branch="agent/req-$N"
older=$(git status --porcelain --untracked-files=all -- app/__tests__/acceptance | sed -E 's/^.{3}//' | grep -v "^app/__tests__/acceptance/req-$N/" || true)

# The push below rebuilds the branch from main. Keep any implementation that is already on it.
backup=""
if sha=$(gh api "repos/$REPO/git/ref/heads/$branch" --jq .object.sha 2>/dev/null); then
  files=$(gh api "repos/$REPO/compare/$BASE_BRANCH...$sha" --jq '.files[].filename') || die "cannot inspect $branch; not overwriting it"
  if grep -qE "$IMPL_PATHS" <<<"$files"; then
    backup="$branch-saved-${sha:0:7}"
    gh api "repos/$REPO/git/refs" -f "ref=refs/heads/$backup" -f "sha=$sha" >/dev/null 2>&1 \
      || gh api "repos/$REPO/git/ref/heads/$backup" >/dev/null 2>&1 \
      || die "could not back up the code on $branch; not overwriting it"
  fi
fi

bash scripts/agent/commit-push.sh "$branch" "test: acceptance tests for REQ-$N" --force
label_rm "$N" state:needs-human
label_add "$N" "state:tests-ready"
note=$(mktemp)
{
  cat agent-out/comment.md
  if [ -n "$older" ]; then echo; echo "**Older acceptance tests changed** (you review these in the pull request):"; printf '%s\n' "$older" | sed 's/^/- `/; s/$/`/'; fi
  if [ -n "$backup" ]; then echo; echo "Code that was already on \`$branch\` is kept on branch \`$backup\`. The Developer starts again from \`$BASE_BRANCH\` plus these tests."; fi
} > "$note"
comment "$N" "$note"
dispatch agent-developer.yml -f "issue=$N"
echo "Tests pushed to $branch; Developer dispatched"
