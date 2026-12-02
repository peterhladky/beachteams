#!/usr/bin/env bash
# Applies the agent's delete list. Agents have no rm (their sandbox refuses it, by design); instead
# they write repo-relative paths, one per line, to agent-out/delete.txt and THIS script, run by the
# workflow, deletes them after validating every path.
#   apply-deletes.sh [list-file]            (default agent-out/delete.txt)
# Allowed: app/src/**, app/__tests__/unit/**, app/__tests__/helpers/**, top-level app/__tests__/*.test.ts(x)
# (superseded legacy tests). Never allowed: acceptance tests, workflows, scripts, rules, anything else,
# absolute paths, '..', symlinks. Any rejected line fails the run (the guards would not let it pass anyway).
# Override the allow-regex with DELETE_ALLOWED_REGEX (tests only).
set -euo pipefail
list="${1:-agent-out/delete.txt}"
allow="${DELETE_ALLOWED_REGEX:-^(app/src/.+|app/__tests__/(unit|helpers)/.+|app/__tests__/[^/]+\.test\.tsx?)$}"
if [ ! -s "$list" ]; then echo "No delete list."; exit 0; fi
bad=0
while IFS= read -r p || [ -n "$p" ]; do
  p="${p%$'\r'}"
  case "$p" in ''|'#'*) continue ;; esac
  case "$p" in
    /*|*..*|*\\*|./*) echo "::error::delete list: unsafe path '$p'"; bad=1; continue ;;
  esac
  if ! [[ "$p" =~ $allow ]]; then echo "::error::delete list: '$p' is not in a deletable area"; bad=1; continue; fi
  if [ -L "$p" ]; then echo "::error::delete list: '$p' is a symlink"; bad=1; continue; fi
  if [ -f "$p" ]; then rm -f -- "$p"; echo "deleted $p"; else echo "already gone: $p"; fi
done < "$list"
[ "$bad" -eq 0 ] || exit 1
