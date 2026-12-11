# Development

Use Bun 1.3.14 and `bun install --frozen-lockfile`. `bun.lock` is the authoritative dependency lockfile for local work
and CI; `package-lock.json` is retained only as a legacy file. Run `bun run lint`, `bun run test`, `bun run build`,
and `bun audit` to verify changes. CI runs these checks against the frozen Bun lockfile.

`bun install` enables the Git hooks in `.githooks`. The hooks use Node.js and Python 3. The pre-commit hook enforces the
source size ratchet and a separate 20,000-byte cap on staged maintained files, including documentation. Lockfiles and
generated or vendored files are exempt from the cap. The commit-msg hook requires a Conventional Commit subject, such
as `fix(search): handle an empty glossary`, and accepts Git's standard merge and autosquash messages.

The project uses the latest TypeScript 7 compiler (`bunx tsc`). Since typescript-eslint still requires the TypeScript 6
API, ESLint's module resolver loads the current `@typescript/typescript6` compatibility package for `typescript` imports
within the lint process. The project compiler remains TypeScript 7.
