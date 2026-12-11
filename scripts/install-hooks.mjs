#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

// Package archives are not checkouts. Do not install into an enclosing repository.
let repositoryRoot;
try {
  repositoryRoot = git("rev-parse", "--show-toplevel");
} catch {
  process.exit(0);
}
if (realpathSync(repositoryRoot) !== realpathSync(root)) process.exit(0);

git("config", "--local", "core.hooksPath", ".githooks");
console.log("Enabled .githooks for this repository and its linked worktrees.");
