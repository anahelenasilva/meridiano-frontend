// @ts-check
// Layering rules for the page → query hook → fetch wrapper shape in
// docs/ARCHITECTURE.md. Run with `pnpm lint:boundaries`.
const TEST = "\\.(test|test-d|spec)\\.tsx?$|^src/test/";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      comment:
        "This import closes a cycle. Move the shared code into a module both sides can import, such as src/types, src/utils or src/lib.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "fetch-wrapper-through-hooks",
      comment:
        "Only query hooks (src/hooks/), src/services/ and AuthContext may import the fetch wrapper. Call a query hook from src/hooks/useApi.ts instead, and import shared types from @/types.",
      severity: "error",
      from: {
        path: "^src/",
        pathNot: ["^src/hooks/", "^src/services/", "^src/contexts/AuthContext\\.tsx$", TEST],
      },
      to: { path: "^src/services/" },
    },
    {
      name: "only-app-imports-pages",
      comment:
        "Only src/App.tsx imports pages, to route to them. Move what you need from the page into src/components/, src/hooks/ or src/utils/.",
      severity: "error",
      from: { path: "^src/", pathNot: ["^src/App\\.tsx$", TEST] },
      to: { path: "^src/pages/" },
    },
    {
      name: "ui-primitives-are-leaves",
      comment:
        "UI primitives in src/components/ui/ import only each other and src/lib/. Pass data in through props, or build the composite outside src/components/ui/.",
      severity: "error",
      from: { path: "^src/components/ui/" },
      to: { path: "^src/", pathNot: ["^src/components/ui/", "^src/lib/"] },
    },
    {
      name: "helpers-import-no-react-layers",
      comment:
        "Helpers, types, services and hooks must not import components or pages. Move the shared piece down into src/utils/, src/lib/, src/constants/ or src/types/.",
      severity: "error",
      from: { path: "^src/(utils|lib|constants|types|services|hooks)/", pathNot: TEST },
      to: { path: "^src/(components|pages)/" },
    },
    {
      name: "app-code-imports-no-tests",
      comment:
        "App code must not import test files or src/test/. Move the shared helper into app code, or keep it in tests only.",
      severity: "error",
      from: { path: "^src/", pathNot: TEST },
      to: { path: TEST },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".jsx", ".json"],
    },
    exclude: { path: "\\.css$" },
  },
};
