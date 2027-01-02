#!/usr/bin/env bash
# Tells the owner at once that a gate label was seen and what runs now, and removes the labels it supersedes.
# Usage: ack-gate.sh <issue-number> <label> <who runs now>
. "$(dirname "$0")/lib.sh"
N="${1:?issue number}"; label="${2:?label}"; who="${3:?who}"
case "$label" in
  state:req-approved)    label_rm "$N" state:needs-human state:req-draft ;;
  state:design-approved) label_rm "$N" state:needs-human state:design-draft state:tests-ready ;;
  *) die "not a gate label: '$label'" ;;
esac
# The marker must be the first line: handle-answer.sh skips these comments.
comment_text "$N" "<!-- pipeline-ack -->
Got \`$label\`. The $who is running now: $RUN_URL

The result, or what went wrong, is posted here. Nothing for you to do until then."
