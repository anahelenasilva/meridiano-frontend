// @vitest-environment node
import { ESLint, type Linter } from "eslint";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const eslint = new ESLint({ cwd: fileURLToPath(new URL("../..", import.meta.url)) });

async function errorsFor(filePath: string, code: string): Promise<Linter.LintMessage[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.severity === 2);
}

// The first lint loads ESLint and its plugins, seconds of work on a busy machine.
// It runs here so that load does not count against the first test's 5s timeout.
beforeAll(() => errorsFor("src/pages/PlantedPage.tsx", ""), 60_000);

const MERIDIANO_DAY = "src/utils/meridiano-day.ts";

describe("date formatting goes through the Meridiano Day module", () => {
  it("fails on importing format from date-fns in a page, naming the module", async () => {
    const errors = await errorsFor(
      "src/pages/PlantedPage.tsx",
      'import { format } from "date-fns";\nexport const label = format(new Date(), "MMM d");\n',
    );

    expect(errors.map((e) => e.ruleId)).toEqual(["no-restricted-imports"]);
    expect(errors[0].message).toContain(MERIDIANO_DAY);
  });

  it.each(["toLocaleDateString", "toLocaleString", "toLocaleTimeString"])(
    "fails on a %s() call in a page, naming the module",
    async (method) => {
      const errors = await errorsFor(
        "src/pages/PlantedPage.tsx",
        `export const label = new Date().${method}();\n`,
      );

      expect(errors.map((e) => e.ruleId)).toEqual(["no-restricted-syntax"]);
      expect(errors[0].message).toContain(MERIDIANO_DAY);
    },
  );

  it("fails on importing format from the date-fns/format subpath", async () => {
    const errors = await errorsFor(
      "src/pages/PlantedPage.tsx",
      'import { format } from "date-fns/format";\nexport const label = format(new Date(), "MMM d");\n',
    );

    expect(errors.map((e) => e.ruleId)).toEqual(["no-restricted-imports"]);
    expect(errors[0].message).toContain(MERIDIANO_DAY);
  });

  it("fails on a new Intl.DateTimeFormat in a page, naming the module", async () => {
    const errors = await errorsFor(
      "src/pages/PlantedPage.tsx",
      'export const label = new Intl.DateTimeFormat("en-US").format(new Date());\n',
    );

    expect(errors.map((e) => e.ruleId)).toEqual(["no-restricted-syntax"]);
    expect(errors[0].message).toContain(MERIDIANO_DAY);
  });

  it("points a number's toLocaleString() at Intl.NumberFormat, which it lets through", async () => {
    const [banned] = await errorsFor("src/pages/PlantedPage.tsx", "export const count = (1234).toLocaleString();\n");
    const allowed = await errorsFor(
      "src/pages/PlantedPage.tsx",
      'export const count = new Intl.NumberFormat("en-US").format(1234);\n',
    );

    expect(banned.message).toContain("Intl.NumberFormat");
    expect(allowed).toEqual([]);
  });

  it("still lets date-fns helpers other than format through", async () => {
    const errors = await errorsFor(
      "src/hooks/PlantedHook.ts",
      'import { subDays } from "date-fns";\nexport const yesterday = subDays(new Date(), 1);\n',
    );

    expect(errors).toEqual([]);
  });

  it("allows both in the Meridiano Day module itself", async () => {
    const errors = await errorsFor(
      MERIDIANO_DAY,
      'import { format } from "date-fns";\nexport const a = format(new Date(), "yyyy");\nexport const b = new Date().toLocaleDateString();\n',
    );

    expect(errors).toEqual([]);
  });
});

describe("DOM globals that read like local variables", () => {
  it.each(["status", "event", "name", "origin"])("fails on a bare read of %s in a component", async (global) => {
    const errors = await errorsFor(
      "src/components/Planted.tsx",
      `export function Planted() {\n  return <p>{String(${global})}</p>;\n}\n`,
    );

    expect(errors.map((e) => e.ruleId)).toEqual(["no-restricted-globals"]);
  });

  it("lets a declared local of the same name and window.status through", async () => {
    const errors = await errorsFor(
      "src/components/Planted.tsx",
      "export function Planted({ status }: { status: string }) {\n  return <p>{status}{window.status}</p>;\n}\n",
    );

    expect(errors).toEqual([]);
  });
});

describe("Node scripts in e2e/ and .claude/ get the Node globals", () => {
  const NODE_SCRIPT = "export const token = process.env.TOKEN ?? Buffer.from('x').toString();\nconsole.log(token);\n";

  it.each(["e2e/planted.mjs", ".claude/skills/planted/planted.mjs"])(
    "lets process, Buffer and console through in %s",
    async (filePath) => {
      expect(await errorsFor(filePath, NODE_SCRIPT)).toEqual([]);
    },
  );

  it("still flags process in a browser source file", async () => {
    const errors = await errorsFor("src/planted.mjs", NODE_SCRIPT);

    expect(errors.map((e) => e.ruleId)).toContain("no-undef");
  });
});
