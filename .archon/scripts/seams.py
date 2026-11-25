#!/usr/bin/env python3
"""Seams helper for the ticket-to-pr workflow (deterministic, no LLM).

Usage: SEAMS_JSON='<agent structured output>' seams.py check|render
  check  -> prints OK (safe to proceed) or REVIEW (human gate needed)
  render -> prints the seams as markdown, with the check findings
Agent output shape: {"seams":[{"target":"path#symbol","kind":"...","covers":"...","misses":"..."}],
                     "risk":"low|high","risk_reason":"..."}
"""
import json, os, re, sys
from pathlib import Path

MAX_SEAMS = 4

def load():
    raw = os.environ.get("SEAMS_JSON", "").strip()
    return json.loads(raw) if raw else {"seams": [], "risk": "high", "risk_reason": "no seams proposed"}

def inspect(seam):
    """Return a finding string, or None if the seam looks like a public boundary."""
    target = seam.get("target", "")
    if seam.get("kind") in ("route", "module", "other") or "#" not in target:
        return None
    path, symbol = target.split("#", 1)
    p = Path(path)
    if not p.is_file():
        return None  # new file: nothing to check yet
    src = p.read_text(encoding="utf-8", errors="replace")
    if not re.search(rf"\b{re.escape(symbol)}\b", src):
        return None  # new symbol: will be created by the implementation
    exported = re.search(rf"export\s+(default\s+)?(async\s+)?(function|const|let|class|type|interface)\s+{re.escape(symbol)}\b", src) \
        or re.search(rf"export\s*\{{[^}}]*\b{re.escape(symbol)}\b", src)
    return None if exported else f"`{symbol}` exists in `{path}` but is not exported (internal detail?)"

def main():
    mode = sys.argv[1]
    data = load()
    seams = data.get("seams", [])
    findings = [f for s in seams if (f := inspect(s))]
    if len(seams) > MAX_SEAMS:
        findings.append(f"{len(seams)} seams proposed (max {MAX_SEAMS}): testing effort is scattered")
    if not seams:
        findings.append("no seam proposed")
    needs_human = data.get("risk") == "high" or bool(findings)
    if mode == "check":
        print("REVIEW" if needs_human else "OK")
        return
    print("**Seams proposés par l'agent** (le ticket n'en définissait pas)\n")
    for s in seams:
        print(f"- `{s.get('target')}` ({s.get('kind')}) : couvre {s.get('covers')} ; ne couvre pas {s.get('misses')}")
    print(f"\n**Risque estimé par l'agent** : {data.get('risk')} — {data.get('risk_reason')}")
    if findings:
        print("\n**Contrôle automatique**")
        for f in findings:
            print(f"- ⚠️ {f}")

if __name__ == "__main__":
    main()
