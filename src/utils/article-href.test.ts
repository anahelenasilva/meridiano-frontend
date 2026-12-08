import { describe, expect, it } from "vitest";
import { articleHref } from "./article-href";

describe("articleHref", () => {
  it("is the bare detail URL with no list context", () => {
    expect(articleHref("art-1")).toBe("/articles/art-1");
    expect(articleHref("art-1", "")).toBe("/articles/art-1");
  });

  it("carries the list context's query string", () => {
    expect(articleHref("art-1", "category=Tech&page=2")).toBe(
      "/articles/art-1?category=Tech&page=2",
    );
  });
});
