#!/bin/bash
[[ ${CLAUDE_CODE_REMOTE:-} == true ]] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0

stamp=node_modules/.cloud-install.sha256
if sha256sum --check --status "$stamp" 2>/dev/null &&
  [[ -x node_modules/.bin/ray && -x node_modules/.bin/tsc && -x node_modules/.bin/vitest ]] &&
  node -e '
    const { dependencies, devDependencies } = require("./package.json");
    const packages = Object.keys({ ...dependencies, ...devDependencies });
    const { existsSync } = require("node:fs");
    if (packages.some(name => !existsSync("node_modules/" + name + "/package.json"))) process.exit(1);
  '; then
  echo "GlossaryGo dependencies unchanged, skipping install."
else
  rm -f "$stamp"
  # Keep the prepare script from changing Git configuration in cloud sessions.
  if GIT_DIR=/dev/null bun install --frozen-lockfile >&2; then
    sha256sum package.json bun.lock > "$stamp" || rm -f "$stamp"
  else
    echo "GlossaryGo dependency install failed. Check Bun and registry access, then retry bun install --frozen-lockfile."
  fi
fi

if [[ -n ${CLAUDE_ENV_FILE:-} ]]; then
  printf 'export PATH="$PATH":%q\n' "$PWD/node_modules/.bin" >> "$CLAUDE_ENV_FILE"
fi
echo "GlossaryGo checks: bun run lint && bunx tsc --noEmit && bun run test && bun run build"
exit 0
