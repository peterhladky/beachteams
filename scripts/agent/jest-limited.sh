#!/usr/bin/env bash
# Runs jest so that a test which never finishes cannot block a run. Source this file; it only defines functions.
# jest's own timeout cannot stop an endless loop inside a test, so the whole process group is killed.
#   jest_once  <out.json> <seconds> [jest args...]   0 = jest finished (its exit code is in $JEST_RC), 9 = killed
#   jest_hung  <out.json>                            absolute paths of the test files a killed run did not finish
#   jest_all   <out.json> [jest args...]             complete result file even if some files never finish: those
#                                                    are recorded as suites that cannot run and listed in
#                                                    <out.json>.hung. Returns 2 if that is not possible.
# Limits in seconds: JEST_LIMIT (whole run), JEST_FILE_LIMIT (one file on its own).

JEST_PROGRESS_REPORTER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/jest-progress.js"
# At least two worker processes: in a single process an endless test would also block every other file.
# (jest uses a single process for small runs, even with two workers, unless a memory limit is set.)
jest_workers() { local c; c=$(nproc 2>/dev/null || echo 2); echo $(( c > 3 ? c - 1 : 2 )); }

jest_once() {
  local out="$1" secs="$2" rc=0; shift 2
  rm -f "$out"; : > "$out.progress"
  # Its own session, so that the whole process group can be killed. Not `timeout`: on some systems (GitHub's
  # runner) it kills only npm, and the looping test process lives on. KILL, not TERM: a node process in an
  # endless loop never gets to handle TERM.
  JEST_PROGRESS="$out.progress" setsid npm --prefix app run test -- --ci "$@" \
    --maxWorkers="$(jest_workers)" --workerIdleMemoryLimit=4GB \
    --reporters=default --reporters="$JEST_PROGRESS_REPORTER" --json --outputFile="$out" >"$out.log" 2>&1 </dev/null &
  local pid=$! end=$((SECONDS + secs))
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$SECONDS" -ge "$end" ]; then
      kill -KILL -- "-$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
      rm -f "$out"; return 9
    fi
    sleep 0.5
  done
  wait "$pid" || rc=$?
  JEST_RC=$rc
  return 0
}

jest_hung() { # started, but not finished
  sed -n 's/^begin //p' "$1.progress" | { grep -vxFf <(sed -n 's/^done //p' "$1.progress"; echo /) || true; }
}

jest_all() {
  local out="$1" rc=0 f i=0; shift
  local hung=() rest=() parts=()
  rm -f "$out.hung"; : > "$out.hung"
  jest_once "$out" "${JEST_LIMIT:-360}" "$@" || rc=$?
  if [ "$rc" -eq 9 ]; then
    mapfile -t hung < <(jest_hung "$out")
    echo "jest was stopped after ${JEST_LIMIT:-360} s; not finished: ${hung[*]##*/app/}" >&2
    if [ "${#hung[@]}" -eq 0 ] || [ "${#hung[@]}" -gt "${JEST_MAX_HUNG:-6}" ]; then
      echo "::error::jest did not finish and the responsible test file could not be identified" >&2; return 2
    fi
    # All other files together, then each unfinished file alone (one of them may only have been waiting).
    for f in "${hung[@]}"; do rest+=("--testPathIgnorePatterns=$(printf '%s' "$f" | sed -E 's/[][(){}.*+?^$|\\]/\\&/g')\$"); done
    jest_once "$out.rest" "${JEST_LIMIT:-360}" "$@" --passWithNoTests --testPathIgnorePatterns=/node_modules/ "${rest[@]}" \
      || { echo "::error::jest did not finish even without ${hung[*]##*/app/}" >&2; return 2; }
    parts=("$out.rest")
    for f in "${hung[@]}"; do
      i=$((i+1)); rc=0
      jest_once "$out.$i" "${JEST_FILE_LIMIT:-120}" --runTestsByPath "$f" || rc=$?
      if [ "$rc" -eq 9 ]; then
        printf '%s\n' "app/${f##*/app/}" >> "$out.hung"
        jq -n --arg f "$f" '{testResults: [{name: $f, status: "failed", message: "This test file never finishes (stopped by the time limit).", assertionResults: []}]}' > "$out.$i"
      fi
      parts+=("$out.$i")
    done
    jq -s '{testResults: (map(.testResults // []) | add)}' "${parts[@]}" > "$out" 2>/dev/null || rm -f "$out"
  fi
  jq -e '.testResults' "$out" >/dev/null 2>&1 || { echo "::error::jest produced no result ($out)" >&2; tail -n 30 "$out.log" >&2 || true; return 2; }
}
