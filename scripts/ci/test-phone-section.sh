#!/usr/bin/env bash
# Self-test for phone_prep_section in scripts/agent/lib.sh. Usage: bash scripts/ci/test-phone-section.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
has()   { if grep -qF -- "$3" <<<"$2"; then ok "$1"; else bad "$1 (missing '$3')"; fi; }
hasnt() { if grep -qF -- "$3" <<<"$2"; then bad "$1 (found '$3')"; else ok "$1"; fi; }
# lib.sh may need env/tools at load time; load only the function.
fn=$(sed -n '/^phone_prep_section()/,/^}/p' "$ROOT/scripts/agent/lib.sh")
[ -n "$fn" ] && ok "function exists in lib.sh" || { bad "function exists in lib.sh"; echo "0/1 passed"; exit 1; }
eval "$fn"
echo '{"dependencies":{"expo":"~58.0.26"}}' > "$w/p.json"
out=$(phone_prep_section agent/req-6 "$w/p.json")
has "heading" "$out" '## Prepare your phone (do this first)'
has "switches to the remote branch tip" "$out" 'git switch -C agent/req-6 origin/agent/req-6'
has "fetches first" "$out" 'git fetch origin'
has "cache clear start" "$out" 'npx expo start -c'
has "installs dependencies" "$out" 'npm install'
has "names the Expo Go major version" "$out" 'version **58.x**'
has "no Developer Mode" "$out" 'No Developer Mode and no special build needed'
has "points to TestFlight for push" "$out" '`SETUP.md` section 9'
hasnt "no commit sha that goes stale after /fix" "$out" 'c9d6977'
hasnt "no checkboxes (human-gates must not see them)" "$out" '- [ ]'
out=$(phone_prep_section agent/req-7 "$w/missing.json")
has "works without package.json" "$out" "match the project's Expo SDK"
echo '{"dependencies":{"expo":"latest"}}' > "$w/q.json"
out=$(phone_prep_section b "$w/q.json"); has "unparsable version falls back" "$out" "match the project's Expo SDK"
grep -q 'phone_prep_section "\$branch"' "$ROOT/scripts/agent/finish-dev.sh" && ok "finish-dev.sh includes the section" || bad "finish-dev.sh includes the section"
bash -n "$ROOT/scripts/agent/finish-dev.sh" && bash -n "$ROOT/scripts/agent/lib.sh" && ok "scripts parse" || bad "scripts parse"
echo "$((n-fails))/$n passed"; [ "$fails" -eq 0 ]
