#!/usr/bin/env bash
# Project checks run by the workflows (review loop, final facts, pr-feedback).
# One entry point so the workflow pack stays project-agnostic:
#   - package.json defines a "check" script → `bun run check` (lint + format + types + unit tests)
#   - otherwise → `bun test`
set -o pipefail
if [ -f package.json ] && python3 -I -c 'import json,sys; sys.exit(0 if "check" in json.load(open("package.json")).get("scripts",{}) else 1)'; then
  [ -d node_modules ] || bun install --frozen-lockfile >/dev/null 2>&1 || bun install >/dev/null 2>&1
  exec bun run check
fi
exec bun test
