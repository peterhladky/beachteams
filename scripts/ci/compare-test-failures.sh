#!/usr/bin/env bash
# Compares the failing tests of a pull request with those of its base branch (jest --json output).
#   compare-test-failures.sh <head-results.json> <base-results.json>
# Exit 0: every failing test of the head also fails on the base (nothing NEW is broken).
# Exit 1: at least one test fails on the head that does not fail on the base, or a results file is
#         missing/unreadable (conservative: no excuse without evidence).
# Last stdout line: "SUMMARY head=<n> base=<n> new=<n>".
# A suite that fails to run counts as one failure keyed "<file>::<suite failed to run>".
set -uo pipefail
head_f="${1:?head results}"; base_f="${2:?base results}"
for f in "$head_f" "$base_f"; do
  jq -e '.testResults' "$f" >/dev/null 2>&1 || { echo "Unreadable or missing test results: $f"; echo "SUMMARY head=? base=? new=?"; exit 1; }
done
failing() {
  jq -r '.testResults[] | . as $s
    | (if ([.assertionResults[]? | select(.status == "failed")] | length) > 0
       then (.assertionResults[] | select(.status == "failed") | "\($s.name | sub("^.*?/app/"; ""))::\(.fullName)")
       elif .status == "failed" then "\(.name | sub("^.*?/app/"; ""))::<suite failed to run>"
       else empty end)' "$1" | sort -u
}
h=$(mktemp); b=$(mktemp); trap 'rm -f "$h" "$b"' EXIT
failing "$head_f" > "$h"; failing "$base_f" > "$b"
new=$(comm -23 "$h" "$b")
nh=$(grep -c . "$h" || true); nb=$(grep -c . "$b" || true); nn=$(printf '%s' "$new" | grep -c . || true)
if [ -n "$new" ]; then
  echo "Tests failing on the pull request but NOT on the base:"
  printf '%s\n' "$new" | sed 's/^/  - /'
  echo "SUMMARY head=$nh base=$nb new=$nn"; exit 1
fi
echo "All $nh failing test(s) of the pull request also fail on the base; none is new."
echo "SUMMARY head=$nh base=$nb new=0"
exit 0
