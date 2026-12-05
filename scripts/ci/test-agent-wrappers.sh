#!/usr/bin/env bash
# Self-test for scripts/agent/run-tests.sh and scripts/agent/search-deps.sh. Usage: bash scripts/ci/test-agent-wrappers.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
RT="$ROOT/scripts/agent/run-tests.sh"; SD="$ROOT/scripts/agent/search-deps.sh"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
has()   { if grep -qF -- "$3" <<<"$2"; then ok "$1"; else bad "$1 (missing '$3' in: $(head -c 300 <<<"$2"))"; fi; }
hasnt() { if grep -qF -- "$3" <<<"$2"; then bad "$1 (found '$3')"; else ok "$1"; fi; }

# ---- search-deps.sh in a fake repo
repo="$w/repo"; mkdir -p "$repo/app/node_modules/pkg-a/lib" "$repo/app/node_modules/@sc/pkg-b" "$repo/app/node_modules/other" "$w/outside"
echo 'export function BottomTabBarButtonProps() {}' > "$repo/app/node_modules/pkg-a/lib/x.ts"
echo 'export const secretNeedle = 1' > "$repo/app/node_modules/other/y.js"
echo 'export const scopedNeedle = 1' > "$repo/app/node_modules/@sc/pkg-b/z.js"
echo 'outsideNeedle' > "$w/outside/o.js"; ln -s "$w/outside" "$repo/app/node_modules/evil"
sd() { (cd "$repo" && bash "$SD" "$@" 2>&1); }
out=$(sd BottomTabBarButtonProps pkg-a)
has "finds a symbol in the requested package" "$out" 'pkg-a/lib/x.ts:1:'
hasnt "path is shown relative to node_modules" "$out" "$repo"
out=$(sd secretNeedle pkg-a); hasnt "does not leak other packages" "$out" 'secretNeedle'
out=$(sd scopedNeedle @sc/pkg-b); has "scoped packages work" "$out" '@sc/pkg-b/z.js'
out=$(sd x ../other); has "path traversal in package name is refused" "$out" 'Invalid package name'
out=$(sd x /etc); has "absolute package name is refused" "$out" 'Invalid package name'
out=$(sd outsideNeedle evil); has "symlink out of node_modules is refused" "$out" 'refused'; hasnt "symlink content not shown" "$out" 'outsideNeedle'
out=$(sd x missing); has "missing package is reported" "$out" 'not installed'
out=$(sd); has "usage without arguments" "$out" 'usage:'
out=$(sd -- '-rf' pkg-a); hasnt "a pattern starting with a dash is not taken as a grep option" "$out" 'invalid option'

# ---- run-tests.sh with a stub npm that writes a jest-style json
mkdir -p "$w/bin" "$repo/app"
cat > "$w/bin/npm" <<'STUB'
#!/usr/bin/env bash
for a in "$@"; do case "$a" in --outputFile=*) out="${a#--outputFile=}";; esac; done
echo "$@" > "${STUB_ARGS:?}"
if [ "${STUB_MODE:-}" = nojson ]; then echo "boom: jest crashed"; exit 1; fi
cp "${STUB_JSON:?}" "$out"; [ "${STUB_FAIL:-0}" = 1 ] && exit 1; exit 0
STUB
chmod +x "$w/bin/npm"
cat > "$w/fail.json" <<'J'
{"numPassedTests":3,"numFailedTests":1,"numTotalTests":4,"numFailedTestSuites":2,"numTotalTestSuites":3,
 "testResults":[
  {"name":"/runner/work/x/app/__tests__/ok.test.ts","status":"passed","assertionResults":[{"fullName":"a","status":"passed"}]},
  {"name":"/runner/work/x/app/__tests__/acceptance/req-6/a.test.tsx","status":"failed","message":"","assertionResults":[{"fullName":"AC-1 shows title","status":"failed","failureMessages":["\u001b[31mExpected: 1\u001b[39m\nReceived: 2\nline3"]}]},
  {"name":"/runner/work/x/app/__tests__/acceptance/req-6/b.test.tsx","status":"failed","message":"Cannot find module '../src/x' from 'b.test.tsx'","assertionResults":[]}
 ]}
J
export STUB_ARGS="$w/args"; export STUB_JSON="$w/fail.json"
rt() { (cd "$repo" && PATH="$w/bin:$PATH" RUNNER_TEMP="$w" bash "$RT" "$@" 2>&1); }
out=$(STUB_FAIL=1 rt acceptance/req-6); rc=$(cd "$repo" && STUB_FAIL=1 PATH="$w/bin:$PATH" RUNNER_TEMP="$w" bash "$RT" acceptance/req-6 >/dev/null 2>&1; echo $?)
has "totals line" "$out" 'Tests: 3 passed, 1 failed, 4 total'
has "failing test title" "$out" 'x AC-1 shows title'
has "failure message without colour codes" "$out" 'Expected: 1'
hasnt "no ANSI escapes" "$out" $'\x1b'
has "suite that failed to run is explained" "$out" "Cannot find module '../src/x'"
has "path is shortened to app-relative" "$out" 'FAIL __tests__/acceptance/req-6/a.test.tsx'
hasnt "passing suites are not listed" "$out" 'ok.test.ts'
[ "$rc" = 1 ] && ok "exit code follows jest (fail)" || bad "exit code follows jest (fail) got $rc"
rt acceptance/req-6 -t "AC-1" >/dev/null; has "jest args are passed through" "$(cat "$w/args")" '-t AC-1'
has "runs the app test script in CI mode" "$(cat "$w/args")" '--prefix app run test'
out=$(STUB_MODE=nojson rt); has "crash without json is reported with output" "$out" 'jest did not produce a result file'; has "crash output tail shown" "$out" 'boom: jest crashed'
ls "$w"/agent-jest-* >/dev/null 2>&1 && bad "temp files are cleaned up" || ok "temp files are cleaned up"

echo "$((n-fails))/$n passed"; [ "$fails" -eq 0 ] || exit 1

# Blocked-work saving and replaced criteria (run from here so CI needs no new step).
bash "$ROOT/scripts/ci/test-finish.sh"
