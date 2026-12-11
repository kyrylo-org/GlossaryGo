#!/usr/bin/env python3
"""Reject maintained staged files larger than 5,000 tokens (bytes / 4)."""

import fnmatch
import os
from pathlib import PurePosixPath
import subprocess
import sys

MAX_BYTES = 20_000
LOCKFILES = {
    'bun.lock', 'bun.lockb', 'package-lock.json', 'npm-shrinkwrap.json',
    'pnpm-lock.yaml', 'yarn.lock', 'Cargo.lock', 'composer.lock',
    'Gemfile.lock', 'Pipfile.lock', 'poetry.lock', 'uv.lock',
    'pdm.lock', 'go.sum', 'packages.lock.json', 'mix.lock',
    'Package.resolved', 'Podfile.lock', 'pubspec.lock',
    'deno.lock', 'flake.lock', '.terraform.lock.hcl',
}
GENERATED_PATTERNS = ('*.generated.*', '*.gen.*', '*.g.cs', '*_generated.*', '*_pb2.py', '*.pb.go')
GENERATED_DIRS = {'generated', '__generated__', 'node_modules'}
ATTRIBUTES = ('linguist-generated', 'linguist-vendored', 'token-limit-ignore')


def git(*args, data=None):
    return subprocess.run(
        ['git', *args], input=data, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, check=True,
    ).stdout


def automatically_excluded(path):
    parts = PurePosixPath(os.fsdecode(path)).parts
    name = parts[-1]
    return (
        name in LOCKFILES
        or any(part in GENERATED_DIRS for part in parts[:-1])
        or any(fnmatch.fnmatchcase(name, pattern) for pattern in GENERATED_PATTERNS)
    )


def main():
    # Raw, NUL-separated records preserve every legal filename. Disabling rename
    # detection checks the destination even when its staged blob is unchanged.
    records = git(
        'diff', '--cached', '--raw', '--no-abbrev', '--no-renames',
        '--no-ext-diff', '--diff-filter=ACMT', '-z',
    ).split(b'\0')
    candidates = []
    for i in range(0, len(records) - 1, 2):
        header, path = records[i], records[i + 1]
        fields = header.split()
        mode, oid = fields[1], fields[3]
        # Symlinks and submodule entries are not authored file contents.
        if mode not in (b'100644', b'100755') or automatically_excluded(path):
            continue
        candidates.append((path, oid))

    if not candidates:
        return 0

    # --cached uses the staged .gitattributes, including during partial staging.
    values = git(
        'check-attr', '--cached', '-z', '--stdin', *ATTRIBUTES,
        data=b''.join(path + b'\0' for path, _ in candidates),
    ).split(b'\0')
    excluded = {
        values[i] for i in range(0, len(values) - 1, 3)
        if values[i + 2] in (b'set', b'true')
    }
    oversized = []
    for path, oid in candidates:
        if path in excluded:
            continue
        # Query the staged blob, never the working-tree file or an entire diff.
        size = int(git('cat-file', '-s', oid.decode('ascii')))
        if size > MAX_BYTES:
            oversized.append((path, size))

    if not oversized:
        return 0

    print('Commit blocked: staged files exceed 5,000 tokens (20,000 bytes).', file=sys.stderr)
    print('Tokens = bytes / 4; exactly 20,000 bytes is allowed.\n', file=sys.stderr)
    for path, size in oversized:
        # Escape control characters so unusual filenames cannot distort errors.
        print(f'  {ascii(os.fsdecode(path))}: {size:,} bytes = {size / 4:,.2f} tokens', file=sys.stderr)
    print('''
Split each oversized file before committing:
  1. Group the file by responsibility: components, domain logic, data,
     utilities, or documentation topics.
  2. Move each cohesive group into a focused sibling file; keep EVERY file
     at or below 20,000 bytes (5,000 tokens). Move shared types/constants
     into a small shared module when needed; avoid circular imports.
  3. Update imports/exports, callers, and documentation links. Keep a small
     entry file if needed, and run the relevant checks to confirm behavior.
  4. Stage the split files AND the reduced original with git add -- <paths>,
     then retry the commit. The hook checks staged contents, so editing
     without staging the fixes will still fail.

Only for actual generated/vendor files: mark the precise paths in
.gitattributes with linguist-generated=true, linguist-vendored=true, or
token-limit-ignore=true, then stage .gitattributes too. Do not exempt
maintained source files just to bypass the size limit.''', file=sys.stderr)
    return 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (subprocess.CalledProcessError, OSError, ValueError) as exc:
        print(f'pre-commit token check failed: {exc}', file=sys.stderr)
        if isinstance(exc, subprocess.CalledProcessError) and exc.stderr:
            print(exc.stderr.decode(errors='replace').strip(), file=sys.stderr)
        sys.exit(2)
