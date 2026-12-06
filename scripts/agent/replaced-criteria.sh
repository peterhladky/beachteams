#!/usr/bin/env bash
# Older acceptance criteria that the owner approved to be changed for a new requirement. Only these
# older acceptance tests may be edited by the Test Designer.
#   replaced-criteria.sh <issue-number> <approver> <issue.json>   prints one "REQ-M AC-k ..." per line
#   replaced-criteria.sh --guard-regex <issue-number> "<M|M|...>" prints the Test Designer's allowed paths
# Sources of approval:
#   1. "## Replaced criteria" in the issue body (approved with gate G1), only if the body belongs to the
#      approver or to the pipeline: any other author could edit it after approval.
#   2. lines starting "Replaces: REQ-M AC-k" in comments written by the approver.
set -euo pipefail

if [ "${1:-}" = "--guard-regex" ]; then
  n="${2:?issue number}"; older="${3:-}"
  [[ -z "$older" || "$older" =~ ^[0-9]+(\|[0-9]+)*$ ]] || { echo "::error::invalid requirement list '$older'" >&2; exit 1; }
  extra=""
  [ -z "$older" ] || extra="|acceptance/req-($older)/"
  printf '%s\n' "^(app/__tests__/(acceptance/req-$n/|helpers/$extra)|docs/test-plans/REQ-$n\.md\$)"
  exit 0
fi

N="${1:?issue number}"; approver="${2:?approver login}"; json="${3:?issue.json}"
[ -s "$json" ] || { echo "::error::'$json' is missing" >&2; exit 1; }
{
  jq -r --arg a "$approver" \
    'select(.author.login == $a or .author.is_bot == true or .author.login == "app/github-actions") | .body // ""' "$json" \
    | tr -d '\r' \
    | awk '/^<details/{exit} /^## Replaced criteria[[:space:]]*$/{f=1; next} /^## /{f=0} f' \
    | sed -nE 's/^[[:space:]]*-[[:space:]]*(REQ-[0-9]+[[:space:]]+AC-[0-9]+.*)$/\1/p'
  jq -r --arg a "$approver" '.comments[]? | select(.author.login == $a) | .body // ""' "$json" \
    | tr -d '\r' \
    | sed -nE 's/^[[:space:]]*(-[[:space:]]*)?`?Replaces:[[:space:]]*(REQ-[0-9]+[[:space:]]+AC-[0-9]+[^`]*)`?[[:space:]]*$/\2/p'
} | awk '
  # A line may name several criteria, e.g. "REQ-33 AC-5 / REQ-40 AC-5: text". Split it into one
  # "REQ-M AC-k<rest>" line per criterion, so the workflow sees every requirement and not only the
  # first. Only a chain of references at the very start is read (separators: / , ; & and); a
  # "REQ-x AC-y" inside the description is never taken. A line with one reference is unchanged.
  {
    rest = $0; n = 0
    while (match(rest, /^REQ-[0-9]+[ \t]+AC-[0-9]+/)) {
      refs[++n] = substr(rest, 1, RLENGTH); rest = substr(rest, RLENGTH + 1)
      if (match(rest, /^[ \t]*(\/|,|;|&|and)[ \t]*REQ-[0-9]+[ \t]+AC-[0-9]+/)) {
        match(rest, /^[ \t]*(\/|,|;|&|and)[ \t]*/); rest = substr(rest, RLENGTH + 1)
      } else break
    }
    if (n <= 1) print $0
    else for (i = 1; i <= n; i++) print refs[i] rest
  }' | awk -v own="REQ-$N" '$1 != own && !seen[$0]++'
