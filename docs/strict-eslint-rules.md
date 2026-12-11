# Stricter ESLint rules for GlossaryGo

## Recommended order

Keep [GlossaryGo’s flat ESLint config](../eslint.config.js) and the [existing CI lint command](../.github/workflows/ci.yml). Raycast supplies the base config, TypeScript project service already provides type information, and React Hooks uses its recommended preset. These changes need no new dependencies.

1. **Check promises first.** Pair `@typescript-eslint/no-floating-promises` and `@typescript-eslint/await-thenable` with the existing `@typescript-eslint/no-misused-promises` rule. This catches unhandled async work and accidental awaits of non-thenables. Both rules come from `recommendedTypeChecked`. The trial also checked custom thenables and rejected `void` as a way to silence floating promises.
2. **Tighten React checks next.** Make `react-hooks/exhaustive-deps` an error to prevent stale closures. Add `react/jsx-key` and `react/jsx-no-duplicate-props` for list identity and conflicting props. Run `bun run lint` after each group. Neither group required source changes in the trial.
3. **Defer the full typed presets.** Review the unsafe values and compiler diagnostics below before widening enforcement. The other clean overrides are optional follow-ups.

[KYR-58](https://linear.app/kyrylo1/issue/KYR-58/replace-eslint-with-oxlint-and-add-oxfmt) migrated **GraphQL Schema Chat** to Oxlint and Oxfmt. [KYR-60](https://linear.app/kyrylo1/issue/KYR-60/strengthen-oxlint-rules-and-add-react-linting) then used GlossaryGo as a reference for supported Oxlint rules and added React and Hooks coverage there. Both decisions apply to GraphQL Schema Chat. For GlossaryGo, keep `bun run lint` running Raycast’s ESLint and Prettier checks.

## Strict rules available in the current dependencies

The following overrides produced **zero diagnostics across all 108 TypeScript and TSX files at `e2a4fc3`**.

- **Async correctness.** Enable `@typescript-eslint/no-floating-promises` with `ignoreVoid: false` and `checkThenables: true`. Enable `@typescript-eslint/await-thenable` and `@typescript-eslint/return-await` with `error-handling-correctness-only`. Enable `@typescript-eslint/use-unknown-in-catch-callback-variable` to require narrowing for Promise rejection values. [Floating promises](https://typescript-eslint.io/rules/no-floating-promises/) · [Awaiting thenables](https://typescript-eslint.io/rules/await-thenable/) · [Awaiting returns](https://typescript-eslint.io/rules/return-await/) · [Unknown catch callback variables](https://typescript-eslint.io/rules/use-unknown-in-catch-callback-variable/)
- **Core correctness.** Enable `@typescript-eslint/no-base-to-string` to catch accidental default object stringification, `no-promise-executor-return` to catch ignored executor return values, and `no-useless-assignment` to catch assignments whose values are never read. [Object stringification](https://typescript-eslint.io/rules/no-base-to-string/) · [Promise executors](https://eslint.org/docs/latest/rules/no-promise-executor-return) · [Unused assignments](https://eslint.org/docs/latest/rules/no-useless-assignment)
- **React correctness.** Promote `react-hooks/exhaustive-deps` from warning to error. Enable `react/jsx-key` and `react/jsx-no-duplicate-props` as errors. The JSX trial set `settings.react.version` to `"detect"`. [Hook dependencies](https://react.dev/reference/eslint-plugin-react-hooks/lints/exhaustive-deps) · [JSX keys](https://github.com/jsx-eslint/eslint-plugin-react/blob/master/docs/rules/jsx-key.md) · [Duplicate JSX props](https://github.com/jsx-eslint/eslint-plugin-react/blob/master/docs/rules/jsx-no-duplicate-props.md)
- **ESLint directives.** Enable `linterOptions.reportUnusedInlineConfigs` and promote `reportUnusedDisableDirectives` to error. These checks flag redundant inline configurations and stale suppression comments. [ESLint configuration](https://eslint.org/docs/latest/use/configure/configuration-files)

## Rules that need cleanup or narrower scope

- `@typescript-eslint/no-deprecated` reported 13 test-related occurrences. Twelve refer to Vitest’s `toThrowError` alias and one to Raycast’s `KeyboardShortcut` type in the test stub. [Rule docs](https://typescript-eslint.io/rules/no-deprecated/)
- `@typescript-eslint/no-unsafe-type-assertion` reported six unsafe assertions in test files and zero elsewhere. It can start with production source. [Rule docs](https://typescript-eslint.io/rules/no-unsafe-type-assertion/)
- `@typescript-eslint/no-unnecessary-condition` reported 12 findings including valid checks of `AbortSignal.aborted` after asynchronous calls in [Ask Glossary logic](../src/ask-glossary-logic.ts#L82). Review those findings before enforcing the rule. `@typescript-eslint/no-misused-spread` flagged both [indentation made of spaces and tabs](../src/utils/render-plain-text-as-markdown.ts#L10) and [a search query](../src/hooks/search.ts#L105). `@typescript-eslint/strict-boolean-expressions` reported 36 findings. [Condition analysis](https://typescript-eslint.io/rules/no-unnecessary-condition/) · [Spread operands](https://typescript-eslint.io/rules/no-misused-spread/) · [Boolean conditions](https://typescript-eslint.io/rules/strict-boolean-expressions/)
- `vitest/no-duplicate-hooks` produced zero findings in test files. `vitest/no-conditional-in-test` produced 17 findings and `vitest/prefer-strict-equal` produced 302. [Vitest plugin rules](https://github.com/vitest-dev/eslint-plugin-vitest#rules)

Enabling the 18 inactive rules from `recommendedTypeChecked` produced **123 diagnostics in 12 files**. Enabling the 42 inactive rules from `strictTypeChecked` produced **292 diagnostics in 50 files**. Those comparisons preserved existing rule settings. The five unsafe-`any` rules account for 116 findings in each trial. At `7350bec`, both standalone TypeScript versions reported 51 compiler diagnostics, including missing `Promise.withResolvers` library declarations and YAML sequence-node typing errors. Recheck compiler errors and fix unresolved types before enabling the whole unsafe-`any` family. [Shared config guidance](https://typescript-eslint.io/linting/configs/) · [Typed linting](https://typescript-eslint.io/getting-started/typed-linting/)

## Existing file length rule

ESLint’s effective config leaves `max-lines` unset for ordinary source files, including `src/glossary/glossary.ts`. At the existing 350-line limit, replacing `src/**/*.{ts}` with `src/**/*.ts` reports two files. Using `src/**/*.{ts,tsx}` reports five. [ESLint file patterns](https://eslint.org/docs/latest/use/configure/configuration-files)

## Earlier React Doctor trial at `7350bec`

The original trial installed React Doctor in a temporary directory. Its ESLint adapter worked with the flat config. Defer adding this dependency until the stream lifecycle is verified. [React Doctor’s ESLint and Oxlint guide](https://www.react.doctor/docs/configuration/eslint-and-oxlint-plugins)

The `recommended` preset in `eslint-plugin-react-doctor@0.9.23` enabled 566 rules. Across all 104 source and test files it reported **one error and two warnings**. Scoping the preset to production source produced the same three findings.

| Rule                                | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react-doctor/effect-needs-cleanup` | Error    | Ask Glossary attaches a `data` listener and aborts active requests on unmount. Verify that the stream releases the listener after settling or aborting. [Ask Glossary’s AI adapter](../src/ask-glossary.tsx#L155) · [Raycast AI API](https://developers.raycast.com/api-reference/ai) · [Rule docs](https://www.react.doctor/docs/rules/react-doctor/effect-needs-cleanup) |
| `react-doctor/js-hoist-intl`        | Warning  | [Entry identity capture](../src/glossary/entry-identity.ts#L16) previously recreated a collator on each call. The collator now lives at module scope. [Rule docs](https://react.doctor/docs/rules/react-doctor/js-hoist-intl)                                                                                                                                              |
| `react-doctor/js-set-map-lookups`   | Warning  | [Recent term resolution](../src/hooks/recent-terms.ts#L39) scans the results array for duplicates inside a loop. History is capped at 20 entries. [Rule docs](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)                                                                                                                                             |

The production-only override below downgraded the stream diagnostic to a warning and reported zero errors and three warnings on that earlier revision.

```js
const reactDoctor = require("eslint-plugin-react-doctor").default;

// Add this object to the existing defineConfig array.
const reactDoctorConfig = {
  ...reactDoctor.configs.recommended,
  files: ["src/**/*.{ts,tsx}"],
  ignores: ["src/**/*.test.{ts,tsx}", "src/test/**", "src/**/*-test-*.{ts,tsx}", "src/benchmarks/**"],
  rules: {
    ...reactDoctor.configs.recommended.rules,
    "react-doctor/effect-needs-cleanup": "warn",
  },
};
```

## Verification

For [KYR-135](https://linear.app/kyrylo1/issue/KYR-135/research-stricter-eslint-rules-for-glossarygo), `bun run lint` passed at `e2a4fc3` with one Raycast manifest warning about the capitalization of “Open With”. ESLint itself reported no baseline diagnostics. The comparisons used ESLint 10.16.0 and typescript-eslint 8.75.0. Each temporary flat config extended the repository config and ran with `bun run eslint --config <temporary-config> 'src/**/*.{ts,tsx}'`. Vitest overrides matched only `*.test.ts` and `*.test.tsx`. Preset comparisons added only rules inactive in `bun run eslint --print-config src/search-term.tsx`. The React Doctor and standalone compiler results above are historical.
