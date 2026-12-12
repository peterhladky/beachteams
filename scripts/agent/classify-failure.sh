#!/usr/bin/env bash
# Classifies an agent run from its execution log(s) and result file, and names the denied commands.
# Reporting only: it never changes labels, files or workflows, and it ALWAYS exits 0, so it can be
# called from failure paths without making them worse.
#
#   classify-failure.sh [--json|--markdown] [--role ROLE] [--result agent-out/result.json] [--guard FILE] [LOG ...]
#
# A sibling "<log without .json>.meta" holds the configured max-turns (written by the run-agent action);
#      the action fails a run that used MORE turns than that even when the agent reported success.
# LOG: claude-execution-output.json files (a JSON array or JSON lines). Default: every file in
#      $RUNNER_TEMP/agent-logs/ (saved by .github/actions/run-agent per attempt), else
#      $RUNNER_TEMP/claude-execution-output.json.
# --guard FILE: paths a guard (assert-only-changed.sh / protected-paths.sh) rejected, written by the guard
#      to ${RUNNER_TEMP:-/tmp}/guard-failure.txt (first line = guard name, then one path per line).
# Output --json (default): one object {class, signature, role, attempts, denied, blocked, ...}.
# Output --markdown: a short comment section; prints NOTHING when there is nothing to report.
#
# Classes (priority order): QUOTA, TURN_LIMIT, NO_RESULT, TRANSIENT, GUARD_VIOLATION, PERMISSION_DENIAL,
#   AGENT_ERROR, BLOCKED, NO_LOG, NONE. For BLOCKED, `hint` may be missing_dep or test_defect
#   (keyword heuristic only; it is a hint for a human, not a decision).
# Secrets are redacted and long commands truncated (HARD-RULES 7).
set -uo pipefail

mode=json; role="${ROLE:-}"; result=agent-out/result.json; guard="${RUNNER_TEMP:-/tmp}/guard-failure.txt"; logs=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    --json) mode=json ;;
    --markdown) mode=markdown ;;
    --role) role="${2:-}"; shift ;;
    --result) result="${2:-}"; shift ;;
    --guard) guard="${2:-}"; shift ;;
    *) logs+=("$1") ;;
  esac
  shift
done

