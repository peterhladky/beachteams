#!/usr/bin/env bash
# Runs the app tests and prints a COMPACT result, so the agent needs no shell pipes, grep, node -e
# or python to read jest output (those are not allowed in its sandbox, on purpose).
#   bash scripts/agent/run-tests.sh [jest args...]      e.g.  acceptance/req-6   or   acceptance/req-6 -t "AC-4"
# Prints: totals, then for every failing suite/test the title and the first lines of the message
# (ANSI colours removed, at most 150 lines in total). Exit code = jest's exit code.
set -uo pipefail
tmp="${RUNNER_TEMP:-/tmp}"
out="$tmp/agent-jest-$$.json"; raw="$tmp/agent-jest-$$.log"
trap 'rm -f "$out" "$raw"' EXIT
npm --prefix app run test -- --ci "$@" --json --outputFile="$out" >"$raw" 2>&1
rc=$?
if ! jq -e '.testResults' "$out" >/dev/null 2>&1; then
  echo "jest did not produce a result file (exit $rc). Last lines of its output:"
  tail -n 40 "$raw" | sed -E 's/\x1b\[[0-9;]*m//g'
  exit "$rc"
fi
jq -r '
  def clean: gsub("\u001b\\[[0-9;]*m"; "");
  def first($n): clean | split("\n")[0:$n] | join("\n      ");
  "Tests: \(.numPassedTests) passed, \(.numFailedTests) failed, \(.numTotalTests) total; suites: \(.numFailedTestSuites) failed of \(.numTotalTestSuites)",
  (.testResults[] | select(.status == "failed")
    | "FAIL \(.name | sub("^.*?/app/"; ""))",
      (if ([.assertionResults[]? | select(.status == "failed")] | length) == 0
       then "  suite failed to run:\n      \((.message // "") | first(10))"
       else empty end),
      (.assertionResults[]? | select(.status == "failed")
        | "  x \(.fullName)\n      \((.failureMessages // []) | join("\n") | first(8))"))
' "$out" | head -n 150
exit "$rc"
