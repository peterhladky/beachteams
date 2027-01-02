#!/usr/bin/env bash
# Decides, without any AI, whether an automatic acceptance test repair may be applied.
#   verify-test-repair.sh baseline <issue> <state-dir>   BEFORE the Test Designer touches anything
#   verify-test-repair.sh regex    <issue> <state-dir>   the paths the repair may change (after baseline)
#   verify-test-repair.sh verify   <issue> <state-dir>   AFTER it
# Besides this requirement's tests and the helpers, the repair may change an OLDER acceptance test only
# if that file fails with the Developer's code (listed by `baseline` in <state-dir>/older-files).
# `verify` exits 0 only if ALL of these hold; otherwise 1, with the reasons in <state-dir>/verdict.md:
#   - with the Developer's code, fewer tests fail than before and no test that passed fails now
#   - no test disappeared, was renamed or is skipped; no fewer expect() calls; no new ignore directives
#   - WITHOUT the Developer's code, no test passes that did not pass before (a repair must not
#     turn a test into one that passes although the feature is missing)
#   - typecheck and lint are not worse than before
#   - every test file finishes (one that never ends is recorded as failed, see jest-limited.sh) and no
#     fewer tests are declared
#   - each changed older test file has no fewer expect() calls and is named, with the criterion and the
#     reason, in agent-out/result.json "older_tests"
# Env (tests only): JEST_CMD <out.json> <pattern>, CHECK_CMD <typecheck|lint>. BASE_BRANCH default main.
set -euo pipefail
mode="${1:?baseline|regex|verify}"; N="${2:?issue number}"; dir="${3:?state directory}"
[[ "$N" =~ ^[0-9]+$ ]] || { echo "::error::invalid issue number '$N'" >&2; exit 2; }
mkdir -p "$dir"; dir="$(cd "$dir" && pwd)"
BASE_BRANCH="${BASE_BRANCH:-main}"
own="app/__tests__/acceptance/req-$N"
scope=("$own" app/__tests__/helpers)
impl=(app/src app/app.json supabase/migrations supabase/functions)
. "$(dirname "${BASH_SOURCE[0]}")/jest-limited.sh"

run_jest() { # run_jest <out.json> [path pattern]
  local out="$1"; shift
  if [ -z "${JEST_CMD:-}" ]; then jest_all "$out" "$@" || exit 2; return 0; fi
  rm -f "$out"; "$JEST_CMD" "$out" "$@" || true
  jq -e '.testResults' "$out" >/dev/null 2>&1 || { echo "::error::jest produced no result ($out)" >&2; exit 2; }
}
run_check() { # run_check <typecheck|lint>: prints pass or fail
  if [ -n "${CHECK_CMD:-}" ]; then "$CHECK_CMD" "$1" >/dev/null 2>&1 && echo pass || echo fail
  else npm --prefix app run "$1" >/dev/null 2>&1 && echo pass || echo fail; fi
}

impl_from() { # impl_from <commit>: a path that does not exist in that commit is removed
  local p
  for p in "${impl[@]}"; do
    if git cat-file -e "$1:$p" 2>/dev/null; then git restore --source="$1" --staged --worktree -- "$p"
    else git rm -rqf --ignore-unmatch -- "$p"; fi
  done
}
restore_impl() { impl_from HEAD; }
run_without_impl() { # run_without_impl <out.json>: the requirement's tests against the code of the base branch
  local base
  base=$(git merge-base "origin/$BASE_BRANCH" HEAD)
  trap restore_impl EXIT
  impl_from "$base"
  run_jest "$1" "acceptance/req-$N/"
  restore_impl
  trap - EXIT
}

snapshot() { # snapshot <prefix>
  run_jest "$dir/$1-impl.json"
  run_without_impl "$dir/$1-noimpl.json"
  run_check typecheck > "$dir/$1-typecheck"
  run_check lint > "$dir/$1-lint"
}

older=()
load_older() { [ ! -s "$dir/older-files" ] || mapfile -t older < "$dir/older-files"; }

if [ "$mode" = baseline ]; then
  snapshot before
  jq -r '.testResults[] | select(.status == "failed" or ([.assertionResults[]? | select(.status == "failed")] | length) > 0)
    | .name | sub("^.*/app/__tests__/"; "app/__tests__/")' "$dir/before-impl.json" \
    | { grep -E '^app/__tests__/acceptance/req-[0-9]+/' || true; } | { grep -v "^$own/" || true; } | sort -u > "$dir/older-files"
  cat "$dir/before-impl.json.hung" > "$dir/hung-files" 2>/dev/null || : > "$dir/hung-files"
  echo "Baseline recorded in $dir"
  if [ -s "$dir/hung-files" ]; then echo "Test files that never finish:"; cat "$dir/hung-files"; fi
  if [ -s "$dir/older-files" ]; then echo "Older test files failing with the Developer's code:"; cat "$dir/older-files"; fi
  exit 0
fi
if [ "$mode" = regex ]; then
  load_older
  extra=""
  for f in "${older[@]}"; do extra+="|$(printf '%s' "$f" | sed -E 's/[][(){}.*+?^$|\\]/\\&/g')\$"; done
  printf '%s\n' "^(app/__tests__/(acceptance/req-$N/|helpers/)|docs/test-plans/REQ-$N\.md\$$extra)"
  exit 0
fi
[ "$mode" = verify ] || { echo "::error::unknown mode '$mode'" >&2; exit 2; }
[ -s "$dir/before-impl.json" ] || { echo "::error::no baseline in $dir" >&2; exit 2; }
load_older
scope+=("${older[@]}")
snapshot after

