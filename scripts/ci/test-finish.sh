#!/usr/bin/env bash
# Self-test for blocked-work saving (finish-dev.sh, finish-testdesigner.sh) and replaced-criteria.sh.
# Uses a local bare repository as "origin" and a stub gh. Usage: bash scripts/ci/test-finish.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
RC="$ROOT/scripts/agent/replaced-criteria.sh"; GUARD="$ROOT/scripts/ci/assert-only-changed.sh"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
export RUNNER_TEMP="$w/rt" GITHUB_OUTPUT="$w/gh-output" GITHUB_STEP_SUMMARY=""; mkdir -p "$RUNNER_TEMP"
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi; }
not()   { local name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name"; else ok "$name"; fi; }
has()   { check "$1" grep -qF -- "$3" "$2"; }
hasnt() { not "$1" grep -qF -- "$3" "$2"; }

# ---- replaced-criteria.sh
cat > "$w/issue.json" <<'J'
{"author":{"login":"owner","is_bot":false},
 "body":"## Replaced criteria\r\n- REQ-6 AC-5: tabs have content\r\n- REQ-33 AC-1: itself\r\n\r\n## Dependencies and conflicts\r\n- REQ-1 AC-1 not here\r\n<details>\r\n## Replaced criteria\r\n- REQ-9 AC-9: pasted\r\n</details>",
 "comments":[
  {"author":{"login":"owner"},"body":"Fine.\r\n`Replaces: REQ-26 AC-8 - new button`"},
  {"author":{"login":"owner"},"body":"> Replaces: REQ-5 AC-1 - quoted agent text"},
  {"author":{"login":"stranger"},"body":"Replaces: REQ-30 AC-1 - not allowed"},
  {"author":{"login":"github-actions"},"body":"Replaces: REQ-31 AC-1 - agent"}]}
J
bash "$RC" 33 owner "$w/issue.json" > "$w/rc"
check "body section and the approver's comment are read, nothing else" \
  test "$(cat "$w/rc")" = "$(printf 'REQ-6 AC-5: tabs have content\nREQ-26 AC-8 - new button')"
jq '.author.login="stranger"' "$w/issue.json" > "$w/other.json"
bash "$RC" 33 owner "$w/other.json" > "$w/rc2"
hasnt "the body of an outsider's issue is ignored" "$w/rc2" 'REQ-6'
has "the approver's comment still counts there" "$w/rc2" 'REQ-26'

# several criteria on one line (REQ-41 had "REQ-33 AC-5 / REQ-40 AC-5"): every requirement counts
cat > "$w/multi.json" <<'J'
{"author":{"login":"owner"},
 "body":"## Replaced criteria\n- REQ-39 AC-7: only usernames (see REQ-12 AC-1)\n- REQ-33 AC-5 / REQ-40 AC-5: create-team call\n- REQ-6 AC-1, REQ-7 AC-2 and REQ-8 AC-3 - tabs\n- REQ-41 AC-1 & REQ-9 AC-1: itself and one more\n",
 "comments":[]}
J
bash "$RC" 41 owner "$w/multi.json" > "$w/rc3"
check "a line naming several criteria is split into one line each" \
  test "$(cat "$w/rc3")" = "$(printf 'REQ-39 AC-7: only usernames (see REQ-12 AC-1)\nREQ-33 AC-5: create-team call\nREQ-40 AC-5: create-team call\nREQ-6 AC-1 - tabs\nREQ-7 AC-2 - tabs\nREQ-8 AC-3 - tabs\nREQ-9 AC-1: itself and one more')"
check "all requirements of such lines reach the guard list" \
  test "$(sed -E 's/^REQ-([0-9]+).*/\1/' "$w/rc3" | sort -un | paste -sd'|' -)" = "6|7|8|9|33|39|40"

repo="$w/guard"; mkdir -p "$repo" && cd "$repo" && git init -q .
mkdir -p app/__tests__/acceptance/req-6 app/__tests__/acceptance/req-66 && echo a > app/__tests__/acceptance/req-6/a.test.tsx
check "guard allows a listed older test" bash "$GUARD" "$(bash "$RC" --guard-regex 33 '6|26')"
not "guard rejects older tests when nothing is listed" bash "$GUARD" "$(bash "$RC" --guard-regex 33 '')"
echo a > app/__tests__/acceptance/req-66/a.test.tsx
not "guard rejects an unlisted requirement with a similar number" bash "$GUARD" "$(bash "$RC" --guard-regex 33 '6|26')"
not "guard refuses a malformed list" bash "$RC" --guard-regex 33 '6|.*'

# ---- stub gh
mkdir -p "$w/bin"
cat > "$w/bin/gh" <<'STUB'
#!/usr/bin/env bash
S="${STUB:?}"; all="$*"; echo "$all" >> "$S/calls"
body=""; prev=""
for a in "$@"; do
  case "$a" in body=@*) body="${a#body=@}";; esac
  [ "$prev" = "--body-file" ] && body="$a"
  prev="$a"
