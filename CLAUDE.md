@AGENTS.md

## Cloud sessions (Ubuntu 24.04 x86_64)

- SessionStart installs dependencies with `bun install --frozen-lockfile` on startup or resume. Run it manually if installation failed or dependencies are missing.
- Stop runs `bun run lint`, `bunx tsc --noEmit`, `bun run test`, and `bun run build`. Use `bun run check:format` to verify formatting.
- Raycast lint and build work on Linux. The Raycast app requires macOS, so use Vitest for UI coverage in the cloud.
- Use `gh api` for GitHub queries. The `gh pr` and `gh issue` commands may fail in cloud sessions.