# one row per test: {file, key, status, suite}; a suite that cannot run counts as one failed row
rows='[.testResults[] | (.name | sub("^.*/app/__tests__/"; "")) as $f
  | if ((.assertionResults // []) | length) == 0 and .status == "failed"
    then {file: $f, key: ($f + " :: (suite cannot run)"), status: "failed", suite: true}
    else (.assertionResults[] | {file: $f, key: ($f + " :: " + .fullName), status: .status, suite: false}) end]'
for f in before-impl before-noimpl after-impl after-noimpl; do jq "$rows" "$dir/$f.json" > "$dir/$f.rows"; done

reasons="$dir/verdict.md"; : > "$reasons"
reject() { echo "- $1" >> "$reasons"; }
list() { head -n 5 | sed 's/^/  - /'; }
both() { jq -n -r --slurpfile b "$dir/$1.rows" --slurpfile a "$dir/$2.rows" "\$b[0] as \$b | \$a[0] as \$a | $3"; }

if [ -s "$dir/after-impl.json.hung" ]; then reject "a test file still never finishes:"; list < "$dir/after-impl.json.hung" >> "$reasons"; fi
changed=$(git status --porcelain --untracked-files=all -- "${scope[@]}")
[ -n "$changed" ] || reject "no test or helper file was changed"

bf=$(jq '[.[] | select(.status == "failed")] | length' "$dir/before-impl.rows")
af=$(jq '[.[] | select(.status == "failed")] | length' "$dir/after-impl.rows")
[ "$bf" -gt 0 ] || reject "nothing failed before the repair, so the reported defect could not be reproduced"
[ "$bf" -eq 0 ] || [ "$af" -lt "$bf" ] || reject "failing tests with the Developer's code did not decrease (before $bf, after $af)"
out=$(both before-impl after-impl '
  ([$b[] | select(.suite) | .file]) as $broken
  | ([$b[] | select(.status == "failed") | .key]) as $was
  | $a[] | select(.status == "failed") | select(.key as $k | $was | index($k) | not)
  | select(.file as $f | $broken | index($f) | not) | .key')
[ -z "$out" ] || { reject "tests that did not fail before fail now:"; list <<<"$out" >> "$reasons"; }
out=$(both before-impl after-impl '([$a[].key]) as $now | $b[] | select(.suite | not) | select(.key as $k | $now | index($k) | not) | .key')
[ -z "$out" ] || { reject "tests were removed or renamed:"; list <<<"$out" >> "$reasons"; }
bs=$(jq '[.[] | select(.status != "passed" and .status != "failed")] | length' "$dir/before-impl.rows")
as=$(jq '[.[] | select(.status != "passed" and .status != "failed")] | length' "$dir/after-impl.rows")
[ "$as" -le "$bs" ] || reject "tests are now skipped or pending"
# only tests that existed before: a NEW test (e.g. "this name stays unchanged") may pass without the feature
out=$(both before-noimpl after-noimpl '([$b[] | select(.status != "passed") | .key]) as $red | $a[] | select(.status == "passed") | select(.key as $k | $red | index($k)) | .key')
[ -z "$out" ] || { reject "tests now pass although the feature is missing:"; list <<<"$out" >> "$reasons"; }
# The names of tests in a file that could not run before are unknown: there, at least one test must need the feature.
out=$(both before-noimpl after-noimpl '([$b[] | select(.suite) | .file]) as $broken
  | $a | group_by(.file)[] | select(.[0].file as $f | $broken | index($f)) | select(all(.[]; .status == "passed")) | .[0].file')
[ -z "$out" ] || { reject "every test of these files passes although the feature is missing:"; list <<<"$out" >> "$reasons"; }

count_head() { { git grep -h -o -E "$1" HEAD -- "${scope[@]}" || true; } | wc -l; }
count_tree() { { grep -rhoE "$1" "${scope[@]}" 2>/dev/null || true; } | wc -l; }
[ "$(count_tree 'expect\(')" -ge "$(count_head 'expect\(')" ] || reject "there are fewer expect() calls than before"
# The names of the tests in a file that could not run are unknown, so compare the number of declared tests too.
declared='(^|[^A-Za-z_.])(it|test)(\.each)?[(`]'
[ "$(count_tree "$declared")" -ge "$(count_head "$declared")" ] || reject "there are fewer tests than before"
for f in "${older[@]}"; do
  [ -n "$(git status --porcelain -- "$f")" ] || continue
  was=$( { git show "HEAD:$f" | grep -oE 'expect\(' || true; } | wc -l)
  now=$( { grep -oE 'expect\(' "$f" 2>/dev/null || true; } | wc -l)
  [ "$now" -ge "$was" ] || reject "there are fewer expect() calls than before in the older test $f"
  jq -e --arg f "$f" '[.older_tests[]? | select(.file == $f and ((.criterion // "") != "") and ((.reason // "") != ""))] | length > 0' \
    agent-out/result.json >/dev/null 2>&1 || reject "the older test $f was changed without naming its criterion and reason"
done
ignores='\.(skip|only|todo|failing)\b|(^|[^A-Za-z_.])(xit|xdescribe|xtest|fit|fdescribe)\(|eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck'
[ "$(count_tree "$ignores")" -le "$(count_head "$ignores")" ] || reject "a skip/only marker or an ignore directive was added"

for c in typecheck lint; do
  if [ "$(cat "$dir/before-$c")" = pass ] && [ "$(cat "$dir/after-$c")" != pass ]; then reject "$c passed before and fails now"; fi
done

if [ -s "$reasons" ]; then echo "Repair REJECTED:"; cat "$reasons"; exit 1; fi
echo "Repair accepted: failing tests $bf -> $af, no test weakened."
