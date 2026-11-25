#!/usr/bin/env python3
"""Issue-tracker adapter for the Archon workflows (deterministic, no LLM).

Today: GitHub Issues (stand-in for Jira) via the `gh` CLI, plus the local markdown tracker
(.scratch/issues/<KEY>-*.md) for offline tests. Swapping to Jira = reimplementing this file.

Conventions (see docs/agents/issue-tracker.md):
  triage labels   : needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix
  agent labels    : agent:in-progress, agent:pr-open, agent:failed ; agent PRs carry `agent`
  dependencies    : a body line "Bloqué par : #12, #13"
  test seams      : a body section "## Seams de test"

Commands:
  fetch <ref> <out_md>          print the ticket and save it to out_md (ref: "#12", "12" or "POC-1")
  claim <ref>                   ready-for-agent -> agent:in-progress
  pr-opened <ref> <pr_url>      agent:in-progress -> agent:pr-open (+ comment)
  failed <ref> <run_id> <why> [md_file]  -> agent:failed (+ comment, with md_file appended if given)
  bounce <ref> <md_file>        -> needs-info (+ comment with the reason), agent stops
  publish <json_file> [#N ...]  create issues from a breakdown (see below), print created refs.
                                Idempotent: refs already created are kept in <json_file>.published.json.
                                Extra "#N" args are added as blockers of every ticket (e.g. the docs PR).
  ensure-labels                 create the label vocabulary if missing
  blocked-by <ref>              print unfinished blockers (refs), empty if none
  done <n>                      exit 0 if #n is finished (issue closed as completed, or PR merged)

Breakdown JSON for `publish`:
  {"tickets": [{"key": "T1", "title": "...", "body": "...", "blocked_by": ["T0" | "#12"],
                "triage": "ready-for-agent|ready-for-human"}]}
"""
import json, re, subprocess, sys
from pathlib import Path

LABELS = {
    "needs-triage": "ededed", "needs-info": "d876e3", "ready-for-agent": "0e8a16",
    "ready-for-human": "1d76db", "wontfix": "ffffff",
    "agent:in-progress": "fbca04", "agent:pr-open": "5319e7", "agent:failed": "b60205", "agent": "c5def5", "docs": "0075ca",
    "release": "0e8a16", "digest": "bfdadc",
}


def gh(*args, check=True) -> str:
    return subprocess.run(["gh", *args], check=check, capture_output=True, text=True).stdout.strip()


def num(ref: str):
    m = re.fullmatch(r"#?(\d+)", ref.strip())
    return m.group(1) if m else None


def local_file(ref: str) -> Path:
    files = sorted(Path(".scratch/issues").glob(f"{ref}-*.md"))
    if not files:
        sys.exit(f"Ticket introuvable : {ref}")
    return files[0]


def fetch(ref, out):
    n = num(ref)
    if n:
        d = json.loads(gh("issue", "view", n, "--json", "number,title,body,state"))
        text = f"# #{d['number']} — {d['title']}\n\n{d['body']}\n"
    else:
        text = local_file(ref).read_text()
    Path(out).write_text(text)
    print(text)


def relabel(ref, add=(), remove=()) -> bool:
    """Returns True if the labels were changed (always True for the local tracker)."""
    n = num(ref)
    if not n:
        return True  # local tracker: no labels
    args = ["gh", "issue", "edit", n]
    for a in add:
        args += ["--add-label", a]
    for r in remove:
        args += ["--remove-label", r]
    return subprocess.run(args, capture_output=True, text=True).returncode == 0


def comment(ref, body):
    n = num(ref)
    if n:
        gh("issue", "comment", n, "--body", body, check=False)


def blockers(body: str):
    refs = []
    for line in body.splitlines():
        if re.match(r"^\s*\**\s*Bloqu[ée] par\s*\**\s*:", line, re.I):
            refs += re.findall(r"#(\d+)", line)
    return refs


def is_done(n) -> bool:
    """A blocker is finished when the issue is closed as *completed* (not "not planned"),
    or, for a pull request (e.g. the docs PR of a feature), when it is merged."""
    d = json.loads(gh("api", f"repos/{{owner}}/{{repo}}/issues/{n}"))
    if d.get("pull_request"):
        return bool(d["pull_request"].get("merged_at"))
    return d["state"] == "closed" and d.get("state_reason") == "completed"


def unfinished_blockers(body: str):
    return [b for b in blockers(body) if not is_done(b)]


def blocked_by(ref):
    n = num(ref)
    if not n:
        return
    body = json.loads(gh("issue", "view", n, "--json", "body"))["body"]
    for b in unfinished_blockers(body):
        print(f"#{b}")


def ensure_labels():
    existing = {l["name"] for l in json.loads(gh("label", "list", "--limit", "200", "--json", "name"))}
    for name, color in LABELS.items():
        if name not in existing:
            gh("label", "create", name, "--color", color, check=False)
    print("labels ok")


def publish(json_file, extra_blockers=()):
    data = json.loads(Path(json_file).read_text())
    state = Path(str(json_file) + ".published.json")  # resumed run: never create a ticket twice
    created = json.loads(state.read_text()) if state.exists() else {}
    pending = [t for t in data["tickets"] if t["key"] not in created]
    while pending:  # topological order: create a ticket once its in-breakdown blockers exist
        progressed = False
        for t in list(pending):
            deps = t.get("blocked_by", [])
            if all(d.startswith("#") or d in created for d in deps):
                refs = [d if d.startswith("#") else created[d] for d in deps]
                refs += [b for b in extra_blockers if b not in refs]
                body = t["body"].rstrip() + ("\n\nBloqué par : " + ", ".join(refs) if refs else "") + "\n"
                url = gh("issue", "create", "--title", t["title"], "--body", body, "--label", t["triage"])
                created[t["key"]] = "#" + url.rstrip("/").split("/")[-1]
                state.write_text(json.dumps(created, indent=2))
                pending.remove(t)
                progressed = True
        if not progressed:
            sys.exit(f"Dépendances circulaires ou inconnues : {[t['key'] for t in pending]}")
    for k, r in created.items():
        print(f"{k} -> {r}")


if __name__ == "__main__":
    cmd, *a = sys.argv[1:]
    if cmd == "fetch":
        fetch(a[0], a[1])
    elif cmd == "claim":
        relabel(a[0], add=["agent:in-progress"], remove=["ready-for-agent", "agent:failed"])
    elif cmd == "pr-opened":
        relabel(a[0], add=["agent:pr-open"], remove=["agent:in-progress", "agent:failed"])
        comment(a[0], f"🤖 MR prête pour review : {a[1]}")
    elif cmd == "failed":
        relabel(a[0], add=["agent:failed"], remove=["agent:in-progress"])
        extra = Path(a[3]).read_text().strip() if len(a) > 3 and Path(a[3]).is_file() else ""
        comment(a[0], f"🤖 L'agent n'a pas abouti (run Archon `{a[1]}`) : {a[2]}" + (f"\n\n{extra}" if extra else ""))
    elif cmd == "bounce":
        relabel(a[0], add=["needs-info"], remove=["agent:in-progress", "ready-for-agent"])
        comment(a[0], "🤖 Ticket à préciser avant implémentation :\n\n" + Path(a[1]).read_text())
    elif cmd == "publish":
        publish(a[0], [b if b.startswith("#") else "#" + b for b in a[1:] if b.strip()])
    elif cmd == "ensure-labels":
        ensure_labels()
    elif cmd == "blocked-by":
        blocked_by(a[0])
    elif cmd == "done":
        sys.exit(0 if is_done(a[0].lstrip("#")) else 1)
    else:
        sys.exit(__doc__)
