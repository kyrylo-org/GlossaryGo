const { registerHooks } = require("node:module");

// Keep ESLint on the supported TypeScript 6 API while the project uses the TypeScript 7 compiler.
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier.replace(/^typescript(?=\/|$)/, "@typescript/typescript6"), context),
});

const { defineConfig } = require("eslint/config");
const tsPlugin = require("@typescript-eslint/eslint-plugin");
const tsParser = require("@typescript-eslint/parser");
const raycastConfig = require("@raycast/eslint-config");
const noComments = require("eslint-plugin-no-comments");
const promise = require("eslint-plugin-promise");
const { default: reactDoctor } = require("eslint-plugin-react-doctor");
const reactHooks = require("eslint-plugin-react-hooks");
const reactRefreshModule = require("eslint-plugin-react-refresh");
const unicornModule = require("eslint-plugin-unicorn");
const vitest = require("@vitest/eslint-plugin");

const reactRefresh = reactRefreshModule.default ?? reactRefreshModule;
const unicorn = unicornModule.default ?? unicornModule;

const typescriptFiles = ["**/*.ts", "**/*.tsx"];
const testFiles = ["**/*.test.ts", "**/*.test.tsx"];

const commands = require("./package.json").commands;
const classify = (category, pattern) => ({ category, pattern });
const layer = (...categories) => ({ file: { categories } });
const allow = (from, ...to) => ({ from, allow: { to } });
const packages = (...source) => ({ module: { source } });
const raycast = packages("@raycast/api", "@raycast/utils");
const shared = layer("glossary", "repo-api", "utils");
const builtins = (...names) => names.flatMap((name) => [`node:${name}`, name]);

const boundaries = {
  files: ["src/**/*.{ts,tsx}"],
  plugins: { boundaries: require("eslint-plugin-boundaries") },
  settings: {
    "import/resolver": { typescript: { project: "./tsconfig.json" } },
    "boundaries/root-path": __dirname,
    "boundaries/files-single-match": true,
    "boundaries/files": [
      classify("test", ["src/test/**", "src/**/*.test.{ts,tsx}", "src/**/*-test-{session,utils}.{ts,tsx}"]),
      classify("manifest", "package.json"),
      classify("glossary", "src/glossary/**"),
      classify(
        "repo-api",
        "src/glossary-repo/{glossary-repo,glossary-paths,get-glossary-target,select-glossary-file}.ts",
      ),
      classify("repo", "src/glossary-repo/**"),
      classify("components", "src/components/**"),
      classify("utils", "src/utils/**"),
      ...commands.flatMap(({ name }) => [
        classify(`entry-${name}`, `src/${name}.{ts,tsx}`),
        classify(`command-${name}`, `src/commands/${name}/**`),
      ]),
    ],
  },
  rules: {
    "boundaries/no-unknown-files": "error",
    "boundaries/dependencies": [
      "error",
      {
        default: "disallow",
        checkAllOrigins: true,
        checkInternals: true,
        checkUnknownLocals: true,
        policies: [
          allow(
            layer("test"),
            layer("*"),
            raycast,
            packages("@testing-library/react", "react", "vitest", "yaml"),
            packages(...builtins("fs", "fs/promises", "os", "path")),
          ),
          allow(layer("glossary"), layer("glossary"), packages("yaml", "node:crypto", "crypto")),
          allow(
            layer("repo", "repo-api"),
            layer("repo", "repo-api", "glossary"),
            packages(...builtins("fs", "fs/promises", "path", "util", "crypto")),
          ),
          allow(layer("repo-api"), packages("@raycast/api")),
          allow(layer("utils"), layer("utils"), raycast),
          allow(layer("components"), layer("components"), shared, raycast, packages("react")),
          ...commands.flatMap(({ name, mode }) => {
            const command = layer(`command-${name}`);
            const ui = mode === "view" ? [layer("components"), packages("react")] : [];
            return [
              allow(layer(`entry-${name}`), { file: { path: `src/commands/${name}/${name}.{ts,tsx}` } }),
              allow(command, command, shared, raycast, ...ui),
            ];
          }),
        ],
      },
    ],
  },
};