tmp="${RUNNER_TEMP:-/tmp}"
if [ "${#logs[@]}" -eq 0 ]; then
  shopt -s nullglob
  logs=("$tmp"/agent-logs/*.json)
  [ "${#logs[@]}" -gt 0 ] || { [ -f "$tmp/claude-execution-output.json" ] && logs=("$tmp/claude-execution-output.json"); }
  shopt -u nullglob
fi

# ---- per-log analysis -------------------------------------------------------------------------
read -r -d '' ATTEMPT <<'JQ'
def norm: map(if type == "array" then .[] else . end);
def redact:
    gsub("(gh[pousr]_|github_pat_)[A-Za-z0-9_]+"; "[REDACTED]")
  | gsub("sk-[A-Za-z0-9_-]{10,}"; "[REDACTED]")
  | gsub("(?i)bearer\\s+\\S+"; "Bearer [REDACTED]")
  | gsub("eyJ[A-Za-z0-9_-]{20,}"; "[REDACTED]")
  | gsub("(?i)(?<k>token|secret|password|passwd|api[_-]?key)=\\S+"; "\(.k)=[REDACTED]");
def trunc($n): if length > $n then .[0:$n] + "..." else . end;
def detail: (if .tool == "Bash" then (.input.command // "")
             else (.input.file_path // .input.path // .input.url // .input.pattern // "") end)
            | tostring | redact | trunc(300);
norm as $m
| ($m | map(select(.type == "result")) | last) as $res
| ($m | [.[] | select(.type == "assistant") | .message.content[]? | select(.type == "tool_use")
        | {key: .id, value: {tool: .name, input: .input}}] | from_entries) as $uses
| ([$m[] | select(.type == "user") | .message.content[]?
        | select(.type == "tool_result" and .is_error == true)
        | {id: (.tool_use_id // ""),
           text: (.content | if type == "array" then map(.text? // "") | join(" ") else tostring end)}
        | select(.text | test("permission|requires approval|not allowed|haven.t granted|not been granted|was blocked|denied"; "i"))]) as $errs
| ((($res.permission_denials // []) | map({tool: .tool_name, input: (.tool_input // {})}))
   + ($errs | map({tool: ($uses[.id].tool // "unknown"), input: ($uses[.id].input // {})})))
  | map({tool: .tool, detail: detail}) | unique_by(.tool + "|" + .detail) as $denied
| (($res.result // "" | tostring) + " " + (($res.errors // []) | map(tostring) | join(" "))) as $text
| {
    has_result: ($res != null),
    subtype: ($res.subtype // ""),
    is_error: ($res.is_error // false),
    num_turns: ($res.num_turns // null),
    cost_usd: ($res.total_cost_usd // null),
    text: ($text | redact | trunc(300)),
    max_turns: $max,
    denied: $denied
  }
| . + {class:
    (if (.has_result | not) then "NO_RESULT"
     elif .subtype == "error_max_turns" or ($max > 0 and .num_turns != null and .num_turns > $max) then "TURN_LIMIT"
     elif .is_error and (.text | test("usage limit|limit reached|credit balance|out of (extra )?usage|quota exceeded"; "i")) then "QUOTA"
     elif .is_error and (.text | test("rate.?limit|overloaded|\\b429\\b|\\b50[0234]\\b|ECONNRESET|ETIMEDOUT|temporarily unavailable"; "i")) then "TRANSIENT"
     elif (.denied | length) > 0 then "PERMISSION_DENIAL"
     elif .is_error or (.subtype | startswith("error")) then "AGENT_ERROR"
     else "NONE" end)}
JQ

attempts=$(mktemp); trap 'rm -f "$attempts"' EXIT
for f in "${logs[@]}"; do
  [ -f "$f" ] || continue
  maxt=0; [ -s "${f%.json}.meta" ] && maxt=$(tr -cd '0-9' < "${f%.json}.meta"); maxt=${maxt:-0}
  if out=$(jq -c -s --argjson max "$maxt" "$ATTEMPT" "$f" 2>/dev/null) && [ -n "$out" ]; then
    jq -c --arg f "$(basename "$f")" '. + {file: $f}' <<<"$out" >> "$attempts"
  else
    # an unreadable log still counts as an attempt that produced no result
    jq -nc --arg f "$(basename "$f")" '{file:$f,has_result:false,subtype:"",is_error:false,num_turns:null,cost_usd:null,text:"unreadable log",denied:[],class:"NO_RESULT"}' >> "$attempts"
  fi
done

rj='{}'
if [ -s "$result" ] && jq -e . "$result" >/dev/null 2>&1; then rj=$(jq -c . "$result"); fi

guard_json='[]'
if [ -s "$guard" ]; then guard_json=$(jq -R -s -c 'split("\n") | map(select(. != ""))' "$guard" 2>/dev/null || echo '[]'); fi

# ---- combine ----------------------------------------------------------------------------------
read -r -d '' COMBINE <<'JQ'
def prio: ["QUOTA","TURN_LIMIT","NO_RESULT","TRANSIENT","GUARD_VIOLATION","PERMISSION_DENIAL","AGENT_ERROR"];
def redact:
    gsub("(gh[pousr]_|github_pat_)[A-Za-z0-9_]+"; "[REDACTED]")
  | gsub("sk-[A-Za-z0-9_-]{10,}"; "[REDACTED]");
(($attempts | map(.class)) + (if ($guard | length) > 0 then ["GUARD_VIOLATION"] else [] end)) as $classes
| (prio | map(select(. as $c | $classes | index($c))) | first) as $found
| ($rj.status // "") as $status
| (($rj.blocked_reason // "") | tostring | redact) as $reason
# An agent that stopped to ask a question did its job: a denied command on the way is not the problem.
| (if $status == "needs_answers" and $found == "PERMISSION_DENIAL" then "NONE"
   elif $found != null and $status == "blocked" and ($found == "PERMISSION_DENIAL" or $found == "AGENT_ERROR") then "BLOCKED"
   elif $found != null then $found
   elif $status == "blocked" then "BLOCKED"
   elif ($attempts | length) == 0 then "NO_LOG"
   else "NONE" end) as $class
| (($rj.blocker_type // "") | tostring) as $declared
| (if $class == "BLOCKED" or $status == "blocked" then
     (if $declared == "test_defect" or $declared == "missing_dep" then $declared
      elif $declared == "other" then ""
      elif $reason | test("not in app/package|missing|not installed|cannot install|agents cannot install|npx expo install|add (the )?(package|dependency)"; "i") then "missing_dep"
      elif $reason | test("can never pass|cannot pass|cannot pass as written|contradict|impossible|wrong assertion|leftover|test (seems|looks|is) wrong|test designer must|acceptance tests? (are|is) (wrong|defective)|without await"; "i") then "test_defect"
      else "" end)
   else "" end) as $hint
| {
    class: $class,
    hint: $hint,
    role: (if $role != "" then $role else ($attempts | map(.file // "" | sub("-[0-9]+\\.json$"; "")) | map(select(. != "")) | first // "") end),
    result_status: $status,
    blocked_reason: ($reason | if length > 600 then .[0:600] + "..." else . end),
    guard: (if ($guard | length) > 0 then {name: $guard[0], paths: $guard[1:][:30]} else null end),
    attempts: $attempts,
    denied: ($attempts | map(.denied) | add // [] | unique_by(.tool + "|" + .detail)),
    turns: ($attempts | map(.num_turns // 0) | add // 0),
    max_turns_used: ($attempts | map(.num_turns // 0) | max // 0),
    max_turns_limit: ($attempts | map(.max_turns // 0) | max // 0),
    cost_usd: ($attempts | map(.cost_usd // 0) | add // 0)
  }
JQ

report=$(jq -n -c --slurpfile attempts_raw "$attempts" --argjson rj "$rj" --argjson guard "$guard_json" --arg role "$role" \
  '($attempts_raw) as $attempts | '"$COMBINE" 2>/dev/null) \
  || report='{"class":"NONE","hint":"","role":"","result_status":"","blocked_reason":"","attempts":[],"denied":[],"turns":0,"cost_usd":0}'

# signature: stable across re-runs of the same problem (no digits, no timestamps)
sigsrc=$(jq -r '[.class, .hint, .role, (.denied | map(.tool + ":" + .detail) | sort | join(";")), ((.guard.paths // []) | sort | join(";")),
                 (.blocked_reason | ascii_downcase | gsub("[0-9]+"; "#") | .[0:200])] | join("|")' <<<"$report")
sig=$(printf '%s' "$sigsrc" | sha256sum | cut -c1-12)
report=$(jq -c --arg sig "$sig" '. + {signature: $sig}' <<<"$report")

if [ "$mode" = json ]; then
  jq . <<<"$report"
  exit 0
fi

# ---- markdown ---------------------------------------------------------------------------------
read -r -d '' MD <<'JQ'
def base_cmd: split("\n")[0] | split("|")[0] | split(";")[0] | split("&&")[0] | sub("\\s+[0-9]*[<>].*$"; "") | sub("\\s+$"; "");
def forbidden: test("^(rm|git rm|git push|git commit|git checkout|gh|curl|wget|sudo|chmod|chown|ssh)( |$)");
def suggest:
  if .tool == "Bash" then
    .detail as $d | ($d | base_cmd) as $b
    | if (($b | forbidden) or ($d | test("(^|[;&|] *)(rm|git rm|git push|git commit|gh|curl|wget|sudo) "))) then "must NOT be allowed (HARD-RULES); use another mechanism, e.g. a file list the workflow applies"
      elif ($d | test("(^|[;&|] *)cd ")) then "`cd` is never needed: use `npm --prefix app` and repo-relative paths"
      elif ($d | test("<<|sed -i|(^|[;&|] *)(mkdir|tee|python3?|node|perl|ruby) |cat +>")) then "file work belongs to the Write/Edit tools (they create folders); scripts are not allowed"
      elif ($d | test("^npm --prefix app run (check|lint|typecheck)")) then "run exactly `\($b)` without pipes or redirects (every part of a piped command must be allowed)"
      elif ($d | test("run test")) then "use `bash scripts/agent/run-tests.sh <args>` for a compact test result"
      elif ($d | test("(^|[;&|] *)(grep|rg|find|ls|cat|head|tail|wc|awk|sed) ")) then "use the Grep/Glob/Read tools; inside node_modules use `bash scripts/agent/search-deps.sh <regex> <package>`"
      elif $b == "" then "no command text available"
      else "allow with `Bash(\($b):*)` if it is safe" end
  else "check that the path is inside the role's allowed paths" end;
if (.class == "NONE") and (((.denied | length) == 0) or .result_status == "needs_answers") then empty else
  ([ "### Failure analysis (automatic)",
     "- **Class:** `\(.class)`\(if .hint != "" then " (hint: `\(.hint)`)" else "" end) · role `\(.role)` · signature `\(.signature)`",
     "- Agent turns: \(.turns), notional cost: \(.cost_usd * 100 | round / 100) USD",
     (if .result_status != "" then "- Agent result status: `\(.result_status)`" else empty end),
     (if .blocked_reason != "" then "- Agent said: \(.blocked_reason | gsub("\n"; " ") | .[0:300])" else empty end),
     (if .max_turns_limit > 0 then "- Turn limit: used \(.max_turns_used) of \(.max_turns_limit)" else empty end),
     (if .guard != null then
        "",
        "**Rejected by guard `\(.guard.name)`:**",
        (.guard.paths[:15][] | "- `\(.)`")
      else empty end),
     (if (.denied | length) > 0 then
        "",
        "**Denied by the agent sandbox (\(.denied | length)):**",
        (.denied[:15][] | "- `\(.tool)`: `\(.detail | gsub("`"; "'"))`  -> \(suggest)")
      else empty end),
     "",
     "**Human action:** " + (
       if .class == "GUARD_VIOLATION" then
         "the agent finished, but a guard rejected files outside the area its role may change (listed above), so nothing was pushed. A superseded legacy test or source file the agent must remove goes into `agent-out/delete.txt` (the workflow deletes it); otherwise the agent must not touch that path. If the area itself should be allowed, change the guard regex in the workflow."
       elif .class == "PERMISSION_DENIAL" then
         "the commands above are not covered by `allowed-tools` of this role in the workflow. Re-running without changing that repeats the same denial. Adjust the allow-list in `.github/workflows/` for the safe ones, then re-run."
       elif .class == "TURN_LIMIT" then
         "the agent used more turns than allowed, so the run failed and NOTHING was pushed (its work is discarded). Raise `max-turns` for this role in the workflow" + (if .max_turns_limit > 0 then " (now \(.max_turns_limit), used \(.max_turns_used); try \((.max_turns_used * 13 / 10) | ceil))" else "" end) + ". Denied commands above waste turns; fix those first."
       elif .class == "QUOTA" then
         "usage limit reached. Do not retry now; wait for the reset (claude.ai usage page), then re-run."
       elif .class == "TRANSIENT" or .class == "NO_RESULT" or .class == "NO_LOG" then
         "likely an infrastructure or start-up problem. Re-run once; if the same signature returns, open the run log."
       elif .class == "AGENT_ERROR" then
         "the agent ended with an error: \(.attempts | map(.text) | map(select(. != "")) | first // "(no text)")"
       elif .class == "BLOCKED" and .hint == "missing_dep" then
         "install the named package inside `app/` with `npx expo install <pkg>`, commit package.json and the lockfile, then re-run the Developer."
       elif .class == "BLOCKED" and .hint == "test_defect" then
         "an acceptance test looks wrong (see the agent text above); this is NOT a permission problem, ignore the denied commands. " + (
           if $repair == "started" then "Nothing to do: the Test Designer repairs it automatically and restarts the Developer; you review the change in the pull request (G3)."
           elif $repair == "older" then "The test belongs to an older requirement, so changing it needs your approval: comment `Replaces: REQ-M AC-k - reason` on the issue and re-apply the label that starts the Test Designer."
           elif $repair == "used" then "The automatic repair was already used for this requirement: merge a minimal test fix into the agent branch, then re-run the Developer."
           else "Run Actions > agent-test-repair with this issue number (the Test Designer owns acceptance tests, HARD-RULES 4)." end)
       else
         "read the blocker above and answer it, then re-run."
       end)
   ] | join("\n"))
end
JQ
jq -r --arg repair "${TEST_REPAIR:-}" "$MD" <<<"$report" 2>/dev/null || true
exit 0
