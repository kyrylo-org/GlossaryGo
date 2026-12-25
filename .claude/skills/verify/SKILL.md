---
name: verify
description: Verify GlossaryGo from a fresh local or cloud checkout with Bun, Raycast, Vitest, and prek.
---

From the repository root, use Bun 1.4.5, Node.js 22.22.2 or newer, and uv for uvx.
Run each command and report any failures with the relevant diagnostics.

```bash
bun install --frozen-lockfile
bun run lint
bunx tsc --noEmit
bun run test
bun run build
bun run check:format
uvx prek run --all-files
```

Use `prek run --all-files` if prek is already installed. Review any formatting changes with `git diff` and rerun failed checks.

Locally, run the sequence manually. In a single-repository cloud session, SessionStart handles the install and skips unchanged dependencies. Retry the frozen install if it failed, checking registry access first. Stop runs lint, type checking, tests, and build once per stop cycle. Run the full sequence manually for final verification. Launching the Raycast UI requires macOS.
