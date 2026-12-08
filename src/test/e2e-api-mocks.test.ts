import { describe, expect, it } from "vitest";
import { ApiMocks, endpointPattern } from "../../e2e/api-mocks";

describe("endpointPattern", () => {
  it("matches a path parameter as one segment", () => {
    const pattern = endpointPattern("/api/articles/{id}");
    expect(pattern.test("/api/articles/abc-123")).toBe(true);
    expect(pattern.test("/api/articles")).toBe(false);
    expect(pattern.test("/api/articles/abc/archive")).toBe(false);
  });

  it("matches a fixed path only exactly", () => {
    const pattern = endpointPattern("/api/bookmarks");
    expect(pattern.test("/api/bookmarks")).toBe(true);
    expect(pattern.test("/api/bookmarks/check/abc")).toBe(false);
  });
});

describe("ApiMocks.assertAllAnswered", () => {
  it("passes when nothing went unanswered", () => {
    expect(() => new ApiMocks().assertAllAnswered()).not.toThrow();
  });
});
