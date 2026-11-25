#!/usr/bin/env python3
"""Human feedback on agent PRs (deterministic, no LLM).

Trigger: a "Request changes" review by a human, or a comment containing `/agent`. Every human
comment (general, review body, inline) posted since the last agent pickup is feedback. Agent
comments are posted by the GitHub App bot (fabertools-agent[bot]) and start with "🤖".

Security: only comments from people with write access to the repo (author_association OWNER,
MEMBER or COLLABORATOR) count. Anything else is untrusted input that would otherwise reach an
agent holding bash + the GitHub App token (prompt injection).

Lock: a PR that is draft AND labelled `agent` has an agent working on it (ticket-to-pr waiting
for CI, or pr-feedback running) → no new pickup. A failed run relabels the PR `agent:failed`
(it then no longer counts against the WIP limit) and a `/agent` comment picks it up again.

Commands:
  pending                     PR numbers (agent label, open) with a new `/agent` trigger
  start <pr>                  post the pickup marker (dispatcher, before launching the run)
  collect <pr> <out.json>     feedback since the previous pickup -> items [{hid,id,kind,path,line,body}]
                              and seed a review ledger (one open finding per item) in <dir of out.json>
  reply <pr> <replies.json>   post replies: inline -> threaded reply, others -> one summary comment
"""
import json, subprocess, sys
from functools import lru_cache
from pathlib import Path

START = "<!-- agent-feedback-started"
BOT = "🤖"
BOT_LOGINS = {"fabertools-agent[bot]"}
TRUSTED = {"OWNER", "MEMBER", "COLLABORATOR"}


def gh_json(*args):
    out = subprocess.run(["gh", *args], check=True, capture_output=True, text=True).stdout
    return json.loads(out) if out.strip() else None


@lru_cache(maxsize=1)
def repo():
    return gh_json("repo", "view", "--json", "nameWithOwner")["nameWithOwner"]


def api(path, *extra):
    return gh_json("api", "--paginate", f"repos/{repo()}/{path}", *extra) or []


def is_human(body, login="", assoc=""):
    return (bool(body) and login not in BOT_LOGINS and assoc in TRUSTED
            and not body.lstrip().startswith(BOT))


def events(pr):
    """All comments on the PR as (time, kind, id, body, path, line, login, review_state, author_association)."""
    ev = []
    for c in api(f"issues/{pr}/comments"):
        ev.append((c["created_at"], "general", c["id"], c["body"] or "", None, None, c["user"]["login"], "",
                   c.get("author_association", "")))
    for r in api(f"pulls/{pr}/reviews"):
        if r.get("body") or r.get("state") == "CHANGES_REQUESTED":
            ev.append((r["submitted_at"], "review", r["id"], r.get("body") or "(changements demandés)",
                       None, None, r["user"]["login"], r["state"], r.get("author_association", "")))
    for c in api(f"pulls/{pr}/comments"):
        if not c.get("in_reply_to_id"):
            ev.append((c["created_at"], "inline", c["id"], c["body"] or "", c["path"], c.get("line"),
                       c["user"]["login"], "", c.get("author_association", "")))
    return sorted(ev, key=lambda e: e[0])


def last_start(ev):
    starts = [e for e in ev if START in e[3]]
    return starts[-1] if starts else None


def pending():
    prs = []
    candidates = {}
    for label in ("agent", "agent:failed"):
        for p in gh_json("pr", "list", "--state", "open", "--label", label,
                         "--json", "number,isDraft,labels") or []:
            candidates[p["number"]] = p
    for p in candidates.values():
        labels = {l["name"] for l in p["labels"]}
        if p["isDraft"] and "agent" in labels:
            continue  # an agent is already working on it (see "Lock" above)
        ev = events(p["number"])
        s = last_start(ev)
        since = s[0] if s else ""
        # Trigger: a native "Request changes" review (possible now that PRs are authored by the bot),
        # or a `/agent` comment.
        if any(e[0] > since and is_human(e[3], e[6], e[8]) and (e[7] == "CHANGES_REQUESTED" or "/agent" in e[3].lower())
               for e in ev):
            prs.append(p["number"])
    return prs


def start(pr):
    # Take the lock first (draft + `agent`), so the next dispatcher tick won't pick it up again.
    subprocess.run(["gh", "pr", "ready", str(pr), "--undo"], capture_output=True)
    subprocess.run(["gh", "pr", "edit", str(pr), "--add-label", "agent", "--remove-label", "agent:failed"],
                   capture_output=True)
    ev = events(pr)
    s = last_start(ev)
    since = s[0] if s else "1970-01-01T00:00:00Z"
    subprocess.run(["gh", "pr", "comment", str(pr), "--body",
                    f"{BOT} Je prends en compte vos retours. {START} since={since} -->"], check=True)


def collect(pr, out):
    ev = events(pr)
    s = last_start(ev)
    if not s:
        sys.exit("pas de marqueur de prise en charge")
    since = s[3].split("since=")[1].split()[0]
    items = []
    for t, kind, cid, body, path, line, login, state, assoc in ev:
        if since < t <= s[0] and is_human(body, login, assoc):
            items.append({"hid": f"H{len(items) + 1}", "id": cid, "kind": kind,
                          "path": path, "line": line, "body": body.strip()})
    Path(out).write_text(json.dumps({"pr": pr, "items": items}, ensure_ascii=False, indent=2))
    # Seed the review ledger: every human item is an open finding the fix loop must close.
    ledger = {"round": 1, "next_id": 1, "history": [], "open": [
        {"id": i["hid"], "severity": "blocking", "axis": "human",
         "file": f"{i['path']}:{i['line']}" if i["path"] else "(MR)",
         "description": i["body"], "fix": "faire ce que demande l'humain (ou expliquer pourquoi pas)"}
        for i in items]}
    (Path(out).parent / "review-ledger.json").write_text(json.dumps(ledger, ensure_ascii=False, indent=2))
    for i in items:
        where = f" (`{i['path']}:{i['line']}`)" if i["path"] else ""
        print(f"- **{i['hid']}**{where} : {i['body']}")


def reply(pr, replies_file):
    data = json.loads(Path(replies_file).read_text())
    items = {i["hid"]: i for i in json.loads((Path(replies_file).parent / "feedback.json").read_text())["items"]}
    summary = [f"{BOT} Retours traités — {data.get('summary', '')}", ""]
    for r in data["replies"]:
        it = items.get(r["hid"])
        if it and it["kind"] == "inline":
            subprocess.run(["gh", "api", "-X", "POST", f"repos/{repo()}/pulls/{pr}/comments/{it['id']}/replies",
                            "-f", f"body={BOT} {r['reply']}"], check=False, capture_output=True)
        summary.append(f"- **{r['hid']}** : {r['reply']}")
    subprocess.run(["gh", "pr", "comment", str(pr), "--body", "\n".join(summary)], check=True)


if __name__ == "__main__":
    cmd, *a = sys.argv[1:]
    {"pending": lambda: print(*pending(), sep="\n"), "start": lambda: start(a[0]),
     "collect": lambda: collect(a[0], a[1]), "reply": lambda: reply(a[0], a[1])}[cmd]()
