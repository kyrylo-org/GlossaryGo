# KYR-42 verification

[Verify the glossary path after clearing Glossary File](https://linear.app/kyrylo1/issue/KYR-42/verify-stale-glossary-path-after-clearing-glossary-file-preference)

## Reproduction

On `a621612`, an isolated Raycast development extension used a synthetic `stale-glossary.yaml` through the
**Glossary File** preference. **Select Glossary File** had never activated a file. Search displayed `Stale42`.
After clearing the preference with Search still open, **Reload Glossary** (⌘R) kept displaying `Stale42`.
Calling the resolver again inside the same command also retained the old setting.

A fresh Add Term displayed `environment.supportPath/glossary.yaml` and saved `Fresh42` with definition `TestDef42`.
A fresh Search Term and a subsequent ⌘R both displayed `Fresh42`. This isolates the defect to the running Search
command's preference snapshot. Both commands use the same path resolver on launch. An explicitly activated
file takes precedence over the preference by design.

The same base accepted the first Add to a zero-byte file, but Search treated that file as invalid until the first save.
The read path now returns an empty term list for exactly zero bytes. The existing save path validates and atomically
replaces the empty file on the first successful Add.

## Native Raycast retest

On December 10, 2026, the isolated macOS extension `glossarygo-verification-cf80` reproduced the sequence with
the fix. From Search showing `Stale42`, clearing **Glossary File** and pressing ⌘R opened Raycast's **Request to
run QA Search Term** prompt. Choosing **Run Command** once showed `Fresh42` and `TestDef42` from the default
glossary. The SHA-256 digest of the original custom file matched its initial digest.

Raycast rejected a direct `launchCommand` call with “Command cannot launch itself”. When the target comes from
the preference, **Reload Glossary** now opens Search Term through Raycast's command deep link. This starts a
fresh search, clears the query and may prompt for **Run Command**. The URL contains only the command route.
Default and explicitly activated files reload in place.

With a configured zero-byte `zero.yaml`, Search showed **No Terms in Glossary**. Saving `term1` / `description1`
in Add Term showed **Term Added**. A fresh Search displayed the entry, and parsing the file yielded one document
with exactly that term and definition. After clearing the preference again and restarting the isolated extension
process, a fresh Search and ⌘R both displayed `Fresh42`. The disposable extension and its settings were removed
after verification. All native checks used synthetic data.

## Filesystem checks

Three separate Vitest processes ran the command entry points with Raycast API stubs and real disposable files.
The first Search opened `stale-glossary.yaml`. After the preference was cleared, Add displayed and wrote
`support/glossary.yaml` inside the fixture directory. The third process displayed `Fresh42` and opened
`support/glossary.yaml` twice, once at startup and once on explicit reload. The original fixture retained its bytes.

- `src/glossary-preference.test.tsx` checks Add's displayed path, Search's Open With path, every glossary read
  after clearing the preference, the resulting terms and the original fixture bytes. It also checks in-place
  reloads for default and explicitly activated files.
- The zero-byte test verifies that Search leaves the file empty and that saving `term1` / `description1`
  creates exactly one valid YAML document containing that entry.
- The YAML, parsing parity and save suites verify malformed YAML and multi-document diagnostics, including
  source line numbers and byte preservation after rejected writes.

## Repository checks

On top of `e2a4fc3`, all 537 tests in 51 files passed. The 10,000-image Markdown test hit its five-second timeout
on the first run and passed on both the focused and full reruns. Raycast lint passed with the existing **Open With**
title warning. Formatting, file-size checks, Bun audit and the isolated build passed. Standalone TypeScript reported
49 diagnostics. Its complete output matched the clean `e2a4fc3` archive using the same dependencies.
