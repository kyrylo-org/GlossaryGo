# Glossary folder simplification review

Date: 2026-12-11. Scope: `src/glossary/*.ts` (non-test files). Nothing changed yet.

## Done already

`apply-glossary-change.ts` went from 490 to 105 lines:

- `b88963a` rejects non-empty flow-style `terms: [ ... ]` lists at parse time.
- `7439bbc` removes the flow-sequence comment preservation code.
- `df9d592` normalizes spacing to one blank line between entries on save.

Effect for users: larger hand-written gaps between terms collapse to one blank line on the next save.

## Still applicable in `apply-glossary-change.ts`

1. Line 41: `Exclude<GlossaryChange, Readonly<{ term: Term; type: "add" }>>` can be `Exclude<GlossaryChange, { type: "add" }>`.
2. Lines 64–71 throw the same error twice. Read scalars only when `isMap(entry)`, then one `isScalar` check and one throw.
3. Lines 86–88: non-empty flow lists are rejected in `glossary-schema.ts:33`, so `if (sequence.items.length === 0)` can go; just `sequence.flow = false;`.
4. Keep the stale check at lines 44–48. `resolveSelectedIndex` already guarantees the match, but it's the last guard against overwriting the wrong entry.
5. Open question: renaming a term on edit doesn't re-sort; only add sorts. Call `sortTermsSequence` on edit too if renamed terms should move.

## Other files in `src/glossary/`

Every export is used, so there's no dead code to delete.

### Worth doing

1. **`glossary-schema.ts:24–27` is unreachable.** Line 12 already proves every root key is `terms`, and line 20 proves there is exactly one pair. Delete the re-check (−4 lines).
2. **`glossary-entry-fields.ts` re-checks what the parser guarantees.** The YAML parser rejects duplicate keys (verified: duplicate `term` / `definition` / `terms` keys raise `invalid-yaml`).
   - After "every key is `term` or `definition`", `items.length !== 2` alone proves both exist; the `fieldNames` set (line 25) is redundant.
   - The `!termPair || !definitionPair` throw (lines 45–47) can't happen; it exists only to satisfy TypeScript.
   - Fold `validateEntryFields` into `getEntryPairs`: keep the unknown-key check (it has the precise line number), then one throw on `items.length !== 2 || !termPair || !definitionPair`. About −10 lines.
   - Then merge the file into `glossary-entry.ts`, its only caller, and drop the `EntryPairs` type from `glossary-types.ts`.
3. **Duplicate collator.** `entry-identity.ts:16` builds the same `Intl.Collator("und", { sensitivity: "accent", usage: "search" })` as `term-matching.ts:1`. Export a compare from `term-matching.ts` and use it in both, so "equivalent term" is defined once.

### Optional

4. **`glossary-load-cancellation.ts`:** `throwIfGlossaryLoadCancelled(signal)` could become the built-in `signal?.throwIfAborted()` at its 3 call sites. A reasonless `abort()` throws an error named `AbortError`, which `isGlossaryLoadCancelledError` and `glossary-source-cache.test.ts` expect. Risk: `abort(customReason)` would throw that reason instead.
5. **`term-name-order.ts:9–10`** calls `.normalize("NFC")` directly; `normalizeTermName` exists for that.

### Leave as is

- **`glossary-error.ts`:** every factory is used, mostly from `glossary-repo/`.
- **`glossary-yaml.ts`, `validated-glossary-source.ts`, `glossary.ts`, `glossary-target.ts`:** already minimal.
- **`parseTermValue` / `parseDefinitionValue`:** they look alike, but rules and messages differ; merging needs a flag parameter.
- **`EntryIdentity` fields `id`, `equivalentCount`, `identicalCount`:** read in `commands/search-term/`.

## Suggested order

One commit each: schema dead check (1), entry-fields fold and merge (2), shared collator (3), then the three small `apply-glossary-change.ts` items. About −30 lines total, no behaviour change. Add a test that duplicate keys are rejected before relying on it in (1) and (2).

## Not checked

Test files, `glossary-repo/`, lint and typecheck.
