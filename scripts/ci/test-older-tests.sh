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
  # "kept": the change is in the tree; "undone": the older test is as it was. The run goes on either way.
  [ "$(jq -r .status "$repo/agent-out/result.json")" = ready ] || { echo stopped; return; }
  if git -C "$repo" diff --quiet -- app; then echo undone; else echo kept; fi
}

eq "count change is allowed" "$(run a 's/(2)/(1)/' '' yes)" kept
eq "reason is shown to the owner" "$(grep -c 'one button now' "$repo/agent-out/comment.md")" 1
eq "route change is allowed" "$(run b 's#/add-members#/edit-team#' '' yes)" kept
eq "undeclared change is undone" "$(run c 's/(2)/(1)/' '' no)" undone
eq "it is left to the test repair" "$(grep -c 'left unchanged for now' "$repo/agent-out/comment.md")" 1
eq "no approval line is asked for" "$(grep -c 'Replaces:' "$repo/agent-out/comment.md" || true)" 0
eq "matcher change is undone" "$(run d 's/toBeGreaterThanOrEqual/toBeDefined/' '' yes)" undone
eq "skip is undone" "$(run e 's/^it(/it.skip(/' '' yes)" undone
eq "title change is undone" "$(run f 's/are high/are fine/' '' yes)" undone
eq "removed assertion is undone" "$(run g '/toHavePathname/d' '' yes)" undone
eq "value becoming 0 is undone" "$(run h 's/(2)/(0)/' '' yes)" undone
eq "approved requirement is not restricted" "$(run i '/toHavePathname/d' '46|69' no)" kept

d='{"tool_name":"Bash","tool_use_id":"t1","tool_input":{"command":"cd app; ls"}}'
echo "{\"type\":\"result\",\"subtype\":\"success\",\"is_error\":false,\"num_turns\":5,\"permission_denials\":[$d]}" > "$work/log.json"
echo '{"status":"needs_answers"}' > "$work/ask.json"
eq "a question is not reported as a permission problem" \
  "$(bash "$root/scripts/agent/classify-failure.sh" --markdown --result "$work/ask.json" --guard /nonexistent "$work/log.json")" ""
eq "denials without a question are still reported" \
  "$(bash "$root/scripts/agent/classify-failure.sh" --result /nonexistent --guard /nonexistent "$work/log.json" | jq -r .class)" PERMISSION_DENIAL
exit "$fail"
