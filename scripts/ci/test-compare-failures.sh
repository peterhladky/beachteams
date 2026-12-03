#!/usr/bin/env bash
# Self-test for scripts/ci/compare-test-failures.sh. Usage: bash scripts/ci/test-compare-failures.sh
set -uo pipefail
SUT="$(cd "$(dirname "$0")" && pwd)/compare-test-failures.sh"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
mk() { # mk <file> <root> then entries "file|status|name|status..." as args: file|name:status,name:status
  local f="$1" root="$2"; shift 2; local arr="[]" e
  for e in "$@"; do
    local file="${e%%|*}" rest="${e#*|}" asserts="[]" suite=passed
    IFS=',' read -ra items <<<"$rest"
    for it in "${items[@]}"; do
      [ "$it" = "SUITEFAIL" ] && { suite=failed; continue; }
      [ -z "$it" ] && continue
      asserts=$(jq -c --arg n "${it%%:*}" --arg s "${it##*:}" '. + [{fullName:$n,status:$s}]' <<<"$asserts")
      [ "${it##*:}" = failed ] && suite=failed
    done
    arr=$(jq -c --arg name "$root/app/$file" --arg st "$suite" --argjson a "$asserts" '. + [{name:$name,status:$st,assertionResults:$a}]' <<<"$arr")
  done
  jq -n --argjson t "$arr" '{testResults:$t}' > "$f"
}
run() { bash "$SUT" "$1" "$2" >"$w/out" 2>&1; echo $?; }

mk "$w/b1" /w/base  "__tests__/a.test.tsx|t1:failed,t2:failed,t3:passed" "__tests__/u.test.ts|u1:passed"
mk "$w/h1" /w/head  "__tests__/a.test.tsx|t1:failed,t2:failed,t3:passed" "__tests__/u.test.ts|u1:passed"
[ "$(run $w/h1 $w/b1)" = 0 ] && ok "same failures as base are excused (paths differ between checkouts)" || bad "same failures as base are excused"
grep -q 'SUMMARY head=2 base=2 new=0' "$w/out" && ok "summary line counts" || bad "summary line counts"

mk "$w/h2" /w/head  "__tests__/a.test.tsx|t1:failed,t2:passed,t3:passed" "__tests__/u.test.ts|u1:passed"
[ "$(run $w/h2 $w/b1)" = 0 ] && ok "fewer failures than base is fine" || bad "fewer failures than base is fine"

mk "$w/h3" /w/head  "__tests__/a.test.tsx|t1:failed,t2:failed,t3:failed" "__tests__/u.test.ts|u1:passed"
[ "$(run $w/h3 $w/b1)" = 1 ] && ok "a newly failing test is not excused" || bad "a newly failing test is not excused"
grep -q 'a.test.tsx::t3' "$w/out" && ok "new failure is named" || bad "new failure is named"

mk "$w/h4" /w/head  "__tests__/a.test.tsx|t1:failed,t2:failed" "__tests__/u.test.ts|u1:failed"
[ "$(run $w/h4 $w/b1)" = 1 ] && ok "failure in another file is new" || bad "failure in another file is new"

mk "$w/h5" /w/head  "__tests__/a.test.tsx|t1:failed,t2:failed" "__tests__/new.test.ts|SUITEFAIL"
[ "$(run $w/h5 $w/b1)" = 1 ] && ok "new suite that fails to run is not excused" || bad "new suite that fails to run is not excused"

mk "$w/h6" /w/head  "__tests__/a.test.tsx|t1:passed,t2:passed"
[ "$(run $w/h6 $w/b1)" = 0 ] && ok "all green on head is fine" || bad "all green on head is fine"

echo garbage > "$w/bad.json"
[ "$(run $w/h1 $w/bad.json)" = 1 ] && ok "unreadable base results: no excuse" || bad "unreadable base results: no excuse"
[ "$(run $w/missing.json $w/b1)" = 1 ] && ok "missing head results: no excuse" || bad "missing head results: no excuse"

echo; echo "$((n-fails))/$n passed"
[ "$fails" -eq 0 ]
