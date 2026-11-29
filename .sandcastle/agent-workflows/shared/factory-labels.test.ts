import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

const workflowDir = ".github/workflows";
const workflowLabels = [
  ...new Set(
    readdirSync(path.join(root, workflowDir))
      .filter((file) => file.endsWith(".yml"))
      .flatMap((file) => read(path.join(workflowDir, file)).match(/agent:[a-z-]+|needs-a-human/g) ?? []),
  ),
].sort();

const factorySection = (() => {
  const readme = read("README.md");
  const start = readme.indexOf("## Software factory");
  const end = readme.indexOf("\n## ", start + 1);
  return readme.slice(start, end === -1 ? undefined : end);
})();

describe("factory labels in the docs", () => {
  it("finds the labels the workflows use", () => {
    expect(workflowLabels).toContain("agent:implement");
    expect(workflowLabels).toContain("needs-a-human");
  });

  it.each(workflowLabels)("README Software factory section names %s", (label) => {
    expect(factorySection).toContain(`\`${label}\``);
  });

  it("triage-labels.md names no retired triage label", () => {
    expect(read("docs/agents/triage-labels.md")).not.toMatch(/ready-for-agent|ready-for-human|needs-triage|needs-info/);
  });

  it("triage-labels.md maps the AFK and human roles to factory labels", () => {
    const triage = read("docs/agents/triage-labels.md");
    expect(triage).toMatch(/\| AFK-ready\s+\| `agent:implement`/);
    expect(triage).toMatch(/\| Human implementation\s+\| `needs-a-human`/);
  });
});
