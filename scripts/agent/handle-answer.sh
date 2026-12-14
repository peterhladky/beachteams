#!/usr/bin/env bash
# Continues the pipeline after the approver's comment on a requirement that waits for a human:
# "yes"/"no" to the pipeline's latest question, or a "Replaces: REQ-M AC-k" approval of a blocker.
# Usage: handle-answer.sh <issue-number>     Env: ANSWER_BODY (the comment text), GH_TOKEN, REPO.
# Does nothing (exit 0) when the comment is not an answer to anything.
. "$(dirname "$0")/lib.sh"
N="${1:?issue number}"
[[ "$N" =~ ^[0-9]+$ ]] || die "invalid issue number '$N'"
body=$(tr -d '\r' <<<"${ANSWER_BODY:-}")
first=$(awk 'NF && !seen {print; seen=1}' <<<"$body")
branch="agent/req-$N"

answer=""
if grep -qiE '^[[:space:]]*yes([^[:alnum:]]|$)' <<<"$first"; then answer=yes; fi
if grep -qiE '^[[:space:]]*no([^[:alnum:]]|$)' <<<"$first"; then answer=no; fi
replaces=""
if grep -qE '^[[:space:]]*(-[[:space:]]*)?`?Replaces:[[:space:]]*REQ-[0-9]+[[:space:]]+AC-[0-9]+' <<<"$body"; then replaces=1; fi
[ -n "$answer$replaces" ] || { echo "Not an answer; nothing to do."; exit 0; }

# The last thing the pipeline said (acknowledgements and run links aside).
last=$(gh api "repos/$REPO/issues/$N/comments?per_page=100" --paginate \
  | jq -rs 'add // [] | [.[] | select(.user.login == "github-actions[bot]")
      | select((.body | startswith("Workflow run:") or startswith("<!-- pipeline-ack -->")) | not)] | last | .body // ""' | tr -d '\r')
kind=$(sed -nE '1s/^<!-- pipeline-question: ([a-z-]+) -->$/\1/p' <<<"$last")

ack() { comment_text "$N" "<!-- pipeline-ack -->
$1"; }
repair() {
  label_rm "$N" state:needs-human
  dispatch agent-test-repair.yml -f "issue=$N"
  ack "$1 The test repair is running; nothing else for you to do."
}

if [ -n "$kind" ] && [ -n "$answer" ]; then
  case "$kind:$answer" in
    repair-decision:*|repair-again:yes) repair "Got \`$answer\`." ;;
    repair-apply:yes)
      auth="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 | tr -d '\n')"
      g=(git -c "http.https://github.com/.extraheader=$auth")
      # A plain (not forced) push: it fails if the agent branch moved since the proposal was made.
      if "${g[@]}" fetch -q origin "agent-repair/req-$N" && "${g[@]}" push -q origin "FETCH_HEAD:refs/heads/$branch"; then
        label_rm "$N" state:needs-human
        dispatch agent-developer.yml -f "issue=$N"
        ack "Got \`yes\`. The test change is applied and the Developer is running."
      else
        ack "The proposed change no longer fits the agent branch, so nothing was applied. Run Actions > agent-test-repair (issue number $N)."
      fi ;;
    repair-again:no|repair-apply:no) ack "Got \`no\`: nothing runs and nothing changes. You can still reply \`yes\` later." ;;
    *) echo "Unknown question kind '$kind'; nothing to do." ;;
  esac
  exit 0
fi

if [ -n "$replaces" ] && grep -q 'The Developer agent' <<<"$last" \
   && gh api "repos/$REPO/git/ref/heads/$branch" >/dev/null 2>&1; then
  repair "Got your approval."
  exit 0
fi
echo "No open question for this comment; nothing to do."
