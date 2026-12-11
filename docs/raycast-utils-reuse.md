# Where GlossaryGo can reuse `@raycast/utils`

[KYR-136](https://linear.app/kyrylo1/issue/KYR-136/research-raycastutils-reuse-opportunities-in-glossarygo) · Reviewed against [the locked version, 2.3.3](../bun.lock#L221).

**Start with [`usePromise`](https://developers.raycast.com/utilities/react-hooks/usepromise) for file selection lookup and Search Term reloads.** The [installed dependency](../package.json#L82) can handle retries and obsolete requests while GlossaryGo keeps control of file access, validation and recent terms. A temporary prototype of these two changes removed **29 lines** and passed **all 493 existing tests**.

## 1. Resolve the active file for Search Term and Add Term

[GlossaryTargetView](../src/components/glossary-target-view.tsx#L12-L51) tracks attempts, serializes a key and ignores obsolete completions. Move the lookup into a child keyed by the `glossaryFile` preference. Call `usePromise(getGlossaryTarget, [], { onError })` there and wire **Retry** to `revalidate`.

Show the loading view before checking for a result. A new key removes the previous file’s actions immediately, even though [the hook retains previous data while loading](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L165-L199). Supply an `onError` callback to suppress the default toast and keep the inline error view. Preserve [Retry without fallback](../src/selected-glossary-commands.test.tsx#L76-L87) and test a delayed preference switch. The prototype reduced this file from 52 to 46 lines.

## 2. Simplify Search Term reloads

Replace the [request counter, cancellation and queued effect](../src/hooks/use-glossary.ts#L42-L89) with the hook’s [latest-call handling](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L271-L284) and [unmount cancellation](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L356-L374).

In React Strict Mode, the first prototype called the mocked source reader twice and aborted the first request. Capture the signal, wait one microtask and check for cancellation before reading. This restored a single call and reduced the file from 128 to 105 lines. Here is the tested body of `useGlossaryReload`.

```ts
const abortable = useRef<AbortController | null>(null);
const { revalidate } = usePromise(
  async (path: string) => {
    const signal = abortable.current?.signal;
    await Promise.resolve();
    signal?.throwIfAborted();
    dispatch({ type: "loadStarted" });
    return sourceCache.load(path, signal);
  },
  [glossaryFile],
  {
    abortable,
    onData: (terms) => dispatch({ terms, type: "loadSucceeded" }),
    onError: (error) => dispatchLoadError(error, dispatch),
  },
);
useEffect(() => (): void => sourceCache.clear(), [glossaryFile, sourceCache]);
return useCallback(async (): Promise<void> => {
  await revalidate();
}, [revalidate]);
```

The effect clears the cache on path change and unmount. The [reducer](../src/hooks/glossary-reducer.ts#L24-L55) still handles missing files, safe errors and copies completed during reload. Awaiting `revalidate()` makes [navigation wait for refresh](../src/search-term.tsx#L486-L497). [`mutate`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/usePromise.ts#L335-L344) revalidates by default even after a failed write and normally returns before a view refresh finishes. Preserve the [cancellation and post-save tests](../src/search-term.test.tsx#L38-L110).

## Other opportunities

- **Keep the current Ask Glossary field unless earlier validation is desirable.** [Add and Edit](../src/components/term-form.tsx#L106-L129) already use [`useForm`](https://developers.raycast.com/utilities/react-hooks/useform). Applying it to [Ask](../src/ask-glossary.tsx#L129-L146) saved ten lines, but [the hook](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useForm.tsx#L199-L214) showed a blank-field error on blur and kept it while typing spaces. Today, errors appear on submit and clear on any edit. Use a trim-aware validator because [`Required` accepts whitespace](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useForm.tsx#L23-L32). Use `reset({ question: value })` for [Edit Question and Ask Another Question](../src/ask-glossary.test.tsx#L426-L477).
- **Keep file selection and activation separate.** An abortable `usePromise` could [preview the selected file](../src/create-glossary-file.tsx#L31-L60) with `execute` set to false for an empty path. Include a selection counter in the hook arguments so choosing the same path after repair retries validation. Hide stale counts on clear or change. [Activation](../src/create-glossary-file.tsx#L62-L88) must still [reread the file before saving the path](../src/create-glossary-file.test.tsx#L68-L104).
- **Share failure handling for file actions.** [Search](../src/search-term.tsx#L34-L36), [Copy](../src/utils/copy-with-feedback.ts#L12-L15) and [Reveal](../src/components/reveal-glossary-file-action.tsx#L16-L19) already call `showFailureToast`. Reuse the Search wrapper for failed attempts to open file selection, which [Term Form](../src/components/term-form.tsx#L34-L36) and [Quick Add](../src/quick-add-term.ts#L8-L10) silently ignore. Pass a safe string as the first argument to `showFailureToast`. Overriding the message alone leaves the original stack available when the user chooses [Copy Logs or Report Error](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/showFailureToast.ts#L34-L80). Keep [custom recovery actions](../src/components/term-form.tsx#L38-L67) for save failures and conflicts.

## What to keep in GlossaryGo

- **Term validation.** [The shared validator](../src/components/term-form-logic.ts#L59-L77) trims the term, preserves definition whitespace and rejects blank fields. [Quick Add](../src/quick-add-term-logic.ts#L24-L32) needs these rules outside React.
- **Selected path.** [`useLocalStorage`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useLocalStorage.ts#L25-L63) expects JSON, catches write failures and exposes no read error. [The existing functions](../src/glossary/select-glossary-file.ts#L6-L14) store a raw path, [propagate failed writes](../src/glossary/select-glossary-file.test.ts#L88-L98) and also serve Quick Add and Reveal outside React.
- **Private data.** [`withCache`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/cache.ts#L32-L55), [`useCachedPromise`](https://developers.raycast.com/utilities/react-hooks/usecachedpromise) and [`useCachedState`](https://developers.raycast.com/utilities/react-hooks/usecachedstate) persist results across sessions. [Reloads reread the file](../src/glossary/glossary-source-cache.test.ts#L9-L46) and reuse an exact source match. A JSON round trip loses the [identity attached to each term in a `WeakMap`](../src/glossary/entry-identity.ts#L15-L20), making [identical siblings ambiguous](../src/glossary/entry-identity.ts#L57-L69). Keep the synchronous, [200-entry Markdown cache](../src/utils/definition-markdown-cache.ts#L3-L34) in memory too.
- **Recent terms.** [`useFrecencySorting`](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useFrecencySorting.ts#L118-L180) persists frequency-weighted rankings, conflicting with [20 session-only entries ordered by last successful copy](../README.md#L131-L144).
- **AI streaming.** [`useAI` in streaming mode](https://github.com/raycast/utils/blob/0d3bbcf09eafee508f450f14a855a418308b3309/src/useAI.ts#L43-L64) accumulates chunks and discards the resolved answer. [Ask Glossary replaces chunks with the final answer](../src/ask-glossary.test.tsx#L147-L176). Keep [disclosure and cancellation](../src/ask-glossary.tsx#L57-L108), [access checks](../src/ask-glossary-logic.ts#L63-L105) and the [32 KiB context limit](../src/ask-glossary-context.ts#L3-L4).

## What the prototypes showed

The comparison used temporary copies of commit `e6a39ca`, [locked dependencies](../bun.lock#L221), `bun run test` and the [Raycast API stub](../vitest.config.ts#L7). Line counts include `glossary-target-view.tsx`, `use-glossary.ts` and `ask-glossary.tsx` after formatting. The prototypes stayed outside the repository.

| Variant                                                               | Lines across the three files | Strict Mode read requests on mount | Existing tests |
| --------------------------------------------------------------------- | ---------------------------: | ---------------------------------- | -------------: |
| Current code                                                          |                          355 | 1                                  |     493 passed |
| Both `usePromise` changes plus `useForm` for Ask                      |                          311 | 2, first aborted                   |     493 passed |
| Recommended version with the cancellation check and original Ask form |                          326 | 1                                  |     493 passed |

Four temporary tests covered a delayed file switch, retry after a storage failure, Strict Mode read counts and blank-question validation. All three versions hid the old file immediately, ignored the late response and recovered on Retry. Only these extra tests exposed the changes in read counts and validation timing.

The recommended version passed ESLint on the two changed files. `tsc --noEmit` still reported 50 existing diagnostics, down from 51 because the [controller ref](../src/hooks/use-glossary.ts#L47) gained an explicit initial value. These were local tests with synthetic input. Native Raycast behavior remains unverified.
