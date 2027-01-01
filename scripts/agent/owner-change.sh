#!/usr/bin/env bash
# A /fix comment is the owner's newest requirement: older acceptance tests follow it. No AI here.
#   owner-change.sh request           writes agent-in/fix-request.md, prints confirmed=true|false|cancel
#                                     (env COMMENT_BODY, APPROVER, PR, REPO, GH_TOKEN)
#   owner-change.sh triage            prints "tests" if ONLY acceptance tests fail (lint and types pass),
#                                     else "other"; lists the failing files in agent-in/failing-older-tests.txt
#   owner-change.sh verify <confirmed> after the Test Designer: exit 1 (reasons on stdout) unless all checks
#                                     pass and, without the owner's confirmation, no test or expect() is gone
#   owner-change.sh record <issue>    adds the request to the requirement (env COMMENT_ID, REPO, GH_TOKEN)
# Env (tests only): JEST_CMD <out.json>, CHECK_CMD <typecheck|lint>.
set -euo pipefail
mode="${1:?request|triage|verify|record}"
MARK='<!-- pipeline-question: owner-change -->'
. "$(dirname "${BASH_SOURCE[0]}")/jest-limited.sh"

run_check() {
  if [ -n "${CHECK_CMD:-}" ]; then "$CHECK_CMD" "$1" >/dev/null 2>&1
  else npm --prefix app run "$1" >/dev/null 2>&1; fi
}
run_jest() { # run_jest <out.json>; fails if jest wrote no result
  rm -f "$1"
  if [ -n "${JEST_CMD:-}" ]; then "$JEST_CMD" "$1" || true
  else jest_all "$1" || true; fi  # never blocked by a test that does not finish
  jq -e '.testResults' "$1" >/dev/null 2>&1
}
failing_files() {
  jq -r '.testResults[] | select(.status == "failed") | .name | sub("^.*/app/__tests__/"; "app/__tests__/")' "$1" | sort -u
}

case "$mode" in
request)
  mkdir -p agent-in
  body=$(tr -d '\r' <<<"${COMMENT_BODY:?}")
  word=$(sed -nE '1s#^/fix[[:space:]]+(yes|no)[[:space:].!]*$#\1#ip' <<<"$body" | tr 'A-Z' 'a-z')
  if [ -z "$word" ]; then printf '%s\n' "$body" > agent-in/fix-request.md; echo "confirmed=false"; exit 0; fi
  [ "$word" = yes ] || { echo "confirmed=cancel"; exit 0; }
  # "/fix yes" counts only as the answer to the pipeline's latest question; it re-runs the request before it.
  comments=$(gh api "repos/$REPO/issues/${PR:?}/comments?per_page=100" --paginate | jq -cs 'add // []')
  prev=$(jq -r --arg who "${APPROVER:?}" --arg mark "$MARK" '
    [ .[] | {who: .user.login, body: (.body | gsub("\r"; ""))} ] as $c
    | ([ $c | to_entries[] | select(.value.who == "github-actions[bot]" and (.value.body | startswith($mark))) | .key ] | last) as $q
    | if $q == null then "" else
        [ $c[:$q][] | select(.who == $who and (.body | startswith("/fix"))
            and (.body | test("^/fix\\s+(yes|no)[\\s.!]*$"; "i") | not)) | .body ] | last // "" end' <<<"$comments")
  [ -n "$prev" ] || { echo "confirmed=cancel"; exit 0; }
  printf '%s\n' "$prev" > agent-in/fix-request.md
  echo "confirmed=true"
  ;;
triage)
  out="${RUNNER_TEMP:-/tmp}/owner-change-triage.json"
  : > agent-in/failing-older-tests.txt
  if run_check lint && run_check typecheck && run_jest "$out"; then
    files=$(failing_files "$out")
    if [ -n "$files" ] && ! grep -qvE '^app/__tests__/acceptance/' <<<"$files"; then
      printf '%s\n' "$files" > agent-in/failing-older-tests.txt
      echo tests; exit 0
    fi
  fi
  echo other
  ;;
verify)
  confirmed="${2:?true|false}"
  reasons=""
  reject() { reasons+="- $1"$'\n'; }
  count() { grep -oE "$1" | wc -l || true; }
  decl='(^|[^A-Za-z0-9_.])(it|test)(\.each)?[[:space:]]*[(`]'
  ignores='\.(skip|only|todo|failing)\b|(^|[^A-Za-z_.])(xit|xdescribe|xtest|fit|fdescribe)\(|eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck'
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    was=$(git show "HEAD:$f" 2>/dev/null || true)
    now=$(cat "$f" 2>/dev/null || true)
    [ "$(count "$ignores" <<<"$now")" -le "$(count "$ignores" <<<"$was")" ] || reject "a skip marker or ignore directive was added to $f"
    [ "$confirmed" = true ] && continue
    [ "$(count "$decl" <<<"$now")" -ge "$(count "$decl" <<<"$was")" ] || reject "tests would be removed from $f"
    [ "$(count 'expect\(' <<<"$now")" -ge "$(count 'expect\(' <<<"$was")" ] || reject "checks (expect) would be removed from $f"
  done < <(git status --porcelain --untracked-files=all -- app/__tests__ | sed -E 's/^.{3}//; s/^.* -> //')
  run_check lint || reject "lint fails"
  run_check typecheck || reject "typecheck fails"
  out="${RUNNER_TEMP:-/tmp}/owner-change-verify.json"
  if ! run_jest "$out"; then reject "the tests did not run"
  elif [ -n "$(failing_files "$out")" ]; then reject "tests still fail: $(failing_files "$out" | paste -sd' ' -)"; fi
  if [ -n "$reasons" ]; then printf '%s' "$reasons"; exit 1; fi
  ;;
record)
  N="${2:?issue number}"
  mark="<!-- owner-change:${COMMENT_ID:?} -->"
  cur=$(mktemp)
  gh api "repos/$REPO/issues/$N" --jq '.body // ""' | tr -d '\r' > "$cur"
  grep -qF -- "$mark" "$cur" && exit 0
  grep -qx '## Owner changes (newest requirement)' "$cur" || printf '\n## Owner changes (newest requirement)\nThese override the text above and older requirements where they differ.\n' >> "$cur"
  # quoted, so that the text can never read as a section heading or a "Replaces:" line
  { printf '\n%s\n' "$mark"; sed -E '1s#^/fix[[:space:]]*##; s/^/> /' agent-in/fix-request.md; } >> "$cur"
  jq -Rs '{body: .}' "$cur" | gh api -X PATCH "repos/$REPO/issues/$N" --input - >/dev/null
  ;;
*) echo "unknown mode: $mode" >&2; exit 2 ;;
esac
