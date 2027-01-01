#!/usr/bin/env bash
# Self-test for scripts/agent/owner-change.sh. Stub gh, stub jest. Usage: bash scripts/ci/test-owner-change.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; S="$ROOT/scripts/agent/owner-change.sh"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
export RUNNER_TEMP="$w/rt" REPO=o/r PR=1 APPROVER=owner GH_TOKEN=x; mkdir -p "$RUNNER_TEMP" "$w/bin"
fails=0; n=0
is() { n=$((n+1)); if [ "$2" = "$3" ]; then echo "ok   $n - $1"; else fails=$((fails+1)); echo "FAIL $n - $1 (got '$2', want '$3')"; fi; }

cat > "$w/bin/gh" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  *PATCH*) cat > "$STUBDIR/patched.json" ;;
  *comments*) cat "$STUBDIR/comments.json" ;;
  *) cat "$STUBDIR/body" ;;
esac
STUB
printf '#!/usr/bin/env bash\ncp "$STUBDIR/jest.json" "$1"\n' > "$w/bin/jest"
printf '#!/usr/bin/env bash\ntrue\n' > "$w/bin/check"
chmod +x "$w/bin/"*
export PATH="$w/bin:$PATH" STUBDIR="$w" JEST_CMD="$w/bin/jest" CHECK_CMD="$w/bin/check"

repo="$w/repo"; mkdir -p "$repo/app/__tests__/acceptance/req-1" "$repo/agent-in" && cd "$repo" && git init -q .
t=app/__tests__/acceptance/req-1/a.test.tsx
printf "it('a', () => { expect(1).toBe(1); });\nit('b', () => { expect('Mon').toBe('Mon'); });\n" > "$t"
git add "$t" && git -c user.name=t -c user.email=t@t commit -qm base

# request
is "a normal request is taken as it is" "$(COMMENT_BODY='/fix denser' bash "$S" request)" "confirmed=false"
is "/fix no cancels" "$(COMMENT_BODY='/fix no' bash "$S" request)" "confirmed=cancel"
q='<!-- pipeline-question: owner-change -->'
jq -n --arg q "$q" '[{user:{login:"owner"},body:"/fix long names"},{user:{login:"github-actions[bot]"},body:$q},{user:{login:"owner"},body:"/fix yes"}]' > "$w/comments.json"
is "/fix yes confirms" "$(COMMENT_BODY='/fix yes' bash "$S" request)" "confirmed=true"
is "and repeats the request before the question" "$(cat agent-in/fix-request.md)" "/fix long names"
echo '[{"user":{"login":"owner"},"body":"/fix yes"}]' > "$w/comments.json"
is "/fix yes without a question does nothing" "$(COMMENT_BODY='/fix yes' bash "$S" request)" "confirmed=cancel"

# triage
res() { jq -n --arg f "/x/$1" --arg s "$2" '{testResults:[{name:$f,status:$s}]}' > "$w/jest.json"; }
res "$t" failed
is "only acceptance tests fail" "$(bash "$S" triage)" "tests"
is "and they are listed" "$(cat agent-in/failing-older-tests.txt)" "$t"
res app/__tests__/unit/u.test.ts failed
is "a failing unit test is a code problem" "$(bash "$S" triage)" "other"

# verify
res "$t" passed
ok() { bash "$S" verify "$1" >/dev/null && echo pass || echo refused; }
sed -i "s/Mon/Monday/g" "$t"; is "a changed text is accepted" "$(ok false)" "pass"
sed -i '2d' "$t"; is "a removed test needs confirmation" "$(ok false)" "refused"
is "and passes once confirmed" "$(ok true)" "pass"
git checkout -q -- "$t"; sed -i "s/^it('a'/it.skip('a'/" "$t"; is "skip is never accepted" "$(ok true)" "refused"
git checkout -q -- "$t"; res "$t" failed; is "still failing tests are refused" "$(ok false)" "refused"

# record
printf '## Summary\nx\n' > "$w/body"; printf '/fix long names\nReplaces: REQ-1 AC-1\n' > agent-in/fix-request.md
COMMENT_ID=7 bash "$S" record 1
b=$(jq -r .body "$w/patched.json")
is "the request is added to the requirement" "$(grep -c '^> long names$' <<<"$b")" "1"
is "a Replaces line stays quoted" "$(grep -c '^Replaces:' <<<"$b")" "0"

echo "$((n-fails))/$n passed"; [ "$fails" -eq 0 ]
