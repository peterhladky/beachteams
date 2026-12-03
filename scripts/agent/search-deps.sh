#!/usr/bin/env bash
# Searches ONE installed dependency (app/node_modules/<package>) for a regex. The agent's Grep tool
# does not look into node_modules (git-ignored), and bare shell grep is not allowed in its sandbox.
# This wrapper only ever reads inside app/node_modules/<package>.
#   bash scripts/agent/search-deps.sh <regex> <package> [max-lines]
# Examples: search-deps.sh BottomTabBarButtonProps expo-router     search-deps.sh "export function" @expo/vector-icons 20
# For a file you already know, use the Read tool with its path.
set -uo pipefail
pat="${1:-}"; pkg="${2:-}"; max="${3:-40}"
if [ -z "$pat" ] || [ -z "$pkg" ]; then echo "usage: search-deps.sh <regex> <package> [max-lines]"; exit 2; fi
if ! [[ "$pkg" =~ ^(@[a-z0-9][a-z0-9._-]*/)?[a-z0-9][a-z0-9._-]*$ ]]; then echo "Invalid package name: $pkg"; exit 2; fi
if ! [[ "$max" =~ ^[0-9]+$ ]] || [ "$max" -gt 200 ]; then max=40; fi
root="app/node_modules"
[ -d "$root/$pkg" ] || { echo "Package not installed: $pkg"; exit 1; }
rootp=$(cd "$root" && pwd -P); dirp=$(cd "$root/$pkg" && pwd -P)
case "$dirp" in "$rootp"/*) ;; *) echo "Package resolves outside node_modules: refused"; exit 2 ;; esac
grep -rnIE -m 5 --include='*.js' --include='*.ts' --include='*.tsx' --include='*.json' --include='*.md' -e "$pat" -- "$dirp" 2>/dev/null \
  | sed "s|^$rootp/||" | head -n "$max"
exit 0
