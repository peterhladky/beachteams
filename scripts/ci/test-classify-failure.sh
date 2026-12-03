#!/usr/bin/env bash
# Self-test for scripts/agent/classify-failure.sh using synthetic execution logs.
# Usage: bash scripts/ci/test-classify-failure.sh   (needs bash and jq; exit 1 on any failure)
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
SUT="$here/../agent/classify-failure.sh"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
fails=0; n=0

ok()   { n=$((n+1)); echo "ok   $n - $1"; }
bad()  { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; [ -z "${2:-}" ] || echo "     $2"; }
eq()   { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected '$3', got '$2'"; fi; }
has()  { if grep -qF -- "$3" <<<"$2"; then ok "$1"; else bad "$1" "missing '$3' in: $(head -c 400 <<<"$2")"; fi; }
hasnt(){ if grep -qF -- "$3" <<<"$2"; then bad "$1" "unexpected '$3'"; else ok "$1"; fi; }
cls()  { bash "$SUT" --json "$@" | jq -r .class; }

mklog() { # mklog <file> <result-json> [extra messages as JSON array items, comma separated]
  local f="$1" res="$2" extra="${3:-}"
  printf '[{"type":"system","subtype":"init"}%s,%s]\n' "${extra:+,$extra}" "$res" > "$f"
}
SUCCESS='{"type":"result","subtype":"success","is_error":false,"num_turns":7,"total_cost_usd":0.1}'
no_result="$work/none.json"; : > "$no_result"
export RUNNER_TEMP="$work/empty-runner"; mkdir -p "$RUNNER_TEMP"

# 1 clean run
mklog "$work/ok.json" "$SUCCESS"
eq "clean run is NONE" "$(cls --result /nonexistent "$work/ok.json")" NONE
eq "clean run prints no markdown" "$(bash "$SUT" --markdown --result /nonexistent "$work/ok.json")" ""

# 2 turn limit
mklog "$work/turns.json" '{"type":"result","subtype":"error_max_turns","is_error":true,"num_turns":40,"total_cost_usd":0.5}'
eq "max turns" "$(cls --result /nonexistent "$work/turns.json")" TURN_LIMIT

# 3 denials listed in the result message
D1='{"tool_name":"Bash","tool_use_id":"t1","tool_input":{"command":"npm --prefix app run check 2>&1 | tail -30"}}'
D2='{"tool_name":"Bash","tool_use_id":"t2","tool_input":{"command":"rm app/src/app/index.tsx"}}'
mklog "$work/deny.json" '{"type":"result","subtype":"success","is_error":false,"num_turns":33,"total_cost_usd":0.35,"permission_denials":['"$D1,$D2"']}'
out=$(bash "$SUT" --markdown --role developer --result /nonexistent "$work/deny.json")
eq "denials classified" "$(cls --result /nonexistent "$work/deny.json")" PERMISSION_DENIAL
has "names the piped check command" "$out" 'npm --prefix app run check 2>&1'
has "piped check: tells the agent to run it without pipes" "$out" 'without pipes or redirects'
has "rm is never suggested" "$out" 'must NOT be allowed'
has "role is shown" "$out" 'role `developer`'

# 3b suggestions by kind of denied command
DK='[{"tool_name":"Bash","tool_use_id":"k1","tool_input":{"command":"cd /w/app && grep -rn Foo node_modules/x | head"}},{"tool_name":"Bash","tool_use_id":"k2","tool_input":{"command":"cd /w/app && mkdir -p src/a && cat > src/a/b.ts <<EOF\nx\nEOF"}},{"tool_name":"Bash","tool_use_id":"k3","tool_input":{"command":"python3 - <<EOF\nprint(1)\nEOF"}},{"tool_name":"Bash","tool_use_id":"k4","tool_input":{"command":"npm --prefix app run test -- a | grep Tests"}},{"tool_name":"Bash","tool_use_id":"k5","tool_input":{"command":"npx expo-doctor"}},{"tool_name":"Bash","tool_use_id":"k6","tool_input":{"command":"grep -rn Foo app/node_modules/x | head"}}]'
mklog "$work/kinds.json" '{"type":"result","subtype":"success","is_error":false,"num_turns":5,"permission_denials":'"$DK"'}'
out=$(bash "$SUT" --markdown --role developer --result /nonexistent "$work/kinds.json")
has "cd is never suggested for allowing" "$out" '`cd` is never needed'
has "file work points to Write/Edit" "$out" 'Write/Edit tools'
has "test runs point to the wrapper" "$out" 'scripts/agent/run-tests.sh'
has "searches point to Grep or search-deps" "$out" 'scripts/agent/search-deps.sh'
has "unknown safe command gets a narrow pattern" "$out" 'Bash(npx expo-doctor:*)'
hasnt "cd prefix is not offered as an allow pattern" "$out" 'Bash(cd '

# 3c turn limit: a "successful" run above the configured max (what the action rejects) + meta file
mklog "$work/over.json" '{"type":"result","subtype":"success","is_error":false,"num_turns":66,"total_cost_usd":0.77}'
printf '40\n' > "$work/over.meta"
json=$(bash "$SUT" --json --result /nonexistent "$work/over.json")
eq "success above max-turns is TURN_LIMIT" "$(jq -r .class <<<"$json")" TURN_LIMIT
out=$(bash "$SUT" --markdown --role developer --result /nonexistent "$work/over.json")
has "turn advice names the numbers" "$out" 'used 66 of 40'
has "turn advice proposes a new limit" "$out" 'try 86'
mklog "$work/under.json" '{"type":"result","subtype":"success","is_error":false,"num_turns":36}'
printf '40\n' > "$work/under.meta"
eq "under the limit is fine" "$(cls --result /nonexistent "$work/under.json")" NONE

# 3d the agent's blocked reason is shown in the report
echo '{"status":"blocked","blocked_reason":"expo-asset is missing; a human must install it."}' > "$work/r-reason.json"
out=$(bash "$SUT" --markdown --role developer --result "$work/r-reason.json" "$work/ok.json")
has "blocked reason is shown" "$out" 'Agent said: expo-asset is missing'

# 3e a deliberate blocker outranks incidental denials (the latest real case: test defect + one piped command)
printf '%s' '{"status":"blocked","blocked_reason":"fireEvent.press is async; the Test Designer must add await to every press in tabs.test.tsx."}' > "$work/r-td.json"
mklog "$work/td.json" '{"type":"result","subtype":"success","is_error":false,"num_turns":74,"permission_denials":[{"tool_name":"Bash","tool_use_id":"t1","tool_input":{"command":"bash scripts/agent/run-tests.sh a 2>&1 | grep -v x | head -50"}}]}'
printf '80\n' > "$work/td.meta"
json=$(bash "$SUT" --json --role developer --result "$work/r-td.json" "$work/td.json")
eq "blocked + incidental denial is BLOCKED" "$(jq -r .class <<<"$json")" BLOCKED
eq "test defect is recognised from the agent text" "$(jq -r .hint <<<"$json")" test_defect
out=$(bash "$SUT" --markdown --role developer --result "$work/r-td.json" "$work/td.json")
has "advice says it is not a permission problem" "$out" 'NOT a permission problem'
# but a real turn-limit failure is not hidden by a blocked status
json=$(bash "$SUT" --json --role developer --result "$work/r-td.json" "$work/over.json")
eq "turn limit still wins over blocked" "$(jq -r .class <<<"$json")" TURN_LIMIT

# 4 denial only visible as a tool_result error; command resolved from the tool_use
TU='{"type":"assistant","message":{"content":[{"type":"tool_use","id":"u9","name":"Bash","input":{"command":"git rm app/__tests__/home.test.tsx"}}]}}'
TR='{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"u9","is_error":true,"content":"This command requires approval"}]}}'
mklog "$work/toolerr.json" "$SUCCESS" "$TU,$TR"
json=$(bash "$SUT" --json --result /nonexistent "$work/toolerr.json")
eq "tool_result denial classified" "$(jq -r .class <<<"$json")" PERMISSION_DENIAL
eq "tool_result denial names command" "$(jq -r '.denied[0].detail' <<<"$json")" 'git rm app/__tests__/home.test.tsx'

# 5/6 quota and transient
mklog "$work/quota.json" '{"type":"result","subtype":"error_during_execution","is_error":true,"result":"Claude AI usage limit reached|1780000000"}'
eq "usage limit" "$(cls --result /nonexistent "$work/quota.json")" QUOTA
mklog "$work/t429.json" '{"type":"result","subtype":"error_during_execution","is_error":true,"result":"API Error: 429 rate_limit_error"}'
eq "rate limit is transient" "$(cls --result /nonexistent "$work/t429.json")" TRANSIENT

# 7 no log / no result / unreadable
eq "no log at all" "$(cls --result /nonexistent)" NO_LOG
printf '[{"type":"system","subtype":"init"}]\n' > "$work/noresult.json"
eq "log without result" "$(cls --result /nonexistent "$work/noresult.json")" NO_RESULT
printf 'not json' > "$work/garbage.json"
eq "unreadable log" "$(cls --result /nonexistent "$work/garbage.json")" NO_RESULT

# 8/9 blocked result.json hints
echo '{"status":"blocked","blocked_reason":"Required dependency @expo/vector-icons is missing from app/package.json. Agents cannot install packages."}' > "$work/r-dep.json"
json=$(bash "$SUT" --json --result "$work/r-dep.json" "$work/ok.json")
eq "blocked class" "$(jq -r .class <<<"$json")" BLOCKED
eq "missing dependency hint" "$(jq -r .hint <<<"$json")" missing_dep
echo '{"status":"blocked","blocked_reason":"Acceptance test AC-5 can never pass: it contradicts its own fixtures."}' > "$work/r-test.json"
eq "test defect hint" "$(bash "$SUT" --json --result "$work/r-test.json" "$work/ok.json" | jq -r .hint)" test_defect
eq "blocked without logs still BLOCKED" "$(cls --result "$work/r-dep.json")" BLOCKED

# 10 secrets are redacted
DS='{"tool_name":"Bash","tool_use_id":"t5","tool_input":{"command":"curl -H \"Authorization: Bearer abcdef123456\" x GH_TOKEN=ghp_abcdefghijklmnop1234 sk-abcdefghijklmnopqrstuv"}}'
mklog "$work/secret.json" '{"type":"result","subtype":"success","is_error":false,"permission_denials":['"$DS"']}'
out=$(bash "$SUT" --json --result /nonexistent "$work/secret.json"; bash "$SUT" --markdown --result /nonexistent "$work/secret.json")
hasnt "no github token in output" "$out" 'ghp_abcdefghijklmnop1234'
hasnt "no bearer secret in output" "$out" 'abcdef123456'
hasnt "no sk- key in output" "$out" 'sk-abcdefghijklmnopqrstuv'
has "redaction marker present" "$out" 'REDACTED'

# 11 JSON lines input
printf '%s\n%s\n' '{"type":"system","subtype":"init"}' '{"type":"result","subtype":"error_max_turns","is_error":true,"num_turns":60}' > "$work/lines.json"
eq "json lines input" "$(cls --result /nonexistent "$work/lines.json")" TURN_LIMIT

# 12 two attempts: denial in attempt 1 is kept although attempt 2 is clean
json=$(bash "$SUT" --json --result /nonexistent "$work/deny.json" "$work/ok.json")
eq "attempt 1 denial survives attempt 2" "$(jq -r .class <<<"$json")" PERMISSION_DENIAL
eq "two attempts counted" "$(jq -r '.attempts | length' <<<"$json")" 2

# 13 signature is stable across digits and differs across problems
echo '{"status":"blocked","blocked_reason":"Needs approval 12 times, run 99"}' > "$work/s1.json"
echo '{"status":"blocked","blocked_reason":"Needs approval 7 times, run 3"}' > "$work/s2.json"
s1=$(bash "$SUT" --json --result "$work/s1.json" --role developer "$work/ok.json" | jq -r .signature)
s2=$(bash "$SUT" --json --result "$work/s2.json" --role developer "$work/ok.json" | jq -r .signature)
s3=$(bash "$SUT" --json --result "$work/r-dep.json" --role developer "$work/ok.json" | jq -r .signature)
eq "signature ignores numbers" "$s1" "$s2"
if [ "$s1" != "$s3" ]; then ok "signature differs for a different blocker"; else bad "signature differs for a different blocker"; fi

# 14 default log location (as saved by the run-agent action)
mkdir -p "$work/runner/agent-logs"; cp "$work/turns.json" "$work/runner/agent-logs/developer-1.json"
eq "default log dir is read" "$(RUNNER_TEMP="$work/runner" cls --result /nonexistent)" TURN_LIMIT

# 15 role is inferred from the saved log name when ROLE is not set
cp "$work/turns.json" "$work/runner/agent-logs/test-designer-1700000000000000000.json"
eq "role inferred from log name" "$(bash "$SUT" --json --result /nonexistent "$work/runner/agent-logs/test-designer-1700000000000000000.json" | jq -r .role)" test-designer

# 16 guard violation (file written by assert-only-changed.sh) is reported with its paths
printf 'assert-only-changed: files outside the allowed paths\napp/__tests__/home.test.tsx\n' > "$work/guard.txt"
json=$(bash "$SUT" --json --result /nonexistent --guard "$work/guard.txt" "$work/deny.json")
eq "guard violation class (before denials)" "$(jq -r .class <<<"$json")" GUARD_VIOLATION
eq "guard paths listed" "$(jq -r '.guard.paths[0]' <<<"$json")" app/__tests__/home.test.tsx
eq "denials still listed next to the guard" "$(jq -r '.denied | length' <<<"$json")" 2
out=$(bash "$SUT" --markdown --result /nonexistent --guard "$work/guard.txt" "$work/ok.json")
has "markdown names the rejected path" "$out" 'app/__tests__/home.test.tsx'
has "markdown points to delete.txt" "$out" 'agent-out/delete.txt'
eq "no guard file means no guard class" "$(cls --result /nonexistent --guard "$work/none-guard.txt" "$work/ok.json")" NONE

echo; echo "$((n-fails))/$n passed"
[ "$fails" -eq 0 ]
