#!/usr/bin/env bash
# Self-test for the automatic acceptance test repair: the decision in finish-dev.sh, the checks in
# verify-test-repair.sh and finish-test-repair.sh. Local bare repository as "origin", stub gh, fake jest.
# Usage: bash scripts/ci/test-test-repair.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
export RUNNER_TEMP="$w/rt" GITHUB_OUTPUT="$w/gh-output" GITHUB_STEP_SUMMARY=""; mkdir -p "$RUNNER_TEMP"
unset MAX_TEST_REPAIRS TEST_REPAIR
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi; }
not()   { local name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name"; else ok "$name"; fi; }
has()   { check "$1" grep -qF -- "$3" "$2"; }
hasnt() { not "$1" grep -qF -- "$3" "$2"; }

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
  "api -X PATCH "*"/pulls/"*) cp "$body" "$S/prbody" ;;
  "api "*"/comments "*) cat "$body" >> "$S/comments" ;;
esac
exit 0
STUB
# Fake jest. A test line is `it|<name>|<text>|expect(`: it passes when app/src contains <text>.
cat > "$w/bin/fakejest" <<'JEST'
#!/usr/bin/env bash
out="$1"
for f in app/__tests__/acceptance/req-33/*.tsx; do
  while IFS='|' read -r kind name text _; do
    case "$kind" in it) s=failed; grep -rqF -- "$text" app/src && s=passed ;; it.skip) s=pending ;; *) continue ;; esac
    jq -nc --arg n "$name" --arg s "$s" '{fullName:$n,status:$s}'
  done < "$f" | jq -s --arg f "$PWD/$f" '{name:$f,status:"passed",assertionResults:.}'
done | jq -s '{testResults:.}' > "$out"
JEST
chmod +x "$w/bin/gh" "$w/bin/fakejest"
export JEST_CMD="$w/bin/fakejest" CHECK_CMD=true

T=app/__tests__/acceptance/req-33/t.test.tsx
new_case() { # origin with main, and agent/req-33 = tests + unfinished implementation not yet committed
  export STUB="$w/$1"; rm -rf "$STUB"; mkdir -p "$STUB"
  git init -q --bare "$STUB/origin.git"; git -C "$STUB/origin.git" symbolic-ref HEAD refs/heads/main
  git clone -q "$STUB/origin.git" "$STUB/repo" 2>/dev/null; cd "$STUB/repo" || exit 1
  git config user.email t@t; git config user.name t; git checkout -q -b main
  mkdir -p scripts app/src app/__tests__/helpers
  cp -R "$ROOT/scripts/agent" "$ROOT/scripts/ci" scripts/
  printf 'agent-out/\nagent-in/\n' > .gitignore
  echo '{}' > app/app.json; echo 'title' > app/src/index.tsx; echo h > app/__tests__/helpers/h.ts
  git add -A; git commit -qm base; git push -q origin main
  git checkout -q -b agent/req-33
  mkdir -p "$(dirname $T)"
  printf 'it|AC-1 shows title|title|expect(\nit|AC-2 shows times|18:00|expect(\nit|AC-3 shows both|IMPOSSIBLE|expect(\n' > $T
  git add -A; git commit -qm tests; git push -q origin agent/req-33
  mkdir agent-out
}
result() { printf '{"status":"%s","blocker_type":"%s","blocked_reason":"%s"}\n' "$1" "${2:-}" "${3:-}" > agent-out/result.json; }
run() { PATH="$w/bin:$PATH" GH_TOKEN=x REPO=o/r bash "scripts/agent/$1" "${@:2}" > "$STUB/log" 2>&1; }
subject='test: repair acceptance tests for REQ-33'
REASON="$T AC-3 cannot pass"

# ---- the decision in finish-dev.sh
new_case defect; result blocked test_defect "$REASON"; echo '18:00 20:00' > app/src/teams.tsx
check "a test defect run succeeds" run finish-dev.sh 33 agent/req-33 failure
has "the repair is started" "$STUB/calls" 'workflow run agent-test-repair.yml'
hasnt "the owner is not called" "$STUB/calls" 'labels[]=state:needs-human'
has "the comment says nothing to do" "$STUB/comments" 'you do not need to do anything'
has "the failure analysis agrees" "$STUB/comments" 'Nothing to do: the Test Designer repairs it'

new_case spent; result blocked test_defect "$REASON"; echo code > app/src/teams.tsx
git commit -q --allow-empty -m "$subject"
check "a second defect run succeeds" run finish-dev.sh 33 agent/req-33 failure
hasnt "the budget stops a second repair" "$STUB/calls" 'agent-test-repair.yml'
has "now the owner is called" "$STUB/calls" 'labels[]=state:needs-human'
has "and told why" "$STUB/comments" 'already used'

new_case older; result blocked test_defect "app/__tests__/acceptance/req-6/a.test.tsx is outdated"; echo code > app/src/teams.tsx
check "an older-test blocker succeeds" run finish-dev.sh 33 agent/req-33 failure
hasnt "older tests are never repaired automatically" "$STUB/calls" 'agent-test-repair.yml'
has "the owner is asked for the approval line" "$STUB/comments" 'Replaces: REQ-M AC-k'

new_case other; result blocked other "$REASON"; echo code > app/src/teams.tsx
check "another blocker succeeds" run finish-dev.sh 33 agent/req-33 failure
hasnt "a declared other blocker starts no repair" "$STUB/calls" 'agent-test-repair.yml'

new_case nocode; result blocked test_defect "$REASON"
check "a defect without code succeeds" run finish-dev.sh 33 agent/req-33 failure
hasnt "nothing to verify against: no repair" "$STUB/calls" 'agent-test-repair.yml'

new_case off; result blocked test_defect "$REASON"; echo code > app/src/teams.tsx
check "with the budget at 0 the run succeeds" env MAX_TEST_REPAIRS=0 PATH="$w/bin:$PATH" GH_TOKEN=x REPO=o/r bash scripts/agent/finish-dev.sh 33 agent/req-33 failure
hasnt "budget 0 switches the repair off" "$STUB/calls" 'agent-test-repair.yml'

# ---- verify-test-repair.sh
repair_case() { # a branch with committed implementation and a recorded baseline
  new_case "$1"; echo '18:00 20:00' > app/src/teams.tsx; git add -A; git commit -qm impl; git push -q origin agent/req-33
  state="$STUB/state"
  bash scripts/agent/verify-test-repair.sh baseline 33 "$state" > "$STUB/log" 2>&1 || bad "baseline for $1"
}
verify() { bash scripts/agent/verify-test-repair.sh verify 33 "$state" > "$STUB/log" 2>&1; }
edit() { sed -i "$1" $T; }

repair_case good; edit 's/IMPOSSIBLE/20:00/'
check "a correct repair is accepted" verify
check "the implementation is restored afterwards" test -f app/src/teams.tsx -a -z "$(git status --porcelain -- app/src)"

repair_case vacuous; edit 's/IMPOSSIBLE/title/'
not "a test that passes without the feature is rejected" verify
has "with the reason" "$state/verdict.md" 'although the feature is missing'

repair_case removed; edit '/AC-3/d'
not "removing the failing test is rejected" verify
has "as removed" "$state/verdict.md" 'removed or renamed'
has "and as fewer assertions" "$state/verdict.md" 'fewer expect()'

repair_case skipped; edit 's/^it|AC-3/it.skip|AC-3/'
not "skipping the failing test is rejected" verify
has "as skipped" "$state/verdict.md" 'skipped or pending'

repair_case loosened; edit 's/IMPOSSIBLE|expect(/20:00|check(/'
not "dropping an assertion is rejected" verify

repair_case nochange
not "no change is rejected" verify

repair_case stillred; edit 's/IMPOSSIBLE/STILL-IMPOSSIBLE/'
not "a repair that does not help is rejected" verify

repair_case broke; edit 's/IMPOSSIBLE/20:00/; s/|18:00|/|NOPE|/'
not "breaking a passing test is rejected" verify

# ---- finish-test-repair.sh
repair_case apply; edit 's/IMPOSSIBLE/20:00/'; result repaired; echo "AC-3 used a wrong value" > agent-out/comment.md
check "an accepted repair is applied" run finish-test-repair.sh 33 agent/req-33 success "$state"
check "it is committed to the agent branch with the counted subject" \
  test "$(git -C "$STUB/origin.git" log -1 --format=%s agent/req-33)" = "$subject"
has "the Developer is restarted" "$STUB/calls" 'workflow run agent-developer.yml'
hasnt "the owner is not called" "$STUB/calls" 'labels[]=state:needs-human'
result "done"; rm -f "$STUB/calls"
check "the Developer then finishes" run finish-dev.sh 33 agent/req-33 success
has "the pull request lists the repair" "$STUB/prbody" 'repaired automatically'
has "and the repaired file" "$STUB/prbody" "\`$T\`"
has "and needs the owner's tick" "$STUB/prbody" '- [ ] G3: I read the automatic acceptance test repair'

repair_case reject; edit 's/IMPOSSIBLE/title/'; result repaired; echo "loosened" > agent-out/comment.md
before=$(git -C "$STUB/origin.git" rev-parse agent/req-33); verify
check "a rejected repair is handled" run finish-test-repair.sh 33 agent/req-33 failure "$state"
check "the agent branch is unchanged" test "$(git -C "$STUB/origin.git" rev-parse agent/req-33)" = "$before"
has "a pull request into the agent branch is prepared" "$STUB/calls" '--base agent/req-33 --head agent-repair/req-33'
has "it states why" "$STUB/prbody" 'although the feature is missing'
has "the owner is called with it" "$STUB/comments" 'pull request #7'

repair_case disagree; result not_a_defect; echo "AC-3 is satisfiable" > agent-out/comment.md
check "a disagreement is handled" run finish-test-repair.sh 33 agent/req-33 failure "$state"
has "the owner decides" "$STUB/calls" 'labels[]=state:needs-human'
hasnt "nothing is restarted" "$STUB/calls" 'workflow run'

echo; echo "$((n-fails))/$n passed"
[ "$fails" -eq 0 ]
