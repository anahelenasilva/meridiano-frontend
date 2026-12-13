import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

const DATE_FORMAT_MESSAGE =
  "Format a date a person reads with src/utils/meridiano-day.ts (formatMeridiano, meridianoDayString, localDayString), so it shows the Meridiano Day and not the browser's zone.";

// Browser globals that read like local variables, from the
// confusing-browser-globals list, plus `origin`. A bare `status` or `event`
// left behind by a removed local still type-checks against lib.dom.d.ts.
const CONFUSING_BROWSER_GLOBALS = [
  "addEventListener",
  "blur",
  "close",
  "closed",
  "confirm",
  "defaultStatus",
  "defaultstatus",
  "event",
  "external",
  "find",
  "focus",
  "frameElement",
  "frames",
  "history",
  "innerHeight",
  "innerWidth",
  "length",
  "location",
  "locationbar",
  "menubar",
  "moveBy",
  "moveTo",
  "name",
  "onblur",
  "onerror",
  "onfocus",
  "onload",
  "onresize",
  "onunload",
  "open",
  "opener",
  "opera",
  "origin",
  "outerHeight",
  "outerWidth",
  "pageXOffset",
  "pageYOffset",
  "parent",
  "print",
  "removeEventListener",
  "resizeBy",
  "resizeTo",
  "screen",
  "screenLeft",
  "screenTop",
  "screenX",
  "screenY",
  "scroll",
  "scrollbars",
  "scrollBy",
  "scrollTo",
  "scrollX",
  "scrollY",
  "self",
  "status",
  "statusbar",
  "stop",
  "toolbar",
  "top",
];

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
// ESLint keeps one `no-restricted-syntax` setting per file, a later block
// replaces an earlier one. Each block below lists every selector its files get.
const DATE_SYNTAX = [
  ...["toLocaleDateString", "toLocaleString", "toLocaleTimeString"].map((method) => ({
    selector: `CallExpression[callee.property.name='${method}']`,
    message: `${method}() on a Date reads the browser's zone. ${DATE_FORMAT_MESSAGE} To format a number, use Intl.NumberFormat.`,
  })),
  {
    selector: "NewExpression[callee.object.name='Intl'][callee.property.name='DateTimeFormat']",
    message: `Intl.DateTimeFormat defaults to the browser's zone. ${DATE_FORMAT_MESSAGE}`,
  },
];
const KEY_SYNTAX = KEY_SITES.flatMap((site) =>
  KEY_WRAPPERS.map((wrapper) => ({
    selector: `${site} > ${wrapper}${LITERAL_KEY}`,
    message: LITERAL_KEY_MESSAGE,
  })),
);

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
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        ...CONFUSING_BROWSER_GLOBALS.map((name) => ({
          name,
          message: `Use window.${name} if you mean the browser global; a bare \`${name}\` is usually a local that is no longer declared.`,
        })),
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "date-fns", importNames: ["format"], message: DATE_FORMAT_MESSAGE },
            { name: "date-fns/format", message: DATE_FORMAT_MESSAGE },
          ],
        },
      ],
      // Every query key comes from src/hooks/queryKeys.ts.
      "no-restricted-syntax": ["error", ...DATE_SYNTAX, ...KEY_SYNTAX],
    },
  },
  {
    // Tests may spell keys out, since pinning a key's shape is what some of
    // them check. The key module is where the arrays are written.
    files: ["src/**/*.test.{ts,tsx}", "src/hooks/queryKeys.ts"],
    rules: { "no-restricted-syntax": ["error", ...DATE_SYNTAX] },
  },
  {
    // The Meridiano Day module is the one place that formats dates.
    files: ["src/utils/meridiano-day.ts"],
    rules: {
      "no-restricted-imports": "off",
      "no-restricted-syntax": ["error", ...KEY_SYNTAX],
    },
  },
  {
    // Node scripts: the shared sign-in module and the skills' helpers run
    // under node, not in the browser.
    files: ["e2e/**/*.mjs", ".claude/**/*.mjs"],
    languageOptions: { globals: globals.node },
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