done
case "$all" in
  "issue view"*"--json title"*) echo "REQ-33: Create a team" ;;
  "issue view"*"--json labels"*) echo "risk:high" ;;
  "pr list"*) cat "$S/pr" 2>/dev/null || true ;;
  "pr create"*) cp "$body" "$S/prbody"; echo 7 > "$S/pr" ;;
  "pr ready"*) [ ! -e "$S/ready-fails" ] || exit 1 ;;
  "workflow run"*) ;;
  "api -X PATCH "*"/pulls/"*) cp "$body" "$S/prbody" ;;
  "api "*"/comments "*) cat "$body" >> "$S/comments" ;;
  "api "*"/git/ref/heads/"*) b="${2#*git/ref/heads/}"; git -C "$S/origin.git" rev-parse --verify -q "refs/heads/$b" ;;
  "api "*"/compare/"*) range="${2#*compare/}"; git -C "$S/origin.git" diff --name-only "$range" ;;
  "api "*"/git/refs "*)
    ref=""; sha=""; for a in "$@"; do case "$a" in ref=*) ref="${a#ref=}";; sha=*) sha="${a#sha=}";; esac; done
    git -C "$S/origin.git" update-ref "$ref" "$sha" ;;
esac
exit 0
STUB
chmod +x "$w/bin/gh"

# new_case <name>: origin with main + agent/req-33 (tests only), checked out like the Developer workflow
new_case() {
  export STUB="$w/$1"; rm -rf "$STUB"; mkdir -p "$STUB"
  git init -q --bare "$STUB/origin.git"; git -C "$STUB/origin.git" symbolic-ref HEAD refs/heads/main
  git clone -q "$STUB/origin.git" "$STUB/repo" 2>/dev/null; cd "$STUB/repo" || exit 1
  git config user.email t@t; git config user.name t; git checkout -q -b main
  mkdir -p scripts app/__tests__/acceptance/req-6 app/src
  cp -R "$ROOT/scripts/agent" "$ROOT/scripts/ci" scripts/
  printf 'agent-out/\nagent-in/\n' > .gitignore
  echo old > app/__tests__/acceptance/req-6/a.test.tsx; echo a > app/src/index.tsx
  git add -A; git commit -qm base; git push -q origin main
  git checkout -q -b agent/req-33
  mkdir -p app/__tests__/acceptance/req-33; echo t > app/__tests__/acceptance/req-33/t.test.tsx
  git add -A; git commit -qm tests; git push -q origin agent/req-33
  mkdir agent-out
}
result() { printf '{"status":"%s","blocked_reason":"%s"}\n' "$1" "${2:-}" > agent-out/result.json; }
run() { PATH="$w/bin:$PATH" GH_TOKEN=x REPO=o/r bash "scripts/agent/$1" "${@:2}" > "$STUB/log" 2>&1; }
remote_has() { git -C "$STUB/origin.git" cat-file -e "$1:$2"; }

