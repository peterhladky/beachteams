#!/usr/bin/env bash
# Self-test for scripts/agent/verify-older-tests.py and the needs_answers case of classify-failure.sh.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
fail=0
eq() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; fail=1; fi; }

repo="$work/repo"; old=app/__tests__/acceptance/req-69/row.test.tsx
mkdir -p "$repo/$(dirname "$old")" "$repo/agent-out"
git -C "$repo" init -q
cat > "$repo/$old" <<'T'
it('AC-7: buttons are high', () => {
  expect(screen).toHavePathname('/add-members');
  expect(buttons.length).toBeGreaterThanOrEqual(2);
});
T
git -C "$repo" add app
git -C "$repo" -c user.name=t -c user.email=t@t commit -qm base

# run <name> <sed expression> <approved> <declared yes|no> -> prints the resulting status
run() {
  git -C "$repo" checkout -q -- app
  sed -i "$2" "$repo/$old"
  local decl='[]'
  [ "$4" = no ] || decl="[{\"file\":\"$old\",\"reason\":\"one button now\"}]"
  echo "{\"status\":\"ready\",\"older_tests_auto\":$decl}" > "$repo/agent-out/result.json"
  echo "tests written" > "$repo/agent-out/comment.md"
  python3 -I "$root/scripts/agent/verify-older-tests.py" 74 "$3" "$repo" >/dev/null
  jq -r .status "$repo/agent-out/result.json"
}

eq "count change is allowed" "$(run a 's/(2)/(1)/' '' yes)" ready
eq "reason is shown to the owner" "$(grep -c 'one button now' "$repo/agent-out/comment.md")" 1
eq "route change is allowed" "$(run b 's#/add-members#/edit-team#' '' yes)" ready
eq "undeclared change is rejected" "$(run c 's/(2)/(1)/' '' no)" needs_answers
eq "owner gets the approval line" "$(grep -c 'Replaces: REQ-69 AC-7 - changed by REQ-74' "$repo/agent-out/comment.md")" 1
eq "owner gets options" "$(grep -c '^- \*\*[AB])' "$repo/agent-out/comment.md")" 2
eq "matcher change is rejected" "$(run d 's/toBeGreaterThanOrEqual/toBeDefined/' '' yes)" needs_answers
eq "skip is rejected" "$(run e 's/^it(/it.skip(/' '' yes)" needs_answers
eq "title change is rejected" "$(run f 's/are high/are fine/' '' yes)" needs_answers
eq "removed assertion is rejected" "$(run g '/toHavePathname/d' '' yes)" needs_answers
eq "value becoming 0 is rejected" "$(run h 's/(2)/(0)/' '' yes)" needs_answers
eq "approved requirement is not restricted" "$(run i '/toHavePathname/d' '46|69' no)" ready

d='{"tool_name":"Bash","tool_use_id":"t1","tool_input":{"command":"cd app; ls"}}'
echo "{\"type\":\"result\",\"subtype\":\"success\",\"is_error\":false,\"num_turns\":5,\"permission_denials\":[$d]}" > "$work/log.json"
echo '{"status":"needs_answers"}' > "$work/ask.json"
eq "a question is not reported as a permission problem" \
  "$(bash "$root/scripts/agent/classify-failure.sh" --markdown --result "$work/ask.json" --guard /nonexistent "$work/log.json")" ""
eq "denials without a question are still reported" \
  "$(bash "$root/scripts/agent/classify-failure.sh" --result /nonexistent --guard /nonexistent "$work/log.json" | jq -r .class)" PERMISSION_DENIAL
exit "$fail"
