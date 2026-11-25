#!/usr/bin/env python3
"""Review ledger for the review ⇄ fix loop (deterministic, no LLM).

The reviewer never declares the verdict: this script computes it.

Usage:
  REVIEW_JSON='<review node structured output>' review_ledger.py update <artifacts_dir>
      -> updates <artifacts_dir>/review-ledger.json, writes review-open.md, prints CLEAN or CHANGES
  review_ledger.py open <artifacts_dir>       -> prints the open findings (markdown), or "NONE"
  review_ledger.py summary <artifacts_dir>    -> prints the whole review history (markdown, for the PR)
  review_ledger.py statuses <artifacts_dir>   -> one line per finding with its last verified status
  review_ledger.py escalation <artifacts_dir> -> markdown for a human when the loop hit its cap

Review output shape:
  {"previous": [{"id": "F1", "status": "resolved|unresolved|refusal_accepted|refusal_rejected", "note": "..."}],
   "new_findings": [{"severity": "blocking|minor", "axis": "standards|spec|regression",
                     "file": "path:line", "description": "...", "fix": "...", "pre_existing": false}],
   "acceptance": [{"criterion": "...", "status": "pass|fail|not_checkable", "evidence": "..."}],  # optional
   "summary": "..."}

Gating (only what this change must fix blocks the loop):
  - new finding, blocking AND not pre_existing  -> open (must be closed)
  - new finding, minor OR pre_existing          -> deferred (listed in the PR, never blocks)
  - acceptance criterion with status "fail"     -> open blocking finding (axis spec)
  - <artifacts_dir>/tests-status = RED          -> open blocking finding "TESTS" (computed, not judged:
                                                   closed only when tests-status is GREEN again)
CLEAN  <=> no open finding left.
"""
import json, os, sys
from pathlib import Path

CLOSED = {"resolved", "refusal_accepted"}
TESTS_ID = "TESTS"


def ledger_path(d: Path) -> Path:
    return d / "review-ledger.json"


def load_ledger(d: Path) -> dict:
    p = ledger_path(d)
    ledger = json.loads(p.read_text()) if p.exists() else {}
    for k, v in {"round": 0, "next_id": 1, "open": [], "history": [], "deferred": [], "acceptance": []}.items():
        ledger.setdefault(k, v)
    return ledger


def render(findings) -> str:
    lines = []
    for f in findings:
        lines.append(f"- **{f['id']}** [{f['severity']}/{f['axis']}] `{f.get('file','')}` : {f['description']}"
                     + (f"\n  - Correctif attendu : {f['fix']}" if f.get("fix") else "")
                     + (f"\n  - Dernier statut : {f['last_status']} — {f.get('last_note','')}" if f.get("last_status") else ""))
    return "\n".join(lines)


def tests_state(d: Path):
    p = d / "tests-status"
    if not p.exists():
        return None, ""
    out = d / "tests-output.txt"
    tail = "\n".join(out.read_text(errors="replace").splitlines()[-40:]) if out.exists() else ""
    return p.read_text().strip(), tail


