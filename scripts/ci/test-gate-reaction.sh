#!/usr/bin/env bash
# Self-test for ack-gate.sh (the owner sees at once that a gate label worked) and resume-after-fix.sh
# (merging a pipeline fix restarts the waiting requirement). Stub gh. Usage: bash scripts/ci/test-gate-reaction.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
export STUB="$w" GH_TOKEN=x REPO=o/r RUN_URL=https://run/1 RESUME_WAITS="0 0"
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi; }
has()   { check "$1" grep -qF -- "$3" "$2"; }
hasnt() { if grep -qF -- "$3" "$2"; then bad "$1"; else ok "$1"; fi; }
mkdir "$w/bin"
cat > "$w/bin/gh" <<'STUBGH'
#!/usr/bin/env bash
S="${STUB:?}"; all="$*"; echo "$all" >> "$S/calls"
for a in "$@"; do case "$a" in body=@*) body="${a#body=@}";; esac; done
case "$all" in
  "api "*"/commits/"*"/pulls") cat "$S/pulls" ;;
  "issue view"*) cat "$S/issue-$3" ;;
  "api "*"/git/ref/heads/"*) [ ! -e "$S/nobranch" ] ;;
  "api "*"/comments "*) cat "$body" >> "$S/comments" ;;
esac
STUBGH
chmod +x "$w/bin/gh"; export PATH="$w/bin:$PATH"
reset() { rm -f "$w/comments" "$w/nobranch"; : > "$w/calls"; : > "$w/comments"; }

reset; check "a design approval is confirmed" bash "$ROOT/scripts/agent/ack-gate.sh" 9 state:design-approved "Test Designer"
has "it names the label" "$w/comments" 'Got `state:design-approved`. The Test Designer is running now: https://run/1'
check "the marker is the first line" test "$(head -n 1 "$w/comments")" = '<!-- pipeline-ack -->'
has "the outdated label goes" "$w/calls" 'labels/state%3Adesign-draft'
hasnt "the G1 approval stays" "$w/calls" 'state%3Areq-approved'
reset; if bash "$ROOT/scripts/agent/ack-gate.sh" 9 state:in-review x >/dev/null 2>&1; then bad "other labels are refused"; else ok "other labels are refused"; fi

resume() { bash "$ROOT/scripts/agent/resume-after-fix.sh" abc; }
pulls() { jq -n --arg l "$1" --arg b "$2" --arg m "${3-2027-01-02}" '[{merged_at:(if $m=="" then null else $m end),labels:[{name:$l}],body:$b}]' > "$w/pulls"; }
issue() { jq -n --arg s "$2" --arg l "$3" '{state:$s,labels:[{name:"requirement"},{name:$l}]}' > "$w/issue-$1"; }
issue 149 OPEN state:needs-human; issue 150 OPEN state:in-review; issue 151 CLOSED state:needs-human
body=$'Fix.\r\nResumes: #149\r\nResumes: #150\r\nResumes: #151\r\nsee Resumes: #152'
reset; pulls pipeline-fix "$body"; check "a merged pipeline fix is handled" resume
has "the waiting requirement restarts" "$w/calls" 'workflow run agent-developer.yml --repo o/r --ref main -f issue=149'
hasnt "one that does not wait is left alone" "$w/calls" 'issue=150'
hasnt "a closed one is left alone" "$w/calls" 'issue=151'
hasnt "a mention inside a sentence does not count" "$w/calls" '152'
has "the owner is told" "$w/comments" 'the Developer was restarted'
reset; pulls design "$body"; check "another pull request is fine" resume; hasnt "and starts nothing" "$w/calls" 'workflow run'
reset; pulls pipeline-fix "$body" ""; check "an unmerged one is fine" resume; hasnt "and starts nothing" "$w/calls" 'workflow run'
reset; pulls pipeline-fix "no line"; check "a fix without the line is fine" resume; hasnt "and starts nothing" "$w/calls" 'workflow run'
reset; echo '[]' > "$w/pulls"; check "a commit without pull request is fine" resume; hasnt "and starts nothing" "$w/calls" 'workflow run'
reset; pulls pipeline-fix "$body"; touch "$w/nobranch"; check "a missing agent branch is fine" resume; hasnt "and starts nothing" "$w/calls" 'workflow run'

echo; echo "$((n-fails))/$n passed"
[ "$fails" -eq 0 ]
