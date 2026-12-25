// @vitest-environment node
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

async function keyErrors(code: string, filePath = "src/hooks/usePlanted.ts") {
  const eslint = new ESLint({ cwd: process.cwd() });
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.ruleId === "no-restricted-syntax").map((m) => m.message);
}

// The first lint loads ESLint and its plugins, seconds of work on a busy machine.
// It runs here so that load does not count against the first test's 5s timeout.
beforeAll(() => keyErrors(""), 60_000);

const HEADER = 'import { useQuery, useQueryClient } from "@tanstack/react-query";\n';

describe("the query key lint rule", () => {
  it("fails a literal queryKey in a hook and names the key module", async () => {
    const errors = await keyErrors(
      `${HEADER}export const useX = () => useQuery({ queryKey: ["articles"], queryFn: () => 1 });\n`,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("src/hooks/queryKeys.ts");
  });

  it("fails literal keys in invalidateQueries, setQueryData and getQueryData, with or without as const", async () => {
    const errors = await keyErrors(
      `${HEADER}export function useX() {
  const qc = useQueryClient();
  qc.invalidateQueries({ queryKey: ["youtube-channels"] as const });
  qc.setQueryData(["audio-jobs"], 1);
  return qc.getQueryData(["briefing", "1"] as const);
}
`,
    );
    expect(errors).toHaveLength(3);
  });

  it("fails template-literal, satisfies, getQueryState and key-constant keys", async () => {
    const errors = await keyErrors(
      `${HEADER}const AUDIO_JOBS_KEY = ["audio-jobs"] as const;
export function useX(id: string) {
  const qc = useQueryClient();
  qc.getQueryState(["articles"]);
  useQuery({ queryKey: [\`article\`, id], queryFn: () => 1 });
  useQuery({ queryKey: ["briefing", id] satisfies readonly unknown[], queryFn: () => 1 });
  return AUDIO_JOBS_KEY;
}
`,
    );
    expect(errors).toHaveLength(4);
  });

  it("passes a string array that is not a query key", async () => {
    expect(await keyErrors('export const DATE_PRESETS = ["yesterday", "week"] as const;\n')).toEqual([]);
  });

  it("passes keys built by the key module", async () => {
    const errors = await keyErrors(
      `${HEADER}import { articleKeys } from "@/hooks/queryKeys";
export const useX = () => useQuery({ queryKey: articleKeys.lists(), queryFn: () => 1 });
`,
    );
    expect(errors).toEqual([]);
  });

  it("allows literal keys in the key module and in tests", async () => {
    const code = 'export const keys = { all: () => ({ queryKey: ["articles"] }) };\n';
    expect(await keyErrors(code, "src/hooks/queryKeys.ts")).toEqual([]);
    expect(await keyErrors(code, "src/hooks/useApi.test.ts")).toEqual([]);
  });
});
