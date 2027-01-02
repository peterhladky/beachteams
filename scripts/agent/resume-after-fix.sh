#!/usr/bin/env bash
# After the approver merged a pipeline-fix pull request: restarts the Developer for every requirement named in
# its description on a line of its own, "Resumes: #<issue>". So a pipeline fix needs one click, the merge.
# Usage: resume-after-fix.sh <commit-sha-on-main>
. "$(dirname "$0")/lib.sh"
sha="${1:?commit sha}"
# GitHub links a fresh merge commit to its pull request with a short delay.
for wait in ${RESUME_WAITS:-0 5 15}; do
  sleep "$wait"
  pulls=$(gh api "repos/$REPO/commits/$sha/pulls")
  [ "$(jq length <<<"$pulls")" -eq 0 ] || break
done
body=$(jq -r '[.[] | select(.merged_at != null and ([.labels[].name] | index("pipeline-fix")))] | first | .body // ""' <<<"$pulls" | tr -d '\r')
issues=$(sed -nE 's/^Resumes: #([0-9]+)$/\1/p' <<<"$body" | sort -un | head -n 5)
[ -n "$issues" ] || { echo "No requirement to resume."; exit 0; }
for n in $issues; do
  info=$(gh issue view "$n" --repo "$REPO" --json state,labels)
  if ! jq -e '.state == "OPEN" and ([.labels[].name] | index("requirement") and index("state:needs-human"))' <<<"$info" >/dev/null; then
    echo "#$n is not an open requirement that waits; skipped."; continue
  fi
  if ! gh api "repos/$REPO/git/ref/heads/agent/req-$n" >/dev/null 2>&1; then
    echo "#$n has no agent branch; skipped."; continue
  fi
  # The Developer workflow itself checks that the gates G1 and G2 were passed.
  dispatch agent-developer.yml -f "issue=$n"
  label_rm "$n" state:needs-human
  comment_text "$n" "<!-- pipeline-ack -->
The pipeline fix is merged and the Developer was restarted for this requirement. Nothing for you to do."
  echo "Resumed #$n"
done
