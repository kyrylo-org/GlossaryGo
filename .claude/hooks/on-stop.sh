#!/bin/bash
[[ ${CLAUDE_CODE_REMOTE:-} == true ]] || exit 0

if command -v jq >/dev/null; then
  jq -se 'length == 1 and .[0].stop_hook_active == true' >/dev/null 2>&1 && exit 0
else
  node -e 'process.exit(JSON.parse(require("fs").readFileSync(0, "utf8"))?.stop_hook_active === true ? 0 : 1)' 2>/dev/null && exit 0
fi

cd "$CLAUDE_PROJECT_DIR" || exit 2
status=0
{
  bun run lint || status=2
  bunx tsc --noEmit || status=2
  bun run test || status=2
  bun run build || status=2
} >&2
exit "$status"
