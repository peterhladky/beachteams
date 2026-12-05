#!/usr/bin/env bash
# Self-test for scripts/agent/apply-re-result.sh (draft issues for follow-ups). Uses a stub gh.
# Usage: bash scripts/ci/test-apply-re-result.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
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
body=""; title=""
for a in "$@"; do case "$a" in body=@*) body="${a#body=@}";; title=*) title="${a#title=}";; esac; done
case "$all" in
  "api -X PATCH "*) ;;
  "api -X DELETE "*) ;;
  "api repos/o/r/issues?state=all"*) cat "$S/issues" 2>/dev/null || true ;;
  "api repos/o/r/issues/33/comments?"*) cat "$S/old-comments" 2>/dev/null || true ;;
  "api repos/o/r/issues/33/comments "*) cat "$body" > "$S/comment" ;;
  "api repos/o/r/issues -f title="*)
    [ ! -e "$S/create-fails" ] || exit 1
    num=$(( $(cat "$S/last" 2>/dev/null || echo 38) + 1 )); echo "$num" > "$S/last"
    printf '%s\n' "$title" >> "$S/created"; cp "$body" "$S/body-$num"; echo "$num" ;;
esac
exit 0
STUB
chmod +x "$w/bin/gh"

# new_case <name> <follow_ups json> [status]
new_case() {
  export STUB="$w/$1"; mkdir -p "$STUB/repo/agent-out"; cd "$STUB/repo" || exit 1
  : > "$STUB/calls"
  printf '{"status":"%s","risk":"high","title":"Create a team","follow_ups":%s}\n' "${3:-ready_for_approval}" "$2" > agent-out/result.json
  printf '## Summary\n## User story\n## Acceptance criteria\n- [ ] AC-1: x\n## Non-functional requirements\n## Out of scope\n## Risk tier\n## Open questions\n' > agent-out/issue-body.md
  echo "the comment" > agent-out/comment.md
}
run() { PATH="$w/bin:$PATH" GH_TOKEN=x REPO=o/r bash "$ROOT/scripts/agent/apply-re-result.sh" 33 > "$STUB/log" 2>&1; }
lines() { [ -f "$1" ] && wc -l < "$1" | tr -d ' ' || echo 0; }

two='[{"title":"Sort the list","body_file":"agent-out/follow-up-1.md"},{"title":"Add members","body_file":"agent-out/follow-up-2.md"}]'
new_case split "$two"; echo "sort details" > agent-out/follow-up-1.md; echo "member details" > agent-out/follow-up-2.md
check "a split result is applied" run
check "one draft per follow-up, in order" test "$(cat "$STUB/created")" = "$(printf 'Idea: Sort the list\nIdea: Add members')"
has "the draft has the agent's text" "$STUB/body-39" 'sort details'
has "the draft points to its parent" "$STUB/body-39" 'split off from #33'
has "drafts get the idea label" "$STUB/calls" 'labels[]=idea'
hasnt "no draft is queued for the Requirements Engineer" "$STUB/calls" 'labels[]=state:needs-re'
has "the comment keeps the agent's text" "$STUB/comment" 'the comment'
has "the comment names the real numbers" "$STUB/comment" '- #40 Add members'
has "the drafts are recorded for re-runs" "$STUB/comment" '<!-- follow-up #39 Sort the list -->'

# re-run: one draft already refined (retitled REQ-n), one renamed by the owner but recorded
new_case rerun "$two"
printf '39\tREQ-39: sort the  list\n40\tIdea: Members, with search\n' > "$STUB/issues"
echo '<!-- follow-up #40 Add members -->' > "$STUB/old-comments"
check "a re-run succeeds" run
check "a re-run opens nothing twice" test "$(lines "$STUB/created")" = 0
has "the comment names the existing draft" "$STUB/comment" '- #40 Add members (already existed'

new_case plain '["Show inactive teams"]'
check "a title-only follow-up still becomes a draft" run
has "with a fallback text" "$STUB/body-39" 'gave no draft text'

new_case outside '[{"title":"X","body_file":"agent-out/../secret.md"}]'; echo "TOPSECRET" > secret.md
check "an unexpected body path does not fail the run" run
hasnt "and its content is not published" "$STUB/body-39" 'TOPSECRET'

new_case none '[]'
check "no split succeeds" run
check "no split opens nothing" test "$(lines "$STUB/created")" = 0
hasnt "no split adds no section" "$STUB/comment" 'Draft issues'

new_case ask "$two" needs_answers
check "needs_answers succeeds" run
check "an unconfirmed split opens nothing" test "$(lines "$STUB/created")" = 0

new_case invalid '[{"body_file":"agent-out/follow-up-1.md"}]'
not "a follow-up without a title fails the run" run
hasnt "before anything is changed" "$STUB/calls" '-X PATCH'

new_case apifail "$two"; touch "$STUB/create-fails"
not "a failing issue creation fails the run" run
check "and posts no comment that claims drafts" test ! -e "$STUB/comment"

echo; echo "$((n-fails))/$n passed"
[ "$fails" -eq 0 ]
