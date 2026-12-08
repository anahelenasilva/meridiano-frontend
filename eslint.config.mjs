import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// A query key array whose first element is a string: `["articles", params]`.
const LITERAL_KEY = "ArrayExpression[elements.0.type='Literal'][elements.0.value=/.*/]";
const KEY_CALL =
  "CallExpression[callee.property.name=/^(invalidateQueries|setQueryData|getQueryData)$/]";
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
        ...[
          `Property[key.name='queryKey'] > ${LITERAL_KEY}`,
          `Property[key.name='queryKey'] > TSAsExpression > ${LITERAL_KEY}`,
          `${KEY_CALL} > ${LITERAL_KEY}`,
          `${KEY_CALL} > TSAsExpression > ${LITERAL_KEY}`,
        ].map((selector) => ({ selector, message: LITERAL_KEY_MESSAGE })),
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
