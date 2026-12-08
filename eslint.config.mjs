import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// A query key array whose first element is a string or a template literal:
// `["articles", params]`.
const LITERAL_KEY =
  "ArrayExpression:matches([elements.0.type='TemplateLiteral'], [elements.0.type='Literal'][elements.0.value=/.*/])";
// Where a query key goes: a `queryKey` property, the positional key of a
// QueryClient method, or a constant named like a key (`AUDIO_JOBS_KEY`).
const KEY_SITES = [
  "Property[key.name='queryKey']",
  "CallExpression[callee.property.name=/^(invalidateQueries|setQueryData|getQueryData|getQueryState|setQueryDefaults|getQueryDefaults)$/]",
  "VariableDeclarator[id.name=/key$/i]",
];
// The key may sit bare, or behind `as const` or `satisfies`.
const KEY_WRAPPERS = ["", "TSAsExpression > ", "TSSatisfiesExpression > "];
const LITERAL_KEY_MESSAGE =
  "Build query keys in the query key module, src/hooks/queryKeys.ts, so a renamed key is renamed everywhere.";

export default defineConfig([
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  reactRefresh.configs.vite(),
  {
    rules: {
      // The ui primitives and both contexts export helpers next to
      // components; fast refresh falls back to a reload there.
      "react-refresh/only-export-components": "warn",
    },
  },
  {
    // Every query key comes from src/hooks/queryKeys.ts. Tests may spell keys
    // out, since pinning a key's shape is what some of them check.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/hooks/queryKeys.ts", "src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...KEY_SITES.flatMap((site) =>
          KEY_WRAPPERS.map((wrapper) => ({
            selector: `${site} > ${wrapper}${LITERAL_KEY}`,
            message: LITERAL_KEY_MESSAGE,
          })),
        ),
      ],
    },
  },
  {
    // .dependency-cruiser.cjs is CommonJS: `module` and `require` are globals.
    files: ["**/*.cjs"],
    languageOptions: { sourceType: "commonjs" },
  },
  globalIgnores([
    "archive/**",
    "dist/**",
    "node_modules/**",
    ".claude/worktrees/**",
  ]),
]);
