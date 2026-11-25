#!/usr/bin/env python3
"""Agent-loop metrics, aggregated over every run's artifacts (deterministic, no LLM).

Usage: metrics.py [runs_dir] [--json]
  runs_dir defaults to $ARCHON_HOME/workspaces/_local/archon-poc/artifacts/runs

What it measures (what tells you whether the harness pulls its weight):
  - ticket-to-pr: rounds to CLEAN, cap hits (loop ended with open findings), refusals accepted,
    deferred findings (minor / pre-existing), acceptance criteria failed at round 1, red tests
  - decide/apply-recos: share of runs where the independent reco changed the code
    (if ~0%, the step is not load-bearing: candidate for removal)
  - pr-feedback: human items (H*) = what the human caught after the agents said CLEAN.
    This is the reviewer's miss list; it feeds `review-retro` (calibration + new rules).
"""
import json, os, sys
from collections import Counter
from pathlib import Path


def default_dir():
    home = os.environ.get("ARCHON_HOME", str(Path.home() / "data/archon"))
    return Path(home) / "workspaces/_local/archon-poc/artifacts/runs"


def load(p: Path):
    try:
        return json.loads(p.read_text())
    except (OSError, ValueError):
        return None


def collect(root: Path):
    m = {"review_runs": 0, "clean": 0, "cap_hits": 0, "rounds_to_clean": Counter(), "findings": 0,
         "refusals_accepted": 0, "deferred": 0, "pre_existing": 0, "acceptance_failed_r1": 0,
         "acceptance_total": 0, "red_tests_rounds": 0, "decide_runs": 0, "decide_changed_code": 0,
         "feedback_runs": 0, "human_items": [], "findings_by_axis": Counter(), "findings_text": []}
    for run in sorted(p for p in root.iterdir() if p.is_dir()):
        d = load(run / "decisions.json")
        if d is not None:
            m["decide_runs"] += 1
            m["decide_changed_code"] += any(x.get("differs") for x in d.get("decisions", []))
        led = load(run / "review-ledger.json")
        if not led:
            continue
        ids = [c["id"] for h in led.get("history", []) for c in h.get("closed", [])] + [f["id"] for f in led.get("open", [])]
        if any(i.startswith("H") for i in ids):  # pr-feedback run: seeded with human items
            m["feedback_runs"] += 1
            fb = load(run / "feedback.json") or {"items": []}
            m["human_items"] += [{"run": run.name, "pr": fb.get("pr"), "body": i["body"], "file": i.get("path")}
                                 for i in fb["items"]]
            continue
        m["review_runs"] += 1
        hist = led.get("history", [])
        if led.get("open"):
            m["cap_hits"] += 1
        else:
            m["clean"] += 1
            m["rounds_to_clean"][len(hist)] += 1
        for h in hist:
            m["refusals_accepted"] += sum(c["status"] == "refusal_accepted" for c in h.get("closed", []))
            m["red_tests_rounds"] += h.get("tests") == "RED"
            m["findings"] += len([i for i in h.get("new", []) if i != "TESTS"])
        m["deferred"] += len(led.get("deferred", []))
        m["pre_existing"] += sum(bool(f.get("pre_existing")) for f in led.get("deferred", []))
        acc = led.get("acceptance", [])
        m["acceptance_total"] += len(acc)
        m["acceptance_failed_r1"] += sum(a.get("status") == "fail" for a in acc)
        # every finding text, for the retro (repeat detection is a judgement call: left to the LLM)
        seen = {f["id"]: f for f in led.get("open", []) + led.get("deferred", [])}
        for f in seen.values():
            m["findings_by_axis"][f.get("axis", "?")] += 1
        m["findings_text"] += [{"run": run.name, "id": f["id"], "axis": f.get("axis"), "file": f.get("file"),
                                "description": f.get("description", "")[:300]} for f in seen.values()]
        for h in hist:  # closed ones are only in history: keep their id for the count
            m["findings_text"] += [{"run": run.name, "id": c["id"], "status": c["status"], "note": c.get("note", "")[:300]}
                                   for c in h.get("closed", []) if c["id"] not in seen]
    return m


def pct(a, b):
    return f"{100 * a / b:.0f}%" if b else "n/a"


def report(m):
    r = m["review_runs"]
    print(f"## Boucle review ⇄ fix (ticket-to-pr) — {r} run(s)")
    print(f"- CLEAN : {m['clean']} ({pct(m['clean'], r)}), plafond atteint : {m['cap_hits']} ({pct(m['cap_hits'], r)})")
    print(f"- Tours jusqu'à CLEAN : {dict(sorted(m['rounds_to_clean'].items())) or '—'}")
    print(f"- Findings bloquants : {m['findings']}, refus acceptés : {m['refusals_accepted']}, "
          f"non bloquants : {m['deferred']} (dont préexistants : {m['pre_existing']})")
    print(f"- Critères d'acceptation en échec au 1er passage : {m['acceptance_failed_r1']}/{m['acceptance_total']}")
    print(f"- Tours avec tests rouges : {m['red_tests_rounds']}")
    print(f"\n## decide + apply-recos — {m['decide_runs']} run(s)")
    print(f"- Runs où la reco indépendante a changé le code : {m['decide_changed_code']} "
          f"({pct(m['decide_changed_code'], m['decide_runs'])})"
          + ("  ← proche de 0 : étape candidate à la suppression" if m["decide_runs"] >= 5 and m["decide_changed_code"] == 0 else ""))
    print(f"\n## Retours humains après CLEAN (pr-feedback) — {m['feedback_runs']} run(s), {len(m['human_items'])} retour(s)")
    print("Ce que tu as attrapé et qu'aucun agent n'avait signalé :")
    for h in m["human_items"]:
        print(f"- MR #{h['pr']}{' `' + h['file'] + '`' if h['file'] else ''} : {h['body'][:200]}")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    m = collect(Path(args[0]) if args else default_dir())
    if "--json" in sys.argv:
        print(json.dumps(m, ensure_ascii=False, indent=2, default=dict))
    else:
        report(m)
