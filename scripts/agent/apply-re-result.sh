#!/usr/bin/env bash
# Validates and applies the Requirements Engineer output. Usage: apply-re-result.sh <issue-number>
. "$(dirname "$0")/lib.sh"
N="${1:?issue number}"
R=agent-out/result.json
need_file "$R"
need_file agent-out/comment.md
jq -e . "$R" >/dev/null || die "result.json is not valid JSON"
status=$(jget "$R" '.status')
risk=$(jget "$R" '.risk // empty')
title=$(jget "$R" '.title // empty')

# Title without the pipeline prefix, lower case: "Idea: X" and "REQ-7: X" are the same piece of work.
norm_title() { sed -E 's/^[[:space:]]*(idea|req-[0-9]+):[[:space:]]*//I; s/[[:space:]]+/ /g; s/^ //; s/ $//' <<<"$1" | tr '[:upper:]' '[:lower:]'; }

# follow_ups -> one line per item: "<title> TAB <body file or empty>". Fails before anything is changed.
follow_up_list() {
  jq -r '
    def clean: gsub("[[:space:]]+"; " ") | gsub("<!--|-->"; "") | gsub("^ | $"; "");
    (.follow_ups // [])
    | if type != "array" or length > 8 then error("follow_ups must be an array of at most 8 items") else .[] end
    | (if type == "string" then {title: .} else . end)
    | ((.title // "") | clean) as $t
    | if $t == "" then error("a follow-up has no title") else "\($t[0:120])\t\((.body_file // "") | tostring | clean)" end
  ' "$R"
}

# Opens every split-off requirement as a draft idea issue and appends the real issue numbers to the
# comment. The drafts have no state label: nothing runs until the approver adds state:needs-re.
# A title that already has an issue (any state) is never opened twice, so a re-run is safe.
open_follow_ups() {
  local list="$1" known recorded t file body num found section
  [ -n "$list" ] || return 0
  known=$(gh api "repos/$REPO/issues?state=all&per_page=100" --paginate \
    --jq '.[] | select(.pull_request | not) | "\(.number)\t\(.title)"') || die "could not list existing issues"
  # Drafts recorded by earlier runs (they may have been renamed since). Only the pipeline's own comments count.
  recorded=$(gh api "repos/$REPO/issues/$N/comments?per_page=100" --paginate \
    --jq '.[] | select(.user.login == "github-actions[bot]") | .body') || die "could not read the issue comments"
  recorded=$(sed -nE 's/^<!-- follow-up #([0-9]+) (.*) -->\r?$/\1\t\2/p' <<<"$recorded")

  section=$(mktemp)
  printf '\n### Draft issues for the follow-ups\n' > "$section"
  while IFS=$'\t' read -r t file; do
    found=""
    while IFS=$'\t' read -r num body; do
      [ -n "$num" ] || continue
      if [ "$(norm_title "$body")" = "$(norm_title "$t")" ]; then found="$num"; break; fi
    done <<<"$recorded
$known"
    if [ -n "$found" ]; then
      printf -- '- #%s %s (already existed, left unchanged)\n<!-- follow-up #%s %s -->\n' "$found" "$t" "$found" "$t" >> "$section"
      continue
    fi
    body=$(mktemp)
    if [[ "$file" =~ ^agent-out/follow-up-[0-9]+\.md$ ]] && [ -s "$file" ] && [ ! -L "$file" ]; then
      cat "$file" > "$body"
    else
      printf '### What do you want?\n\n%s\n\n(The Requirements Engineer gave no draft text. See #%s for the original idea.)\n' "$t" "$N" > "$body"
    fi
    printf '\n---\nDraft follow-up split off from #%s. Nothing runs yet: check and finish this text, then add the label `state:needs-re` to start the Requirements Engineer.\n' "$N" >> "$body"
    num=$(gh api "repos/$REPO/issues" -f "title=Idea: $t" -F "body=@$body" -f "labels[]=idea" --jq .number) \
      || die "could not open the draft issue for follow-up '$t'"
    [[ "$num" =~ ^[0-9]+$ ]] || die "unexpected answer when opening the draft issue for '$t'"
    rm -f "$body"
    echo "Opened draft issue #$num: $t"
    known="$known
$num	$t"
    printf -- '- #%s %s\n<!-- follow-up #%s %s -->\n' "$num" "$t" "$num" "$t" >> "$section"
  done <<<"$list"
  printf '\nCheck and finish each draft, then add the label `state:needs-re` to it when you want it refined.\n' >> "$section"
  cat "$section" >> agent-out/comment.md
  rm -f "$section"
}

case "$status" in
  ready_for_approval)
    need_file agent-out/issue-body.md
    for h in "## Summary" "## User story" "## Acceptance criteria" "## Non-functional requirements" "## Out of scope" "## Risk tier" "## Open questions"; do
      grep -qF "$h" agent-out/issue-body.md || die "issue body lacks required heading '$h'"
    done
    grep -qE '^- \[ \] AC-1:' agent-out/issue-body.md || die "issue body lacks acceptance criterion AC-1"
    case "$risk" in low|medium|high) ;; *) die "invalid risk '$risk'";; esac
    [ -n "$title" ] || die "result.json has no title"
    follow_ups=$(follow_up_list) || die "invalid follow_ups in result.json"
    gh api -X PATCH "repos/$REPO/issues/$N" -F "body=@agent-out/issue-body.md" -f "title=REQ-$N: $title" >/dev/null
    open_follow_ups "$follow_ups"
    # A rewritten requirement invalidates earlier approvals.
    label_rm "$N" state:needs-re state:needs-human state:req-approved state:design-draft state:design-approved risk:low risk:medium risk:high
    label_add "$N" requirement "state:req-draft" "risk:$risk"
    comment "$N" agent-out/comment.md
    ;;
  needs_answers)
    label_rm "$N" state:needs-re
    label_add "$N" "state:needs-human"
    comment "$N" agent-out/comment.md
    ;;
  duplicate)
    label_rm "$N" state:needs-re
    label_add "$N" "state:needs-human"
    comment "$N" agent-out/comment.md
    ;;
  *) die "unknown status '$status'";;
esac
echo "Applied requirements-engineer result: $status"
