import { describe, expect, it } from "vitest";
import { rejectedUrlsHeading, summarizeEnqueueResult } from "./enqueue-summary";

describe("summarizeEnqueueResult", () => {
  it("names what was queued when the whole batch is accepted", () => {
    expect(
      summarizeEnqueueResult({ accepted: ["a", "b"], skipped: [], rejected: [] }),
    ).toBe("2 videos queued for transcription.");
  });

  it("keeps the noun singular for a batch of one", () => {
    expect(summarizeEnqueueResult({ accepted: ["a"], skipped: [], rejected: [] })).toBe(
      "1 video queued for transcription.",
    );
  });

  it("counts skipped and rejected videos without naming a reason", () => {
    expect(
      summarizeEnqueueResult({
        accepted: ["a"],
        skipped: ["b"],
        rejected: [{ url: "c", reason: "Invalid URL" }],
      }),
    ).toBe("1 queued, 1 skipped (already in your library), 1 rejected.");
  });

  it("says nothing was queued when every URL was rejected", () => {
    expect(
      summarizeEnqueueResult({
        accepted: [],
        skipped: [],
        rejected: [{ url: "c", reason: "Invalid URL" }],
      }),
    ).toBe("Nothing queued, 1 rejected.");
  });
});

describe("rejectedUrlsHeading", () => {
  it("keeps the noun singular for one URL", () => {
    expect(rejectedUrlsHeading(1)).toBe("1 URL was not added");
  });

  it("uses the plural for more than one URL", () => {
    expect(rejectedUrlsHeading(3)).toBe("3 URLs were not added");
  });
});
