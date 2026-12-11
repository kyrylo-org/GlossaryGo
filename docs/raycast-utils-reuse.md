# How GlossaryGo uses `@raycast/utils`

[Research KYR-136](https://linear.app/kyrylo1/issue/KYR-136/research-raycastutils-reuse-opportunities-in-glossarygo) · [Implementation KYR-138](https://linear.app/kyrylo1/issue/KYR-138/use-raycastutils-for-glossary-lookups-reloads-and-safe-action-failures) · [Locked version 2.3.3](../bun.lock#L221)

GlossaryGo uses [`usePromise`](https://developers.raycast.com/utilities/react-hooks/usepromise) for active file lookup and Search Term reloads. It uses `showFailureToast` for action failures and `useForm` for Add and Edit. The YAML reader, validation, file writes and recent terms stay under the extension’s control.

## Active file lookup

Search Term and Add Term share [GlossaryTargetView](../src/components/glossary-target-view.tsx#L10-L40). A change to the `glossaryFile` preference remounts the resolver immediately, removing the previous file’s actions while the next lookup runs. This matters because [the hook retains previous data while loading](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L165-L199).

Storage reads have no cancellation signal. The hook [ignores errors named `AbortError`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L179-L187), which can leave the loading screen visible indefinitely. The resolver converts failed lookups to `null` so the user sees **Retry** without a generic toast or fallback file. Retry calls `revalidate()`. [Recovery and delayed file switch tests](../src/selected-glossary-commands.test.tsx#L76-L124)

## Search Term reloads

[`useGlossaryReload`](../src/hooks/use-glossary.ts#L42-L68) captures the hook’s abort signal, waits one microtask and checks for cancellation before reading. In React Strict Mode, cleanup can then cancel the first mount before it reaches the file reader. Raycast handles [obsolete results](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L271-L284) and [unmount cancellation](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L356-L374). [Tests cover a single read, late successes and failures, and cancellation](../src/search-term.test.tsx#L38-L84).

The [reducer](../src/hooks/glossary-reducer.ts#L24-L55) handles missing files, safe errors and copies completed during reload. [Post-save navigation](../src/search-term.tsx#L469-L480) waits for `revalidate()` through the reload callback. [`mutate`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L335-L344) revalidates by default even after a failed write and normally returns before a view refresh finishes.

## Action failures

[The shared action handler](../src/utils/run-action.ts) passes a safe string as the first argument to `showFailureToast`. Changing only the displayed message would leave the original error stack available to [Copy Logs or Report Error](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/showFailureToast.ts#L34-L80). [Copy and Reveal tests](../src/action-failures.test.tsx#L17-L28) check the exact arguments.

When Search, Add or Quick Add cannot launch **Select Glossary File**, [the shared recovery action](../src/utils/open-glossary-selection.ts#L8-L13) explains how to open it manually. [Save failures and conflicts](../src/components/term-form.tsx#L35-L62) keep their specific recovery actions. [Selector launch tests](../src/action-failures.test.tsx#L55-L70)

## Other opportunities

- **Keep the current Ask Glossary field unless earlier validation is desirable.** [Add and Edit](../src/components/term-form.tsx#L101-L124) already use [`useForm`](https://developers.raycast.com/utilities/react-hooks/useform). Applying it to [Ask](../src/ask-glossary.tsx#L129-L146) saved ten lines, but [the hook](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useForm.tsx#L199-L214) showed a blank-field error on blur and kept it while typing spaces. Today, errors appear on submit and clear on any edit. Use a trim-aware validator because [`Required` accepts whitespace](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useForm.tsx#L23-L32). Use `reset({ question: value })` for [Edit Question and Ask Another Question](../src/ask-glossary.test.tsx#L426-L477).
- **Keep file selection and activation separate.** An abortable `usePromise` could [preview the selected file](../src/create-glossary-file.tsx#L31-L60) with `execute` set to false for an empty path. Include a selection counter in the hook arguments so choosing the same path after repair retries validation. Hide stale counts on clear or change. [Activation](../src/create-glossary-file.tsx#L62-L88) must still [reread the file before saving the path](../src/create-glossary-file.test.tsx#L68-L104).

## What to keep in GlossaryGo

- **Term validation.** [The shared validator](../src/components/term-form-logic.ts#L59-L77) trims the term, preserves definition whitespace and rejects blank fields. [Quick Add](../src/quick-add-term-logic.ts#L24-L32) needs these rules outside React.
- **Selected path.** [`useLocalStorage`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useLocalStorage.ts#L25-L63) expects JSON, catches write failures and exposes no read error. [The existing functions](../src/glossary/select-glossary-file.ts#L6-L14) store a raw path, [propagate failed writes](../src/glossary/select-glossary-file.test.ts#L88-L98) and also serve Quick Add and Reveal outside React.
- **Private data.** [`withCache`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/cache.ts#L32-L55), [`useCachedPromise`](https://developers.raycast.com/utilities/react-hooks/usecachedpromise) and [`useCachedState`](https://developers.raycast.com/utilities/react-hooks/usecachedstate) persist results across sessions. [Reloads reread the file](../src/glossary/glossary-source-cache.test.ts#L9-L46) and reuse an exact source match. A JSON round trip loses the [identity attached to each term in a `WeakMap`](../src/glossary/entry-identity.ts#L15-L20), making [identical siblings ambiguous](../src/glossary/entry-identity.ts#L57-L69). Keep the synchronous, [200-entry Markdown cache](../src/utils/definition-markdown-cache.ts#L3-L34) in memory too.
- **Recent terms.** [`useFrecencySorting`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useFrecencySorting.ts#L118-L180) persists frequency-weighted rankings, while GlossaryGo keeps [up to 20 entries](../src/hooks/recent-terms.ts#L5-L15) ordered by [last successful copy](../src/search-term.test.tsx#L131-L156). [Changing the file or reopening Search Term clears this history](../src/search-term.test.tsx#L214-L229).
- **AI streaming.** [`useAI` in streaming mode](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useAI.ts#L43-L64) accumulates chunks and discards the resolved answer. [Ask Glossary replaces chunks with the final answer](../src/ask-glossary.test.tsx#L147-L176). Keep [disclosure and cancellation](../src/ask-glossary.tsx#L57-L108), [access checks](../src/ask-glossary-logic.ts#L63-L105) and the [32 KiB context limit](../src/ask-glossary-context.ts#L3-L4).

## What the prototypes showed

The comparison used temporary copies of commit `e6a39ca`, [locked dependencies](../bun.lock#L221), `bun run test` and the [Raycast API stub](../vitest.config.ts#L7). Line counts include `glossary-target-view.tsx`, `use-glossary.ts` and `ask-glossary.tsx` after formatting. The prototypes stayed outside the repository.

| Variant                                                               | Lines across the three files | Strict Mode read requests on mount | Existing tests |
| --------------------------------------------------------------------- | ---------------------------: | ---------------------------------- | -------------: |
| Current code                                                          |                          355 | 1                                  |     493 passed |
| Both `usePromise` changes plus `useForm` for Ask                      |                          311 | 2, first aborted                   |     493 passed |
| Recommended version with the cancellation check and original Ask form |                          326 | 1                                  |     493 passed |

Four temporary tests covered a delayed file switch, retry after a storage failure, Strict Mode read counts and blank-question validation. All three versions hid the old file immediately, ignored the late response and recovered on Retry. Only these extra tests exposed the changes in read counts and validation timing.

The final prototype passed ESLint on the two changed files. `tsc --noEmit` still reported 50 existing diagnostics, down from 51 because the controller ref gained an explicit initial value. These were local tests with synthetic input. Native Raycast behavior remains unverified.
