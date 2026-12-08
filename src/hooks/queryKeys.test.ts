import { partialMatchKey } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { articleKeys, audioKeys, briefingKeys, youtubeKeys } from "@/hooks/queryKeys";

// A partial key invalidates every entry it is a prefix of, so each "all"
// builder must match the key the query was cached under. partialMatchKey is
// the match TanStack Query itself runs on invalidation.
const isPrefix = (partial: readonly unknown[], full: readonly unknown[]) =>
  partialMatchKey(full, partial);

describe("query keys", () => {
  it("builds each partial key as a prefix of the full key it invalidates", () => {
    expect(isPrefix(articleKeys.detail("a-1"), articleKeys.detail("a-1", true))).toBe(true);
    expect(isPrefix(articleKeys.lists(), articleKeys.lists({ page: 2 }))).toBe(true);
    expect(isPrefix(articleKeys.bookmarks(), articleKeys.bookmarks(1, 20))).toBe(true);
    expect(isPrefix(articleKeys.bookmarkCheck(), articleKeys.bookmarkCheck("a-1"))).toBe(true);
    expect(isPrefix(audioKeys.library(), audioKeys.library(1, 20))).toBe(true);
    expect(isPrefix(briefingKeys.lists(), briefingKeys.list())).toBe(true);
    expect(isPrefix(briefingKeys.lists(), briefingKeys.list("tech"))).toBe(true);
  });

  it("caches the unfiltered Briefing list under null, the key useToggleBookmark's test pins", () => {
    expect(briefingKeys.list()).toEqual(["briefings", null]);
  });

  it("keeps the YouTube Transcription detail and list keys apart", () => {
    expect(isPrefix(youtubeKeys.transcriptions(), youtubeKeys.transcription("t-1"))).toBe(false);
  });
});
