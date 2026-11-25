#!/usr/bin/env python3
"""Remote CI status for a commit (deterministic, no LLM).

Usage:
  ci.py wait <sha>   wait for the GitHub Actions runs of <sha>, print green | red | none
  ci.py logs <sha>   print the failed-step logs of the failed runs of <sha> (tail)

Why not `sleep N; gh pr checks --watch`: right after a push GitHub may not have registered the
checks yet → "no checks reported" (exit≠0) was read as red, and `gh run list --branch … --limit 1`
then returned an older run. Here everything is keyed on the commit SHA, with bounded waits.
Env: CI_APPEAR_TIMEOUT (s, default 180) for runs to show up, CI_TIMEOUT (s, default 1800) overall.
"""
import json, os, subprocess, sys, time

APPEAR = int(os.environ.get("CI_APPEAR_TIMEOUT", "180"))
TOTAL = int(os.environ.get("CI_TIMEOUT", "1800"))
OK = {"success", "skipped", "neutral"}


def runs(sha):
    out = subprocess.run(["gh", "run", "list", "--commit", sha, "--limit", "50",
                          "--json", "databaseId,status,conclusion,workflowName"],
                         capture_output=True, text=True)
    return json.loads(out.stdout) if out.returncode == 0 and out.stdout.strip() else []


def wait(sha):
    start = time.time()
    while True:
        rs = runs(sha)
        elapsed = time.time() - start
        if not rs and elapsed > APPEAR:
            print(f"aucun run CI pour {sha[:8]} après {APPEAR}s", file=sys.stderr)
            print("none")
            return
        if rs and all(r["status"] == "completed" for r in rs):
            bad = [r for r in rs if r["conclusion"] not in OK]
            for r in bad:
                print(f"{r['workflowName']} : {r['conclusion']}", file=sys.stderr)
            print("red" if bad else "green")
            return
        if elapsed > TOTAL:
            print(f"CI toujours en cours après {TOTAL}s", file=sys.stderr)
            print("red")
            return
        time.sleep(15)


def logs(sha):
    bad = [r for r in runs(sha) if r["status"] == "completed" and r["conclusion"] not in OK]
    if not bad:
        print("(aucun run en échec trouvé pour ce commit — CI en timeout ?)")
    for r in bad:
        out = subprocess.run(["gh", "run", "view", str(r["databaseId"]), "--log-failed"],
                             capture_output=True, text=True).stdout
        print(f"### {r['workflowName']} ({r['conclusion']})")
        print("\n".join(out.splitlines()[-150:]))


if __name__ == "__main__":
    {"wait": wait, "logs": logs}[sys.argv[1]](sys.argv[2])
