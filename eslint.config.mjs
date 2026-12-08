import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig, globalIgnores } from "eslint/config";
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
      "no-restricted-syntax": [
        "error",
        ...["toLocaleDateString", "toLocaleString", "toLocaleTimeString"].map((method) => ({
          selector: `CallExpression[callee.property.name='${method}']`,
          message: `${method}() on a Date reads the browser's zone. ${DATE_FORMAT_MESSAGE} To format a number, use Intl.NumberFormat.`,
        })),
        {
          selector: "NewExpression[callee.object.name='Intl'][callee.property.name='DateTimeFormat']",
          message: `Intl.DateTimeFormat defaults to the browser's zone. ${DATE_FORMAT_MESSAGE}`,
        },
      ],
    },
  },
  {
    // The Meridiano Day module is the one place that formats dates.
    files: ["src/utils/meridiano-day.ts"],
    rules: { "no-restricted-imports": "off", "no-restricted-syntax": "off" },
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