module.exports = defineConfig([
  ...raycastConfig,
  boundaries,
  {
    files: commands.map(({ name }) => `src/${name}.{ts,tsx}`),
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Program:not(:has(ImportDeclaration[importKind='value'] > ImportDefaultSpecifier))",
          message: "Import the default command implementation for this Raycast entry.",
        },
      ],
    },
  },
  {
    ...reactHooks.configs.flat.recommended,
    files: typescriptFiles,
  },
  {
    ...reactDoctor.configs.recommended,
    files: typescriptFiles,
    rules: {
      ...reactDoctor.configs.recommended.rules,
      "react-doctor/no-usememo-simple-expression": "error",
      "react-doctor/prefer-module-scope-static-value": "error",
    },
  },
  {
    ignores: ["dist/**", "node_modules/**"],
  },
  {
    files: typescriptFiles,
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
        jsxPragma: null,
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      "no-comments": noComments,
      promise,
      "react-refresh": reactRefresh,
      unicorn,
      vitest,
    },
    rules: {
      "array-callback-return": "error",
      complexity: "error",
      curly: "error",
      "default-case-last": "error",
      "default-param-last": "error",
      eqeqeq: "error",
      "func-style": ["error", "expression"],
      "max-lines-per-function": "error",
      "no-alert": "error",
      "no-console": "warn",
      "no-continue": "error",
      "no-duplicate-imports": "error",
      "no-else-return": "error",
      "no-implicit-coercion": "error",
      "no-inner-declarations": "error",
      "no-inline-comments": "error",
      "no-lone-blocks": "error",
      "no-lonely-if": "error",
      "no-loop-func": "error",
      "no-multi-str": "error",
      "no-negated-condition": "error",
      "no-nested-ternary": "error",
      "no-param-reassign": "error",
      "no-return-assign": "error",
      "no-sequences": "error",
      "no-self-compare": "error",
      "no-shadow": "error",
      "no-template-curly-in-string": "error",
      "no-undef": "error",
      "no-unmodified-loop-condition": "error",
      "no-undefined": "error",
      "no-unneeded-ternary": "error",
      "no-use-before-define": "error",
      "no-useless-concat": "error",
      "no-useless-constructor": "error",
      "no-useless-return": "error",
      "no-void": "error",
      "object-shorthand": "error",
      "prefer-const": "error",
      "prefer-object-has-own": "error",
      "prefer-template": "error",
      "sort-keys": "error",
      yoda: "error",
      "no-restricted-exports": [
        "error",
        {
          restrictedNamedExports: ["default"],
        },
      ],
      "@typescript-eslint/array-type": [
        "error",
        {
          default: "array-simple",
        },
      ],
      "@typescript-eslint/ban-tslint-comment": "error",
      "@typescript-eslint/consistent-generic-constructors": "error",
      "@typescript-eslint/consistent-type-assertions": "error",
      "@typescript-eslint/consistent-type-definitions": ["error", "type"],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/explicit-function-return-type": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/no-confusing-non-null-assertion": "error",
      "@typescript-eslint/no-dynamic-delete": "error",
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/no-invalid-void-type": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/no-non-null-asserted-nullish-coalescing": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/only-throw-error": "error",
      "@typescript-eslint/prefer-find": "error",
      "@typescript-eslint/prefer-for-of": "error",
      "@typescript-eslint/prefer-function-type": "error",
      "@typescript-eslint/prefer-includes": "error",
      "@typescript-eslint/prefer-nullish-coalescing": "error",
      "@typescript-eslint/prefer-readonly": "error",
      "@typescript-eslint/require-await": "error",
      "@typescript-eslint/restrict-plus-operands": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "no-comments/disallowComments": [
        "error",
        {
          allow: ["eslint-", "@ts-expect-error", "@vitest-environment", "@ratchet-files-ignore", "/ <reference"],
        },
      ],
      "promise/always-return": "error",
      "promise/avoid-new": "error",
      "promise/catch-or-return": "error",
      "promise/no-multiple-resolved": "error",
      "promise/no-new-statics": "error",
      "promise/no-promise-in-callback": "error",
      "promise/no-return-in-finally": "error",
      "promise/no-return-wrap": "error",
      "promise/param-names": "error",
      "promise/prefer-catch": "error",
      "promise/valid-params": "error",
      "react-refresh/only-export-components": "error",
      "unicorn/consistent-assert": "error",
      "unicorn/consistent-date-clone": "error",
      "unicorn/consistent-existence-index-check": "error",
      "unicorn/empty-brace-spaces": "error",
      "unicorn/escape-case": "error",
      "unicorn/explicit-length-check": "error",
      "unicorn/no-await-in-promise-methods": "error",
      "unicorn/no-unnecessary-await": "error",
      "unicorn/no-unreadable-iife": "error",
      "unicorn/no-useless-fallback-in-spread": "error",
      "unicorn/no-useless-length-check": "error",
      "unicorn/no-useless-promise-resolve-reject": "error",
      "unicorn/no-useless-switch-case": "error",
      "unicorn/no-useless-undefined": "error",
      "unicorn/no-zero-fractions": "error",
      "unicorn/prefer-array-flat-map": "error",
      "unicorn/prefer-array-index-of": "error",
      "unicorn/prefer-array-some": "error",
      "unicorn/prefer-at": "error",
      "unicorn/prefer-bigint-literals": "error",
      "unicorn/prefer-classlist-toggle": "error",
      "unicorn/prefer-date-now": "error",
      "unicorn/prefer-dom-node-append": "error",
      "unicorn/prefer-dom-node-dataset": "error",
      "unicorn/prefer-dom-node-remove": "error",
      "unicorn/prefer-dom-node-text-content": "error",
      "unicorn/prefer-keyboard-event-key": "error",
      "unicorn/prefer-math-min-max": "error",
      "unicorn/prefer-optional-catch-binding": "error",
      "unicorn/prefer-regexp-test": "error",
      "unicorn/prefer-set-size": "error",
      "unicorn/prefer-spread": "error",
      "unicorn/prefer-string-raw": "error",
      "unicorn/prefer-string-replace-all": "error",
      "unicorn/prefer-string-slice": "error",
      "unicorn/prefer-string-starts-ends-with": "error",
      "unicorn/prefer-string-trim-start-end": "error",
      "unicorn/prefer-type-error": "error",
      "unicorn/require-array-join-separator": "error",
      "unicorn/require-number-to-fixed-digits-argument": "error",
      "unicorn/switch-case-braces": "error",
      "unicorn/text-encoding-identifier-case": "error",
      "unicorn/throw-new-error": "error",
      "unicorn/filename-case": [
        "error",
        {
          case: "kebabCase",
        },
      ],
    },
  },
  {
    files: typescriptFiles,
    ignores: ["src/glossary-repo/**", "src/test/glossary-test-utils.ts", ...testFiles],
    rules: {
      "no-restricted-imports": [
        "error",
        ...["fs", "fs/promises", "node:fs", "node:fs/promises"].map((name) => ({
          message: "File I/O goes through src/glossary-repo/.",
          name,
        })),
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "max-lines": ["error", 350],
    },
  },
  {
    files: testFiles,
    rules: {
      "vitest/expect-expect": "error",
      "vitest/hoisted-apis-on-top": "error",
      "vitest/no-commented-out-tests": "error",
      "vitest/no-conditional-expect": "error",
      "vitest/no-conditional-tests": "error",
      "vitest/no-disabled-tests": "error",
      "vitest/no-focused-tests": "error",
      "vitest/no-identical-title": "error",
      "vitest/no-import-node-test": "error",
      "vitest/no-standalone-expect": "error",
      "vitest/require-awaited-expect-poll": "error",
      "vitest/require-local-test-context-for-concurrent-snapshots": "error",
      "vitest/require-mock-type-parameters": "error",
      "vitest/require-to-throw-message": "error",
      "vitest/valid-describe-callback": "error",
      "vitest/valid-expect": "error",
      "vitest/valid-expect-in-promise": "error",
      "vitest/valid-title": "error",
      "vitest/warn-todo": "error",
    },
  },
]);
