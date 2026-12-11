# Stricter ESLint rules for GlossaryGo

## React Doctor

React Doctor’s ESLint adapter fits the existing flat config. For adoption, install it with `bun add -d eslint-plugin-react-doctor` and start with the framework-agnostic `recommended` preset scoped to production TypeScript. Keep the existing React Hooks rules for hook correctness and the TypeScript rules for typed checks. [React Doctor’s ESLint and Oxlint guide](https://www.react.doctor/docs/configuration/eslint-and-oxlint-plugins)

The `recommended` preset in `eslint-plugin-react-doctor@0.9.23` enabled 566 rules. Across all 104 source and test files it reported **one error and two warnings**. Scoping the preset to production source produced the same three findings.

| Rule                                | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `react-doctor/effect-needs-cleanup` | Error    | Ask Glossary attaches a `data` listener and aborts active requests on unmount. Verify that the stream releases the listener after settling or aborting. [Ask Glossary’s AI adapter](../src/ask-glossary.tsx#L153) · [Raycast AI API](https://developers.raycast.com/api-reference/ai) · [Rule docs](https://www.react.doctor/docs/rules/react-doctor/effect-needs-cleanup) |
| `react-doctor/js-hoist-intl`        | Warning  | [Entry identity capture](../src/glossary/entry-identity.ts#L20) recreates a collator with constant locale and options on each call. [Rule docs](https://react.doctor/docs/rules/react-doctor/js-hoist-intl)                                                                                                                                                                |
| `react-doctor/js-set-map-lookups`   | Warning  | [Recent term resolution](../src/hooks/recent-terms.ts#L35) scans the results array for duplicates inside a loop. The practical cost depends on history size. [Rule docs](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)                                                                                                                                  |

For a staged rollout, register the preset in the existing `defineConfig` array and downgrade the stream diagnostic to a warning while its lifecycle is verified. The example below reported zero errors and three warnings.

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

## Strict rules available in the current dependencies

The following overrides produced **zero diagnostics across all 104 files**.

- **Async correctness.** Enable `@typescript-eslint/no-floating-promises` with `ignoreVoid: false` and `checkThenables: true`. Enable `@typescript-eslint/await-thenable` and `@typescript-eslint/return-await` with `error-handling-correctness-only`. Enable `@typescript-eslint/use-unknown-in-catch-callback-variable` to require narrowing for Promise rejection values. [Floating promises](https://typescript-eslint.io/rules/no-floating-promises/) · [Awaiting thenables](https://typescript-eslint.io/rules/await-thenable/) · [Awaiting returns](https://typescript-eslint.io/rules/return-await/) · [Unknown catch callback variables](https://typescript-eslint.io/rules/use-unknown-in-catch-callback-variable/)
- **Core correctness.** Enable `@typescript-eslint/no-base-to-string` to catch accidental default object stringification, `no-promise-executor-return` to catch ignored executor return values, and `no-useless-assignment` to catch assignments whose values are never read. [Object stringification](https://typescript-eslint.io/rules/no-base-to-string/) · [Promise executors](https://eslint.org/docs/latest/rules/no-promise-executor-return) · [Unused assignments](https://eslint.org/docs/latest/rules/no-useless-assignment)
- **React correctness.** Promote `react-hooks/exhaustive-deps` from warning to error. Enable `react/jsx-key` and `react/jsx-no-duplicate-props` as errors. The JSX trial set `settings.react.version` to `"detect"`. [Hook dependencies](https://react.dev/reference/eslint-plugin-react-hooks/lints/exhaustive-deps) · [JSX keys](https://github.com/jsx-eslint/eslint-plugin-react/blob/master/docs/rules/jsx-key.md) · [Duplicate JSX props](https://github.com/jsx-eslint/eslint-plugin-react/blob/master/docs/rules/jsx-no-duplicate-props.md)
- **ESLint directives.** Enable `linterOptions.reportUnusedInlineConfigs` and promote `reportUnusedDisableDirectives` to error. These checks flag redundant inline configurations and stale suppression comments. [ESLint configuration](https://eslint.org/docs/latest/use/configure/configuration-files)

## Rules that need cleanup or narrower scope

- `@typescript-eslint/no-deprecated` reported 13 test-related occurrences. Twelve refer to Vitest’s `toThrowError` alias and one to Raycast’s `KeyboardShortcut` type in the test stub. [Rule docs](https://typescript-eslint.io/rules/no-deprecated/)
- `@typescript-eslint/no-unsafe-type-assertion` reported five narrowing casts in test files and zero elsewhere. It can start with production source. [Rule docs](https://typescript-eslint.io/rules/no-unsafe-type-assertion/)
- `@typescript-eslint/no-unnecessary-condition` reported 14 findings including valid checks of `AbortSignal.aborted` after asynchronous calls in [Ask Glossary logic](../src/ask-glossary-logic.ts#L78). Review those findings before enforcing the rule. `@typescript-eslint/no-misused-spread` produced one diagnostic on a string that only contains spaces and tabs. `@typescript-eslint/strict-boolean-expressions` reported 36 findings. [Condition analysis](https://typescript-eslint.io/rules/no-unnecessary-condition/) · [Spread operands](https://typescript-eslint.io/rules/no-misused-spread/) · [Boolean conditions](https://typescript-eslint.io/rules/strict-boolean-expressions/)
- `vitest/no-duplicate-hooks` produced zero findings in test files. `vitest/no-conditional-in-test` produced 15 findings and `vitest/prefer-strict-equal` produced 296. [Vitest plugin rules](https://github.com/vitest-dev/eslint-plugin-vitest#rules)

Enabling the 18 inactive rules from `recommendedTypeChecked` produced **127 diagnostics in 12 files**. Enabling the 42 inactive rules from `strictTypeChecked` produced **284 diagnostics in 44 files**. Those comparisons preserved existing rule settings. The five unsafe-`any` rules account for 120 findings in each trial, including types the compiler could not resolve. Both standalone TypeScript versions reported 51 compiler diagnostics on this baseline, including missing `Promise.withResolvers` library declarations and YAML sequence-node typing errors. Address those compiler diagnostics before enabling the whole unsafe-`any` family. [Shared config guidance](https://typescript-eslint.io/linting/configs/) · [Typed linting](https://typescript-eslint.io/getting-started/typed-linting/)

## Existing file length rule

ESLint’s effective config leaves `max-lines` unset for ordinary source files, including `src/glossary/glossary.ts`. At the existing 350-line limit, replacing `src/**/*.{ts}` with `src/**/*.ts` reports two files. Using `src/**/*.{ts,tsx}` reports four. [ESLint file patterns](https://eslint.org/docs/latest/use/configure/configuration-files)

## Verification

`bun run lint` passed at base commit `7350bec`. The temporary comparisons used ESLint’s Node API with `overrideConfig` against `src/**/*.{ts,tsx}`, ESLint 10.16.0, typescript-eslint 8.75.0, and Node 26. React Doctor was installed in a temporary directory for the comparison. [KYR-135](https://linear.app/kyrylo1/issue/KYR-135/research-stricter-eslint-rules-for-glossarygo)
