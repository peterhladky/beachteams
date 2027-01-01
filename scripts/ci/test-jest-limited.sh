#!/usr/bin/env bash
# Self-test for scripts/agent/jest-limited.sh, and for its use in run-tests.sh and verify-test-repair.sh:
# a test file that never finishes must be stopped, named and recorded, not block the run.
# Usage: bash scripts/ci/test-jest-limited.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi; }
not()   { local name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name"; else ok "$name"; fi; }

# Fake npm: a test file passes unless it contains LOOP (then the run ignores TERM and never ends) or RED.
mkdir -p "$w/bin"
cat > "$w/bin/npm" <<'STUB'
#!/usr/bin/env bash
out=""; only=""; skip=(); pat=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --prefix) shift ;;
    --outputFile=*) out="${1#*=}" ;;
    --testPathIgnorePatterns=*) skip+=("${1#*=}") ;;
    --runTestsByPath) only="$2"; shift ;;
    lint|typecheck) exit 0 ;;
    run|test|--*) ;;
    *) pat="$1" ;;
  esac; shift
done
files=(); loop=""
while IFS= read -r f; do
  [ -z "$only" ] || [ "$f" = "$only" ] || continue
  [[ "$f" == *"$pat"* ]] || continue
  for s in "${skip[@]}"; do if grep -qE "$s" <<<"$f"; then continue 2; fi; done
  files+=("$f")
done < <(find "$PWD/app/__tests__" -name '*.test.tsx' | sort)
for f in "${files[@]}"; do
  echo "begin $f" >> "$JEST_PROGRESS"
  if grep -q LOOP "$f"; then loop=1; continue; fi
  s=passed; ! grep -q RED "$f" || s=failed
  echo "done $f" >> "$JEST_PROGRESS"
  jq -nc --arg f "$f" --arg s "$s" '{name:$f,status:$s,assertionResults:[{fullName:"t",status:$s}]}'
done > "$out.rows"
if [ -n "$loop" ]; then trap '' TERM; (trap '' TERM; echo "$BASHPID" > "${STUB_PID:?}"; exec sleep 300) & wait; fi
jq -s '{testResults:.}' "$out.rows" > "$out"
STUB
chmod +x "$w/bin/npm"
export PATH="$w/bin:$PATH" STUB_PID="$w/pid" RUNNER_TEMP="$w" JEST_LIMIT=2 JEST_FILE_LIMIT=2 RUN_TESTS_LIMIT=2
A=app/__tests__/acceptance/req-33; mkdir -p "$w/repo/$A" "$w/repo/app/src"; cd "$w/repo" || exit 1
T() { printf "it('AC-1', () => { expect(1) }) // %s\n" "$2" > "$A/$1.test.tsx"; }
. "$ROOT/scripts/agent/jest-limited.sh"
st() { jq -r --arg f "/$1.test.tsx" '.testResults[] | select(.name | endswith($f)) | .status' "$w/r.json"; }

T a ok; T b RED
check "a normal run gives a result" jest_all "$w/r.json"
check "with failures as failures" test "$(st b)" = failed
check "and nothing hanging" test ! -s "$w/r.json.hung"

T loop LOOP
check "a run with an endless test still gives a result" jest_all "$w/r.json"
check "the endless file is named" test "$(cat "$w/r.json.hung")" = "$A/loop.test.tsx"
check "and recorded as failed" test "$(st loop)" = failed
check "the other files keep their real result" test "$(st a)$(st b)" = passedfailed
check "every file appears once" test "$(jq '.testResults | length' "$w/r.json")" = 3
alive() { [ "$(ps -o stat= -p "$1" | cut -c1)" != Z ] && kill -0 "$1"; }
not "the looping process is gone, even if it ignores TERM" alive "$(cat "$w/pid")"
check "only the endless file matches: still a result" jest_all "$w/r.json" req-33/loop
check "JEST_MAX_HUNG refuses an endless hunt" test "$(JEST_MAX_HUNG=0 jest_all "$w/r.json" >/dev/null 2>&1; echo $?)" = 2

out=$(bash "$ROOT/scripts/agent/run-tests.sh" 2>&1); rc=$?
check "run-tests.sh stops with its own exit code" test "$rc" = 124
check "and names the file for the agent" grep -q 'acceptance/req-33/loop.test.tsx' <<<"$out"
check "but not the finished ones" test -z "$(grep 'req-33/a.test.tsx' <<<"$out")"

# ---- verify-test-repair.sh with an endless acceptance test
git init -q .; git config user.email t@t; git config user.name t; git checkout -q -b main
mkdir -p app/__tests__/helpers; echo h > app/__tests__/helpers/h.ts; echo '{}' > app/app.json; echo x > app/src/x.ts
T b ok; git add -A; git commit -qm base; git update-ref refs/remotes/origin/main HEAD
V() { bash "$ROOT/scripts/agent/verify-test-repair.sh" "$1" 33 "$w/state" > "$w/log" 2>&1; }
check "the baseline survives an endless test" V baseline
check "and reports it" grep -qx "$A/loop.test.tsx" "$w/state/hung-files"
T loop ok
not "a repaired file that passes without the feature is refused" V verify
check "with that reason" grep -q 'passes although the feature is missing' "$w/state/verdict.md"
T loop LOOP; echo "// changed" >> $A/a.test.tsx
not "a repair that leaves it endless is refused" V verify
check "with the reason" grep -q 'still never finishes' "$w/state/verdict.md"
echo "expect(1)" > "$A/loop.test.tsx"
not "removing the endless test is refused" V verify
check "as fewer tests" grep -q 'fewer tests than before' "$w/state/verdict.md"

# ---- every workflow that reports a failure also reports a run that hit its time limit
bare=$(grep -rnE 'if: failure\(\)' "$ROOT/.github/workflows" | grep -v 'cancelled()' || true)
check "no report step misses a timeout (use failure() || cancelled())" test -z "$bare"

echo; echo "$((n-fails))/$n passed"
[ "$fails" -eq 0 ]
