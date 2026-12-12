#!/usr/bin/env python3
"""Decides, without any AI, whether changes to older acceptance tests are trivial enough to need no approval.

  verify-older-tests.py <issue-number> "<approved M|M|...>" [repo-dir]

Older tests of a requirement with approved replaced criteria are not checked here. Any other older test
file may only be changed like this ("mechanical update"):
  - the file is modified, never added, deleted or renamed
  - every changed line differs only in string or number values (same code, same matchers, same line count)
  - no test or describe title changes, and no value becomes empty or 0
  - at most MAX_LINES changed lines per file
  - the file is listed with a reason in agent-out/result.json "older_tests_auto"
If a change breaks a rule, nothing is pushed: result.json becomes "needs_answers" and comment.md offers
the owner options. Exit code 0 in both cases; a non-zero exit means the check itself failed.
"""
import json
import pathlib
import re
import subprocess
import sys

MAX_LINES = 5
LITERAL = re.compile(r"""'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|(?<![\w$.-])\d+(?:\.\d+)?(?![\w$])""")
TITLE = re.compile(r"^\s*(?:(?:describe|it|test)\b|\)\()")


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True).stdout


def empty(literal):
    body = literal[1:-1] if literal[0] in "'\"`" else literal
    return body.strip() == "" or body == "0"


def check(old, new):
    """Returns (problems, line numbers of changed lines)."""
    a, b = old.splitlines(), new.splitlines()
    if len(a) != len(b):
        return ["lines were added or removed"], [i + 1 for i, (x, y) in enumerate(zip(a, b)) if x != y][:1]
    changed = [i for i, (x, y) in enumerate(zip(a, b)) if x != y]
    problems = []
    if len(changed) > MAX_LINES:
        problems.append(f"{len(changed)} lines changed (at most {MAX_LINES})")
    for i in changed:
        if TITLE.match(a[i]):
            problems.append(f"line {i + 1}: a test title changed")
        elif LITERAL.sub("_", a[i]) != LITERAL.sub("_", b[i]):
            problems.append(f"line {i + 1}: more than a value changed")
        else:
            before, after = LITERAL.findall(a[i]), LITERAL.findall(b[i])
            if any(x != y and empty(y) for x, y in zip(before, after)):
                problems.append(f"line {i + 1}: a value became empty or 0")
    return problems, [i + 1 for i in changed]


def criterion(lines, numbers):
    """The AC of the test that contains each changed line, for the approval line offered to the owner."""
    found = []
    for n in numbers or [len(lines)]:
        for line in reversed(lines[:n]):
            m = re.search(r"""\b(?:it|test)\b.*?['"`](AC-\d+)""", line) or re.search(r"""^\s*\)\(\s*['"`](AC-\d+)""", line)
            if m:
                found.append(m.group(1))
                break
    return sorted(set(found), key=lambda ac: int(ac[3:]))


def main():
    own = sys.argv[1]
    approved = set(filter(None, sys.argv[2].split("|")))
    repo = sys.argv[3] if len(sys.argv) > 3 else "."
    out = pathlib.Path(repo, "agent-out")
    result_file = out / "result.json"
    result = json.loads(result_file.read_text())
    if result.get("status") != "ready":
        return
    reasons = {e.get("file"): str(e.get("reason", "")).strip()
               for e in result.get("older_tests_auto") or [] if isinstance(e, dict)}

    status = git(repo, "status", "--porcelain", "--untracked-files=all", "--no-renames", "-z",
                 "--", "app/__tests__/acceptance")
    accepted, rejected = [], []
    for entry in filter(None, status.split("\0")):
        code, path = entry[:2], entry[3:]
        m = re.match(r"app/__tests__/acceptance/req-(\d+)/", path)
        if m and (m.group(1) == own or m.group(1) in approved):
            continue
        req = f"REQ-{m.group(1)}" if m else "REQ-?"
        if code.strip() != "M":
            rejected.append((path, req, [], ["the file was added or deleted"]))
            continue
        old = git(repo, "show", f"HEAD:{path}")
        problems, numbers = check(old, pathlib.Path(repo, path).read_text())
        if not reasons.get(path):
            problems.append("no reason given in older_tests_auto")
        if problems:
            rejected.append((path, req, criterion(old.splitlines(), numbers), problems))
        else:
            accepted.append((path, reasons[path]))

    if rejected:
        text = ["I wrote tests, but nothing was pushed: a change to an older test is not trivial, so it needs your decision.", ""]
        for path, req, _, problems in rejected:
            text.append(f"- `{path}`: {'; '.join(problems)}")
        text += ["", "**Choose one:**", "",
                 "- **A) Allow it** (default if the new behaviour is what you want). Post these lines as a comment:", ""]
        for path, req, acs, _ in rejected:
            text.append(f"  `Replaces: {req} {', '.join(acs) or 'AC-?'} - changed by REQ-{own}`")
        text += ["", "- **B) Keep the older behaviour.** Say in a comment what must stay as it is; the Test Designer works around it."]
        (out / "comment.md").write_text("\n".join(text) + "\n")
        result["status"] = "needs_answers"
        result_file.write_text(json.dumps(result, indent=2) + "\n")
    elif accepted:
        with (out / "comment.md").open("a") as f:
            f.write("\n\n**Older tests updated without asking** (values only; you confirm them in the pull request):\n")
            for path, reason in accepted:
                f.write(f"- `{path}`: {reason.splitlines()[0][:200]}\n")
    print(f"older tests: {len(accepted)} mechanical, {len(rejected)} need approval")


if __name__ == "__main__":
    main()
