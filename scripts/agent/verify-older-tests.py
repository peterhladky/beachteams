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
A change that breaks a rule is undone (the older test stays as it was) and noted in comment.md; the run
goes on. Once the code exists, the automatic test repair updates that test if the newest requirement
demands it, and asks the owner a yes/no question only if there is a real decision.
Exit code 0 in both cases; a non-zero exit means the check itself failed.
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
    """Returns the list of broken rules."""
    a, b = old.splitlines(), new.splitlines()
    if len(a) != len(b):
        return ["lines were added or removed"]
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
    return problems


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
        if code.strip() != "M":
            rejected.append((path, code, ["the file was added or deleted"]))
            continue
        old = git(repo, "show", f"HEAD:{path}")
        problems = check(old, pathlib.Path(repo, path).read_text())
        if not reasons.get(path):
            problems.append("no reason given in older_tests_auto")
        if problems:
            rejected.append((path, code, problems))
        else:
            accepted.append((path, reasons[path]))

    for path, code, _ in rejected:
        if code.strip() in ("??", "A"):
            git(repo, "rm", "-q", "-f", "--cached", "--ignore-unmatch", "--", path)
            pathlib.Path(repo, path).unlink(missing_ok=True)
        else:
            git(repo, "checkout", "-q", "HEAD", "--", path)
    with (out / "comment.md").open("a") as f:
        if accepted:
            f.write("\n\n**Older tests updated without asking** (values only; you confirm them in the pull request):\n")
            for path, reason in accepted:
                f.write(f"- `{path}`: {reason.splitlines()[0][:200]}\n")
        if rejected:
            f.write("\n\n**Older tests left unchanged for now** (more than a value would change). Nothing for you to do: "
                    "once the code exists, the automatic test repair updates them if this requirement demands it, "
                    "and asks you a yes/no question only if there is a decision to make.\n")
            for path, _, problems in rejected:
                f.write(f"- `{path}`: {'; '.join(problems)}\n")
    print(f"older tests: {len(accepted)} mechanical, {len(rejected)} left for the test repair")


if __name__ == "__main__":
    main()
