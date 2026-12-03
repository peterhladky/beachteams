#!/usr/bin/env bash
# Self-test for scripts/ci/find-release-pr.sh with a stubbed gh. Usage: bash scripts/ci/test-find-release-pr.sh
set -uo pipefail
SUT="$(cd "$(dirname "$0")" && pwd)/find-release-pr.sh"
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT; mkdir "$w/bin"
fails=0; n=0
ok()  { n=$((n+1)); echo "ok   $n - $1"; }
bad() { n=$((n+1)); fails=$((fails+1)); echo "FAIL $n - $1"; }
cat > "$w/bin/gh" <<'STUB'
#!/usr/bin/env bash
# gh api <path> --jq <expr>: answer from fixture files, apply the jq expression
path="$2"; expr=""; while [ $# -gt 0 ]; do [ "$1" = "--jq" ] && expr="$2"; shift; done
case "$path" in
  */commits/*/pulls) f="$FIX_PULLS" ;;
  */pulls/*) f="$FIX_PR_DIR/${path##*/}.json" ;;
  *) exit 1 ;;
esac
[ -f "$f" ] || exit 1
jq -r "$expr" "$f"
STUB
chmod +x "$w/bin/gh"
export FIX_PULLS="$w/pulls.json" FIX_PR_DIR="$w"; export PATH="$w/bin:$PATH"
run() { REPO=o/r SHA=abc APPROVER=boss bash "$SUT" 2>"$w/err"; }
echo '[{"number":5,"merged_at":"2026-12-03T10:00:00Z","head":{"ref":"agent/release-v1.0.0"}}]' > "$w/pulls.json"
echo '{"merged_by":{"login":"boss"}}' > "$w/5.json"
out=$(run); [ "$out" = $'release=true\npr=5' ] && ok "approver merging a release PR" || bad "approver merging a release PR: $out"
echo '{"merged_by":{"login":"someone"}}' > "$w/5.json"
out=$(run); [ "$out" = "release=false" ] && ok "merge by somebody else: no tag" || bad "merge by somebody else: $out"
grep -q 'not by the approver' "$w/err" && ok "reason is printed" || bad "reason is printed"
echo '[{"number":6,"merged_at":"2026-12-03T10:00:00Z","head":{"ref":"agent/req-6"}}]' > "$w/pulls.json"; echo '{"merged_by":{"login":"boss"}}' > "$w/6.json"
out=$(run); [ "$out" = "release=false" ] && ok "ordinary agent PR is not a release" || bad "ordinary agent PR: $out"
echo '[{"number":7,"merged_at":null,"head":{"ref":"agent/release-v2.0.0"}}]' > "$w/pulls.json"
out=$(run); [ "$out" = "release=false" ] && ok "unmerged release PR is ignored" || bad "unmerged release PR: $out"
echo '[]' > "$w/pulls.json"; out=$(run); [ "$out" = "release=false" ] && ok "direct push without a PR" || bad "direct push: $out"
rm -f "$w/pulls.json"; out=$(run); [ "$out" = "release=false" ] && ok "API failure means no tag" || bad "API failure: $out"
echo '[{"number":8,"merged_at":"2026-12-03T10:00:00Z","head":{"ref":"agent/release-v1.1.0"}}]' > "$w/pulls.json"; rm -f "$w/8.json"
out=$(run); [ "$out" = "release=false" ] && ok "unknown merger means no tag" || bad "unknown merger: $out"
echo "$((n-fails))/$n passed"; [ "$fails" -eq 0 ]
