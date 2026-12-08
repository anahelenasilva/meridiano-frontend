// @vitest-environment node
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { cruise, type ICruiseResult, type IConfiguration } from "dependency-cruiser";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const config = require("../../.dependency-cruiser.cjs") as IConfiguration;

// The app's layers with one module each, wired the way docs/ARCHITECTURE.md
// allows. Every case below adds one file that breaks one rule.
const LEGAL_TREE: Record<string, string> = {
  "src/App.tsx": 'import "./pages/HomePage";',
  "src/pages/HomePage.tsx": 'import "../components/Card"; import "../hooks/useApi";',
  "src/components/Card.tsx": 'import "./ui/button"; import "../hooks/useApi"; import "../types/index";',
  "src/components/ui/button.tsx": 'import "../../lib/utils";',
  "src/hooks/useApi.ts": 'import "../services/api";',
  "src/services/api.ts": 'import "../types/index";',
  "src/contexts/AuthContext.tsx": 'import "../services/api";',
  "src/types/index.ts": "export {};",
  "src/lib/utils.ts": "export {};",
  "src/constants/messages.ts": "export {};",
  "src/components/Card.test.tsx": 'import "../services/api"; import "../pages/HomePage"; import "../test/setup";',
  "src/test/setup.ts": "export {};",
};

let baseDir: string | undefined;
const scratchDirs: string[] = [];

afterEach(() => {
  if (baseDir) rmSync(baseDir, { recursive: true, force: true });
  baseDir = undefined;
  for (const dir of scratchDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// dependency-cruiser reports resolved imports relative to the real path. When
// the temp folder sits behind a symlink (macOS: /var → /private/var), a
// symlinked baseDir turns `src/...` into `../../private/var/.../src/...`, and
// the rules anchored on `^src/` see nothing. So baseDir is the real path.
async function cruiseTree(plants: Record<string, string>, parentDir = tmpdir()) {
  baseDir = realpathSync(mkdtempSync(join(parentDir, "depcruise-")));
  for (const [path, source] of Object.entries({ ...LEGAL_TREE, ...plants })) {
    const file = join(baseDir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
  }
  // The scratch tree has no tsconfig.json; it imports by relative path.
  const options = { ...config.options };
  delete options.tsConfig;
  const result = await cruise(["src"], {
    ...options,
    baseDir,
    validate: true,
    ruleSet: { forbidden: config.forbidden },
  });
  const output = result.output as ICruiseResult;
  return output.summary.violations.map((v) => `${v.rule.name}: ${v.from}`);
}

describe(".dependency-cruiser.cjs", () => {
  it("gives every rule a comment that says what to do instead", () => {
    const rules = config.forbidden ?? [];
    expect(rules.map((r) => r.name)).toEqual([
      "no-circular",
      "fetch-wrapper-through-hooks",
      "only-app-imports-pages",
      "ui-primitives-are-leaves",
      "helpers-import-no-react-layers",
      "app-code-imports-no-tests",
    ]);
    for (const rule of rules) expect(rule.comment?.length, rule.name).toBeGreaterThan(60);
  });

  it("passes the page → query hook → fetch wrapper layering", async () => {
    expect(await cruiseTree({})).toEqual([]);
  });

  it.each([
    [
      "no-circular",
      {
        "src/utils/a.ts": 'import "./b";',
        "src/utils/b.ts": 'import "./a";',
      },
      ["no-circular: src/utils/a.ts"],
    ],
    [
      "fetch-wrapper-through-hooks",
      { "src/components/Plant.tsx": 'import "../services/api";' },
      ["fetch-wrapper-through-hooks: src/components/Plant.tsx"],
    ],
    [
      "only-app-imports-pages",
      { "src/components/Plant.tsx": 'import "../pages/HomePage";' },
      ["only-app-imports-pages: src/components/Plant.tsx"],
    ],
    [
      "ui-primitives-are-leaves",
      { "src/components/ui/plant.tsx": 'import "../../constants/messages";' },
      ["ui-primitives-are-leaves: src/components/ui/plant.tsx"],
    ],
    [
      "helpers-import-no-react-layers",
      { "src/utils/plant.ts": 'import "../components/Card";' },
      ["helpers-import-no-react-layers: src/utils/plant.ts"],
    ],
    [
      "app-code-imports-no-tests",
      { "src/components/Plant.tsx": 'import "./Card.test";' },
      ["app-code-imports-no-tests: src/components/Plant.tsx"],
    ],
  ])("fails %s on a planted import", async (_rule, plants, expected) => {
    expect((await cruiseTree(plants)).sort()).toEqual(expected);
  });

  it("reports src/ paths when the temp folder is reached through a symlink", async () => {
    const realParent = mkdtempSync(join(tmpdir(), "depcruise-real-"));
    const linkedParent = `${realParent}-link`;
    scratchDirs.push(realParent, linkedParent);
    symlinkSync(realParent, linkedParent, "dir");

    const violations = await cruiseTree(
      {
        "src/components/Plant.tsx": 'import "../services/api";',
        "src/utils/a.ts": 'import "./b";',
        "src/utils/b.ts": 'import "./a";',
      },
      linkedParent,
    );

    expect(violations.sort()).toEqual([
      "fetch-wrapper-through-hooks: src/components/Plant.tsx",
      "no-circular: src/utils/a.ts",
    ]);
  });
});
