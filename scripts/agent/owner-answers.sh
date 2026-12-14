#!/usr/bin/env bash
# Prints the approver's yes/no answers to the pipeline's questions, oldest first.
# Usage: owner-answers.sh <issue.json from "gh issue view --json comments"> <approver>
set -euo pipefail
json="${1:?issue.json}"; approver="${2:?approver login}"
jq -r --arg a "$approver" '
  reduce .comments[]? as $c ({q: null, out: []};
    ($c.body // "" | gsub("\r"; "")) as $b
    | if ($c.author.login | test("github-actions")) and ($b | startswith("<!-- pipeline-question:")) then .q = ($b | split("\n\n")[0])
      elif .q != null and $c.author.login == $a and ($b | test("^\\s*(yes|no)\\b"; "i")) then .out += [{q: .q, a: $b}] | .q = null
      else . end)
  | if (.out | length) == 0 then "(none)" else (.out[] | "## Question\n\(.q)\n\n## Answer of the owner\n\(.a)\n") end' "$json"
