#!/usr/bin/env python3
"""Dispatcher: launch ticket-to-pr for ready-for-agent issues (deterministic, no LLM).

Run by the systemd user timer `archon-dispatch.timer` and right after a ticket is published. Rules:
  - candidates: open issues labelled `ready-for-agent`, oldest first
  - skipped while any "Bloqué par : #N" blocker is unfinished (issue not closed as completed,
    or PR not merged — e.g. the glossary/ADR PR of a feature)
  - WIP limit: open agent PRs (label `agent`; failed ones are relabelled `agent:failed` and
    don't count) + issues `agent:in-progress` < AGENT_WIP_LIMIT
    (your review bandwidth is the bottleneck: no flood of PRs you can't review)
  - an issue is launched only once its claim (relabel) succeeded: a failed relabel would
    otherwise relaunch the same ticket on every tick
Env: AGENT_WIP_LIMIT (default 1), DISPATCH_DRY_RUN=1 to only print.
"""
import json, os, subprocess, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import tracker  # noqa: E402
import pr_feedback  # noqa: E402

LIMIT = int(os.environ.get("AGENT_WIP_LIMIT", "1"))
DRY = os.environ.get("DISPATCH_DRY_RUN") == "1"


def count(kind, label):
    return len(json.loads(tracker.gh(kind, "list", "--state", "open", "--label", label, "--json", "number")))


def launch(workflow, branch, arg):
    subprocess.run(["archon", "workflow", "run", workflow, "--detach", "--branch", branch, arg], check=False)


def main():
    # Always operate from the main checkout (we may be called from a run's worktree)
    common = subprocess.run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
                            capture_output=True, text=True, check=True).stdout.strip()
    os.chdir(Path(common).parent)
    subprocess.run(["git", "pull", "-q", "--ff-only"], check=False)  # worktrees are cut from an up-to-date main
    # 0) Housekeeping: closed issues don't keep agent lifecycle labels
    for i in json.loads(tracker.gh("issue", "list", "--state", "closed", "--label", "agent:pr-open",
                                   "--json", "number", "--limit", "50")):
        if not DRY:
            tracker.relabel(f"#{i['number']}", remove=["agent:pr-open"])

    # 1) Human feedback on agent PRs first (doesn't count against WIP: it moves an existing PR forward)
    for pr in pr_feedback.pending():
        print(f"  MR #{pr} : retours /agent → lancement de pr-feedback")
        if not DRY:
            pr_feedback.start(pr)
            launch("pr-feedback", f"agent/feedback-{pr}-{int(time.time())}", str(pr))

    # 2) New tickets, within the WIP limit
    wip = count("pr", "agent") + count("issue", "agent:in-progress")
    issues = json.loads(tracker.gh("issue", "list", "--state", "open", "--label", "ready-for-agent",
                                   "--json", "number,title,body", "--limit", "100"))
    issues.sort(key=lambda i: i["number"])
    print(f"WIP {wip}/{LIMIT}, {len(issues)} ticket(s) ready-for-agent")
    for i in issues:
        if wip >= LIMIT:
            print(f"  #{i['number']} et suivants en file : limite WIP atteinte ({wip}/{LIMIT})")
            break  # no need to query blockers of tickets that can't start anyway
        ref = f"#{i['number']}"
        open_blockers = tracker.unfinished_blockers(i["body"])
        if open_blockers:
            print(f"  {ref} attend {', '.join('#' + b for b in open_blockers)}")
            continue
        print(f"  {ref} → lancement de ticket-to-pr")
        if not DRY:
            if not tracker.relabel(ref, add=["agent:in-progress"], remove=["ready-for-agent", "agent:failed"]):
                print(f"  {ref} : échec du changement de label, pas de lancement (réessai au prochain passage)")
                continue
            launch("ticket-to-pr", f"agent/issue-{i['number']}", ref)
        wip += 1


if __name__ == "__main__":
    main()
