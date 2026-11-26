#!/usr/bin/env python3
"""Screenshots of the UI a branch touches (deterministic, no LLM).

Usage:
  shots.py capture <artifacts_dir>   if the branch touches the UI and the project defines a `shots`
                                     script, run it with SHOTS_DIR=<artifacts_dir>/shots and print the
                                     PNG paths; else print NO_UI. Prints SHOTS_FAILED (+ log tail) on error.
  shots.py publish <artifacts_dir>   upload the PNGs to the orphan branch `shots` (path pr/<branch>/<sha>/)
                                     via the contents API and print a markdown gallery for the PR body.
Env: BASE_BRANCH, SHOTS_UI_PATHS (regex, default ^(src/web/|src/modules/[^/]+/(web\\.tsx?|lib/web/)|docs/design/|index\\.html)).
"""
import base64, json, os, re, subprocess, sys
from pathlib import Path

UI = re.compile(os.environ.get(
    "SHOTS_UI_PATHS", r"^(src/web/|src/modules/[^/]+/(web\.tsx?|lib/web/)|docs/design/|index\.html)"))


def sh(*args, **kw):
    return subprocess.run(args, capture_output=True, text=True, **kw)


def touched_ui():
    base = os.environ.get("BASE_BRANCH", "main")
    files = sh("git", "diff", "--name-only", f"{base}...HEAD").stdout.split()
    return any(UI.search(f) for f in files)


def has_script():
    try:
        return "shots" in json.load(open("package.json")).get("scripts", {})
    except (OSError, ValueError):
        return False


def capture(art):
    out = Path(art) / "shots"
    if out.exists():
        for p in out.glob("*.png"):
            p.unlink()
    out.mkdir(parents=True, exist_ok=True)
    if not (touched_ui() and has_script()):
        print("NO_UI")
        return
    env = {**os.environ, "SHOTS_DIR": str(out)}
    r = subprocess.run(["bun", "run", "shots"], capture_output=True, text=True, env=env, timeout=540)
    (Path(art) / "shots.log").write_text(r.stdout + r.stderr)
    pngs = sorted(out.glob("*.png"))
    if r.returncode != 0 or not pngs:
        print("SHOTS_FAILED")
        print("\n".join((r.stdout + r.stderr).splitlines()[-30:]))
        return
    print("\n".join(str(p) for p in pngs))


def publish(art):
    pngs = sorted((Path(art) / "shots").glob("*.png"))
    if not pngs:
        return
    repo = json.loads(sh("gh", "repo", "view", "--json", "nameWithOwner").stdout)["nameWithOwner"]
    branch = sh("git", "branch", "--show-current").stdout.strip().replace("/", "-")
    sha = sh("git", "rev-parse", "--short", "HEAD").stdout.strip()
    if sh("gh", "api", f"repos/{repo}/branches/shots").returncode != 0:
        print("(branche `shots` absente : captures non publiées)", file=sys.stderr)
        return
    print("## Captures\n\niPhone 15, données de démo — clair / sombre.\n")
    for p in pngs:
        path = f"pr/{branch}/{sha}/{p.name}"
        body = json.dumps({"message": f"shots: {branch} {sha} {p.name}", "branch": "shots",
                           "content": base64.b64encode(p.read_bytes()).decode()})
        r = sh("gh", "api", "-X", "PUT", f"repos/{repo}/contents/{path}", "--input", "-", input=body)
        if r.returncode != 0:
            print(f"- {p.name} : upload échoué", file=sys.stderr)
            continue
        print(f'<img src="https://github.com/{repo}/blob/shots/{path}?raw=true" alt="{p.stem}" width="260">')


if __name__ == "__main__":
    {"capture": capture, "publish": publish}[sys.argv[1]](sys.argv[2])