new_case blocked; result blocked "old test conflicts"; echo code > app/src/teams.tsx
check "blocked run with code succeeds" run finish-dev.sh 33 agent/req-33 failure
check "blocked code is pushed" remote_has agent/req-33 app/src/teams.tsx
has "a draft pull request is opened" "$STUB/calls" '--title BLOCKED: REQ-33: Create a team'
has "it is a draft" "$STUB/calls" '--draft'
has "its description warns" "$STUB/prbody" 'Do not merge'
has "its human gate is unticked" "$STUB/prbody" '- [ ] Not ready'
has "the issue comment names the draft PR" "$STUB/comments" 'saved in draft PR #7'
hasnt "no CI or review is started for blocked work" "$STUB/calls" 'workflow run'

# the same branch again, nothing left to change: the saved work must still become a normal PR
rm -f "$STUB/calls"; result "done"
check "re-run without new changes succeeds" run finish-dev.sh 33 agent/req-33 success
has "the pull request is marked ready" "$STUB/calls" 'pr ready 7'
has "the title is restored" "$STUB/calls" 'title=REQ-33: Create a team'
has "CI is started" "$STUB/calls" 'workflow run ci.yml'

rm -f "$STUB/comments"; touch "$STUB/ready-fails"; result "done"
check "a refused 'ready' does not fail the run" run finish-dev.sh 33 agent/req-33 success
has "the owner is told to click the button" "$STUB/comments" 'Ready for review'

new_case nocode; result blocked "missing dependency"
check "blocked run without code succeeds" run finish-dev.sh 33 agent/req-33 failure
hasnt "no pull request without code" "$STUB/calls" 'pr create'
has "the comment says nothing was written" "$STUB/comments" 'nothing to save'

new_case pushfail; result blocked "x"; echo code > app/src/teams.tsx; git remote set-url origin "$w/does-not-exist"
check "a failing push does not stop the report" run finish-dev.sh 33 agent/req-33 failure
has "the comment says the work was not saved" "$STUB/comments" 'could not be saved'

new_case nothing; result "done"
check "done without any code succeeds" run finish-dev.sh 33 agent/req-33 success
hasnt "and opens no pull request" "$STUB/calls" 'pr create'

new_case older; result "done"; echo code > app/src/teams.tsx
git checkout -q agent/req-33; echo new > app/__tests__/acceptance/req-6/a.test.tsx; git commit -qm older app/__tests__/acceptance/req-6/a.test.tsx
check "done with a changed older test succeeds" run finish-dev.sh 33 agent/req-33 success
has "the changed older test is listed" "$STUB/prbody" '`app/__tests__/acceptance/req-6/a.test.tsx`'
has "and needs the owner's tick" "$STUB/prbody" '- [ ] G3: I read the changes to older acceptance tests'
hasnt "tests of this requirement are not listed as older" "$STUB/prbody" 'req-33/t.test.tsx'

# Test Designer re-run over a branch that already holds code: checked out from main
new_case rerun; echo code > app/src/teams.tsx; git add -A; git commit -qm impl; git push -q origin agent/req-33
saved=$(git rev-parse HEAD); git checkout -q main
mkdir -p agent-out app/__tests__/acceptance/req-33 docs/test-plans
echo t2 > app/__tests__/acceptance/req-33/t.test.tsx; echo plan > docs/test-plans/REQ-33.md
echo new > app/__tests__/acceptance/req-6/a.test.tsx
result ready; echo "tests ready" > agent-out/comment.md
check "Test Designer re-run succeeds" run finish-testdesigner.sh 33 state:design-approved
check "the earlier code is kept on a backup branch" remote_has "agent/req-33-saved-${saved:0:7}" app/src/teams.tsx
not "the rebuilt branch starts from main" remote_has agent/req-33 app/src/teams.tsx
has "the comment names the backup" "$STUB/comments" "agent/req-33-saved-${saved:0:7}"
has "the comment lists the changed older test" "$STUB/comments" '`app/__tests__/acceptance/req-6/a.test.tsx`'

echo; echo "$((n-fails))/$n passed"
[ "$fails" -eq 0 ]
