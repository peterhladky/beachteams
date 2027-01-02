#!/usr/bin/env bash
# Self-test for scripts/ci/assert-only-changed.sh (ALLOW_DELETE) and scripts/agent/apply-deletes.sh,
# plus the "sync agent branch with main" merge logic used by the agent workflows.
# Usage: bash scripts/ci/test-guards.sh   (needs bash and git; exit 1 on any failure)
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
GUARD="$here/assert-only-changed.sh"; DEL="$here/../agent/apply-deletes.sh"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
export RUNNER_TEMP="$work/rt"; mkdir -p "$RUNNER_TEMP"
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
passes() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$name"; else bad "$name"; fi; }
fails_() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then bad "$name"; else ok "$name"; fi; }

newrepo() { # newrepo <dir>: committed baseline with a legacy test, a source file and an acceptance test
  rm -rf "$1"; mkdir -p "$1"; cd "$1" || exit 1
  git init -q . ; git config user.email t@t; git config user.name t
  mkdir -p app/__tests__/acceptance/req-1 app/__tests__/unit app/src/app .github
  echo a > app/__tests__/home.test.tsx; echo a > app/__tests__/other.test.tsx
  echo a > app/__tests__/acceptance/req-1/a.test.tsx; echo a > app/__tests__/unit/u.test.ts
  echo a > app/src/app/index.tsx; echo a > .github/x.yml; printf "agent-out/\nagent-in/\n" > .gitignore
  git add -A; git commit -q -m base
}
ALLOW='^(app/(src/|__tests__/(unit|helpers)/|assets/|app\.json$)|supabase/(migrations|functions)/)'
LEGACY='^app/__tests__/[^/]+\.test\.tsx?$'

# --- guard: deletion of a legacy test
newrepo "$work/g1"; rm app/__tests__/home.test.tsx
fails_ "deleting a legacy test is rejected without ALLOW_DELETE" bash "$GUARD" "$ALLOW"
passes "deleting a legacy test passes with ALLOW_DELETE" env ALLOW_DELETE="$LEGACY" bash "$GUARD" "$ALLOW"

newrepo "$work/g2"; echo changed > app/__tests__/home.test.tsx
fails_ "MODIFYING a legacy test is rejected even with ALLOW_DELETE" env ALLOW_DELETE="$LEGACY" bash "$GUARD" "$ALLOW"
grep -q 'home.test.tsx' "$RUNNER_TEMP/guard-failure.txt" && ok "guard writes the offending path for the classifier" || bad "guard writes the offending path for the classifier"

newrepo "$work/g3"; rm app/__tests__/acceptance/req-1/a.test.tsx
fails_ "deleting an acceptance test is rejected" env ALLOW_DELETE="$LEGACY" bash "$GUARD" "$ALLOW"

newrepo "$work/g4"; rm app/__tests__/home.test.tsx; echo x > .github/x.yml
fails_ "an unrelated change next to a legal deletion is still rejected" env ALLOW_DELETE="$LEGACY" bash "$GUARD" "$ALLOW"

# --- discard-outside: a stray change is undone, so the run (and what the agent reported) survives
DISCARD="$here/../agent/discard-outside.sh"; LIST="$RUNNER_TEMP/discarded-files.txt"
newrepo "$work/o1"; echo '{}' > app/package.json; git add -A; git commit -q -m pkg; rm -f "$LIST"
echo changed > app/package.json; echo x > "stray file.txt"; git add "stray file.txt"; rm app/__tests__/other.test.tsx
mkdir -p supabase/functions/notify app/src/new; echo f > supabase/functions/notify/index.ts; echo n > app/src/new/a.ts
passes "stray changes are undone" env ALLOW_DELETE="$LEGACY" bash "$DISCARD" "$ALLOW"
[ "$(cat app/package.json)" = '{}' ] && [ ! -e "stray file.txt" ] && ok "the changed file is restored, the new one removed" || bad "the changed file is restored, the new one removed"
[ -e supabase/functions/notify/index.ts ] && [ -e app/src/new/a.ts ] && ok "the Edge Function and the app code are kept" || bad "the Edge Function and the app code are kept"
[ ! -e app/__tests__/other.test.tsx ] && ok "an allowed deletion is kept" || bad "an allowed deletion is kept"
[ "$(cat "$LIST")" = "$(printf 'app/package.json\nstray file.txt')" ] && ok "the undone files are listed" || bad "the undone files are listed"
passes "the guard then passes" env ALLOW_DELETE="$LEGACY" bash "$GUARD" "$ALLOW"
newrepo "$work/o2"; rm -f "$LIST"; echo weaker > app/__tests__/acceptance/req-1/a.test.tsx
bash "$DISCARD" "$ALLOW" >/dev/null
fails_ "a changed acceptance test is not hidden: the guard still fails" bash "$GUARD" "$ALLOW"
newrepo "$work/o3"; rm -f "$LIST"; passes "nothing to undo is fine" bash "$DISCARD" "$ALLOW"