def update(d: Path) -> None:
    ledger = load_ledger(d)
    review = json.loads(os.environ["REVIEW_JSON"])
    ledger["round"] += 1
    rnd = ledger["round"]
    tests, tail = tests_state(d)

    statuses = {p["id"]: p for p in review.get("previous", [])}
    still_open, closed_now = [], []
    for f in ledger["open"]:
        if f["id"] == TESTS_ID:  # computed from the test run, never from the reviewer's opinion
            if tests == "GREEN":
                closed_now.append({**f, "last_status": "resolved", "last_note": "checks.sh vert"})
            else:
                still_open.append({**f, "description": "Vérifications rouges (sortie de checks.sh) :\n```\n" + tail + "\n```",
                                   "last_status": "unresolved", "last_note": "checks.sh toujours rouge"})
            continue
        st = statuses.get(f["id"], {"status": "unresolved", "note": "non évalué par le reviewer → considéré non résolu"})
        f = {**f, "last_status": st["status"], "last_note": st.get("note", "")}
        (closed_now if st["status"] in CLOSED else still_open).append(f)

    def new_id():
        i = f"F{ledger['next_id']}"
        ledger["next_id"] += 1
        return i

    new, deferred = [], []
    for nf in review.get("new_findings", []):
        nf = {**nf, "id": new_id(), "round": rnd}
        (new if nf["severity"] == "blocking" and not nf.get("pre_existing") else deferred).append(nf)

    acceptance = [dict(a) for a in review.get("acceptance") or []]
    for a in acceptance:
        if a.get("status") == "fail":
            a["finding"] = fid = new_id()
            new.append({"id": fid, "round": rnd, "severity": "blocking", "axis": "spec",
                        "file": "(critère d'acceptation)", "description": f"Critère non satisfait : {a['criterion']}",
                        "fix": f"Faire passer le critère. Preuve de l'échec : {a.get('evidence', '')}"})

    if tests == "RED" and not any(f["id"] == TESTS_ID for f in still_open):
        new.append({"id": TESTS_ID, "round": rnd, "severity": "blocking", "axis": "regression", "file": "(checks.sh)",
                    "description": "Vérifications rouges (sortie de checks.sh) :\n```\n" + tail + "\n```",
                    "fix": "Corriger la cause (pas les tests) pour que checks.sh repasse au vert."})

    if acceptance:
        ledger["acceptance"] = acceptance
    ledger["open"] = still_open + new
    ledger["deferred"] += deferred
    ledger["history"].append({
        "round": rnd,
        "closed": [{"id": f["id"], "status": f["last_status"], "note": f.get("last_note", "")} for f in closed_now],
        "still_open": [f["id"] for f in still_open],
        "new": [f["id"] for f in new],
        "deferred": [f["id"] for f in deferred],
        "tests": tests,
        "summary": review.get("summary", ""),
    })
    ledger_path(d).write_text(json.dumps(ledger, ensure_ascii=False, indent=2))
    (d / "review-open.md").write_text(render(ledger["open"]) or "NONE")
    print("CLEAN" if not ledger["open"] else "CHANGES")


def open_(d: Path) -> None:
    ledger = load_ledger(d)
    print(render(ledger["open"]) if ledger["open"] else "NONE")


def summary(d: Path) -> None:
    ledger = load_ledger(d)
    for h in ledger["history"]:
        print(f"Tour {h['round']} : {len(h['new'])} nouveau(x) finding(s) bloquant(s) {h['new'] or ''}, "
              f"{len(h['closed'])} clos {[c['id'] + ' (' + c['status'] + ')' for c in h['closed']] or ''}, "
              f"{len(h['still_open'])} encore ouvert(s) {h['still_open'] or ''}"
              + (f", tests {h['tests']}" if h.get("tests") else ""))
    acc = ledger["acceptance"]
    if acc:
        open_ids = {f["id"] for f in ledger["open"]}
        def state(a):  # a failed criterion is fixed once its finding was closed by a later round
            return "fail → corrigé" if a["status"] == "fail" and a.get("finding") not in open_ids else a["status"]
        ok = sum(state(a) in ("pass", "fail → corrigé") for a in acc)
        print(f"Critères d'acceptation exécutés par le reviewer : {ok}/{len(acc)} OK"
              + "".join(f"\n- [{state(a)}] {a['criterion']} — {a.get('evidence', '')}" for a in acc))
    if ledger["deferred"]:
        print("Non bloquants (mineurs ou code préexistant), laissés à ton appréciation :")
        for f in ledger["deferred"]:
            tag = "préexistant" if f.get("pre_existing") else f["severity"]
            print(f"- {f['id']} [{tag}/{f['axis']}] `{f.get('file','')}` : {f['description']}")
    print("Verdict final : " + ("CLEAN (tous les findings bloquants résolus ou refus acceptés)" if not ledger["open"]
                                else f"{len(ledger['open'])} finding(s) bloquant(s) ouvert(s)"))


def statuses(d: Path) -> None:
    ledger = load_ledger(d)
    for h in ledger["history"]:
        for c in h["closed"]:
            print(f"- {c['id']} : {c['status']} — {c['note']}")
    for f in ledger["open"]:
        print(f"- {f['id']} : encore ouvert — {f.get('last_note', '')}")


def escalation(d: Path) -> None:
    """For the human, when the loop hit its round cap: what is still disputed, in one read."""
    ledger = load_ledger(d)
    if not ledger["open"]:
        return
    print(f"**La boucle review ⇄ fix n'a pas convergé en {ledger['round']} tour(s).** "
          "Points encore ouverts (avec le dernier avis du vérificateur) :\n")
    print(render(ledger["open"]))
    print("\nPour débloquer : précise le ticket (ou tranche les refus ci-dessus), puis remets `ready-for-agent`.")


if __name__ == "__main__":
    cmd, d = sys.argv[1], Path(sys.argv[2])
    {"update": update, "open": open_, "summary": summary, "statuses": statuses,
     "escalation": escalation}[cmd](d)
