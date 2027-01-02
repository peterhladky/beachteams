#!/usr/bin/env bash
# Shared helpers for the agent workflows. Usage: . "$(dirname "$0")/lib.sh"
# Requires: gh, jq. Env: GH_TOKEN, REPO (owner/name); optional BASE_BRANCH (default main), RUN_URL.
set -euo pipefail
: "${GH_TOKEN:?GH_TOKEN is required}"
: "${REPO:?REPO is required (owner/name)}"
BASE_BRANCH="${BASE_BRANCH:-main}"
RUN_URL="${RUN_URL:-}"
# Paths that count as implementation work: a branch that has any of them must not be thrown away.
IMPL_PATHS='^(app/(src|assets|__tests__/unit)/|app/app\.json$|supabase/(migrations|functions)/)'

die() { echo "::error::$*" >&2; exit 1; }
need_file() { [ -s "$1" ] || die "expected agent output '$1' is missing or empty"; }
jget() { jq -r "$2" "$1"; }

# Works for issues AND pull requests (GitHub treats a PR as an issue for labels/comments).
comment() { gh api "repos/$REPO/issues/$1/comments" -F "body=@$2" >/dev/null; }
comment_text() { local f; f=$(mktemp); printf '%s\n' "$2" > "$f"; comment "$1" "$f"; rm -f "$f"; }
label_add() {
  local n="$1"; shift
  local args=() l
  for l in "$@"; do args+=(-f "labels[]=$l"); done
  gh api "repos/$REPO/issues/$n/labels" "${args[@]}" >/dev/null
}
label_rm() {
  local n="$1"; shift
  local l enc
  for l in "$@"; do
    enc=$(jq -rn --arg l "$l" '$l|@uri')
    gh api -X DELETE "repos/$REPO/issues/$n/labels/$enc" >/dev/null 2>&1 || true
  done
}
# Appends the automatic failure analysis (class, denied commands, proposed human action) to a
# message file. Prints nothing when the run was clean. Never fails the caller.
failure_report_append() {
  local f="$1" rep
  rep=$(bash "$(dirname "${BASH_SOURCE[0]}")/classify-failure.sh" --markdown 2>/dev/null || true)
  if [ -n "$rep" ]; then
    printf '\n%s\n' "$rep" >> "$f"
    if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then printf '%s\n' "$rep" >> "$GITHUB_STEP_SUMMARY" || true; fi
  fi
  return 0
}
# Names the changes discard-outside.sh undid in this run. Prints nothing when there were none.
discarded_section() {
  local list="${RUNNER_TEMP:-/tmp}/discarded-files.txt"
  [ -s "$list" ] || return 0
  echo
  echo "**Undone by the workflow** (the Developer may not change these files; if the feature needs one of them, that is a pipeline or setup fix):"
  sed 's/^/- `/; s/$/`/' "$list"
}
needs_human() {
  local n="$1" msg="$2" f
  label_add "$n" "state:needs-human"
  if [ -n "$RUN_URL" ]; then msg="$msg

Workflow run: $RUN_URL"; fi
  f=$(mktemp); printf '%s\n' "$msg" > "$f"
  failure_report_append "$f"
  comment "$n" "$f"; rm -f "$f"
}
issue_title() { gh issue view "$1" --repo "$REPO" --json title --jq .title; }
issue_labels() { gh issue view "$1" --repo "$REPO" --json labels --jq '.labels[].name'; }
risk_of() { issue_labels "$1" | grep -E '^risk:' | head -1 | sed 's/^risk://' || true; }
dispatch() { local wf="$1"; shift; gh workflow run "$wf" --repo "$REPO" --ref "$BASE_BRANCH" "$@"; }

# Prints the "Prepare your phone" section of a PR body (plain text, no checkboxes, so it never
# affects the Human gates checklist). Always uses the branch tip, so it stays true after /fix commits.
# Usage: phone_prep_section <branch> [package.json]
phone_prep_section() {
  local branch="${1:?branch}" pkg="${2:-app/package.json}" sdk=""
  if [ -f "$pkg" ]; then sdk=$(jq -r '.dependencies.expo // ""' "$pkg" 2>/dev/null | sed -E 's/^[^0-9]*([0-9]+).*/\1/'); fi
  case "$sdk" in ''|*[!0-9]*) sdk="" ;; esac
  echo "## Prepare your phone (do this first)"
  echo "A stale local copy of this branch shows an old or blank app. In a terminal at the repository root:"
  echo '```'
  echo "git status                  # must say: working tree clean (otherwise stash or discard your changes)"
  echo "git fetch origin"
  echo "git switch -C $branch origin/$branch"
  echo "git log --oneline -1        # must show the SAME commit as the last commit of this PR"
  echo "cd app"
  echo "npm install"
  echo "npx expo start -c           # -c clears the cache; add --tunnel if the phone is not on the same Wi-Fi"
  echo '```'
  if [ -n "$sdk" ]; then
    echo "- Expo Go on the phone must be version **$sdk.x** (this project uses Expo SDK $sdk). The App Store version can lag behind: check the version in the Expo Go app."
  else
    echo "- Expo Go on the phone must match the project's Expo SDK (see \`expo\` in \`app/package.json\`)."
  fi
  echo "- No Developer Mode and no special build needed. What Expo Go cannot show (push notifications) you check after merge in TestFlight: \`SETUP.md\` section 9."
  echo "- Still blank? Shake the phone, tap Reload. If it stays blank, copy the red lines from the terminal into a comment on this PR."
  echo "- Delete nothing and edit nothing in VS Code while testing; discard changes afterwards with \`git restore .\`."
}
