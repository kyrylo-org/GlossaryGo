#!/usr/bin/env node
// `ray lint` exits 0 on warnings (e.g. non-Title-Case titles), which the Store review still rejects.
import { spawnSync } from "node:child_process";

const { status, stdout, stderr } = spawnSync(
  "node_modules/.bin/ray",
  ["lint", "--non-interactive", ...process.argv.slice(2)],
  {
    encoding: "utf8",
    // Raycast's CI mode requires package-lock.json. The frozen Bun install checks bun.lock.
    env: { ...process.env, CI: "false" },
  },
);
process.stdout.write(stdout);
process.stderr.write(stderr);
process.exit(status !== 0 || /\bwarning\b/.test(stdout + stderr) ? 1 : 0);
