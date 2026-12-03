#!/usr/bin/env bash
# Decides whether a push to main is the merge of a release PR (agent/release-vX.Y.Z) done by the approver.
# Env: REPO, SHA (pushed commit), APPROVER (login). Prints "release=true|false" and "pr=<n>" lines
# (written to $GITHUB_OUTPUT by the workflow). Needs: gh, jq. Never fails the job: any doubt means release=false.
set -uo pipefail
: "${REPO:?}"; : "${SHA:?}"; : "${APPROVER:?}"
prs=$(gh api "repos/$REPO/commits/$SHA/pulls" --jq '[.[] | select(.merged_at != null) | {n: .number, ref: .head.ref}]' 2>/dev/null) || prs="[]"
for n in $(jq -r '.[] | select(.ref | startswith("agent/release-v")) | .n' <<<"$prs" 2>/dev/null); do
  who=$(gh api "repos/$REPO/pulls/$n" --jq '.merged_by.login // ""' 2>/dev/null || true)
  if [ "$who" = "$APPROVER" ]; then echo "release=true"; echo "pr=$n"; exit 0; fi
  echo "Release PR #$n was merged by '${who:-unknown}', not by the approver '$APPROVER': no tag." >&2
done
echo "release=false"