# --- the Developer's allowed paths are written in several places: they must be the same everywhere
wf="$here/../../.github/workflows"
paths=$(grep -hE '(assert-only-changed|discard-outside)\.sh ' "$wf/agent-developer.yml" "$wf/agent-fix.yml" | grep -F "'^(app/(src/" | sed -E "s/^[^']*'([^']*)'.*/\1/")
[ "$(wc -l <<<"$paths")" -eq 8 ] && [ "$(sort -u <<<"$paths")" = "$ALLOW" ] && ok "all workflows use the same allowed paths" || bad "all workflows use the same allowed paths"
impl=$(sed -nE "s/^IMPL_PATHS='(.*)'$/\1/p" "$here/../agent/lib.sh")
for p in app/src/a.ts app/app.json supabase/migrations/1.sql supabase/functions/notify/index.ts; do
  grep -qE "$ALLOW" <<<"$p" && grep -qE "$impl" <<<"$p" && ok "$p may be written and counts as work to save" || bad "$p may be written and counts as work to save"
done

# --- apply-deletes
newrepo "$work/d1"; mkdir agent-out
printf 'app/__tests__/home.test.tsx\n# comment\n\napp/src/app/index.tsx\napp/src/app/missing.tsx\n' > agent-out/delete.txt
passes "valid delete list is applied" bash "$DEL"
[ ! -e app/__tests__/home.test.tsx ] && [ ! -e app/src/app/index.tsx ] && ok "listed files are gone" || bad "listed files are gone"
[ -e app/__tests__/other.test.tsx ] && ok "unlisted files are kept" || bad "unlisted files are kept"
passes "legal deletions then pass the guard" env ALLOW_DELETE="$LEGACY" bash "$GUARD" "$ALLOW"

for p in app/__tests__/acceptance/req-1/a.test.tsx .github/x.yml ../outside /etc/passwd app/__tests__/unit/../acceptance/req-1/a.test.tsx scripts/agent/lib.sh; do
  newrepo "$work/d2"; mkdir agent-out; printf '%s\n' "$p" > agent-out/delete.txt
  fails_ "delete list rejects '$p'" bash "$DEL"
done
newrepo "$work/d3"; mkdir agent-out; ln -s ../../.github/x.yml app/src/link.tsx; git add -A; git commit -q -m link
printf 'app/src/link.tsx\n' > agent-out/delete.txt
fails_ "delete list rejects a symlink" bash "$DEL"
newrepo "$work/d4"; passes "missing delete list is fine" bash "$DEL" agent-out/delete.txt

# --- sync agent branch with main (same commands as the workflow, without the network fetch)
sync() { if git merge-base --is-ancestor main HEAD; then echo already; else git merge --no-edit -m "chore: sync" main || { git merge --abort; return 1; }; fi; }
newrepo "$work/s1"; git branch -m main; git checkout -q -b agent/req-6
git checkout -q main; git rm -q app/src/app/index.tsx app/__tests__/home.test.tsx; git commit -q -m "main moves on"; git checkout -q agent/req-6
passes "stale agent branch is brought up to date" sync
[ ! -e app/src/app/index.tsx ] && [ ! -e app/__tests__/home.test.tsx ] && ok "files deleted on main are gone from the branch" || bad "files deleted on main are gone from the branch"
passes "second sync is a no-op" sync
newrepo "$work/s2"; git branch -m main; git checkout -q -b agent/req-7
echo branch > app/src/app/index.tsx; git commit -qam branch; git checkout -q main; echo main > app/src/app/index.tsx; git commit -qam main; git checkout -q agent/req-7
fails_ "a real conflict fails the sync (and is aborted cleanly)" sync
[ -z "$(git status --porcelain)" ] && ok "conflicted sync leaves a clean tree" || bad "conflicted sync leaves a clean tree"

echo; echo "$((n-fails))/$n passed"
[ "$fails" -eq 0 ]
