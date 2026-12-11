# Development

Use Bun 1.3.14 and `bun install --frozen-lockfile`. `bun.lock` is the authoritative dependency lockfile for local work
and CI; `package-lock.json` is retained only as a legacy file. Run `bun run lint`, `bun run test`, `bun run build`,
and `bun audit` to verify changes. CI runs these checks against the frozen Bun lockfile.

The project uses the latest TypeScript 7 compiler (`bunx tsc`). Since typescript-eslint still requires the TypeScript 6
API, ESLint's module resolver loads the current `@typescript/typescript6` compatibility package for `typescript` imports
within the lint process. The project compiler remains TypeScript 7.
